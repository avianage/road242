// What a session means in practice: pace, rough duration, sets and dates.
import { daysBetween, type DateKey } from "../dates.ts";
import { RUN_KINDS, type Milestone, type SessionFields } from "./types.ts";

export type Pace = { fastest: number; slowest: number };

// Seconds per km, from the plan notes in docs/SPEC.md.
const EASY_PACE: Pace = { fastest: 8 * 60 + 45, slowest: 9 * 60 + 30 };
const LONG_PACE: Pace = { fastest: 9 * 60 + 30, slowest: 10 * 60 + 30 };

export function isRun(session: Pick<SessionFields, "kind">): boolean {
  return RUN_KINDS.includes(session.kind);
}

/** The pace to hold. Null when the plan doesn't give one, as with intervals. */
export function targetPace(session: Pick<SessionFields, "kind" | "isLong">): Pace | null {
  if (session.kind === "long" || session.kind === "event") return LONG_PACE;
  if (session.kind === "easy") return session.isLong ? LONG_PACE : EASY_PACE;
  return null;
}

export function formatPace(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Rough minutes at the middle of the pace range, to the nearest 5. Null without a distance. */
export function estimatedMinutes(
  session: Pick<SessionFields, "kind" | "isLong" | "km">,
): number | null {
  if (!isRun(session) || !session.km) return null;
  const pace = targetPace(session) ?? EASY_PACE;
  const minutes = (session.km * (pace.fastest + pace.slowest)) / 2 / 60;
  return Math.max(5, Math.round(minutes / 5) * 5);
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** 2 sets for the first two weeks of the plan, then 3. Light sessions stay at 2. */
export function strengthSets(
  planStart: DateKey,
  date: DateKey,
  session: Pick<SessionFields, "isLight">,
): number {
  return session.isLight || daysBetween(planStart, date) < 14 ? 2 : 3;
}

/** The milestone still ahead, counting today. Null once the marathon is behind. */
export function nextMilestone(milestones: Milestone[], today: DateKey): Milestone | null {
  return milestones.find((m) => m.date >= today) ?? null;
}

export function sumRunKm(sessions: Pick<SessionFields, "kind" | "km">[]): number {
  const total = sessions.reduce((sum, s) => sum + (isRun(s) ? (s.km ?? 0) : 0), 0);
  return Math.round(total * 10) / 10;
}
