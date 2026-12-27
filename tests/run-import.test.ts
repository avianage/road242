import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { Encoder, Profile } from "@garmin/fitsdk";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, type Db } from "../src/db/open.ts";
import { users } from "../src/db/schema.ts";
import { ensureUser, seedDay, seedFoods, seedPlan } from "../src/db/seed.ts";
import { fillFrom, isSameRun, sourcesAfter } from "../src/lib/training/import.ts";
import { readRunFile, type RunFile } from "../src/lib/training/run-file.ts";
import { geminiProvider } from "../src/server/ai/gemini.ts";
import { geminiWording } from "../src/server/ai/wording.ts";
import { checkMeal } from "../src/server/check-meal.ts";
import { askForWording, changeDay, getDayView } from "../src/server/day.ts";
import { createDraft } from "../src/server/meals.ts";
import { getSessionsOn, saveBody } from "../src/server/queries.ts";
import * as imports from "../src/server/run-imports.ts";
import * as training from "../src/server/training.ts";

vi.mock("server-only", () => ({}));

const START = Date.parse("2027-01-18T18:02:11+05:30");
const NOW = Date.parse("2027-01-18T21:00:00+05:30");
const read = (file: string | Uint8Array, now = NOW) =>
  readRunFile(typeof file === "string" ? new TextEncoder().encode(file) : file, now);

// Files

type FitOptions = { sport?: string; seconds?: number; metres?: number; elapsed?: number };
function fit({
  sport = "running",
  seconds = 2775.4,
  metres = 5023.4,
  elapsed = 2900,
}: FitOptions = {}) {
  const encoder = new Encoder();
  const at = new Date(START);
  const write = (mesgNum: number, fields: object) => encoder.writeMesg({ mesgNum, ...fields });
  write(Profile.MesgNum.FILE_ID, {
    type: "activity",
    manufacturer: "development",
    timeCreated: at,
  });
  for (let i = 0; i < 200; i++) {
    write(Profile.MesgNum.RECORD, {
      timestamp: new Date(START + i * 1000),
      positionLat: 154_000_000 + i * 100,
      positionLong: 926_000_000,
      heartRate: 140 + (i % 9),
      distance: i * 1.8,
    });
  }
  write(Profile.MesgNum.SESSION, {
    timestamp: new Date(START + elapsed * 1000),
    startTime: at,
    sport,
    totalElapsedTime: elapsed,
    totalTimerTime: seconds,
    totalDistance: metres,
  });
  return new Uint8Array(encoder.close());
}

const iso = (ms: number) => new Date(ms).toISOString();
function tcx({
  sport = "Running",
  laps = [
    [1400, 2500],
    [1375, 2523.4],
  ],
} = {}) {
  let at = START;
  const body = laps.map(([seconds, metres]) => {
    const lap = `<Lap StartTime="${iso(at)}"><TotalTimeSeconds>${seconds}</TotalTimeSeconds><DistanceMeters>${metres}</DistanceMeters>
      <Track><Trackpoint><Time>${iso(at)}</Time><DistanceMeters>9999</DistanceMeters></Trackpoint>
      <Trackpoint><Time>${iso(at + seconds * 1000)}</Time></Trackpoint></Track></Lap>`;
    at += seconds * 1000;
    return lap;
  });
  return `<?xml version="1.0"?><TrainingCenterDatabase xmlns="x"><Activities><Activity Sport="${sport}"><Id>${iso(START)}</Id>${body.join("")}</Activity></Activities></TrainingCenterDatabase>`;
}

/** Due north, so a degree is a known distance. One point a second. */
const KM_PER_DEGREE = (6371.0088 * Math.PI) / 180;
function gpx({
  type = "<type>running</type>",
  km = 5,
  seconds = 2700,
  pauseAt = -1,
  pause = 0,
} = {}) {
  const points = Array.from({ length: seconds + 1 }, (_, i) => {
    const at = START + (i + (pauseAt >= 0 && i > pauseAt ? pause : 0)) * 1000;
    const lat = 12 + ((km / KM_PER_DEGREE) * i) / seconds;
    return `<trkpt lat="${lat.toFixed(8)}" lon="77.6"><ele>900</ele><time>${iso(at)}</time></trkpt>`;
  });
  return `<?xml version="1.0"?><gpx version="1.1"><metadata><time>${iso(START)}</time></metadata><trk><name>Evening Run</name>${type}<trkseg>${points.join("")}</trkseg></trk></gpx>`;
}
const runOf = (file: string | Uint8Array): RunFile => {
  const result = read(file);
  if (!result.ok) throw new Error(result.error);
  return result.run;
};

describe("reading a file", () => {
  it("reads FIT written by Garmin's own tools", () => {
    expect(runOf(fit())).toEqual({
      startedAt: Date.parse("2027-01-18T18:02:11+05:30"),
      endedAt: START + 2_900_000,
      km: 5.02,
      seconds: 2775,
      format: "FIT",
      isRun: true,
    });
  });

  it("adds up TCX laps from their totals", () => {
    expect(runOf(tcx())).toMatchObject({ startedAt: START, km: 5.02, seconds: 2775, isRun: true });
  });

  it("measures GPX and leaves out a pause", () => {
    expect(runOf(gpx())).toMatchObject({ startedAt: START, km: 5, seconds: 2700, isRun: true });
    const paused = runOf(gpx({ pauseAt: 1000, pause: 600 }));
    expect(paused.seconds).toBeGreaterThanOrEqual(2698);
    expect(paused.seconds).toBeLessThanOrEqual(2700);
    expect(paused.endedAt).toBe(START + 3_300_000);
  });

  it("keeps nothing of the route", () => {
    for (const file of [fit(), tcx(), gpx()]) {
      expect(Object.keys(runOf(file)).sort()).toEqual([
        "endedAt",
        "format",
        "isRun",
        "km",
        "seconds",
        "startedAt",
      ]);
    }
  });

  it("takes runs only", () => {
    const others = [
      fit({ sport: "cycling" }),
      fit({ sport: "walking" }),
      tcx({ sport: "Biking" }),
      gpx({ type: "<type>walking</type>" }),
      gpx({ type: "<type>Ride</type>" }),
    ];
    for (const file of others) {
      expect(read(file)).toEqual({ ok: false, error: "This activity isn't a run." });
    }
    expect(runOf(gpx({ type: "" })).isRun).toBeNull();
    expect(read(gpx({ type: "", km: 40 })).ok).toBe(false); // the speed of a ride
  });

  it("refuses files that aren't one finished run", () => {
    expect(read("hello").ok).toBe(false);
    expect(read("<gpx></gpx>").ok).toBe(false);
    expect(read(new Uint8Array()).ok).toBe(false);
    expect(read(fit(), START - 1)).toMatchObject({ error: expect.stringMatching(/future/) });
    expect(
      read(tcx().replace("</Activities>", '<Activity Sport="Running"></Activity></Activities>')).ok,
    ).toBe(false);
  });

  it("survives any cut-off or damaged FIT file", () => {
    const whole = fit();
    for (let end = 0; end < whole.length; end += 97)
      expect(read(whole.slice(0, end)).ok).toBe(false);
    for (let i = 0; i < whole.length; i += 13) {
      const broken = whole.slice();
      broken[i] ^= 0xff;
      expect(() => read(broken)).not.toThrow();
    }
  });
});

describe("the import rules", () => {
  it("know the same run in another file", () => {
    const a = { startedAt: 1000, endedAt: 2000 };
    expect(isSameRun(a, { startedAt: 1005, endedAt: 1990 })).toBe(true);
    expect(isSameRun(a, { startedAt: 2000, endedAt: 3000 })).toBe(false);
  });

  it("fill only what is empty", () => {
    const file = { km: 5.02, seconds: 2775 };
    expect(fillFrom(null, file)).toEqual({
      km: 5.02,
      seconds: 2775,
      kmSource: "file",
      secondsSource: "file",
    });
    const typed = { km: 5, seconds: null, kmSource: "me" as const, secondsSource: "me" as const };
    expect(fillFrom(typed, file)).toEqual({
      km: 5,
      seconds: 2775,
      kmSource: "me",
      secondsSource: "file",
    });
  });

  it("make a number mine once I change it", () => {
    const log = {
      km: 5.02,
      seconds: 2775,
      kmSource: "file" as const,
      secondsSource: "file" as const,
    };
    expect(sourcesAfter(log, { km: 5.02, seconds: 2780 })).toEqual({
      kmSource: "file",
      secondsSource: "me",
    });
    expect(sourcesAfter(log, { km: null, seconds: 2775 })).toEqual({
      kmSource: "me",
      secondsSource: "file",
    });
    expect(sourcesAfter(null, { km: 5, seconds: null })).toEqual({
      kmSource: "me",
      secondsSource: "me",
    });
  });
});

let db: Db;
let me: number;
const DAY = "2027-01-18";
const BODY = { sex: "male" as const, birthDate: "1990-06-15", heightCm: 180, weightKg: 80 };

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db, { migrationsFolder: "drizzle" });
  me = ensureUser(db, "me");
  seedPlan(db, me);
  seedFoods(db, me);
  seedDay(db, me);
  saveBody(db, me, BODY);
});
const planned = () => getSessionsOn(db, me, [DAY])[0];
const add = (file: string | Uint8Array = fit()) => imports.addImport(db, me, runOf(file), NOW);
const accept = (id: number, session = planned().id) =>
  imports.confirmImport(db, me, id, session, DAY, NOW);
const logged = () => training.getRunLog(db, me, planned().id);

describe("importing", () => {
  it("changes nothing until I confirm the match", () => {
    const one = add();
    expect(imports.getMatch(db, me, one)!.id).toBe(planned().id);
    expect(planned().completedAt).toBeNull();
    expect(logged()).toBeNull();
    expect(accept(one.id)).toBe(true);
    expect(planned().completedAt).not.toBeNull();
    expect(logged()).toMatchObject({
      km: 5.02,
      seconds: 2775,
      effort: null,
      kmSource: "file",
      secondsSource: "file",
    });
    expect(training.getLegEntries(db, me)).toEqual([]);
  });

  it("goes by the date in India", () => {
    // 00:30 on the 19th in India is still the 18th in UTC.
    const late = { startedAt: Date.parse("2027-01-19T00:30:00+05:30") };
    expect(imports.importDate(late)).toBe("2027-01-19");
    expect(imports.importDate({ startedAt: Date.parse("2027-01-18T23:59:00+05:30") })).toBe(DAY);
  });

  it("never overwrites effort, leg pain or a number I typed", () => {
    const entry = { km: 5, seconds: null, effort: 6, pain: 4, isSharp: true };
    training.saveRun(db, me, planned().id, entry, DAY);
    const before = training.getLegEntries(db, me);
    accept(add().id);
    expect(logged()).toMatchObject({
      km: 5,
      kmSource: "me",
      seconds: 2775,
      secondsSource: "file",
      effort: 6,
    });
    expect(training.getLegEntries(db, me)).toEqual(before);
  });

  it("never makes a duplicate, also from another kind of file", () => {
    const one = add();
    expect(add(gpx()).id).toBe(one.id); // before confirming
    accept(one.id);
    const after = logged();
    for (const file of [fit(), tcx(), gpx()]) expect(add(file).id).toBe(one.id);
    expect(accept(one.id)).toBe(false);
    expect(imports.getConfirmed(db, me)).toHaveLength(1);
    expect(logged()).toEqual(after);
  });

  it("doesn't use one planned run for two files", () => {
    accept(add().id);
    const later = { ...runOf(fit()), startedAt: START + 7_200_000, endedAt: START + 9_000_000 };
    const second = imports.addImport(db, me, later, NOW);
    expect(imports.getMatch(db, me, second)).toBeNull();
  });

  it("refuses a match that changed since I saw it", () => {
    const one = add();
    const { id } = planned();
    training.moveSession(db, me, id, "2027-01-19");
    expect(imports.confirmImport(db, me, one.id, id, DAY, NOW)).toBe(false);
    expect(training.getRunLogs(db, me)).toEqual([]);
  });

  it("keeps the source when I add my leg, and drops it when I change the number", () => {
    accept(add().id);
    const entry = { km: 5.02, seconds: 2775, effort: 5, pain: 0, isSharp: false };
    training.saveRun(db, me, planned().id, entry, DAY);
    expect(logged()).toMatchObject({ kmSource: "file", secondsSource: "file", effort: 5 });
    training.saveRun(db, me, planned().id, { ...entry, km: 5.1 }, DAY);
    expect(logged()).toMatchObject({ kmSource: "me", secondsSource: "file" });
  });

  it("deletes everything imported and nothing I typed", () => {
    const { id } = planned();
    accept(add().id);
    imports.removeAllImports(db, me, DAY);
    expect(planned().completedAt).toBeNull(); // done only because of the file
    expect(training.getRunLogs(db, me)).toEqual([]);

    accept(add().id);
    training.saveRun(
      db,
      me,
      id,
      { km: 5.02, seconds: 2780, effort: 5, pain: 2, isSharp: false },
      DAY,
    );
    add(gpx());
    imports.removeAllImports(db, me, DAY);
    expect(logged()).toMatchObject({
      km: null,
      seconds: 2780,
      effort: 5,
      kmSource: "me",
      secondsSource: "me",
    });
    expect(training.getLegEntries(db, me).map((one) => one.pain)).toEqual([2]);
    expect(planned().completedAt).not.toBeNull();
    expect([...imports.getConfirmed(db, me), ...imports.getWaiting(db, me)]).toEqual([]);
  });

  it("keeps to one user", () => {
    const other = db
      .insert(users)
      .values({ username: "other", createdAt: 1 })
      .returning()
      .get().userId;
    const one = add();
    expect(imports.getImport(db, other, one.id)).toBeNull();
    expect(imports.confirmImport(db, other, one.id, planned().id, DAY, NOW)).toBe(false);
    imports.removeAllImports(db, other, DAY);
    expect(imports.getWaiting(db, me)).toHaveLength(1);
  });
});

describe("imported data and the AI", () => {
  let server: Server;
  let sent: string[];
  let baseUrl: string;

  beforeEach(async () => {
    sent = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (part) => (body += part));
      request.on("end", () => {
        sent.push(`${request.url} ${JSON.stringify(request.headers)} ${body}`);
        response.writeHead(400, { "content-type": "application/json" }).end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await new Promise((resolve) => server.close(resolve));
  });

  /** Every request the app makes to the AI: a photo, a typed meal and the suggestion text. */
  async function everyRequest(withImport: boolean): Promise<string[]> {
    db = openDatabase(":memory:");
    migrate(db, { migrationsFolder: "drizzle" });
    me = ensureUser(db, "me");
    seedPlan(db, me);
    seedFoods(db, me);
    seedDay(db, me);
    saveBody(db, me, BODY);
    if (withImport) {
      // Unlikely numbers, so that they can only have come from the file.
      expect(accept(add(fit({ metres: 6370, seconds: 3517 })).id)).toBe(true);
    } else training.finishSession(db, me, planned().id, true, DAY);

    sent = [];
    const provider = geminiProvider({ apiKey: "key", baseUrl });
    for (const photo of ["a.jpg", null]) {
      const id = createDraft(db, me, { date: DAY, note: "", photo });
      await checkMeal(db, me, id, "masala dosa, ate half", provider, async () =>
        Buffer.from("jpeg"),
      );
    }
    const at = new Date(Date.parse("2027-01-18T19:30:00+05:30"));
    changeDay(db, me, DAY, { skipped: ["breakfast", "lunch"] });
    const view = getDayView(db, me, BODY, at);
    expect(view.canAsk).toBe(true);
    await askForWording(db, me, view, geminiWording({ apiKey: "key", baseUrl }));
    return sent;
  }

  it("never meet: no request carries any of it, or changes because of it", async () => {
    const without = await everyRequest(false);
    const withIt = await everyRequest(true);
    expect(withIt).toHaveLength(3);
    const values = [
      /6\.37\b/,
      /6370/,
      /3517/,
      /58:37/,
      /9:12/,
      /\b552\b/,
      new RegExp(String(START)),
      /2027-01-18/,
      /18:02/,
      /\bFIT\b/,
      /strava/i,
    ];
    for (const request of withIt) for (const value of values) expect(request).not.toMatch(value);
    expect(withIt).toEqual(without);
  });

  it("are kept apart in the code", () => {
    const files = (folder: string): string[] =>
      readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((name) => /\.tsx?$/.test(name))
        .map((name) => path.resolve(folder, name));
    const importsOf = (file: string) =>
      [...readFileSync(file, "utf8").matchAll(/from "(\.[^"]+\.tsx?)"/g)].map(([, to]) =>
        path.resolve(path.dirname(file), to),
      );
    const reach = (file: string, seen = new Set<string>()): Set<string> => {
      if (!seen.has(file)) {
        seen.add(file);
        importsOf(file).forEach((next) => reach(next, seen));
      }
      return seen;
    };
    const name = (file: string) => path.relative(path.resolve("src"), file).replaceAll("\\", "/");
    const all = files("src");
    const isAi = (file: string) => name(file).startsWith("server/ai/");
    // Everything that can start an AI call, with all that it can reach.
    const callers = all.filter(
      (file) => isAi(file) || (!name(file).startsWith("components/") && importsOf(file).some(isAi)),
    );
    expect(callers.map(name)).toEqual(
      expect.arrayContaining([
        "server/check-meal.ts",
        "server/day.ts",
        "app/api/day/words/route.ts",
      ]),
    );
    for (const caller of callers) {
      for (const file of reach(caller)) {
        expect(name(file), name(caller)).not.toMatch(
          /run-imports|import-actions|server\/training|run-file/,
        );
        if (name(file) !== "db/schema.ts") {
          expect(readFileSync(file, "utf8"), name(file)).not.toMatch(
            /\b(runLogs|runImports|legEntries|weightEntries)\b/,
          );
        }
      }
    }
  });
});

it("works the same without any import", () => {
  const { id } = planned();
  const entry = { km: 5, seconds: 2700, effort: 4, pain: 0, isSharp: false };
  expect(training.saveRun(db, me, id, entry, DAY)).toBeNull();
  expect(logged()).toMatchObject({ km: 5, kmSource: "me", secondsSource: "me" });
  expect(getDayView(db, me, BODY, new Date(NOW)).date).toBe(DAY);
});
