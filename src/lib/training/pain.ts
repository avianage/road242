// What to do about leg pain. These rules only ever advise: the plan changes when I accept.
// They never name a condition.
import { daysBetween, type DateKey } from "../dates.ts";
import { todayInIndia } from "../today.ts";
import { isHard } from "./sessions.ts";
import type { LegEntry, TrainingSession } from "./types.ts";

export const PAIN_LIMIT = 3;
const DAYS_FOR_PHYSIO = 3;
/** Painful days further apart than this are separate. */
const SAME_SPELL_DAYS = 7;

/** One entry per day, the worst of that day, oldest first. */
export function legDays(entries: LegEntry[]): LegEntry[] {
  const days = new Map<DateKey, LegEntry>();
  for (const { date, pain, isSharp } of entries) {
    const known = days.get(date);
    days.set(date, {
      date,
      pain: Math.max(pain, known?.pain ?? 0),
      isSharp: isSharp || (known?.isSharp ?? false),
    });
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

const isPainful = (day: LegEntry) => day.pain >= PAIN_LIMIT || day.isSharp;

export type LegState = {
  /** Logged painful days since the last logged pain-free one. */
  painfulDays: DateKey[];
  /** Days in between that I didn't log. They neither count as pain nor end the spell. */
  unknownDays: number;
  physio: "sharp" | "lasting" | null;
};

/** Where my leg stands on a day, from everything logged up to then. */
export function legState(entries: LegEntry[], on: DateKey): LegState {
  const spell: LegEntry[] = [];
  for (const day of legDays(entries).filter((one) => one.date <= on)) {
    const last = spell.at(-1);
    if (!isPainful(day)) spell.length = 0;
    else {
      const isNew = last && !last.isSharp && daysBetween(last.date, day.date) > SAME_SPELL_DAYS;
      if (isNew) spell.length = 0;
      spell.push(day);
    }
  }
  const painfulDays = spell.map((day) => day.date);
  const span = spell.length ? daysBetween(painfulDays[0], painfulDays.at(-1)!) + 1 : 0;
  return {
    painfulDays,
    unknownDays: span - painfulDays.length,
    physio: spell.some((day) => day.isSharp)
      ? "sharp"
      : spell.filter((day) => day.pain >= PAIN_LIMIT).length >= DAYS_FOR_PHYSIO
        ? "lasting"
        : null,
  };
}

export type PainAdvice<S> = {
  physio: LegState["physio"];
  /** The painful day this is about. */
  since: LegEntry;
  state: LegState;
  /** The next hard session, if I should decide about it or already have. */
  hard: { session: S; status: "ask" | "skipped" | "kept" } | null;
};

/** Null when there is nothing to say. */
export function painAdvice<S extends TrainingSession>(
  entries: LegEntry[],
  sessions: S[],
  today: DateKey,
): PainAdvice<S> | null {
  const since = legDays(entries).findLast((day) => day.date <= today && isPainful(day));
  if (!since) return null;
  const state = legState(entries, today);
  // The one hard session after the painful day. Once it is behind me, the advice is used up.
  // One that I had already skipped before the pain began doesn't count.
  const start = state.painfulDays[0];
  const wasSkippedBefore = (s: S) =>
    s.skippedAt !== null && todayInIndia(new Date(s.skippedAt)) < start;
  const next = sessions
    .filter(
      (s) => isHard(s) && s.completedAt === null && s.date >= since.date && !wasSkippedBefore(s),
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.position - b.position))[0];
  const hard =
    next && next.date >= today
      ? {
          session: next,
          status:
            next.skippedAt !== null
              ? ("skipped" as const)
              : next.painKeptOn !== null && next.painKeptOn >= since.date
                ? ("kept" as const)
                : ("ask" as const),
        }
      : null;
  if (!hard && !state.physio) return null;
  return { physio: state.physio, since, state, hard };
}

export function physioText(state: LegState): string | null {
  if (state.physio === "sharp") {
    return "You logged sharp pain or swelling. Please see a physio before you run again.";
  }
  if (state.physio === "lasting") {
    const count = state.painfulDays.length;
    const gap = state.unknownDays
      ? `on ${count} logged days, with no pain-free day logged in between`
      : `${count} days in a row`;
    return `Your leg has hurt ${gap}. Please see a physio before you run again.`;
  }
  return null;
}
