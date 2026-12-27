// How an imported run fits with the plan and with what I already logged.
import type { DateKey } from "../dates.ts";
import { isRun } from "../plan/describe.ts";
import type { LoggedRun, TrainingSession } from "./types.ts";

type Span = { startedAt: number; endedAt: number };

/** I can't be on two runs at once, so overlapping times mean the same run in another file. */
export const isSameRun = (a: Span, b: Span): boolean =>
  a.startedAt === b.startedAt || (a.startedAt < b.endedAt && b.startedAt < a.endedAt);

/** The planned run on that day. With several: one still open, then the closest distance. */
export function matchRun<S extends TrainingSession>(
  sessions: S[],
  date: DateKey,
  km: number,
  taken: number[],
): S | null {
  const rank = (s: S) => (s.completedAt === null ? 0 : 2) + (s.skippedAt === null ? 0 : 1);
  const off = (s: S) => Math.abs((s.km ?? km) - km);
  return (
    sessions
      .filter((s) => s.date === date && isRun(s) && !taken.includes(s.id))
      .sort((a, b) => rank(a) - rank(b) || off(a) - off(b))[0] ?? null
  );
}

type Totals = Pick<LoggedRun, "km" | "seconds" | "kmSource" | "secondsSource">;

/** Fills what is empty. Anything already there stays as it is. */
export function fillFrom(log: Totals | null, file: { km: number; seconds: number }): Totals {
  return {
    km: log?.km ?? file.km,
    kmSource: log && log.km !== null ? log.kmSource : "file",
    seconds: log?.seconds ?? file.seconds,
    secondsSource: log && log.seconds !== null ? log.secondsSource : "file",
  };
}

/** After I save the form: a number I left alone keeps its source, a changed one is mine. */
export function sourcesAfter(
  log: Totals | null,
  typed: { km: number | null; seconds: number | null },
): Pick<LoggedRun, "kmSource" | "secondsSource"> {
  const isKept = (value: number | null, old: number | null | undefined) =>
    value !== null && value === old;
  return {
    kmSource: log && isKept(typed.km, log.km) ? log.kmSource : "me",
    secondsSource: log && isKept(typed.seconds, log.seconds) ? log.secondsSource : "me",
  };
}
