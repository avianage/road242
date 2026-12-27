import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, type Db } from "../src/db/open.ts";
import { users } from "../src/db/schema.ts";
import { ensureUser, seedDay, seedFoods, seedPlan } from "../src/db/seed.ts";
import { addDays } from "../src/lib/dates.ts";
import { isRun } from "../src/lib/plan/describe.ts";
import { getDay, sessionsToFuel } from "../src/server/day.ts";
import { getBody, getPlan, getSessionsOn, saveBody } from "../src/server/queries.ts";
import * as training from "../src/server/training.ts";

vi.mock("server-only", () => ({}));

let db: Db;
let me: number;
let other: number;
const BODY = { sex: "male" as const, birthDate: "1990-06-15", heightCm: 180, weightKg: 80 };
const NOW = Date.parse("2027-01-18T20:00:00+05:30");

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db, { migrationsFolder: "drizzle" });
  me = ensureUser(db, "me");
  other = db.insert(users).values({ username: "other", createdAt: 1 }).returning().get().userId;
  for (const user of [me, other]) {
    seedPlan(db, user);
    seedFoods(db, user);
    seedDay(db, user);
    saveBody(db, user, BODY);
  }
});

const on = (date: string, user = me) => getSessionsOn(db, user, [date])[0];
const answer = (pain: number, isSharp = false) => ({ pain, isSharp });
const run = (pain: number) => ({ km: 5, seconds: 2700, effort: 4, ...answer(pain) });
const doWeek = (monday: string) => {
  for (const s of getPlan(db, me).sessions) {
    if (s.date >= monday && s.date < addDays(monday, 7) && isRun(s)) {
      training.saveRun(db, me, s.id, run(0), s.date);
    }
  }
};

describe("logging", () => {
  it("saves a run with its leg pain, and shows the advice", () => {
    const { id } = on("2027-01-18");
    expect(training.saveRun(db, me, id, run(4), "2027-01-18", NOW)).toBeNull();
    expect(on("2027-01-18").completedAt).not.toBeNull();
    const advice = training.getPainAdvice(db, me, "2027-01-18")!;
    expect(advice.hard).toMatchObject({ status: "ask", session: { date: "2027-01-20" } });
    // Nothing has changed until I accept.
    expect(on("2027-01-20").skippedAt).toBeNull();
    training.answerPain(db, me, advice.hard!.session.id, true, "2027-01-18", NOW);
    expect(on("2027-01-20").skippedAt).not.toBeNull();
    expect(training.getPainAdvice(db, me, "2027-01-18")!.hard!.status).toBe("skipped");
    training.skipSession(db, me, on("2027-01-20").id, false);
    training.answerPain(db, me, on("2027-01-20").id, false, "2027-01-18", NOW);
    expect(training.getPainAdvice(db, me, "2027-01-18")!.hard!.status).toBe("kept");
  });

  it("corrects a log instead of adding a second one", () => {
    const { id } = on("2027-01-18");
    training.saveRun(db, me, id, run(4), "2027-01-18");
    training.saveRun(db, me, id, run(1), "2027-01-18");
    expect(training.getRunLogs(db, me)).toHaveLength(1);
    expect(training.getLegEntries(db, me).map((one) => one.pain)).toEqual([1]);
  });

  it("refuses a run still ahead", () => {
    expect(training.saveRun(db, me, on("2027-01-18").id, run(0), "2027-01-17")).toMatch(/ahead/);
    expect(training.getRunLogs(db, me)).toEqual([]);
  });

  it("keeps a day entry apart from a run's, and can remove it", () => {
    const day = { date: "2027-01-18", sessionId: null };
    training.saveLeg(db, me, day, answer(2));
    training.saveLeg(db, me, day, answer(3));
    training.saveRun(db, me, on(day.date).id, run(1), day.date);
    expect(training.getLegEntries(db, me).map((one) => one.pain)).toEqual([3, 1]);
    training.removeLeg(db, me, day.date);
    expect(training.getLegEntries(db, me).map((one) => one.pain)).toEqual([1]);
  });

  it("uses my newest weight for the targets", () => {
    training.saveWeight(db, me, "2027-01-18", 74);
    training.saveWeight(db, me, "2027-01-10", 76);
    expect(getBody(db, me)!.weightKg).toBe(74);
    training.removeWeight(db, me, "2027-01-18");
    expect(getBody(db, me)!.weightKg).toBe(76);
    expect(getBody(db, other)!.weightKg).toBe(80);
  });

  it("finishes strength with the last set, and ignores sets that don't exist", () => {
    const session = on("2026-12-29");
    const tick = (name: string, set: number) =>
      training.tickSet(db, me, session.id, name, set, true, "2026-12-29");
    const names = [
      "split squat",
      "single-leg deadlift with backpack",
      "straight-knee calf raise",
      "push-up",
      "side plank",
    ];
    tick("split squat", 3);
    tick("bench press", 1);
    expect(training.getTicks(db, me, session.id)).toEqual([]);
    for (const name of names)
      for (const set of [1, 2]) {
        expect(on("2026-12-29").completedAt).toBeNull();
        tick(name, set);
      }
    expect(on("2026-12-29").completedAt).not.toBeNull();
  });
});

describe("changing a session", () => {
  it("keeps the original and can put it back", () => {
    const before = on("2027-01-20");
    expect(
      training.changeSession(db, me, before.id, { km: 6, isEasy: true, isLight: false }),
    ).toBeNull();
    expect(training.moveSession(db, me, before.id, "2027-01-21")).toBeNull();
    const changed = training.getSession(db, me, before.id)!;
    expect(changed).toMatchObject({
      title: "Easy 6 km",
      date: "2027-01-21",
      original: before.original,
    });
    training.putBack(db, me, before.id);
    expect(training.getSession(db, me, before.id)).toEqual(before);
  });

  it("guards the 5 km floor, fixed dates and done sessions", () => {
    const short = { km: 4, isEasy: false, isLight: false };
    expect(training.changeSession(db, me, on("2027-01-18").id, short)).toMatch(/5 km/);
    expect(training.moveSession(db, me, on("2027-03-05").id, "2027-03-06")).toMatch(/fixed/);
    expect(training.moveSession(db, me, on("2027-08-29").id, "2027-08-28")).toBeNull();
    expect(training.moveSession(db, me, on("2027-01-18").id, "2030-01-01")).toMatch(/in the plan/);
    training.saveRun(db, me, on("2027-01-18").id, run(0), "2027-01-18");
    expect(training.moveSession(db, me, on("2027-01-18").id, "2027-01-19")).toMatch(/done/);
    expect(training.skipSession(db, me, on("2027-01-18").id, true)).toMatch(/done/);
  });

  it("a skipped run needs no food, and cancelling today's run skips it", () => {
    const day = "2027-01-18";
    const fuel = () =>
      sessionsToFuel(getSessionsOn(db, me, [day]), getDay(db, me, day).isRunCancelled);
    expect(fuel()).toHaveLength(1);
    training.cancelRunsOn(db, me, day, true);
    expect(on(day).skippedAt).not.toBeNull();
    expect(fuel()).toEqual([]);
    training.skipSession(db, me, on(day).id, false);
    expect(fuel()).toHaveLength(1);
    training.cancelRunsOn(db, me, day, true);
    training.saveRun(db, me, on(day).id, run(0), day);
    expect(on(day).skippedAt).toBeNull();
    expect(fuel()).toHaveLength(1);
  });

  it("can't touch another user's data", () => {
    const theirs = on("2027-01-18", other);
    training.saveRun(db, me, theirs.id, run(9), "2027-01-18");
    training.skipSession(db, me, theirs.id, true);
    training.moveSession(db, me, theirs.id, "2027-01-19");
    training.changeSession(db, me, theirs.id, { km: 9, isEasy: false, isLight: false });
    training.putBack(db, me, theirs.id);
    expect(on("2027-01-18", other)).toEqual(theirs);
    expect(training.getLegEntries(db, other)).toEqual([]);
  });
});

describe("repeating a week", () => {
  const MISSED_TODAY = "2027-04-13";
  const missed = () => training.getRepeatOffer(db, me, MISSED_TODAY)!;

  it("moves the plan, survives a restart, and undoes exactly", () => {
    doWeek("2027-03-29");
    const before = getPlan(db, me);
    training.acceptRepeat(db, me, missed().missed.id, "move", MISSED_TODAY);
    const after = getPlan(db, me);
    expect(after.weeks).toHaveLength(36);
    expect(after.sessions.find((s) => s.kind === "event" && s.date > "2027-08")!.date).toBe(
      "2027-09-05",
    );
    expect(training.getRepeatOffer(db, me, MISSED_TODAY)).toBeNull();
    // Starting the app again seeds the plan: nothing may come back or double up.
    seedPlan(db, me);
    expect(getPlan(db, me)).toEqual(after);
    training.undoRepeat(db, me, training.getUndoableShift(db, me)!.id);
    expect(getPlan(db, me).sessions).toEqual(before.sessions);
    expect(getPlan(db, me).weeks).toEqual(before.weeks);
    seedPlan(db, me);
    expect(getPlan(db, me).sessions).toEqual(before.sessions);
  });

  it("puts a session I moved back on its new planned day", () => {
    doWeek("2027-03-29");
    training.acceptRepeat(db, me, missed().missed.id, "move", MISSED_TODAY);
    const moved = on("2027-04-21"); // was 14 April
    expect(moved.original.date).toBe("2027-04-14");
    training.moveSession(db, me, moved.id, "2027-04-22");
    training.putBack(db, me, moved.id);
    expect(training.getSession(db, me, moved.id)!.date).toBe("2027-04-21");
  });

  it("can't be undone once I have trained on it", () => {
    doWeek("2027-03-29");
    training.acceptRepeat(db, me, missed().missed.id, "move", MISSED_TODAY);
    training.saveRun(db, me, on("2027-04-12").id, run(0), "2027-04-13");
    expect(training.getUndoableShift(db, me)).toBeNull();
  });

  it("around the 23K keeps it, and holding dates keeps everything else", () => {
    doWeek("2027-02-01");
    const today = "2027-02-15";
    const offer = training.getRepeatOffer(db, me, today)!;
    const before = getPlan(db, me).sessions;
    training.acceptRepeat(db, me, offer.missed.id, "hold", today);
    const later = (list: typeof before) => list.filter((s) => s.date >= "2027-02-22");
    expect(later(getPlan(db, me).sessions)).toEqual(later(before));
    expect(training.getRemoved(db, me).map((s) => s.title)).toContain(
      "Timed 10K (warm up by walking)",
    );
    training.undoRepeat(db, me, training.getUndoableShift(db, me)!.id);
    training.acceptRepeat(db, me, offer.missed.id, "move", today);
    const events = getPlan(db, me).sessions.filter((s) => s.kind === "event");
    expect(events.map((s) => s.date)).toEqual(["2027-03-05", "2027-09-05"]);
  });

  it("a booked race moves the marathon and then holds it", () => {
    training.saveRaceDate(db, me, "2027-09-12");
    const marathon = () => getPlan(db, me).sessions.find((s) => s.original.date === "2027-08-29")!;
    expect(marathon().date).toBe("2027-09-12");
    doWeek("2027-03-29");
    training.acceptRepeat(db, me, missed().missed.id, "move", MISSED_TODAY);
    expect(marathon().date).toBe("2027-09-12");
  });
});

/** The migrations as they were after a phase: 2 files for phase 1, 3 for phase 2. */
function migrationsUpTo(count: number): string {
  const folder = mkdtempSync(path.join(tmpdir(), "road242-migrations-"));
  cpSync("drizzle", folder, { recursive: true });
  const file = path.join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }));
  return folder;
}

describe("the migration", () => {
  it.each([
    [1, 2],
    [2, 3],
  ])("keeps every value of a phase %i database", (phase, count) => {
    const folder = migrationsUpTo(count);
    const old = openDatabase(":memory:");
    migrate(old, { migrationsFolder: folder });
    rmSync(folder, { recursive: true });
    const sql = old.$client;
    sql.exec(`INSERT INTO users VALUES (1, 'me', 1);
      INSERT INTO profiles VALUES (1, 'male', '1990-06-15', 180.5, 79.3, 5);
      INSERT INTO target_settings VALUES (1, 110, 125, 1.55, NULL, 28, 20, NULL, NULL, 75, 30, 50, 6);
      INSERT INTO foods VALUES (1, 1, 'dal', 'My dal', '["dal"]', 'katori', 150, 0, 120.5, 7.25, 18, 2, 99);
      INSERT INTO meals (id, user_id, date, status, step, note, photo, is_sample, created_at, saved_at)
        VALUES (7, 1, '2026-12-28', 'saved', 'ready', 'half plate', 'a.jpg', 0, 10, 11);
      INSERT INTO meal_items (id, user_id, meal_id, position, name, quantity, unit, kcal, protein_g, carbs_g, fat_g, confidence, source)
        VALUES (3, 1, 7, 0, 'My dal', 1.5, 'katori', 120.5, 7.25, 18, 2, 'high', 'me');`);
    const seed = JSON.parse(readFileSync("src/lib/plan/seed.json", "utf8"));
    const week = sql.prepare(
      "INSERT INTO plan_weeks (user_id, number, start_date, focus, km) VALUES (1, ?, ?, ?, ?)",
    );
    const session =
      sql.prepare(`INSERT INTO plan_sessions (user_id, seed_key, date, position, original_text, title, kind, km,
      is_long, reps, rep_km, strides, strength, is_light, completed_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const w of seed.weeks) {
      week.run(w.number, w.startDate, w.focus, w.km);
      for (const s of w.sessions) {
        session.run(
          s.key,
          s.date,
          s.position,
          s.originalText,
          s.title,
          s.kind,
          s.km,
          Number(s.isLong),
          s.reps,
          s.repKm,
          s.strides,
          s.strength,
          Number(s.isLight),
          s.date <= "2026-12-29" ? 1234 : null,
        );
      }
    }
    if (phase === 2) {
      sql.exec(`INSERT INTO days VALUES (1, '2026-12-28', 'office', '["breakfast"]', 1170, 0, 9);
        INSERT INTO meal_times VALUES (1, 600, 780, 1080, 1080, 1290, 9);
        INSERT INTO food_sources VALUES (4, 1, 1, 'pg', '["lunch"]', NULL, 3);
        INSERT INTO usual_meals VALUES (5, 1, 'x', 0, 'Dal', 'lunch', 'pg', '[1]', '[{"foodId":1,"quantity":2}]');
        INSERT INTO suggestion_texts VALUES (1, 'k', '2026-12-28', 'Hi', 9);
        UPDATE meals SET slot = 'dinner';`);
    }
    const tables = sql
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_\\_%' ESCAPE '\\'",
      )
      .pluck()
      .all() as string[];
    const before = new Map(
      tables.map((name) => {
        const rows = sql.prepare(`SELECT * FROM ${name}`).all() as Record<string, unknown>[];
        return [name, rows];
      }),
    );

    migrate(old, { migrationsFolder: "drizzle" });

    for (const [name, rows] of before) {
      const columns = Object.keys(rows[0] ?? {}).join(", ") || "*";
      expect(sql.prepare(`SELECT ${columns} FROM ${name}`).all(), name).toEqual(rows);
    }
    expect(sql.pragma("foreign_key_check")).toEqual([]);

    // The same start-up steps as the app, then compare with a plan that was always new.
    ensureUser(old, "me");
    seedPlan(old, 1);
    const strip = (list: ReturnType<typeof getPlan>["sessions"]) =>
      list.map((session) => ({ ...session, id: 0, completedAt: null }));
    expect(strip(getPlan(old, 1).sessions)).toEqual(strip(getPlan(db, me).sessions));
    expect(getPlan(old, 1).weeks).toHaveLength(35);
    const [first] = getSessionsOn(old, 1, ["2026-12-28"]);
    expect(first).toMatchObject({ completedAt: 1234, planDate: "2026-12-28", original: { km: 4 } });
    old.$client.close();
  });
});

it("adding imports keeps every phase 3 log, as typed by me", () => {
  const folder = migrationsUpTo(4);
  const old = openDatabase(":memory:");
  migrate(old, { migrationsFolder: folder });
  rmSync(folder, { recursive: true });
  ensureUser(old, "me");
  seedPlan(old, 1);
  const sql = old.$client;
  sql.exec(`INSERT INTO run_logs VALUES (1, 1, 4.2, 2280, 5, 9), (3, 1, NULL, NULL, 3, 9);
    INSERT INTO leg_entries VALUES (1, 1, '2026-12-28', 1, 4, 1, 9);
    INSERT INTO weight_entries VALUES (1, '2026-12-28', 74.6, 9);`);
  const names = ["run_logs", "leg_entries", "weight_entries", "plan_sessions", "plan_weeks"];
  const rows = () => names.map((name) => sql.prepare(`SELECT * FROM ${name}`).all() as object[]);
  const before = rows();
  migrate(old, { migrationsFolder: "drizzle" });
  const [logs, ...others] = rows();
  expect(logs).toEqual(before[0].map((row) => ({ ...row, km_source: "me", seconds_source: "me" })));
  expect(others).toEqual(before.slice(1));
  old.$client.close();
});

it("every new table belongs to a user", () => {
  const tables = db.$client
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_\\_%' ESCAPE '\\'",
    )
    .pluck()
    .all() as string[];
  for (const name of tables) {
    const columns = db.$client.pragma(`table_info(${name})`) as { name: string }[];
    expect(
      columns.map((c) => c.name),
      name,
    ).toContain("user_id");
  }
  expect(db.select().from(users).where(eq(users.userId, me)).all()).toHaveLength(1);
});
