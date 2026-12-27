import { asc, eq } from "drizzle-orm";
import { DEFAULT_SOURCES, DEFAULT_USUAL_MEALS } from "../lib/day/defaults.ts";
import { USUAL_FOODS } from "../lib/meals/usual-foods.ts";
import { planSeed } from "../lib/plan/seed.ts";
import type { PlanSeed } from "../lib/plan/types.ts";
import type { Db } from "./open.ts";
import { foods, foodSources, planSessions, planWeeks, usualMeals, users } from "./schema.ts";

/** Creates the only user on first start, and follows a changed username after that. */
export function ensureUser(db: Db, username: string, now = Date.now()): number {
  const existing = db.select().from(users).orderBy(asc(users.userId)).limit(1).get();
  if (!existing) {
    return db.insert(users).values({ username, createdAt: now }).returning().get().userId;
  }
  if (existing.username !== username) {
    db.update(users).set({ username }).where(eq(users.userId, existing.userId)).run();
  }
  return existing.userId;
}

/**
 * Adds whatever part of the plan is missing. Rows that already exist are left exactly as
 * they are, so this is safe on every start. Weeks are only added the first time: their
 * dates change when I repeat one.
 */
export function seedPlan(db: Db, userId: number, plan: PlanSeed = planSeed): void {
  db.transaction((tx) => {
    const isNew = !tx.select().from(planWeeks).where(eq(planWeeks.userId, userId)).limit(1).get();
    for (const { sessions, ...week } of plan.weeks) {
      if (isNew) {
        tx.insert(planWeeks)
          .values({ userId, ...week })
          .run();
      }
      for (const { key, originalText, ...original } of sessions) {
        tx.insert(planSessions)
          .values({
            userId,
            seedKey: key,
            originalText,
            ...original,
            planDate: original.date,
            original,
          })
          .onConflictDoNothing()
          .run();
      }
    }
  });
}

/** Adds usual foods that aren't there yet. Foods I have edited or renamed stay as they are. */
export function seedFoods(db: Db, userId: number): void {
  db.transaction((tx) => {
    for (const { perUnit, ...food } of USUAL_FOODS) {
      tx.insert(foods)
        .values({ userId, ...food, ...perUnit })
        .onConflictDoNothing()
        .run();
    }
  });
}

/**
 * Fills the food lists and usual meals once, on the first start that has them. After that
 * they are mine: a food I took off a list must not come back.
 */
export function seedDay(db: Db, userId: number): void {
  db.transaction((tx) => {
    if (tx.select().from(usualMeals).where(eq(usualMeals.userId, userId)).limit(1).get()) return;
    const ids = new Map(
      tx
        .select({ id: foods.id, key: foods.seedKey })
        .from(foods)
        .where(eq(foods.userId, userId))
        .all()
        .map(({ id, key }) => [key, id]),
    );
    for (const { key, days = null, ...source } of DEFAULT_SOURCES) {
      tx.insert(foodSources)
        .values({ userId, foodId: ids.get(key)!, days, ...source })
        .run();
    }
    DEFAULT_USUAL_MEALS.forEach(({ key, days = null, items, ...meal }, position) => {
      tx.insert(usualMeals)
        .values({
          userId,
          seedKey: key,
          position,
          days,
          ...meal,
          items: items.map(([food, quantity]) => ({ foodId: ids.get(food)!, quantity })),
        })
        .run();
    });
  });
}
