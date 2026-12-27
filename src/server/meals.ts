import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { foods, mealItems, meals } from "../db/schema.ts";
import type { DateKey } from "../lib/dates.ts";
import type { FailureKind } from "../lib/meals/failure.ts";
import { findFood, learnFrom, type FoodChange } from "../lib/meals/foods.ts";
import { add, mealTotal } from "../lib/meals/totals.ts";
import { NO_FOOD, type Food, type MealItem, type Nutrition } from "../lib/meals/types.ts";

/** Longer than two AI calls can take. After this a check must have been cut off. */
export const CHECK_LIMIT_MS = 2 * 60_000;

type MealRow = typeof meals.$inferSelect;
export type StoredItem = MealItem & { id: number };
export type Meal = Omit<MealRow, "checkingSince"> & { items: StoredItem[] };

type ItemRow = typeof mealItems.$inferSelect;

function toItem(row: ItemRow): StoredItem {
  const { id, name, quantity, unit, gramsPerUnit, servedQuantity, confidence, question, source } =
    row;
  const { kcal, proteinG, carbsG, fatG } = row;
  const isKnown = kcal !== null && proteinG !== null && carbsG !== null && fatG !== null;
  return {
    id,
    name,
    quantity,
    unit,
    gramsPerUnit,
    servedQuantity,
    confidence,
    question,
    source,
    perUnit: isKnown ? { kcal, proteinG, carbsG, fatG } : null,
  };
}

function toRow(userId: number, mealId: number, item: MealItem, position: number) {
  const { name, quantity, unit, gramsPerUnit, servedQuantity, confidence, question, source } = item;
  return {
    userId,
    mealId,
    position,
    name,
    quantity,
    unit,
    gramsPerUnit,
    servedQuantity,
    confidence,
    question,
    source,
    kcal: item.perUnit?.kcal ?? null,
    proteinG: item.perUnit?.proteinG ?? null,
    carbsG: item.perUnit?.carbsG ?? null,
    fatG: item.perUnit?.fatG ?? null,
  };
}

function withItems(db: Db, userId: number, rows: MealRow[], now: number): Meal[] {
  if (!rows.length) return [];
  const items = db
    .select()
    .from(mealItems)
    .where(
      and(
        eq(mealItems.userId, userId),
        inArray(
          mealItems.mealId,
          rows.map((r) => r.id),
        ),
      ),
    )
    .orderBy(asc(mealItems.position))
    .all();
  return rows.map(({ checkingSince, ...row }) => {
    const wasCutOff = row.step === "checking" && (checkingSince ?? 0) <= now - CHECK_LIMIT_MS;
    return {
      ...row,
      ...(wasCutOff ? { step: "failed" as const, failure: "interrupted" as const } : {}),
      items: items.filter((i) => i.mealId === row.id).map(toItem),
    };
  });
}

const isMine = (userId: number, mealId: number) =>
  and(eq(meals.userId, userId), eq(meals.id, mealId));

export function getMeal(db: Db, userId: number, mealId: number, now = Date.now()): Meal | null {
  const rows = db.select().from(meals).where(isMine(userId, mealId)).all();
  return withItems(db, userId, rows, now)[0] ?? null;
}

export function getDrafts(db: Db, userId: number, now = Date.now()): Meal[] {
  const rows = db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, userId), eq(meals.status, "draft")))
    .orderBy(desc(meals.createdAt))
    .all();
  return withItems(db, userId, rows, now);
}

/** Saved meals from a day onwards, newest day first. */
export function getSavedSince(db: Db, userId: number, from: DateKey): Meal[] {
  const rows = db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, userId), eq(meals.status, "saved"), gte(meals.date, from)))
    .orderBy(desc(meals.date), asc(meals.createdAt), asc(meals.id))
    .all();
  return withItems(db, userId, rows, Date.now());
}

/** What saved meals add up to, by day. */
export function eatenByDay(savedMeals: Meal[]): Map<DateKey, Nutrition> {
  const days = new Map<DateKey, Nutrition>();
  for (const meal of savedMeals) {
    days.set(meal.date, add(days.get(meal.date) ?? NO_FOOD, mealTotal(meal.items)));
  }
  return days;
}

export function createDraft(
  db: Db,
  userId: number,
  draft: { date: DateKey; note: string; photo: string | null; items?: MealItem[] },
  now = Date.now(),
): number {
  return db.transaction((tx) => {
    const { date, note, photo, items = [] } = draft;
    const { id } = tx
      .insert(meals)
      .values({
        userId,
        date,
        note,
        photo,
        status: "draft",
        step: items.length ? "ready" : "new",
        isSample: false,
        createdAt: now,
      })
      .returning({ id: meals.id })
      .get();
    items.forEach((item, i) =>
      tx
        .insert(mealItems)
        .values(toRow(userId, id, item, i))
        .run(),
    );
    return id;
  });
}

/**
 * Saves the note and claims the draft for one check. False when it is already being
 * checked, so a double tap can't use two requests.
 */
export function startCheck(db: Db, userId: number, mealId: number, note: string, now = Date.now()) {
  const claimed = db
    .update(meals)
    .set({ note, step: "checking", checkingSince: now, failure: null })
    .where(
      and(
        isMine(userId, mealId),
        eq(meals.status, "draft"),
        or(
          ne(meals.step, "checking"),
          isNull(meals.checkingSince),
          lt(meals.checkingSince, now - CHECK_LIMIT_MS + 1),
        ),
      ),
    )
    .run();
  return claimed.changes === 1;
}

/** For startup: a check that was running when the server stopped will never finish. */
export function stopUnfinishedChecks(db: Db, userId: number): void {
  db.update(meals)
    .set({ step: "failed", failure: "interrupted", checkingSince: null })
    .where(and(eq(meals.userId, userId), eq(meals.status, "draft"), eq(meals.step, "checking")))
    .run();
}

/** Stores the outcome, unless this check was replaced, or the draft was saved or deleted. */
export function finishCheck(
  db: Db,
  userId: number,
  mealId: number,
  startedAt: number,
  outcome: { ok: true; items: MealItem[] } | { ok: false; failure: FailureKind },
  isSample: boolean,
): void {
  db.transaction((tx) => {
    const updated = tx
      .update(meals)
      .set({
        step: outcome.ok ? "ready" : "failed",
        failure: outcome.ok ? null : outcome.failure,
        checkingSince: null,
        isSample,
      })
      .where(
        and(
          isMine(userId, mealId),
          eq(meals.status, "draft"),
          eq(meals.step, "checking"),
          eq(meals.checkingSince, startedAt),
        ),
      )
      .run();
    if (updated.changes !== 1 || !outcome.ok) return;
    tx.delete(mealItems)
      .where(and(eq(mealItems.userId, userId), eq(mealItems.mealId, mealId)))
      .run();
    outcome.items.forEach((item, i) =>
      tx
        .insert(mealItems)
        .values(toRow(userId, mealId, item, i))
        .run(),
    );
  });
}

export type SaveItem = MealItem & { id: number | null };

/**
 * Saves a meal, new or existing, and remembers corrected nutrition in the foods table.
 * Returns null if the meal no longer exists.
 */
export function saveMeal(
  db: Db,
  userId: number,
  meal: { id: number | null; date: DateKey; note: string; items: SaveItem[] },
  now = Date.now(),
): number | null {
  return db.transaction((tx) => {
    const { date, note } = meal;
    const saved = {
      date,
      note,
      status: "saved",
      step: "ready",
      failure: null,
      checkingSince: null,
    } as const;
    let mealId = meal.id;
    const before = new Map<number, Nutrition | null>();
    if (mealId === null) {
      mealId = tx
        .insert(meals)
        .values({ userId, ...saved, photo: null, isSample: false, createdAt: now, savedAt: now })
        .returning({ id: meals.id })
        .get().id;
    } else {
      const existing = getMeal(db, userId, mealId, now);
      if (!existing) return null;
      existing.items.forEach((item) => before.set(item.id, item.perUnit));
      tx.update(meals)
        .set({ ...saved, savedAt: existing.savedAt ?? now })
        .where(isMine(userId, mealId))
        .run();
      tx.delete(mealItems)
        .where(and(eq(mealItems.userId, userId), eq(mealItems.mealId, mealId)))
        .run();
    }
    meal.items.forEach((item, position) => {
      const learned = learnFrom(
        item,
        (item.id && before.get(item.id)) || null,
        getFoods(db, userId),
      );
      if (learned) saveFood(db, userId, learned, now);
      const row = toRow(userId, mealId, { ...item, question: null }, position);
      tx.insert(mealItems).values(row).run();
    });
    return mealId;
  });
}

/** Deletes a meal and returns its photo's file name, if it had one. */
export function deleteMeal(db: Db, userId: number, mealId: number): string | null {
  const gone = db
    .delete(meals)
    .where(isMine(userId, mealId))
    .returning({ photo: meals.photo })
    .get();
  return gone?.photo ?? null;
}

export type FoodRow = Food & { isEdited: boolean };

export function getFoods(db: Db, userId: number): FoodRow[] {
  return db
    .select()
    .from(foods)
    .where(eq(foods.userId, userId))
    .orderBy(asc(foods.name))
    .all()
    .map(({ id, name, aliases, unit, gramsPerUnit, isDry, editedAt, ...n }) => ({
      id,
      name,
      aliases,
      unit,
      gramsPerUnit,
      isDry,
      isEdited: editedAt !== null,
      perUnit: { kcal: n.kcal, proteinG: n.proteinG, carbsG: n.carbsG, fatG: n.fatG },
    }));
}

/** Adds or updates a food. False when the name already belongs to another food. */
export function saveFood(db: Db, userId: number, change: FoodChange, now = Date.now()): boolean {
  const { foodId, name, unit, gramsPerUnit, isDry, perUnit } = change;
  const clash = findFood(getFoods(db, userId), name);
  if (clash && clash.id !== foodId) return false;
  const row = { name, unit, gramsPerUnit, isDry, ...perUnit, editedAt: now };
  if (foodId === null) {
    db.insert(foods)
      .values({ userId, seedKey: null, aliases: [], ...row })
      .run();
  } else {
    db.update(foods)
      .set(row)
      .where(and(eq(foods.userId, userId), eq(foods.id, foodId)))
      .run();
  }
  return true;
}
