import type { Db } from "../db/open.ts";
import { addDays } from "../lib/dates.ts";
import { todayInIndia } from "../lib/today.ts";
import { eatenByDay, getFoods, getSavedSince } from "./meals.ts";
import { getSettings } from "./queries.ts";

/** Everything the meal editor needs besides the meal itself. */
export function editorData(db: Db, userId: number, mealId: number | null) {
  const today = todayInIndia();
  const oldestDay = addDays(today, -30);
  const others = getSavedSince(db, userId, oldestDay).filter((meal) => meal.id !== mealId);
  return {
    mealId,
    today,
    oldestDay,
    foods: getFoods(db, userId),
    otherMeals: Object.fromEntries(eatenByDay(others)),
    proteinMin: getSettings(db, userId).proteinMinG,
  };
}
