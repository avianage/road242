// Meal arithmetic. Plain functions, used by both the screen and the server.
import { NO_FOOD, type MealItem, type Nutrition } from "./types.ts";

export function add(a: Nutrition, b: Nutrition): Nutrition {
  return {
    kcal: a.kcal + b.kcal,
    proteinG: a.proteinG + b.proteinG,
    carbsG: a.carbsG + b.carbsG,
    fatG: a.fatG + b.fatG,
  };
}

export function scale(n: Nutrition, by: number): Nutrition {
  return {
    kcal: n.kcal * by,
    proteinG: n.proteinG * by,
    carbsG: n.carbsG * by,
    fatG: n.fatG * by,
  };
}

export function itemTotal(item: Pick<MealItem, "quantity" | "perUnit">): Nutrition {
  return item.perUnit ? scale(item.perUnit, item.quantity) : NO_FOOD;
}

export function mealTotal(items: Pick<MealItem, "quantity" | "perUnit">[]): Nutrition {
  return items.map(itemTotal).reduce(add, NO_FOOD);
}

/** Only for showing. Sums are always made from the exact numbers. */
export function rounded(n: Nutrition): Nutrition {
  return {
    kcal: Math.round(n.kcal),
    proteinG: Math.round(n.proteinG),
    carbsG: Math.round(n.carbsG),
    fatG: Math.round(n.fatG),
  };
}

/** Two sets of numbers that would look the same on screen. */
export function sameNutrition(a: Nutrition, b: Nutrition): boolean {
  return (
    Math.abs(a.kcal - b.kcal) < 0.5 &&
    Math.abs(a.proteinG - b.proteinG) < 0.05 &&
    Math.abs(a.carbsG - b.carbsG) < 0.05 &&
    Math.abs(a.fatG - b.fatG) < 0.05
  );
}

/**
 * The one question worth asking: about the unsure item that adds the most calories, since
 * a wrong portion there moves the totals most.
 */
export function itemToAskAbout(items: MealItem[]): number | null {
  let best: number | null = null;
  items.forEach((item, index) => {
    if (item.confidence !== "low" || !item.question) return;
    if (best === null || itemTotal(item).kcal > itemTotal(items[best]).kcal) best = index;
  });
  return best;
}
