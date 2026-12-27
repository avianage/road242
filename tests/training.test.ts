import { describe, expect, it } from "vitest";
import { addDays, isoWeekday, type DateKey } from "../src/lib/dates.ts";
import { isRun } from "../src/lib/plan/describe.ts";
import { planSeed } from "../src/lib/plan/seed.ts";
import { parseRaceDate, parseRun, parseWeight } from "../src/lib/training/forms.ts";
import { legState, painAdvice, physioText } from "../src/lib/training/pain.ts";
import { currentMilestones, isMissed, repeatOffer } from "../src/lib/training/repeat.ts";
import { reviewWeek, weeklyReview, weekKm, type ReviewInput } from "../src/lib/training/review.ts";
import {
  editSession,
  formatDuration,
  hardNeighbours,
  isHard,
  isTooShortToMove,
  mondayOf,
  paceOf,
} from "../src/lib/training/sessions.ts";
import { ticksAround, ticksTo } from "../src/lib/training/ticks.ts";
import type { SeedSession } from "../src/lib/plan/types.ts";
import type {
  LegEntry,
  OriginalSession,
  TrainingSession,
  TrainingWeek,
} from "../src/lib/training/types.ts";

const SKIPPED = Date.parse("2027-01-18T20:00:00+05:30");
const seeded = planSeed.weeks.flatMap((week) => week.sessions);
type Marks = { done?: (s: TrainingSession) => boolean };

function plan({ done = () => false }: Marks = {}) {
  const sessions = seeded.map((seed, i) => {
    const fields: Partial<SeedSession> & OriginalSession = { ...seed };
    delete fields.key;
    delete fields.originalText;
    const session: TrainingSession = {
      ...fields,
      id: i + 1,
      completedAt: null,
      skippedAt: null,
      painKeptOn: null,
      original: fields,
      isRepeat: false,
    };
    return done(session) ? { ...session, completedAt: 1 } : session;
  });
  const weeks: TrainingWeek[] = planSeed.weeks.map(({ number, startDate, focus, km }, i) => ({
    number,
    startDate,
    focus,
    km,
    id: i + 1,
    isRepeat: false,
    isMissAccepted: false,
  }));
  return { sessions, weeks };
}
const on = (sessions: TrainingSession[], date: DateKey) => sessions.find((s) => s.date === date)!;
const leg = (date: DateKey, pain: number, isSharp = false): LegEntry => ({ date, pain, isSharp });

describe("hard sessions", () => {
  it("are intervals, tempo, marathon pace, timed and long runs", () => {
    const kinds = new Set(seeded.filter(isHard).map((s) => s.kind));
    expect([...kinds].sort()).toEqual([
      "easy",
      "event",
      "intervals",
      "long",
      "marathon_pace",
      "tempo",
      "timed",
    ]);
    // The only "easy" one is the 10 km run in the taper, which counts as a long run.
    expect(seeded.filter((s) => isHard(s) && s.kind === "easy").map((s) => s.km)).toEqual([10]);
    expect(seeded.filter((s) => s.kind === "strength").some(isHard)).toBe(false);
  });

  it("warn when a move puts two together, and only then", () => {
    const { sessions } = plan();
    const intervals = on(sessions, "2027-01-20");
    expect(hardNeighbours(sessions, intervals, "2027-01-22").map((s) => s.date)).toEqual([
      "2027-01-23",
    ]);
    expect(hardNeighbours(sessions, intervals, "2027-01-23")).toHaveLength(1);
    expect(hardNeighbours(sessions, intervals, "2027-01-21")).toEqual([]);
    expect(hardNeighbours(sessions, on(sessions, "2027-01-18"), "2027-01-22")).toEqual([]);
    const skipped = sessions.map((s) =>
      s.date === "2027-01-23" ? { ...s, skippedAt: SKIPPED } : s,
    );
    expect(hardNeighbours(skipped, intervals, "2027-01-22")).toEqual([]);
  });
});

describe("editing", () => {
  const { sessions } = plan();
  const edit = (date: DateKey, km: number | null, isEasy = false) =>
    editSession(on(sessions, date), { km, isEasy, isLight: false });

  it("never shortens a run below 5 km from 4 January 2027", () => {
    expect(edit("2027-01-04", 4.9)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/skip a run/),
    });
    expect(edit("2027-01-09", 5)).toMatchObject({
      ok: true,
      fields: { km: 5, title: "Long easy 5 km" },
    });
    expect(edit("2027-01-20", 4, true).ok).toBe(false);
    expect(edit("2027-01-02", 3)).toMatchObject({ ok: true, fields: { km: 3 } });
  });

  it("holds for every run in the plan", () => {
    for (const s of sessions.filter((one) => isRun(one) && one.date >= "2027-01-04")) {
      for (const isEasy of [false, true]) {
        expect(editSession(s, { km: 4.5, isEasy, isLight: false }).ok, s.title).toBe(false);
      }
    }
  });

  it("can't be got around by moving a shortened run", () => {
    const run = { ...on(sessions, "2027-01-04"), km: 3 };
    expect(isTooShortToMove(run, "2027-01-05")).toBe(true);
    expect(isTooShortToMove(run, "2027-01-03")).toBe(false);
    // A 4 km run that the plan itself has may move there as it is.
    expect(isTooShortToMove(on(sessions, "2027-01-02"), "2027-01-05")).toBe(false);
  });

  it("keeps the words right", () => {
    expect(edit("2027-02-03", 6)).toMatchObject({
      fields: { title: "Tempo 2×1.5 km (6 km total)" },
    });
    expect(edit("2027-02-03", 5.5, true)).toMatchObject({
      fields: { title: "Easy 5.5 km", kind: "easy", reps: null },
    });
    expect(edit("2027-02-20", 9)).toMatchObject({
      fields: { title: "Timed 10K (warm up by walking) (9 km)" },
    });
    expect(edit("2027-02-07", 3)).toMatchObject({ fields: { title: "Easy walk 3 km" } });
    expect(edit("2027-01-04", null).ok).toBe(false);
  });

  it("works out pace", () => {
    expect(paceOf(5, 39 * 60)).toBe(468);
    expect(paceOf(null, 100)).toBeNull();
    expect(paceOf(5, null)).toBeNull();
    expect([formatDuration(2405), formatDuration(3725)]).toEqual(["40:05", "1:02:05"]);
  });
});

describe("leg pain", () => {
  const { sessions } = plan();
  const advice = (entries: LegEntry[], today: DateKey, list = sessions) =>
    painAdvice(entries, list, today);

  it("of 3 or more asks me to skip the next hard session", () => {
    expect(advice([leg("2027-01-18", 2)], "2027-01-18")).toBeNull();
    const found = advice([leg("2027-01-18", 3)], "2027-01-18")!;
    expect(found.hard).toMatchObject({ status: "ask", session: { date: "2027-01-20" } });
    expect(found.physio).toBeNull();
    // It stays until I decide, even after a better day.
    expect(advice([leg("2027-01-18", 3), leg("2027-01-19", 1)], "2027-01-19")?.hard?.status).toBe(
      "ask",
    );
  });

  it("doesn't change the plan by itself", () => {
    const before = structuredClone(sessions);
    advice([leg("2027-01-18", 9, true)], "2027-01-18");
    expect(sessions).toEqual(before);
  });

  it("asks once: a skipped session isn't followed by another", () => {
    const skipped = sessions.map((s) =>
      s.date === "2027-01-20" ? { ...s, skippedAt: SKIPPED } : s,
    );
    const entries = [leg("2027-01-18", 4), leg("2027-01-19", 4)];
    expect(advice(entries, "2027-01-19", skipped)?.hard).toMatchObject({
      status: "skipped",
      session: { date: "2027-01-20" },
    });
    expect(advice(entries, "2027-01-21", skipped)).toBeNull();
    // New pain after that is about the next one.
    const again = [...entries, leg("2027-01-21", 4)];
    expect(advice(again, "2027-01-21", skipped)?.hard).toMatchObject({
      status: "ask",
      session: { date: "2027-01-23" },
    });
  });

  it("looks past a session I had already skipped before the pain", () => {
    const early = sessions.map((s) =>
      s.date === "2027-01-20" ? { ...s, skippedAt: SKIPPED - 3 * 86_400_000 } : s,
    );
    expect(advice([leg("2027-01-18", 4)], "2027-01-18", early)?.hard).toMatchObject({
      status: "ask",
      session: { date: "2027-01-23" },
    });
  });

  it("respects my choice to keep it, until there is new pain", () => {
    const kept = sessions.map((s) =>
      s.date === "2027-01-20" ? { ...s, painKeptOn: "2027-01-18" } : s,
    );
    expect(advice([leg("2027-01-18", 4)], "2027-01-19", kept)?.hard?.status).toBe("kept");
    const more = [leg("2027-01-18", 4), leg("2027-01-19", 5)];
    expect(advice(more, "2027-01-19", kept)?.hard?.status).toBe("ask");
  });

  it("three days in a row means a physio, also across a week boundary", () => {
    const days = ["2027-01-16", "2027-01-17", "2027-01-18"]; // Saturday to Monday
    expect(days.map(isoWeekday)).toEqual([6, 7, 1]);
    expect(
      legState(
        days.slice(0, 2).map((d) => leg(d, 3)),
        days[1],
      ).physio,
    ).toBeNull();
    const state = legState(
      days.map((d) => leg(d, 3)),
      days[2],
    );
    expect(state.physio).toBe("lasting");
    expect(physioText(state)).toContain("3 days in a row");
  });

  it("treats unlogged days as unknown: not pain-free, and not painful", () => {
    const two = [leg("2027-01-11", 4), leg("2027-01-13", 4)];
    expect(legState(two, "2027-01-13")).toEqual({
      painfulDays: ["2027-01-11", "2027-01-13"],
      unknownDays: 1,
      physio: null,
    });
    const three = [...two, leg("2027-01-14", 4)];
    expect(legState(three, "2027-01-14").physio).toBe("lasting");
    expect(physioText(legState(three, "2027-01-14"))).toContain("no pain-free day logged");
    // A logged better day does end it.
    const better = [...two, leg("2027-01-12", 1), leg("2027-01-14", 4)];
    expect(legState(better, "2027-01-14").physio).toBeNull();
    // Weeks apart isn't one spell.
    const apart = [leg("2027-01-04", 4), leg("2027-01-13", 4), leg("2027-01-14", 4)];
    expect(legState(apart, "2027-01-14").physio).toBeNull();
  });

  it("sharp or swollen means a physio at any level, until I log a better day", () => {
    expect(legState([leg("2027-01-11", 0, true)], "2027-01-12").physio).toBe("sharp");
    expect(legState([leg("2027-01-11", 2, true)], "2027-02-12").physio).toBe("sharp");
    expect(legState([leg("2027-01-11", 2, true), leg("2027-01-12", 4)], "2027-01-12").physio).toBe(
      "sharp",
    );
    expect(
      legState([leg("2027-01-11", 2, true), leg("2027-01-12", 0)], "2027-01-12").physio,
    ).toBeNull();
  });

  it("uses the worst entry of a day", () => {
    const entries = [leg("2027-01-18", 5), leg("2027-01-18", 0)];
    expect(advice(entries, "2027-01-18")?.since.pain).toBe(5);
  });
});

describe("a missed week", () => {
  const offerOn = (
    today: DateKey,
    done: (s: TrainingSession) => boolean,
    raceDate: DateKey | null = null,
  ) => {
    const { weeks, sessions } = plan({ done });
    return {
      weeks,
      sessions,
      offer: repeatOffer({ weeks, sessions, milestones: planSeed.milestones, today, raceDate }),
    };
  };
  const until = (date: DateKey) => (s: TrainingSession) => s.date < date && s.kind !== "rest";

  it("means none of its runs, even if I did the strength", () => {
    const { sessions } = plan({ done: (s) => s.kind === "strength" });
    expect(isMissed(sessions, "2027-01-11")).toBe(true);
    expect(isMissed(plan({ done: (s) => s.date === "2027-01-11" }).sessions, "2027-01-11")).toBe(
      false,
    );
  });

  it("is only offered once the week is over, and not after I start the next one", () => {
    expect(offerOn("2027-01-24", until("2027-01-18")).offer).toBeNull();
    expect(offerOn("2027-01-25", until("2027-01-18")).offer).not.toBeNull();
    const started = (s: TrainingSession) => until("2027-01-18")(s) || s.date === "2027-01-25";
    expect(offerOn("2027-01-26", started).offer).toBeNull();
  });

  it("after the 23K repeats the last finished week and moves everything by seven days", () => {
    // Finished up to 29 March, missed the week of 5 April.
    const { offer, sessions, weeks } = offerOn("2027-04-13", until("2027-04-05"));
    expect(offer).toMatchObject({
      missed: { startDate: "2027-04-05" },
      source: { startDate: "2027-03-29" },
      startDate: "2027-04-12",
      clashes: [],
    });
    const [move] = offer!.options;
    expect(offer!.options).toHaveLength(1);
    expect(move.leftOut).toEqual([]);
    expect(move.milestones).toEqual([
      { label: "Half marathon distance", from: "2027-05-22", to: "2027-05-29" },
      { label: "23K, mostly running", from: "2027-05-29", to: "2027-06-05" },
      { label: "Longest training run, 30K", from: "2027-07-24", to: "2027-07-31" },
      { label: "Full marathon", from: "2027-08-29", to: "2027-09-05" },
    ]);
    const later = sessions.filter((s) => s.date >= "2027-04-12");
    expect(move.changes.sessionDates.size).toBe(later.length);
    for (const s of later) expect(move.changes.sessionDates.get(s.id)).toBe(addDays(s.date, 7));
    expect(move.changes.weekDates.size).toBe(
      weeks.filter((w) => w.startDate >= "2027-04-12").length,
    );
    // The repeat is the source week, day for day.
    expect(move.changes.newSessions.map((s) => [s.date, s.title])).toEqual(
      sessions
        .filter((s) => mondayOf(s.date) === "2027-03-29")
        .map((s) => [addDays(s.date, 14), s.title]),
    );
  });

  it("just before the 23K shows the clash and keeps the run on 5 March", () => {
    // Missed 22 to 28 February, so the repeat would land in the 23K week itself.
    const { offer, sessions } = offerOn("2027-03-01", until("2027-02-22"));
    expect(offer!.source.startDate).toBe("2027-02-15");
    expect(offer!.clashes.map((c) => c.date)).toEqual(["2027-03-05"]);
    expect(offer!.options.map((o) => o.id)).toEqual(["move"]);
    const [move] = offer!.options;
    const long23K = on(sessions, "2027-03-05");
    expect(move.changes.sessionDates.has(long23K.id)).toBe(false);
    expect(move.milestones[0]).toEqual({
      label: "Long 23K, run-walk",
      from: "2027-03-05",
      to: "2027-03-05",
    });
    // Nothing tiring from two days before to two days after it, and no other hard session.
    const near = move.changes.newSessions.filter(
      (s) => s.date >= "2027-03-03" && s.date <= "2027-03-07",
    );
    expect(near.every((s) => s.kind === "rest" || s.kind === "walk")).toBe(true);
    // The week after it stays free of running, as the plan had it.
    const { droppedSessions, sessionDates } = move.changes;
    const after = sessions.filter((s) => {
      const date = sessionDates.get(s.id);
      return date && date > "2027-03-05" && date <= "2027-03-12" && !droppedSessions.includes(s.id);
    });
    expect(after.some(isRun)).toBe(false);
    expect(move.leftOut.map((s) => s.title)).toContain("Timed 10K (warm up by walking)");
    expect(move.milestones.at(-1)).toMatchObject({ to: "2027-09-05" });
  });

  it("a few weeks before the 23K also offers to keep all dates", () => {
    const { offer, sessions } = offerOn("2027-02-15", until("2027-02-08"));
    expect(offer!.options.map((o) => o.id)).toEqual(["move", "hold"]);
    const hold = offer!.options[1];
    expect(hold.changes.sessionDates.size).toBe(0);
    expect(hold.milestones).toContainEqual({ label: "Timed 10K", from: "2027-02-20", to: null });
    expect(hold.milestones.filter((m) => m.to !== null).every((m) => m.to === m.from)).toBe(true);
    const dropped = sessions.filter((s) => hold.changes.droppedSessions.includes(s.id));
    expect(new Set(dropped.map((s) => mondayOf(s.date)))).toEqual(new Set(["2027-02-15"]));
    // Moving everything puts the 8 km practice next to the 23K, so that one is dropped.
    expect(offer!.options[0].leftOut).toContainEqual({
      title: "Easy 8 km, run-walk practice",
      date: "2027-03-06",
    });
  });

  it("treats a booked race as fixed too", () => {
    const { offer, sessions } = offerOn("2027-07-12", until("2027-07-05"), "2027-08-29");
    const marathon = on(sessions, "2027-08-29");
    expect(offer!.clashes).toEqual([{ title: marathon.title, date: "2027-08-29" }]);
    const [move, hold] = offer!.options;
    expect(move.changes.sessionDates.has(marathon.id)).toBe(false);
    expect(move.milestones.at(-1)).toMatchObject({ to: "2027-08-29" });
    const after = [...move.changes.sessionDates].filter(([, date]) => date > "2027-08-29");
    expect(after.every(([id]) => move.changes.droppedSessions.includes(id))).toBe(true);
    expect(hold.milestones.at(-1)).toMatchObject({ to: "2027-08-29" });
    expect(offerOn("2027-07-12", until("2027-07-05")).offer!.clashes).toEqual([]);
  });

  it("never repeats the 23K, and never repeats a run under 5 km after 4 January", () => {
    const afterLong23K = offerOn("2027-03-15", until("2027-03-08")).offer!;
    expect(afterLong23K.source.startDate).toBe("2027-02-22");
    expect(afterLong23K.options[0].changes.newSessions.some((s) => s.kind === "event")).toBe(false);

    const january = offerOn("2027-01-11", until("2027-01-04")).offer!;
    expect(january.source.startDate).toBe("2026-12-28");
    expect(january.isLengthened).toBe(true);
    const runs = january.options[0].changes.newSessions.filter(isRun);
    expect(runs.map((s) => [s.km, s.title])).toEqual(Array(3).fill([5, "Easy 5 km"]));
  });

  it("starts again with the first week when nothing was ever finished", () => {
    const { offer } = offerOn("2027-01-04", () => false);
    expect(offer!.source.startDate).toBe("2026-12-28");
  });

  it("stops asking after I carry on, or after a repeat", () => {
    const { weeks, sessions } = plan({ done: until("2027-04-05") });
    const ask = (change: Partial<TrainingWeek>, start: DateKey) =>
      repeatOffer({
        weeks: weeks.map((w) => (w.startDate === start ? { ...w, ...change } : w)),
        sessions,
        milestones: planSeed.milestones,
        today: "2027-04-12",
        raceDate: null,
      });
    expect(ask({ isMissAccepted: true }, "2027-04-05")).toBeNull();
    expect(ask({ isRepeat: true }, "2027-04-12")).toBeNull();
  });

  it("never squeezes weeks together, whichever week I miss", () => {
    for (const week of planSeed.weeks.slice(0, -1)) {
      const { offer, sessions } = offerOn(addDays(week.startDate, 7), until(week.startDate));
      for (const option of offer?.options ?? []) {
        for (const [id, date] of option.changes.sessionDates) {
          const before = sessions.find((s) => s.id === id)!.date;
          expect(date).toBe(addDays(before, 7));
        }
        for (const s of option.changes.newSessions.filter(isRun)) {
          if (s.date >= "2027-01-04") expect(s.km).toBeGreaterThanOrEqual(5);
        }
      }
    }
  });

  it("doesn't take a repeated run for a milestone", () => {
    const { sessions } = plan();
    const without = sessions.filter((s) => s.date !== "2027-02-20");
    const repeat = { ...on(sessions, "2027-02-13"), date: "2027-02-20", isRepeat: true };
    const list = [...without, { ...repeat, original: { ...repeat.original, date: "2027-02-20" } }];
    expect(currentMilestones(planSeed.milestones, list)[1]).toEqual({
      label: "Timed 10K",
      date: null,
    });
  });

  it("moves milestones with their sessions", () => {
    const { sessions } = plan();
    expect(currentMilestones(planSeed.milestones, sessions)).toEqual(planSeed.milestones);
  });
});

describe("the weekly review", () => {
  const base = (change: Partial<ReviewInput> & Marks = {}): ReviewInput => {
    const { done, ...rest } = change;
    return {
      start: "2027-01-18",
      today: "2027-01-25",
      protein: new Map(),
      proteinMinG: 105,
      sessions: plan({ done }).sessions,
      logs: [],
      legs: [],
      weights: [],
      ...rest,
    };
  };
  const everyDay = (start: DateKey, grams: number[]) =>
    new Map(grams.map((g, i) => [addDays(start, i), g]));

  it("averages only logged days and says how many", () => {
    const protein = new Map([
      ["2027-01-18", 100],
      ["2027-01-20", 120],
      ["2027-01-23", 104.6],
    ]);
    const { protein: found, countedDays } = weeklyReview(base({ protein }));
    expect(found.averageG).toBeCloseTo(108.2);
    expect(found).toMatchObject({ loggedDays: 3, onTarget: 2 });
    expect(found.days).toEqual([100, null, 120, null, null, 104.6, null]);
    expect(countedDays).toBe(7);
  });

  it("leaves out today, which isn't over", () => {
    const protein = everyDay("2027-01-18", [110, 110, 20]);
    const found = weeklyReview(base({ protein, today: "2027-01-20" }));
    expect(found.protein).toMatchObject({ averageG: 110, loggedDays: 2 });
    expect(found.isOver).toBe(false);
  });

  it("adds up km, runs and strength", () => {
    const { sessions } = plan();
    const run = on(sessions, "2027-01-18");
    const input = base({
      done: (s) => ["2027-01-18", "2027-01-19", "2027-01-20"].includes(s.date),
      logs: [{ sessionId: run.id, km: 5.4, seconds: null, effort: null }],
    });
    const found = weeklyReview(input);
    expect(found.km).toEqual({ planned: 22, done: 10.4 }); // 5.4 logged and 5 as planned
    expect(found.runs).toEqual({ planned: 4, done: 2 });
    expect(found.strength).toEqual({ planned: 2, done: 1 });
    for (const week of planSeed.weeks) {
      expect(weekKm(sessions, [], week.startDate).planned).toBeCloseTo(week.km);
    }
  });

  it("copes with the first week and almost no data", () => {
    const found = weeklyReview(base({ start: "2026-12-28", today: "2026-12-29" }));
    expect(found.protein).toMatchObject({ averageG: null, loggedDays: 0 });
    expect(found.weight).toEqual({ averageKg: null, entries: 0, changeKg: null });
    expect(found.leg).toMatchObject({ worst: null, trend: null });
    expect(found.changes.length).toBeGreaterThan(0);
    expect(found.changes.join(" ")).not.toMatch(/NaN|null|undefined|Infinity/);
    expect(weeklyReview(base({ start: "2026-12-28", today: "2026-12-28" })).changes).toHaveLength(
      2,
    );
  });

  it("opens on the right week", () => {
    const began = "2026-12-28";
    expect(reviewWeek(null, "2026-12-28", began)).toBe("2026-12-28"); // the first day
    expect(reviewWeek(null, "2027-01-04", began)).toBe("2026-12-28"); // Monday looks back
    expect(reviewWeek(null, "2027-01-05", began)).toBe("2027-01-04");
    expect(reviewWeek("2027-01-06", "2027-01-20", began)).toBe("2027-01-04");
    expect(reviewWeek("2026-01-01", "2027-01-20", began)).toBe("2026-12-28");
    expect(reviewWeek("2030-01-01", "2027-01-20", began)).toBe("2027-01-18");
  });

  it("compares weight and leg pain with the week before", () => {
    const found = weeklyReview(
      base({
        weights: [
          { date: "2027-01-12", kg: 75 },
          { date: "2027-01-19", kg: 74.4 },
          { date: "2027-01-22", kg: 74.8 },
        ],
        legs: [leg("2027-01-13", 3), leg("2027-01-20", 1)],
      }),
    );
    expect(found.weight).toMatchObject({ entries: 2, changeKg: -0.4 });
    expect(found.leg).toMatchObject({ worst: 1, lastWorst: 3, trend: "down" });
  });

  it("puts leg pain first when it is up, and asks for no extra running", () => {
    const found = weeklyReview(
      base({
        legs: [leg("2027-01-13", 1), leg("2027-01-20", 4)],
        protein: everyDay("2027-01-18", [80, 80, 80, 80, 80]),
        done: (s) => s.date === "2027-01-18",
      }),
    );
    expect(found.changes[0]).toBe(
      "Leg pain went up this week, from 1 to 4. Skip Timed 5K (7.5 km with warm-up and cool-down) on Sat, and log your leg every day.",
    );
    expect(found.changes[1]).toMatch(/^Protein averaged 80 g/);
  });

  it("mentions a small rise first too, and a physio for pain across a week boundary", () => {
    const small = weeklyReview(base({ legs: [leg("2027-01-13", 0), leg("2027-01-20", 1)] }));
    expect(small.changes[0]).toMatch(/^Leg pain went up/);
    const across = weeklyReview(
      base({ legs: [leg("2027-01-16", 4), leg("2027-01-17", 4), leg("2027-01-18", 4)] }),
    );
    expect(across.leg.trend).toBe("same");
    expect(across.changes[0]).toMatch(/physio/);
  });

  it("answers a missed week with a repeat, never with catching up", () => {
    const found = weeklyReview(base({ done: (s) => s.date < "2027-01-18" }));
    expect(found.changes[0]).toMatch(/Don't try to catch up/);
  });

  it("reacts to fast weight loss with more food", () => {
    const weights = [
      { date: "2027-01-12", kg: 75 },
      { date: "2027-01-19", kg: 73.8 },
    ];
    const found = weeklyReview(base({ weights, done: () => true }));
    expect(found.changes[0]).toMatch(/dropped by 1.2 kg, which is fast. Add a roti/);
  });

  it("never says to eat less, run more or what the pain might be", () => {
    const bad =
      /eat less|cut (back|down)|fewer calories|deficit|run more|extra (run|km)|longer run|shin|splint|stress|fracture|tendon|injur|strain|sprain|snack|peanut|sattu/i;
    const { sessions } = plan({ done: (s) => s.id % 2 === 0 });
    for (const week of planSeed.weeks) {
      for (const pain of [null, 0, 2, 4, 9]) {
        for (const grams of [60, 100, 130]) {
          for (const kg of [70, 75, 80]) {
            const start = week.startDate;
            const found = weeklyReview({
              start,
              today: addDays(start, 7),
              sessions,
              logs: [],
              proteinMinG: 105,
              protein: everyDay(start, Array(5).fill(grams)),
              legs: pain === null ? [] : [leg(addDays(start, 2), pain)],
              weights: [
                { date: addDays(start, -3), kg: 75 },
                { date: start, kg },
              ],
            });
            expect(found.changes.length).toBeGreaterThanOrEqual(1);
            expect(found.changes.length).toBeLessThanOrEqual(2);
            for (const text of found.changes) if (bad.test(text)) throw new Error(text);
          }
        }
      }
    }
  });
});

describe("the forms", () => {
  const run = (change: Record<string, string>) =>
    parseRun({
      km: "5",
      hours: "",
      minutes: "45",
      seconds: "30",
      effort: "4",
      pain: "0",
      ...change,
    });

  it("read a run", () => {
    expect(run({})).toEqual({
      ok: true,
      data: { km: 5, seconds: 2730, effort: 4, pain: 0, isSharp: false },
    });
    expect(run({ hours: "1", minutes: "5", km: "8,2", isSharp: "on" })).toMatchObject({
      data: { km: 8.2, seconds: 3930, isSharp: true },
    });
  });

  it("always ask about my leg, and nothing else is needed", () => {
    expect(run({ pain: "" })).toMatchObject({ ok: false, errors: { pain: expect.any(String) } });
    expect(run({ km: "", minutes: "", seconds: "", effort: "" })).toMatchObject({
      ok: true,
      data: { km: null, seconds: null, effort: null },
    });
  });

  it("refuse what can't be right", () => {
    const wrong: Record<string, string>[] = [
      { km: "abc" },
      { km: "500" },
      { seconds: "75" },
      { effort: "11" },
      { pain: "11" },
      { pain: "-1" },
      { minutes: "5" },
      { km: "0.5" },
    ];
    for (const bad of wrong) {
      expect(run(bad).ok, JSON.stringify(bad)).toBe(false);
    }
    expect(parseWeight({ kg: "7.5" }).ok).toBe(false);
    expect(parseWeight({ kg: "74,86" })).toEqual({ ok: true, data: { kg: 74.9 } });
    expect(parseRaceDate("2027-03-01", "2026-12-28", "2027-03-05").ok).toBe(false);
    expect(parseRaceDate("", "2026-12-28", "2027-03-05")).toEqual({
      ok: true,
      data: { date: null },
    });
  });

  it("chart axes are round", () => {
    expect(ticksTo(117)).toEqual([0, 50, 100, 150]);
    expect(ticksTo(22)).toEqual([0, 10, 20, 30]);
    expect(ticksAround([74.8, 75.1])).toEqual([73, 75, 77]);
  });
});
