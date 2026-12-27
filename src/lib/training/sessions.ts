// Rules for a single session: what counts as hard, moving, editing and pace.
import { daysBetween, isoWeekday, addDays, type DateKey } from "../dates.ts";
import { isRun } from "../plan/describe.ts";
import type { SessionFields } from "../plan/types.ts";
import type { TrainingSession } from "./types.ts";

const HARD_KINDS = ["intervals", "tempo", "marathon_pace", "timed", "long"];

/** Intervals, tempo, marathon pace, timed runs and long runs, which include the events. */
export function isHard(session: Pick<SessionFields, "kind" | "isLong">): boolean {
  return HARD_KINDS.includes(session.kind) || (isRun(session) && session.isLong);
}

export const isOpen = (s: Pick<TrainingSession, "completedAt" | "skippedAt">): boolean =>
  s.completedAt === null && s.skippedAt === null;

/** The Monday of a date's week. */
export const mondayOf = (date: DateKey): DateKey => addDays(date, 1 - isoWeekday(date));

/** Hard sessions the day before, the same day or the day after. Empty means no warning. */
export function hardNeighbours<
  S extends Pick<TrainingSession, "id" | "date" | "kind" | "isLong" | "skippedAt">,
>(sessions: S[], session: S, date: DateKey): S[] {
  if (!isHard(session)) return [];
  return sessions.filter(
    (other) =>
      other.id !== session.id &&
      other.skippedAt === null &&
      isHard(other) &&
      Math.abs(daysBetween(date, other.date)) <= 1,
  );
}

export const FULL_RUNS_FROM: DateKey = "2027-01-04";
export const MIN_RUN_KM = 5;

/** From 4 January 2027 a run is never shortened below 5 km, by me or by the app. */
export function isTooShort(date: DateKey, km: number, currentKm: number): boolean {
  return date >= FULL_RUNS_FROM && km < MIN_RUN_KM && km < currentKm;
}

/** A run that I made shorter early on can't be moved past that date while it is short. */
export function isTooShortToMove(
  session: Pick<TrainingSession, "kind" | "km" | "original">,
  to: DateKey,
): boolean {
  const { km, original } = session;
  return isRun(session) && km !== null && isTooShort(to, km, original.km ?? km);
}

const MAX_KM = 60;

function retitle(session: SessionFields, km: number): string {
  const before = `${session.km} km`;
  const at = session.title.lastIndexOf(before);
  return at < 0
    ? `${session.title.replace(/ \([\d.]+ km\)$/, "")} (${km} km)`
    : `${session.title.slice(0, at)}${km} km${session.title.slice(at + before.length)}`;
}

export type Edit = { km: number | null; isEasy: boolean; isLight: boolean };

/** Applies my edit, or says why it can't be done. */
export function editSession(
  session: SessionFields & { date: DateKey },
  edit: Edit,
): { ok: true; fields: SessionFields } | { ok: false; error: string } {
  const { kind, title, km, isLong, reps, repKm, strides, strength, isLight } = session;
  const same: SessionFields = { kind, title, km, isLong, reps, repKm, strides, strength, isLight };
  if (kind === "strength") {
    const plain = title.replace(/ \(light\)$/, "");
    const light = edit.isLight;
    return {
      ok: true,
      fields: { ...same, isLight: light, title: light ? `${plain} (light)` : plain },
    };
  }
  if (kind === "event") return { ok: false, error: "The distance of an event stays as it is." };
  if (km === null || (!isRun(session) && kind !== "walk")) return { ok: true, fields: same };
  const next = edit.km;
  if (next === null || !(next > 0) || next > MAX_KM) {
    return { ok: false, error: `Enter a distance up to ${MAX_KM} km.` };
  }
  if (isRun(session) && isTooShort(session.date, next, km)) {
    return {
      ok: false,
      error: "From 4 January a run is never cut below 5 km. To ease the week, skip a run instead.",
    };
  }
  if (edit.isEasy && isRun(session) && kind !== "easy") {
    const easy = { kind: "easy", title: `Easy ${next} km`, reps: null, repKm: null, strides: null };
    return { ok: true, fields: { ...same, ...easy, kind: "easy", km: next, isLong: next >= 10 } };
  }
  return {
    ok: true,
    fields: { ...same, km: next, title: next === km ? title : retitle(same, next) },
  };
}

/** Seconds per km, or null when something is missing. */
export function paceOf(km: number | null, seconds: number | null): number | null {
  return km && seconds ? Math.round(seconds / km) : null;
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** What is different from the original plan. Null when nothing is. */
export function changeFrom(
  session: TrainingSession,
): { date: DateKey | null; title: string | null } | null {
  const { original } = session;
  const date = session.date === original.date ? null : original.date;
  const title = session.title === original.title ? null : original.title;
  return date || title ? { date, title } : null;
}
