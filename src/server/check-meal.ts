import type { Db } from "../db/open.ts";
import type { MealProvider } from "./ai/provider.ts";
import { recogniseMeal } from "./ai/recognise.ts";
import { finishCheck, getFoods, getMeal, startCheck } from "./meals.ts";

/**
 * Asks the AI what is in a draft. The photo and note are already saved, and the outcome is
 * stored too, so it doesn't matter if the phone has gone away by the time it finishes.
 */
export async function checkMeal(
  db: Db,
  userId: number,
  mealId: number,
  note: string,
  provider: MealProvider,
  loadPhoto: (name: string) => Promise<Buffer>,
): Promise<void> {
  const startedAt = Date.now();
  if (!startCheck(db, userId, mealId, note, startedAt)) return;
  const photoName = getMeal(db, userId, mealId)?.photo ?? null;
  let photo: Buffer | null = null;
  try {
    photo = photoName ? await loadPhoto(photoName) : null;
  } catch {
    finishCheck(db, userId, mealId, startedAt, { ok: false, failure: "interrupted" }, false);
    return;
  }
  const outcome = await recogniseMeal(provider, { photo, text: note }, getFoods(db, userId));
  finishCheck(db, userId, mealId, startedAt, outcome, provider.isPractice);
}
