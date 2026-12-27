import type { DateKey } from "../dates.ts";
import type { Nutrition } from "../meals/types.ts";
import type { DayTargets } from "../targets/calculate.ts";

/** My usual meals, in the order of a normal day. There are no others, and no snacks. */
export const SLOTS = ["breakfast", "lunch", "preRun", "postRun", "dinner"] as const;
export type SlotId = (typeof SLOTS)[number];
export type MainSlot = "breakfast" | "lunch" | "dinner";
export const MAIN_SLOTS: readonly MainSlot[] = ["breakfast", "lunch", "dinner"];
export const isMain = (slot: SlotId): slot is MainSlot => slot !== "preRun" && slot !== "postRun";

export const SLOT_NAMES: Record<SlotId, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  preRun: "Before the run",
  postRun: "After the run",
  dinner: "Dinner",
};

/** Where I am. My own supplies are at the PG. */
export type Place = "pg" | "office";
/** The three food lists. */
export const LISTS = ["pg", "office", "own"] as const;
export type ListId = (typeof LISTS)[number];

/** Minutes after midnight. After midnight, the same food day carries on past 1440. */
export type Minutes = number;

/** A food I can get: from which list, at which meals and on which days. */
export type FoodSource = {
  foodId: number;
  name: string;
  unit: string;
  gramsPerUnit: number;
  perUnit: Nutrition;
  list: ListId;
  slots: SlotId[];
  /** ISO weekdays, 1 = Monday. Null means every day. */
  days: number[] | null;
  /** The largest sensible amount in one meal. */
  most: number;
};

export type UsualMeal = {
  id: number;
  name: string;
  slot: SlotId;
  place: Place;
  days: number[] | null;
  items: { foodId: number; quantity: number }[];
};

export type Run = { start: Minutes; minutes: number };

export type EatenMeal = {
  /** Null for something small that isn't one of my meals, like a coffee. */
  slot: SlotId | null;
  nutrition: Nutrition;
  foodNames: string[];
};

export type DayState = {
  date: DateKey;
  now: Minutes;
  place: Place;
  times: Record<MainSlot, Minutes>;
  /** Null on a day without a run, or when I cancelled it. */
  run: Run | null;
  targets: DayTargets;
  eaten: EatenMeal[];
  skipped: SlotId[];
  foods: FoodSource[];
  usual: UsualMeal[];
  fuel: { afterMin: number; minGPerHour: number; maxGPerHour: number };
};

export type SlotStatus = "eaten" | "skipped" | "missed" | "open" | "combined";
export type DaySlot = { id: SlotId; time: Minutes; status: SlotStatus };

export type ItemChange = "same" | "more" | "added" | "moved";
export type PlannedItem = {
  foodId: number;
  name: string;
  unit: string;
  gramsPerUnit: number;
  perUnit: Nutrition;
  quantity: number;
  /** What I would usually have here. 0 for an added food. */
  usualQuantity: number;
  change: ItemChange;
};

export type PlannedMeal = {
  slot: SlotId;
  time: Minutes;
  items: PlannedItem[];
  nutrition: Nutrition;
  /** The food after the run is part of this meal. */
  hasPostRun: boolean;
};

export type DayPlan = {
  slots: DaySlot[];
  /** Only meals still ahead of me, in order. */
  meals: PlannedMeal[];
  /** The whole day if I eat all of this. */
  total: Nutrition;
  /** Protein I'd miss with my usual meals, before anything was changed. */
  proteinBehindG: number;
  /** What will still be missing. Zero when it is close enough. */
  short: { proteinG: number; carbsG: number; kcal: number };
  /**
   * Optional extra rice, roti and the like, when the day is well under its calories. My
   * meals stay as they are, but a large deficit is never passed off as fine.
   */
  room: (Pick<PlannedItem, "name" | "unit" | "gramsPerUnit" | "quantity"> & { slot: SlotId })[];
  /** Only for runs long enough to need food on the way. */
  fuel: { minGPerHour: number; maxGPerHour: number; minG: number; maxG: number } | null;
};
