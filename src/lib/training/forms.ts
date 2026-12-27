// Reads what I typed about a run, my leg or my weight. No database here.
import { isDateKey, type DateKey } from "../dates.ts";
import { paceOf } from "./sessions.ts";
import type { RunLog } from "./types.ts";

type Values = Record<string, string>;
type Parsed<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

/** undefined for something that isn't a number, null for an empty field. */
function numberIn(text: string | undefined): number | null | undefined {
  const value = (text ?? "").trim().replace(",", ".");
  if (value === "") return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(value) ? Number(value) : undefined;
}

function wholeIn(text: string | undefined, min: number, max: number): number | null | undefined {
  const value = numberIn(text);
  if (value === null || value === undefined) return value;
  return Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

export type LegAnswer = { pain: number; isSharp: boolean };

export function parseLeg(values: Values): Parsed<LegAnswer> {
  const pain = wholeIn(values.pain, 0, 10);
  if (pain === null || pain === undefined) {
    return { ok: false, errors: { pain: "Choose 0 to 10. 0 means no pain." } };
  }
  return { ok: true, data: { pain, isSharp: values.isSharp === "on" } };
}

const FASTEST = 150;
const SLOWEST = 1800;

/** Distance, time and effort may be left empty. How my leg felt may not. */
export function parseRun(values: Values): Parsed<Omit<RunLog, "sessionId"> & LegAnswer> {
  const errors: Record<string, string> = {};
  const km = numberIn(values.km);
  if (km === undefined || (km !== null && (km < 0.1 || km > 100))) {
    errors.km = "Enter 0.1 to 100 km.";
  }
  const parts = [
    wholeIn(values.hours, 0, 23),
    wholeIn(values.minutes, 0, 599),
    wholeIn(values.seconds, 0, 59),
  ];
  let seconds: number | null = null;
  if (parts.includes(undefined)) errors.time = "Enter whole numbers, with seconds under 60.";
  else if (parts.some((part) => part !== null)) {
    const [h, m, s] = parts.map((part) => part ?? 0);
    seconds = h * 3600 + m * 60 + s || null;
  }
  const effort = wholeIn(values.effort, 1, 10);
  if (effort === undefined) errors.effort = "Choose 1 to 10.";
  const pace = paceOf(km ?? null, seconds);
  if (pace !== null && !errors.km && (pace < FASTEST || pace > SLOWEST)) {
    errors.time = "That pace doesn't look right. Check the distance and time.";
  }
  const leg = parseLeg(values);
  if (!leg.ok) Object.assign(errors, leg.errors);
  if (Object.keys(errors).length || !leg.ok) return { ok: false, errors };
  return { ok: true, data: { km: km ?? null, seconds, effort: effort ?? null, ...leg.data } };
}

export function parseWeight(values: Values): Parsed<{ kg: number }> {
  const kg = numberIn(values.kg);
  if (!kg || kg < 35 || kg > 250) return { ok: false, errors: { kg: "Enter 35 to 250 kg." } };
  return { ok: true, data: { kg: Math.round(kg * 10) / 10 } };
}

/** An empty date means no booked race. */
export function parseRaceDate(
  text: string,
  today: DateKey,
  after: DateKey,
): Parsed<{ date: DateKey | null }> {
  if (!text) return { ok: true, data: { date: null } };
  if (!isDateKey(text)) return { ok: false, errors: { raceDate: "Enter a date." } };
  if (text <= today || text <= after) {
    return {
      ok: false,
      errors: { raceDate: "Choose a date still ahead, after your 23K on 5 March." },
    };
  }
  return { ok: true, data: { date: text } };
}
