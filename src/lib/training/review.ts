// The weekly review, Monday to Sunday. Everything here is arithmetic and templates: it uses
// my health data, so none of it goes to an AI.
import { addDays, daysBetween, formatDate, isoWeekday, type DateKey } from "../dates.ts";
import { isRun } from "../plan/describe.ts";
import { legDays, legState, PAIN_LIMIT, physioText } from "./pain.ts";
import { isMissed } from "./repeat.ts";
import { isHard, mondayOf } from "./sessions.ts";
import type { LegEntry, RunLog, TrainingSession, WeightEntry } from "./types.ts";

export type ReviewInput = {
  start: DateKey;
  /** The food day it is now. It isn't over, so it stays out of the averages. */
  today: DateKey;
  /** Protein per day with at least one saved meal. Other days are missing, not zero. */
  protein: Map<DateKey, number>;
  proteinMinG: number;
  sessions: TrainingSession[];
  logs: RunLog[];
  legs: LegEntry[];
  weights: WeightEntry[];
};

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const average = (numbers: number[]) => (numbers.length ? sum(numbers) / numbers.length : null);
const tenth = (n: number) => Math.round(n * 10) / 10;

export function kmDone(session: TrainingSession, logs: RunLog[]): number {
  if (session.completedAt === null || !isRun(session)) return 0;
  return logs.find((log) => log.sessionId === session.id)?.km ?? session.km ?? 0;
}

/** Planned and done km in the week from a Monday. Skipped runs were still planned. */
export function weekKm(sessions: TrainingSession[], logs: RunLog[], start: DateKey) {
  const end = addDays(start, 7);
  const week = sessions.filter((s) => s.date >= start && s.date < end && isRun(s));
  return {
    planned: tenth(sum(week.map((s) => s.km ?? 0))),
    done: tenth(sum(week.map((s) => kmDone(s, logs)))),
  };
}

export type Review = {
  start: DateKey;
  end: DateKey;
  isOver: boolean;
  protein: {
    averageG: number | null;
    loggedDays: number;
    onTarget: number;
    days: (number | null)[];
  };
  /** Days that count so far: 7 once the week is over. */
  countedDays: number;
  km: { planned: number; done: number };
  runs: { planned: number; done: number };
  strength: { planned: number; done: number };
  /** Change is against last week's average, or null without one. */
  weight: { averageKg: number | null; entries: number; changeKg: number | null };
  leg: {
    worst: number | null;
    loggedDays: number;
    lastWorst: number | null;
    trend: "up" | "down" | "same" | null;
  };
  changes: string[];
};

export function weeklyReview(input: ReviewInput): Review {
  const { start, today, sessions, logs, weights, proteinMinG } = input;
  const end = addDays(start, 6);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const counted = dates.filter((date) => date < today);
  const inside = (date: DateKey) => date >= start && date <= end;
  const lastStart = addDays(start, -7);
  const insideLast = (date: DateKey) => date >= lastStart && date < start;

  const logged = counted.flatMap((date) => input.protein.get(date) ?? []);
  const week = sessions.filter((s) => inside(s.date));
  const runs = week.filter(isRun);
  const strength = week.filter((s) => s.kind === "strength");
  const isDone = (s: TrainingSession) => s.completedAt !== null;

  const kg = average(weights.filter((w) => inside(w.date)).map((w) => w.kg));
  const lastKg = average(weights.filter((w) => insideLast(w.date)).map((w) => w.kg));

  const legs = legDays(input.legs);
  const thisLeg = legs.filter((day) => inside(day.date));
  const lastLeg = legs.filter((day) => insideLast(day.date));
  const worst = thisLeg.length ? Math.max(...thisLeg.map((day) => day.pain)) : null;
  const lastWorst = lastLeg.length ? Math.max(...lastLeg.map((day) => day.pain)) : null;

  const review: Omit<Review, "changes"> = {
    start,
    end,
    isOver: end < today,
    protein: {
      averageG: average(logged),
      loggedDays: logged.length,
      onTarget: logged.filter((grams) => Math.round(grams) >= proteinMinG).length,
      days: dates.map((date) => input.protein.get(date) ?? null),
    },
    countedDays: counted.length,
    km: weekKm(sessions, logs, start),
    runs: { planned: runs.length, done: runs.filter(isDone).length },
    strength: { planned: strength.length, done: strength.filter(isDone).length },
    weight: {
      averageKg: kg,
      entries: weights.filter((w) => inside(w.date)).length,
      changeKg: kg !== null && lastKg !== null ? tenth(kg - lastKg) : null,
    },
    leg: {
      worst,
      loggedDays: thisLeg.length,
      lastWorst,
      trend:
        worst === null || lastWorst === null
          ? null
          : worst > lastWorst
            ? "up"
            : worst < lastWorst
              ? "down"
              : "same",
    },
  };
  return { ...review, changes: nextChanges(review, input) };
}

/** Losing more than this share of body weight in a week is too fast while training. */
const FAST_LOSS = 0.01;
const FEW_DAYS = 4;

/**
 * One or two changes for next week, most important first. Leg pain always leads, and then
 * nothing asks me to run more. Nothing here ever suggests eating less.
 */
function nextChanges(review: Omit<Review, "changes">, input: ReviewInput): string[] {
  const { leg, protein, runs, strength, weight, start, end } = review;
  const { sessions, proteinMinG } = input;
  const nextStart = addDays(start, 7);
  const nextEnd = addDays(end, 7);
  const next = sessions
    .filter((s) => s.date >= nextStart && s.date <= nextEnd && s.skippedAt === null)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const nameOf = (s: TrainingSession) => `${s.title} on ${formatDate(s.date).split(" ")[0]}`;

  const found: string[] = [];
  const state = legState(input.legs, end);
  const isUp = leg.trend === "up" || (leg.lastWorst === null && (leg.worst ?? 0) >= PAIN_LIMIT);
  const hasPain = isUp || state.physio !== null || (leg.worst ?? 0) >= PAIN_LIMIT;
  if (hasPain) {
    const physio = physioText(state);
    const hard = next.find(isHard);
    const level =
      leg.trend === "up"
        ? `Leg pain went up this week, from ${leg.lastWorst} to ${leg.worst}.`
        : leg.worst !== null
          ? `Leg pain reached ${leg.worst} this week.`
          : "";
    const action =
      physio ??
      ((leg.worst ?? 0) >= PAIN_LIMIT
        ? hard
          ? `Skip ${nameOf(hard)}, and log your leg every day.`
          : "Keep every run easy, and log your leg every day."
        : "Keep the easy runs truly easy, and log your leg every day.");
    found.push(`${level} ${action}`.trim());
  }

  if (!hasPain && review.isOver && isMissed(sessions, start)) {
    found.push(
      "No runs this week, and that happens. Don't try to catch up: repeat the last week you finished.",
    );
  }
  if (weight.averageKg !== null && (weight.changeKg ?? 0) < -weight.averageKg * FAST_LOSS) {
    found.push(
      `Your weight dropped by ${Math.abs(weight.changeKg!)} kg, which is fast. Add a roti at dinner and a katori of rice at lunch.`,
    );
  }
  if (protein.loggedDays >= FEW_DAYS && protein.averageG! < proteinMinG) {
    const gap = proteinMinG - protein.averageG!;
    const food = gap <= 13 ? "2 boiled eggs" : "a larger portion of soya, chicken, egg or paneer";
    found.push(
      `Protein averaged ${Math.round(protein.averageG!)} g, under your ${proteinMinG} g. Add ${food} at dinner on the days you're behind.`,
    );
  }
  if (protein.loggedDays < FEW_DAYS && protein.loggedDays < review.countedDays) {
    found.push(
      `Meals were logged on ${protein.loggedDays} of ${review.countedDays} days. Try for one more day: your usual meals take one tap.`,
    );
  }
  const isRunShort = runs.done > 0 && runs.done < runs.planned;
  if (!hasPain && review.isOver && isRunShort) {
    const first = next.find(isRun);
    found.push(
      `You did ${runs.done} of ${runs.planned} runs. Leave the missed one behind${first ? ` and start fresh with ${nameOf(first)}` : ""}.`,
    );
  }
  if (!hasPain && review.isOver && strength.done < strength.planned) {
    const first = next.find((s) => s.kind === "strength");
    if (first) {
      found.push(
        `Strength got ${strength.done} of ${strength.planned}. Do ${nameOf(first)} before your shift.`,
      );
    }
  }
  if (weight.entries === 0) found.push("Weigh yourself once next week, in the morning.");
  if (leg.loggedDays === 0) found.push("Log how your leg feels after each run, even when it's 0.");
  if (!found.length) {
    const km = tenth(sum(next.filter(isRun).map((s) => s.km ?? 0)));
    found.push(
      km ? `A solid week. Keep next week as planned, at ${km} km.` : "A solid week. Rest well.",
    );
  }
  return found.slice(0, 2);
}

/**
 * The Monday of the week to show. Never one still ahead, and never one from before I began.
 * On a Monday, the week worth looking at is the one that just ended.
 */
export function reviewWeek(asked: DateKey | null, today: DateKey, began: DateKey): DateKey {
  const thisWeek = mondayOf(today);
  const usual = isoWeekday(today) === 1 ? addDays(thisWeek, -7) : thisWeek;
  const first = mondayOf(began);
  const wanted = asked ? mondayOf(asked) : usual;
  const notBefore = wanted < first ? first : wanted;
  return notBefore > thisWeek ? thisWeek : notBefore;
}

/** Weight for the chart: every entry from a day on. */
export const since = <T extends { date: DateKey }>(entries: T[], from: DateKey, to: DateKey) =>
  entries
    .filter((entry) => entry.date >= from && entry.date <= to)
    .sort((a, b) => daysBetween(b.date, a.date));
