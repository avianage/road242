// Reads "2 rotis, 1 katori dal and 200 g curd" with my foods table, without any AI.
import { findFood } from "./foods.ts";
import { wholeMealShare, withoutShare } from "./share.ts";
import type { Food, MealItem } from "./types.ts";
import { foodKey, isWeight, readNumber, unitKey } from "./words.ts";

const UNITS = new Set([
  "piece",
  "katori",
  "plate",
  "bowl",
  "glass",
  "cup",
  "spoon",
  "scoop",
  "slice",
  "serving",
  "g",
  "ml",
]);

export type TypedItem = {
  item: MealItem;
  /** True when the food and its portion were both understood, so nothing is guessed. */
  isCertain: boolean;
};

function readPart(part: string, foods: Food[]): TypedItem | null {
  let words = part
    .trim()
    .replace(/^(i\s+)?(ate|had)\s+/i, "")
    .replace(/(\d)\s*(g|gm|gms|grams?|ml)\b/gi, "$1 $2")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return null;

  let quantity = readNumber(words[0]);
  if (quantity !== null && words.length > 1) {
    words = words.slice(1);
    if (["a", "an"].includes(words[0].toLowerCase())) words = words.slice(1);
  } else {
    const last = words.length > 1 ? readNumber(words[words.length - 1].replace(/^x/i, "")) : null;
    if (last !== null) words = words.slice(0, -1);
    quantity = last;
  }

  let unit: string | null = null;
  const first = words[0] ? unitKey(words[0], "") : "";
  if (words.length > 1 && UNITS.has(first)) {
    unit = first;
    words = words.slice(words[1].toLowerCase() === "of" ? 2 : 1);
  }
  const name = words.join(" ");
  if (!foodKey(name)) return null;

  const count = quantity ?? 1;
  const blank = { servedQuantity: null, confidence: "high" as const, question: null };
  const food = findFood(foods, name);
  if (!food) {
    return {
      isCertain: false,
      item: {
        ...blank,
        name: name[0].toUpperCase() + name.slice(1),
        quantity: count,
        unit: unit ?? "serving",
        gramsPerUnit: unit && isWeight(unit) ? 1 : null,
        perUnit: null,
        source: "me",
      },
    };
  }
  const byWeight = unit !== null && isWeight(unit);
  return {
    isCertain: unit === null || byWeight || unitKey(unit, name) === unitKey(food.unit, food.name),
    item: {
      ...blank,
      name: food.name,
      quantity: byWeight ? count / food.gramsPerUnit : count,
      unit: food.unit,
      gramsPerUnit: food.gramsPerUnit,
      perUnit: food.perUnit,
      source: "table",
    },
  };
}

export function readTypedMeal(text: string, foods: Food[]): TypedItem[] {
  const share = wholeMealShare(text) ?? 1;
  return withoutShare(text)
    .split(/[,;+&\n]|\.(?=\s|$)|\s(?:and|with)\s/i)
    .map((part) => readPart(part, foods))
    .filter((read) => read !== null)
    .map(({ item, isCertain }) => ({
      isCertain,
      item:
        share === 1
          ? item
          : { ...item, servedQuantity: item.quantity, quantity: item.quantity * share },
    }));
}
