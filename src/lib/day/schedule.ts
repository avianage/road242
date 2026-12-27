// When my meals are today, and which of them are still ahead of me.
import type { Nutrition } from "../meals/types.ts";
import {
  isMain,
  MAIN_SLOTS,
  SLOTS,
  type DaySlot,
  type DayState,
  type MainSlot,
  type Minutes,
  type Run,
  type SlotId,
  type SlotStatus,
} from "./types.ts";

export const PRE_RUN_MIN = 45;
/** After I finish. The spec says within an hour. */
export const POST_RUN_MIN = 30;
/** A usual meal this close to the food after a run is eaten together with it. */
const COMBINE_WITHIN_MIN = 30;
/** No full meal in the last hour before a run. */
const NO_MEAL_BEFORE_RUN_MIN = 60;
const MAIN_OPEN_MIN = 120;
const POST_RUN_OPEN_MIN = 90;
/** Meals until 3 am still belong to the evening before. */
export const DAY_END: Minutes = 27 * 60;

export const preRunTime = (run: Run): Minutes => run.start - PRE_RUN_MIN;
export const postRunTime = (run: Run): Minutes => run.start + run.minutes + POST_RUN_MIN;

type Input = Pick<DayState, "now" | "times" | "run" | "eaten" | "skipped">;

export function daySlots({ now, times, run, eaten, skipped }: Input): DaySlot[] {
  const isEaten = (id: SlotId) => eaten.some((meal) => meal.slot === id);
  const isSettled = (id: SlotId) => isEaten(id) || skipped.includes(id);

  const at = new Map<SlotId, Minutes>(MAIN_SLOTS.map((id) => [id, times[id]]));
  let host: MainSlot | null = null;
  if (run) {
    const post = postRunTime(run);
    at.set("preRun", preRunTime(run));
    at.set("postRun", post);
    if (!isSettled("postRun")) {
      const meets = (id: MainSlot) =>
        !isSettled(id) &&
        times[id] >= run.start - NO_MEAL_BEFORE_RUN_MIN &&
        times[id] < post + COMBINE_WITHIN_MIN;
      host = MAIN_SLOTS.findLast(meets) ?? null;
      if (host) at.set(host, post);
    }
  }

  const timeOf = (id: SlotId) => at.get(id)!;
  const present = SLOTS.filter((id) => at.has(id)).sort(
    (a, b) => timeOf(a) - timeOf(b) || SLOTS.indexOf(a) - SLOTS.indexOf(b),
  );

  function closesAt(id: SlotId): Minutes {
    if (id === "preRun") return run!.start;
    if (id === "postRun") return timeOf(id) + POST_RUN_OPEN_MIN;
    if (id === "dinner") return DAY_END;
    const next = MAIN_SLOTS.map(timeOf).filter((time) => time > timeOf(id));
    return Math.min(timeOf(id) + MAIN_OPEN_MIN, ...next);
  }

  function statusOf(id: SlotId): SlotStatus {
    if (isEaten(id)) return "eaten";
    if (skipped.includes(id)) return "skipped";
    if (id === "postRun" && host) return "combined";
    const later = present.slice(present.indexOf(id) + 1);
    return now >= closesAt(id) || later.some(isEaten) ? "missed" : "open";
  }

  return present.map((id) => ({ id, time: timeOf(id), status: statusOf(id) }));
}

const SMALL_KCAL = 120;
const RUN_FOOD_KCAL = 400;

/**
 * Which of my meals a logged one was, from its time and size. I can correct it on Today.
 * Null for something too small to be a meal.
 */
export function guessSlot(
  meal: { time: Minutes; nutrition: Nutrition },
  times: Record<MainSlot, Minutes>,
  run: Run | null,
): SlotId | null {
  const { time, nutrition } = meal;
  if (run && nutrition.kcal <= RUN_FOOD_KCAL) {
    if (time >= preRunTime(run) - 45 && time <= run.start + 15) return "preRun";
    if (time >= run.start + run.minutes && time <= postRunTime(run) + 60) return "postRun";
  }
  if (nutrition.kcal < SMALL_KCAL) return null;
  return [...MAIN_SLOTS].sort((a, b) => Math.abs(times[a] - time) - Math.abs(times[b] - time))[0];
}

export function formatTime(minutes: Minutes): string {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(inDay / 60);
  const rest = String(inDay % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${rest} ${hour < 12 ? "am" : "pm"}`;
}

/** For time inputs: 1110 is "18:30". */
export const toClock = (minutes: Minutes): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function fromClock(text: string): Minutes | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export { isMain };
