import type { FailureKind } from "../../lib/meals/failure.ts";
import { useTable } from "../../lib/meals/foods.ts";
import { shareEaten } from "../../lib/meals/share.ts";
import type { Food, MealItem } from "../../lib/meals/types.ts";
import { ProviderError, type MealInput, type MealProvider } from "./provider.ts";
import { recognisedMeal, type RecognisedMeal } from "./schema.ts";

export type Recognised = { ok: true; items: MealItem[] } | { ok: false; failure: FailureKind };

function read(text: string): RecognisedMeal | null {
  try {
    return recognisedMeal.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** Turns the model's answer into what I ate, using my own table where it knows the food. */
export function toItems(meal: RecognisedMeal, note: string, foods: Food[]): MealItem[] {
  return meal.items
    .map((found): MealItem => {
      const share = shareEaten(note, found.share_eaten);
      const item: MealItem = {
        name: found.name,
        quantity: found.quantity_served * share,
        unit: found.unit,
        gramsPerUnit: found.grams_per_unit,
        perUnit: {
          kcal: found.kcal_per_unit,
          proteinG: found.protein_g_per_unit,
          carbsG: found.carbs_g_per_unit,
          fatG: found.fat_g_per_unit,
        },
        servedQuantity: share < 1 ? found.quantity_served : null,
        confidence: found.confidence,
        question: found.confidence === "low" ? found.question.trim() || "How much was it?" : null,
        source: "model",
      };
      return useTable(item, foods);
    })
    .filter((item) => item.quantity > 0);
}

/** One request, and one more only if the first answer was invalid. Never throws. */
export async function recogniseMeal(
  provider: MealProvider,
  input: MealInput,
  foods: Food[],
): Promise<Recognised> {
  try {
    const meal = read(await provider.recognise(input)) ?? read(await provider.recognise(input));
    if (!meal) return { ok: false, failure: "invalid" };
    const items = toItems(meal, input.text, foods);
    return items.length ? { ok: true, items } : { ok: false, failure: "no-food" };
  } catch (error) {
    // Only the kind of failure is logged, never the note or the photo.
    console.error("Meal check failed:", error instanceof ProviderError ? error.message : error);
    return { ok: false, failure: error instanceof ProviderError ? error.kind : "unavailable" };
  }
}
