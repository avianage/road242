"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { DateKey } from "../lib/dates.ts";
import { fromClock } from "../lib/day/schedule.ts";
import { LISTS, SLOTS, type SlotId } from "../lib/day/types.ts";
import { formValues, type FormState } from "../lib/forms.ts";
import { requireUser } from "./auth.ts";
import {
  addSource,
  changeDay,
  changeSource,
  changeUsualMeal,
  getDay,
  getDayView,
  getUsualMeals,
  logForSlot,
  removeSource,
  saveTimes,
  setMealSlot,
  undoLog,
} from "./day.ts";
import { getDb } from "./db.ts";
import { mealDayInIndia } from "../lib/today.ts";
import { getBody } from "./queries.ts";
import { cancelRunsOn } from "./training.ts";

const slotId = z.enum(SLOTS);
const refresh = () => revalidatePath("/", "layout");

/** A page left open overnight must not change the new day. It just gets refreshed. */
async function onSameDay(form: FormData, change: (userId: number, date: DateKey) => void) {
  const userId = await requireUser();
  const date = mealDayInIndia();
  if (form.get("date") === date) change(userId, date);
  refresh();
}

export async function setPlace(form: FormData): Promise<void> {
  const place = form.get("place") === "office" ? "office" : "pg";
  await onSameDay(form, (userId, date) => changeDay(getDb(), userId, date, { place }));
}

export async function setSkipped(form: FormData): Promise<void> {
  const slot = slotId.safeParse(form.get("slot"));
  if (!slot.success) return;
  await onSameDay(form, (userId, date) => {
    const others = getDay(getDb(), userId, date).skipped.filter((one) => one !== slot.data);
    const skipped = form.get("skipped") === "true" ? [...others, slot.data] : others;
    changeDay(getDb(), userId, date, { skipped });
  });
}

const EARLIEST_RUN = 4 * 60;
const LATEST_RUN = 23 * 60;

export async function setRunTime(form: FormData): Promise<void> {
  const start = fromClock(String(form.get("start") ?? ""));
  if (start === null) return;
  const runStart = Math.min(LATEST_RUN, Math.max(EARLIEST_RUN, start));
  await onSameDay(form, (userId, date) => {
    cancelRunsOn(getDb(), userId, date, false);
    changeDay(getDb(), userId, date, { runStart });
  });
}

export async function setRunCancelled(form: FormData): Promise<void> {
  const isRunCancelled = form.get("cancelled") === "true";
  await onSameDay(form, (userId, date) => cancelRunsOn(getDb(), userId, date, isRunCancelled));
}

const shownItems = z
  .array(z.object({ foodId: z.number().int(), quantity: z.number().positive().max(20) }))
  .min(1)
  .max(20);

function log(userId: number, slot: SlotId, items: z.infer<typeof shownItems>) {
  const body = getBody(getDb(), userId);
  if (body) logForSlot(getDb(), userId, getDayView(getDb(), userId, body), slot, items);
}

/** Saves the suggestion as it was on screen. */
export async function logSuggestion(form: FormData): Promise<void> {
  const slot = slotId.safeParse(form.get("slot"));
  let items: unknown = null;
  try {
    items = JSON.parse(String(form.get("items")));
  } catch {
    return;
  }
  const parsed = shownItems.safeParse(items);
  if (!slot.success || !parsed.success) return;
  await onSameDay(form, (userId) => log(userId, slot.data, parsed.data));
}

export async function logUsualMeal(form: FormData): Promise<void> {
  await onSameDay(form, (userId) => {
    const meal = getUsualMeals(getDb(), userId).find((one) => one.id === Number(form.get("id")));
    if (meal) log(userId, meal.slot, meal.items);
  });
}

export async function undoMeal(form: FormData): Promise<void> {
  await onSameDay(form, (userId) => undoLog(getDb(), userId, Number(form.get("id"))));
}

export async function moveMeal(form: FormData): Promise<void> {
  const slot = slotId.safeParse(form.get("slot"));
  if (!slot.success) return;
  await onSameDay(form, (userId) =>
    setMealSlot(getDb(), userId, Number(form.get("id")), slot.data),
  );
}

const TIME_FIELDS = ["breakfast", "lunch", "run", "longRun", "dinner"] as const;

export async function saveTimesForm(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const errors: Record<string, string> = {};
  const [breakfast, lunch, run, longRun, dinner] = TIME_FIELDS.map((field) => {
    const time = fromClock(values[field] ?? "");
    if (time === null) errors[field] = "Enter a time.";
    return time ?? 0;
  });
  if (!errors.lunch && lunch <= breakfast) errors.lunch = "Must be after breakfast.";
  if (!errors.dinner && dinner <= lunch) errors.dinner = "Must be after lunch.";
  for (const [field, time] of Object.entries({ run, longRun })) {
    if (time < EARLIEST_RUN || time > LATEST_RUN) errors[field] ??= "Use 4 am to 11 pm.";
  }
  if (Object.keys(errors).length) return { errors, values, saved: false };
  saveTimes(getDb(), userId, { breakfast, lunch, run, longRun, dinner });
  refresh();
  return { errors: {}, values, saved: true };
}

const amount = z.coerce.number().positive().max(20);

export async function saveSource(form: FormData): Promise<void> {
  const userId = await requireUser();
  const slots = z.array(slotId).safeParse(form.getAll("slots"));
  const days = form.getAll("days").map(Number);
  const most = amount.safeParse(form.get("most"));
  if (slots.success && most.success && days.every((day) => day >= 1 && day <= 7)) {
    changeSource(getDb(), userId, Number(form.get("id")), {
      slots: slots.data,
      days: days.length === 0 || days.length === 7 ? null : days,
      most: most.data,
    });
  }
  refresh();
  redirect(`/day#${form.get("list")}`);
}

export async function deleteSource(form: FormData): Promise<void> {
  removeSource(getDb(), await requireUser(), Number(form.get("id")));
  refresh();
}

export async function addToList(form: FormData): Promise<void> {
  const userId = await requireUser();
  const list = z.enum(LISTS).safeParse(form.get("list"));
  if (list.success) addSource(getDb(), userId, list.data, Number(form.get("foodId")));
  refresh();
}

export async function saveUsualMeal(form: FormData): Promise<void> {
  const userId = await requireUser();
  const id = Number(form.get("id"));
  const meal = getUsualMeals(getDb(), userId).find((one) => one.id === id);
  if (!meal) return;
  const items = meal.items.flatMap(({ foodId }) => {
    const quantity = amount.safeParse(form.get(`quantity-${foodId}`));
    return quantity.success ? [{ foodId, quantity: quantity.data }] : [];
  });
  const extra = Number(form.get("add"));
  if (extra && !items.some((item) => item.foodId === extra)) {
    items.push({ foodId: extra, quantity: 1 });
  }
  const name =
    String(form.get("name") ?? "")
      .trim()
      .slice(0, 60) || meal.name;
  if (items.length) changeUsualMeal(getDb(), userId, id, { name, items });
  refresh();
}
