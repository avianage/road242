import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/dates.ts";
import { planSeed } from "../src/lib/plan/seed.ts";
import {
  amountLeft,
  dayTargets,
  DEFAULT_SETTINGS,
  restingKcal,
  sessionKcal,
  shareEaten,
  type Body,
  type TargetSettings,
} from "../src/lib/targets/calculate.ts";

const body: Body = { sex: "male", birthDate: "1990-06-15", heightCm: 180, weightKg: 80 };
const sessions = planSeed.weeks.flatMap((week) => week.sessions);
const on = (date: string) => sessions.filter((s) => s.date === date);
const targets = (date: string, settings: Partial<TargetSettings> = {}, who = body) =>
  dayTargets({
    date,
    body: who,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    today: on(date),
    tomorrow: on(addDays(date, 1)),
  });

describe("worked examples from docs/DECISIONS.md", () => {
  it("Mifflin-St Jeor: 800 + 1125 - 180 + 5", () => {
    expect(restingKcal(body, "2026-12-28")).toBe(1750);
    expect(restingKcal(body, "2027-06-15")).toBe(1745);
    expect(restingKcal({ ...body, sex: "female" }, "2026-12-28")).toBe(1584);
  });

  it("training energy, on top of rest", () => {
    const base = { km: null, isLong: false, isLight: false };
    expect(sessionKcal({ ...base, kind: "easy", km: 4 }, 75)).toBe(300);
    expect(sessionKcal({ ...base, kind: "walk", km: 4 }, 75)).toBe(150);
    expect(sessionKcal({ ...base, kind: "strength" }, 75)).toBe(125);
    expect(sessionKcal({ ...base, kind: "strength", isLight: true }, 75)).toBe(93.75);
    expect(sessionKcal({ ...base, kind: "rest" }, 75)).toBe(0);
  });

  it("rest day, Sunday 3 January 2027", () => {
    expect(targets("2027-01-03")).toEqual({
      carbDay: "normal",
      kcal: 2626,
      trainingKcal: 0,
      protein: { min: 105, max: 120, planned: 113 },
      carbsG: 359,
      fatG: 82,
    });
  });

  it("easy 4 km, Monday 28 December 2026", () => {
    expect(targets("2026-12-28")).toMatchObject({
      carbDay: "normal",
      trainingKcal: 320,
      kcal: 2944,
      carbsG: 416,
      fatG: 92,
    });
  });
});

describe("daily targets", () => {
  const dates = sessions.map((s) => s.date);

  it("add up to the calorie target on every day of the plan", () => {
    for (const date of dates) {
      const t = targets(date);
      expect(t.protein.planned * 4 + t.carbsG * 4 + t.fatG * 9).toBe(t.kcal);
    }
  });

  it("stay at maintenance on every day of the plan", () => {
    for (const date of dates) {
      const training = on(date).reduce((sum, s) => sum + sessionKcal(s, body.weightKg), 0);
      const maintenance = restingKcal(body, date) * 1.5 + training;
      expect(Math.abs(targets(date).kcal - maintenance)).toBeLessThanOrEqual(2);
    }
  });

  it("give more carbs on a long-run day and the day before", () => {
    // Friday is a rest day before Saturday's long run; Sunday is a rest day after it.
    const friday = targets("2027-01-08");
    const saturday = targets("2027-01-09");
    const sunday = targets("2027-01-10");
    expect([friday.carbDay, saturday.carbDay, sunday.carbDay]).toEqual([
      "before-long-run",
      "long-run",
      "normal",
    ]);
    expect(Math.abs(friday.kcal - sunday.kcal)).toBeLessThanOrEqual(2);
    expect(friday.carbsG).toBeGreaterThan(sunday.carbsG);
    expect(saturday.carbsG).toBeGreaterThan(friday.carbsG);
  });

  it("keep carbs within 12 g per kg, even for the marathon", () => {
    const race = targets("2027-08-29");
    expect(race.trainingKcal).toBe(3376);
    expect(race.carbsG).toBeLessThanOrEqual(962); // 960 g, give or take whole grams
    expect(race.carbsG).toBeGreaterThan(950);
  });

  it("work before the plan and after the marathon", () => {
    expect(targets("2026-12-26").trainingKcal).toBe(0);
    expect(targets("2027-08-30").trainingKcal).toBe(0);
  });

  it("follow a fixed rest-day figure, with training still on top", () => {
    const t = targets("2026-12-28", { restDayKcal: 2700 });
    expect(Math.abs(t.kcal - 3020)).toBeLessThanOrEqual(2);
  });

  it("never go more than 10% under maintenance, whatever is stored", () => {
    const t = targets("2027-01-03", { restDayKcal: 1200 });
    expect(t.kcal).toBeGreaterThanOrEqual(2625 * 0.9 - 2);
  });

  it("follow fixed carbs but keep fat at a fifth of calories", () => {
    expect(targets("2027-01-03", { carbsG: 300 }).carbsG).toBeCloseTo(300, -1);
    const extreme = targets("2027-01-03", { carbsG: 1200 });
    expect((extreme.fatG * 9) / extreme.kcal).toBeGreaterThan(0.19);
  });

  it("use separate fixed carbs for long days", () => {
    const settings = { carbsG: 300, carbsLongG: 400 };
    expect(targets("2027-01-08", settings).carbsG).toBeCloseTo(400, -1);
    expect(targets("2027-01-10", settings).carbsG).toBeCloseTo(300, -1);
  });
});

describe("what is left", () => {
  it("never goes below zero", () => {
    expect(amountLeft(105, 0)).toBe(105);
    expect(amountLeft(105, 40)).toBe(65);
    expect(amountLeft(105, 130)).toBe(0);
    expect(shareEaten(100, 25)).toBe(0.25);
    expect(shareEaten(100, 130)).toBe(1);
    expect(shareEaten(0, 10)).toBe(0);
  });
});
