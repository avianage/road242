// Finding foods in my own table and learning from my corrections.
import { sameNutrition, scale } from "./totals.ts";
import type { Food, MealItem, Nutrition } from "./types.ts";
import { foodKey, isWeight, unitKey } from "./words.ts";

/**
 * Matches a whole name or alias, never part of one: "chicken biryani" must not turn into
 * "biryani".
 */
export function findFood<F extends Pick<Food, "name" | "aliases">>(
  foods: F[],
  name: string,
): F | null {
  const key = foodKey(name);
  if (!key) return null;
  return (
    foods.find((food) => foodKey(food.name) === key) ??
    foods.find((food) => food.aliases.some((alias) => foodKey(alias) === key)) ??
    null
  );
}

const sameUnit = (food: Food, unit: string, name: string) =>
  unitKey(unit, name) === unitKey(food.unit, food.name);

/**
 * My table's nutrition for one of the item's units. When the units differ, say a plate
 * against a katori, it goes by weight. Null when the two can't be compared.
 */
export function tableNutrition(
  food: Food,
  item: Pick<MealItem, "name" | "unit" | "gramsPerUnit">,
): Pick<Food, "unit" | "perUnit" | "gramsPerUnit"> | null {
  if (sameUnit(food, item.unit, item.name)) {
    return { unit: food.unit, perUnit: food.perUnit, gramsPerUnit: food.gramsPerUnit };
  }
  if (food.isDry || !item.gramsPerUnit) return null;
  return {
    unit: item.unit,
    perUnit: scale(food.perUnit, item.gramsPerUnit / food.gramsPerUnit),
    gramsPerUnit: item.gramsPerUnit,
  };
}

/** Swaps in my table's numbers when the food is known. The portion stays as it was. */
export function useTable(item: MealItem, foods: Food[]): MealItem {
  const food = findFood(foods, item.name);
  const known = food && tableNutrition(food, item);
  return known ? { ...item, ...known, name: food.name, source: "table" } : item;
}

export type FoodChange = {
  /** Null for a food that isn't in the table yet. */
  foodId: number | null;
  name: string;
  unit: string;
  gramsPerUnit: number;
  isDry: boolean;
  perUnit: Nutrition;
};

/**
 * What to remember from a saved item, or null. `before` is the nutrition the item had when
 * it was opened, or null if it is new to this meal. A new item, such as one in a repeated
 * meal, only counts as a correction if I typed its numbers.
 */
export function learnFrom(
  item: MealItem,
  before: Nutrition | null,
  foods: Food[],
): FoodChange | null {
  if (!item.perUnit) return null;
  if (before ? sameNutrition(before, item.perUnit) : item.source !== "me") return null;

  const food = findFood(foods, item.name);
  const known = food && tableNutrition(food, item);
  if (known && sameNutrition(known.perUnit, item.perUnit)) return null;

  const grams = item.gramsPerUnit ?? (isWeight(item.unit) ? 1 : null);
  if (!food) {
    return {
      foodId: null,
      name: item.name,
      unit: item.unit,
      gramsPerUnit: grams ?? 100,
      isDry: false,
      perUnit: item.perUnit,
    };
  }
  const base = { foodId: food.id, name: food.name };
  if (sameUnit(food, item.unit, item.name)) {
    const { unit, isDry, gramsPerUnit } = food;
    return { ...base, unit, isDry, gramsPerUnit: grams ?? gramsPerUnit, perUnit: item.perUnit };
  }
  if (known && grams) {
    // Keep the table's own portion and convert the corrected numbers to it.
    const { unit, isDry, gramsPerUnit } = food;
    return {
      ...base,
      unit,
      isDry,
      gramsPerUnit,
      perUnit: scale(item.perUnit, gramsPerUnit / grams),
    };
  }
  return {
    ...base,
    unit: item.unit,
    isDry: false,
    gramsPerUnit: grams ?? food.gramsPerUnit,
    perUnit: item.perUnit,
  };
}
