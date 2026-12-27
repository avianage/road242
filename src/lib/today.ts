import { daysBetween, type DateKey } from "./dates.ts";

const IST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The one place that decides what day it is. Always Asia/Kolkata, whatever timezone the
 * container runs in. Call it on the server only, never in a client component.
 */
export function todayInIndia(now: Date = new Date()): DateKey {
  const parts = IST.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const LATE_NIGHT_MS = 3 * 3_600_000;

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutes after midnight in India at the start of `day`, so 1:30 am the next night is 1530. */
export function minutesInIndia(now: Date, day: DateKey): number {
  const [hour, minute] = CLOCK.format(now).split(":").map(Number);
  return daysBetween(day, todayInIndia(now)) * 1440 + hour * 60 + minute;
}

/** The day a meal belongs to by default. Until 3 am it still counts as the evening before. */
export function mealDayInIndia(now: Date = new Date()): DateKey {
  return todayInIndia(new Date(now.getTime() - LATE_NIGHT_MS));
}
