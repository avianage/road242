// Calendar-date arithmetic on plain "YYYY-MM-DD" strings. Nothing here reads a clock:
// the only place that decides what "today" is lives in today.ts.

export type DateKey = string;

const DAY_MS = 86_400_000;
const PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toUtcMs(date: DateKey): number {
  const ms = PATTERN.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new Error(`Not a calendar date: ${date}`);
  }
  return ms;
}

export function isDateKey(value: string): boolean {
  try {
    toUtcMs(value);
    return true;
  } catch {
    return false;
  }
}

export function addDays(date: DateKey, days: number): DateKey {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: DateKey): number {
  return new Date(toUtcMs(date)).getUTCDay() || 7;
}

export function ageOn(birthDate: DateKey, date: DateKey): number {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** "Mon 28 Dec", or "Mon 28 December 2026" when long. */
export function formatDate(date: DateKey, style: "short" | "long" = "short"): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  }).formatToParts(toUtcMs(date));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const base = `${get("weekday")} ${get("day")} ${get("month")}`;
  return style === "long" ? `${base} ${get("year")}` : base;
}
