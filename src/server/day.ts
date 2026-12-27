import { createHash } from "node:crypto";
import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import {
  days,
  foods as foodTable,
  foodSources,
  meals as mealTable,
  mealTimes,
  suggestionTexts,
  usualMeals,
} from "../db/schema.ts";
import { addDays, type DateKey } from "../lib/dates.ts";
import { DEFAULT_TIMES, type DayTimes } from "../lib/day/defaults.ts";
import { isUnwanted, planDay, usualMealsFor } from "../lib/day/rules.ts";
import { guessSlot } from "../lib/day/schedule.ts";
import type {
  DayPlan,
  DayState,
  EatenMeal,
  FoodSource,
  ListId,
  Minutes,
  Run,
  SlotId,
  UsualMeal,
} from "../lib/day/types.ts";
import { describePlan, type DayWords, type WordingFacts } from "../lib/day/words.ts";
import { mealTotal } from "../lib/meals/totals.ts";
import type { MealItem } from "../lib/meals/types.ts";
import { estimatedMinutes, isRun } from "../lib/plan/describe.ts";
import { dayTargets, type Body } from "../lib/targets/calculate.ts";
import { mealDayInIndia, minutesInIndia } from "../lib/today.ts";
import { reword, type Wording } from "./ai/wording.ts";
import { deleteMeal, getMeal, getSavedSince, saveMeal, type Meal } from "./meals.ts";
import { getSessionsOn, getSettings, type PlanSession } from "./queries.ts";

export type DayRow = typeof days.$inferSelect;
type DayChange = Partial<Pick<DayRow, "place" | "skipped" | "runStart" | "isRunCancelled">>;

const NORMAL_DAY = { place: "pg", skipped: [], runStart: null, isRunCancelled: false } as const;

export function getDay(db: Db, userId: number, date: DateKey): Required<DayChange> {
  return (
    db
      .select()
      .from(days)
      .where(and(eq(days.userId, userId), eq(days.date, date)))
      .get() ?? { ...NORMAL_DAY, skipped: [] }
  );
}

export function changeDay(
  db: Db,
  userId: number,
  date: DateKey,
  change: DayChange,
  now = Date.now(),
): void {
  const { place, skipped, runStart, isRunCancelled } = { ...getDay(db, userId, date), ...change };
  const row = { place, skipped, runStart, isRunCancelled, updatedAt: now };
  db.insert(days)
    .values({ userId, date, ...row })
    .onConflictDoUpdate({ target: [days.userId, days.date], set: row })
    .run();
}

export function getTimes(db: Db, userId: number): DayTimes {
  return db.select().from(mealTimes).where(eq(mealTimes.userId, userId)).get() ?? DEFAULT_TIMES;
}

export function saveTimes(db: Db, userId: number, times: DayTimes, now = Date.now()): void {
  const row = { ...times, updatedAt: now };
  db.insert(mealTimes)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: mealTimes.userId, set: row })
    .run();
}

export type SourceRow = FoodSource & { id: number };

export function getSources(db: Db, userId: number): SourceRow[] {
  return db
    .select()
    .from(foodSources)
    .innerJoin(
      foodTable,
      and(eq(foodTable.id, foodSources.foodId), eq(foodTable.userId, foodSources.userId)),
    )
    .where(eq(foodSources.userId, userId))
    .orderBy(asc(foodSources.id))
    .all()
    .map(({ food_sources: source, foods: food }) => ({
      id: source.id,
      foodId: food.id,
      name: food.name,
      unit: food.unit,
      gramsPerUnit: food.gramsPerUnit,
      perUnit: { kcal: food.kcal, proteinG: food.proteinG, carbsG: food.carbsG, fatG: food.fatG },
      list: source.list,
      slots: source.slots,
      days: source.days,
      most: source.most,
    }));
}

/** Adds a food to a list. False if it is there already or is one I never want. */
export function addSource(db: Db, userId: number, list: ListId, foodId: number): boolean {
  const food = db
    .select()
    .from(foodTable)
    .where(and(eq(foodTable.userId, userId), eq(foodTable.id, foodId)))
    .get();
  if (!food || isUnwanted(food.name)) return false;
  const slots: SlotId[] = ["lunch", "dinner"];
  return (
    db
      .insert(foodSources)
      .values({ userId, foodId, list, slots, days: null, most: 2 })
      .onConflictDoNothing()
      .run().changes === 1
  );
}

export function changeSource(
  db: Db,
  userId: number,
  id: number,
  change: Pick<FoodSource, "slots" | "days" | "most">,
): void {
  db.update(foodSources)
    .set(change)
    .where(and(eq(foodSources.userId, userId), eq(foodSources.id, id)))
    .run();
}

export function removeSource(db: Db, userId: number, id: number): void {
  db.delete(foodSources)
    .where(and(eq(foodSources.userId, userId), eq(foodSources.id, id)))
    .run();
}

export function getUsualMeals(db: Db, userId: number): UsualMeal[] {
  return db
    .select()
    .from(usualMeals)
    .where(eq(usualMeals.userId, userId))
    .orderBy(asc(usualMeals.position))
    .all();
}

export function changeUsualMeal(
  db: Db,
  userId: number,
  id: number,
  change: Pick<UsualMeal, "name" | "items">,
): void {
  db.update(usualMeals)
    .set(change)
    .where(and(eq(usualMeals.userId, userId), eq(usualMeals.id, id)))
    .run();
}

/** A cancelled run doesn't count towards the day's targets. Strength still does. */
export function sessionsToFuel(sessions: PlanSession[], isRunCancelled: boolean): PlanSession[] {
  return sessions.filter(
    (session) =>
      session.completedAt !== null ||
      (session.skippedAt === null && !(isRunCancelled && isRun(session))),
  );
}

export type LoggedMeal = Meal & { countsAs: SlotId | null };

export type DayView = {
  date: DateKey;
  state: DayState;
  plan: DayPlan;
  words: DayWords;
  /** Checked AI wording, if there is any for exactly this suggestion. */
  text: string | null;
  /** The AI hasn't been asked about this suggestion yet. */
  canAsk: boolean;
  meals: LoggedMeal[];
  /** Usual meals I could log with one tap now. */
  oneTap: UsualMeal[];
  run: { start: Minutes; usualStart: Minutes; isCancelled: boolean } | null;
};

const MAX_TEXTS_A_DAY = 6;

const textKey = (date: DateKey, facts: WordingFacts) =>
  createHash("sha256")
    .update(JSON.stringify([date, facts]))
    .digest("hex")
    .slice(0, 32);

function storedText(db: Db, userId: number, date: DateKey, facts: WordingFacts | null) {
  if (!facts) return { text: null, canAsk: false };
  const row = db
    .select()
    .from(suggestionTexts)
    .where(and(eq(suggestionTexts.userId, userId), eq(suggestionTexts.key, textKey(date, facts))))
    .get();
  if (row) return { text: row.text, canAsk: false };
  const used = db
    .select({ n: count() })
    .from(suggestionTexts)
    .where(and(eq(suggestionTexts.userId, userId), eq(suggestionTexts.date, date)))
    .get()!.n;
  return { text: null, canAsk: used < MAX_TEXTS_A_DAY };
}

/** Everything about the food day it is now. Until 3 am that is still the evening before. */
export function getDayView(db: Db, userId: number, body: Body, at = new Date()): DayView {
  const date = mealDayInIndia(at);
  const now = minutesInIndia(at, date);
  const settings = getSettings(db, userId);
  const day = getDay(db, userId, date);
  const both = getSessionsOn(db, userId, [date, addDays(date, 1)]);
  const planned = both.filter((session) => session.date === date);
  const fuelled = sessionsToFuel(planned, day.isRunCancelled);
  const running = fuelled.find(isRun);
  const session = running ?? planned.find(isRun);
  const { breakfast, lunch, dinner, run: usualRun, longRun } = getTimes(db, userId);
  const times = { breakfast, lunch, dinner };

  const usualStart = session?.isLong ? longRun : usualRun;
  const start = day.runStart ?? usualStart;
  const minutes = session ? estimatedMinutes(session) : null;
  const run: Run | null = minutes && running ? { start, minutes } : null;

  const meals = getSavedSince(db, userId, date)
    .filter((meal) => meal.date === date)
    .map((meal): LoggedMeal => {
      const time = minutesInIndia(new Date(meal.createdAt), date);
      const nutrition = mealTotal(meal.items);
      return { ...meal, countsAs: meal.slot ?? guessSlot({ time, nutrition }, times, run) };
    });
  const eaten = meals.map((meal): EatenMeal => ({
    slot: meal.countsAs,
    nutrition: mealTotal(meal.items),
    foodNames: meal.items.map((item) => item.name),
  }));

  const state: DayState = {
    date,
    now,
    place: day.place,
    times,
    run,
    targets: dayTargets({
      date,
      body,
      settings,
      today: fuelled,
      tomorrow: sessionsToFuel(
        both.filter((one) => one.date !== date),
        false,
      ),
    }),
    eaten,
    skipped: day.skipped,
    foods: getSources(db, userId),
    usual: getUsualMeals(db, userId),
    fuel: {
      afterMin: settings.fuelAfterMin,
      minGPerHour: settings.fuelMinGPerHour,
      maxGPerHour: settings.fuelMaxGPerHour,
    },
  };
  const plan = planDay(state);
  const words = describePlan(plan, state);
  const notEaten = plan.slots.filter((slot) => slot.status !== "eaten");
  return {
    date,
    state,
    plan,
    words,
    ...storedText(db, userId, date, words.facts),
    meals,
    oneTap: notEaten.flatMap((slot) => usualMealsFor(state, slot.id, state.place)),
    // Once it is done there is nothing left to move or cancel.
    run:
      session && session.completedAt === null ? { start, usualStart, isCancelled: !running } : null,
  };
}

/** Asks for friendlier wording once per suggestion. Null means the template stays. */
export async function askForWording(
  db: Db,
  userId: number,
  view: Pick<DayView, "date" | "words" | "canAsk">,
  ask: Wording,
  now = Date.now(),
): Promise<string | null> {
  const { facts } = view.words;
  if (!facts || !view.canAsk) return null;
  const key = textKey(view.date, facts);
  // Claiming the row first means that two open tabs can't both use a request.
  const claimed = db
    .insert(suggestionTexts)
    .values({ userId, key, date: view.date, text: null, createdAt: now })
    .onConflictDoNothing()
    .run();
  if (claimed.changes !== 1) return null;
  const text = await reword(ask, facts);
  if (text) {
    db.update(suggestionTexts)
      .set({ text })
      .where(and(eq(suggestionTexts.userId, userId), eq(suggestionTexts.key, key)))
      .run();
  }
  return text;
}

/** Logs a meal for one of my slots, using my own foods table. Null if it was logged already. */
export function logForSlot(
  db: Db,
  userId: number,
  view: DayView,
  slot: SlotId,
  items: { foodId: number; quantity: number }[],
  now = Date.now(),
): number | null {
  const status = view.plan.slots.find((one) => one.id === slot)?.status;
  if (!status || status === "eaten") return null;
  const table = db.select().from(foodTable).where(eq(foodTable.userId, userId)).all();
  const known = items.flatMap(({ foodId, quantity }): (MealItem & { id: null })[] => {
    const food = table.find((one) => one.id === foodId);
    if (!food) return [];
    const { name, unit, gramsPerUnit, kcal, proteinG, carbsG, fatG } = food;
    const perUnit = { kcal, proteinG, carbsG, fatG };
    const rest = { servedQuantity: null, confidence: "high", question: null } as const;
    return [{ id: null, name, unit, gramsPerUnit, quantity, perUnit, ...rest, source: "table" }];
  });
  if (!known.length) return null;
  return db.transaction(() => {
    const id = saveMeal(db, userId, { id: null, date: view.date, note: "", items: known }, now);
    if (id !== null) setMealSlot(db, userId, id, slot);
    return id;
  });
}

export function setMealSlot(db: Db, userId: number, mealId: number, slot: SlotId): void {
  db.update(mealTable)
    .set({ slot })
    .where(and(eq(mealTable.userId, userId), eq(mealTable.id, mealId)))
    .run();
}

const UNDO_MS = 15 * 60_000;

/** A meal logged with one tap can be taken back with one. Photos and notes never can. */
export function canUndo(meal: Meal, now = Date.now()): boolean {
  return Boolean(meal.slot && !meal.photo && !meal.note && now - meal.createdAt < UNDO_MS);
}

export function undoLog(db: Db, userId: number, mealId: number, now = Date.now()): void {
  const meal = getMeal(db, userId, mealId, now);
  if (meal && canUndo(meal, now)) deleteMeal(db, userId, mealId);
}
