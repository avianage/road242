import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, isoWeekday } from "../src/lib/dates.ts";
import {
  estimatedMinutes,
  isRun,
  nextMilestone,
  strengthSets,
  sumRunKm,
} from "../src/lib/plan/describe.ts";
import { parseDay, parsePlan, parseSession } from "../src/lib/plan/parse.ts";
import { MARATHON, PLAN_START, planSeed } from "../src/lib/plan/seed.ts";

const spec = readFileSync(new URL("../docs/SPEC.md", import.meta.url), "utf8");
const sessions = planSeed.weeks.flatMap((week) => week.sessions);
const on = (date: string) => sessions.filter((s) => s.date === date);

describe("the seeded plan", () => {
  it("is what docs/SPEC.md says today", () => {
    expect(planSeed).toEqual(parsePlan(spec));
  });

  it("has 35 weeks in a row, each starting on a Monday", () => {
    expect(planSeed.weeks).toHaveLength(35);
    planSeed.weeks.forEach((week, index) => {
      expect(isoWeekday(week.startDate)).toBe(1);
      expect(week.startDate).toBe(addDays(PLAN_START, index * 7));
    });
  });

  it("covers 245 days without a gap", () => {
    const dates = [...new Set(sessions.map((s) => s.date))];
    expect(dates).toEqual(Array.from({ length: 245 }, (_, i) => addDays(PLAN_START, i)));
  });

  it("has 126 running days and 1104.1 km", () => {
    expect(new Set(sessions.filter(isRun).map((s) => s.date)).size).toBe(126);
    expect(sumRunKm(sessions)).toBe(1104.1);
  });

  it.each(planSeed.weeks)("week of $startDate adds up to $km km", (week) => {
    expect(sumRunKm(week.sessions)).toBe(week.km);
  });

  it("does not count walks as running", () => {
    const walks = sessions.filter((s) => s.kind === "walk");
    expect(walks.map((s) => s.km)).toEqual([4, 5, 6]);
    expect(sumRunKm(walks)).toBe(0);
  });

  it("keeps the wording of every cell", () => {
    const cells = spec
      .split(/\r?\n/)
      .filter((line) => /^\| \d{4}-/.test(line))
      .flatMap((line) =>
        line
          .split("|")
          .slice(3, 10)
          .map((cell) => cell.trim()),
      );
    const kept = [...new Set(sessions.map((s) => s.date))].map((date) => {
      const day = on(date);
      expect(day.map((s) => s.title).join(", then ")).toBe(day[0].originalText);
      return day[0].originalText;
    });
    expect(kept).toEqual(cells);
  });

  it("gives every session its own key", () => {
    expect(new Set(sessions.map((s) => s.key)).size).toBe(sessions.length);
  });

  it("puts every milestone on a running day and ends with the marathon", () => {
    expect(planSeed.milestones).toHaveLength(7);
    for (const milestone of planSeed.milestones) expect(on(milestone.date).some(isRun)).toBe(true);
    expect(MARATHON).toEqual({ date: "2027-08-29", label: "Full marathon" });
    expect(on(MARATHON.date)[0].km).toBe(42.2);
  });
});

describe("reading sessions", () => {
  it("splits two sessions on one day", () => {
    const day = parseDay("Easy 5 km, then Strength B", "2027-01-21");
    expect(day.map((s) => [s.key, s.kind, s.km, s.strength])).toEqual([
      ["2027-01-21#1", "easy", 5, null],
      ["2027-01-21#2", "strength", null, "B"],
    ]);
  });

  it("reads the structured fields", () => {
    expect(parseSession("Intervals 6×400 m (5 km total)")).toMatchObject({
      kind: "intervals",
      reps: 6,
      repKm: 0.4,
      km: 5,
    });
    expect(parseSession("Tempo 2×1.5 km (5.5 km total)")).toMatchObject({
      kind: "tempo",
      reps: 2,
      repKm: 1.5,
      km: 5.5,
    });
    expect(parseSession("Easy 6 km + 4 strides")).toMatchObject({
      kind: "easy",
      km: 6,
      strides: 4,
    });
    expect(parseSession("Strength A (light)")).toMatchObject({ strength: "A", isLight: true });
    expect(parseSession("Timed 5K (7.5 km with warm-up and cool-down)")).toMatchObject({
      kind: "timed",
      km: 7.5,
      isLong: false,
    });
  });

  it("refuses wording it doesn't know", () => {
    expect(() => parseSession("Easy five km")).toThrow("not understood");
  });
});

describe("describing a day", () => {
  it("28 December 2026 is an easy 4 km", () => {
    expect(on("2026-12-28").map((s) => s.title)).toEqual(["Easy 4 km"]);
  });

  it("has nothing before the plan or after the marathon", () => {
    expect(on("2026-12-27")).toEqual([]);
    expect(on("2027-08-30")).toEqual([]);
  });

  it("finds the next milestone, counting today", () => {
    const next = (date: string) => nextMilestone(planSeed.milestones, date)?.label;
    expect(next("2026-12-27")).toBe("Timed 5K");
    expect(next("2027-01-30")).toBe("Timed 5K");
    expect(next("2027-01-31")).toBe("Timed 10K");
    expect(next("2027-08-29")).toBe("Full marathon");
    expect(next("2027-08-30")).toBeUndefined();
  });

  it("does 2 sets for two weeks, then 3", () => {
    const normal = { isLight: false };
    expect(strengthSets(PLAN_START, "2027-01-07", normal)).toBe(2);
    expect(strengthSets(PLAN_START, "2027-01-12", normal)).toBe(3);
    expect(strengthSets(PLAN_START, "2027-03-16", { isLight: true })).toBe(2);
  });

  it("estimates time from the pace range", () => {
    expect(estimatedMinutes(on("2026-12-28")[0])).toBe(35);
    expect(estimatedMinutes(on("2027-03-05")[0])).toBe(230);
    expect(estimatedMinutes(on("2026-12-29")[0])).toBeNull();
  });
});
