// Made-up results, for tests and for trying the app without a key. Words in the note
// choose what happens, so every failure can be seen on screen.
import type { FailureKind } from "../../lib/meals/failure.ts";
import { ProviderError, type MealInput, type MealProvider } from "./provider.ts";
import type { RecognisedMeal } from "./schema.ts";

type Item = RecognisedMeal["items"][number];

const item = (
  name: string,
  quantity_served: number,
  unit: string,
  grams_per_unit: number,
  [kcal_per_unit, protein_g_per_unit, carbs_g_per_unit, fat_g_per_unit]: number[],
  extra: Partial<Item> = {},
): Item => ({
  name,
  quantity_served,
  unit,
  share_eaten: 1,
  grams_per_unit,
  kcal_per_unit,
  protein_g_per_unit,
  carbs_g_per_unit,
  fat_g_per_unit,
  confidence: "high",
  question: "",
  ...extra,
});

const THALI: Item[] = [
  item("Chapati", 4, "chapati", 45, [130, 4, 24, 2], {
    confidence: "low",
    question: "How many rotis?",
  }),
  item("Dal", 1, "katori", 150, [160, 9, 22, 4]),
  item("Bhindi sabzi", 1, "katori", 120, [110, 2.5, 9, 7], {
    confidence: "low",
    question: "How full was the bhindi katori?",
  }),
  item("Curd", 1, "katori", 100, [65, 3.5, 5, 3.5], { confidence: "medium" }),
];

const FAILURE_WORDS: [string, FailureKind][] = [
  ["test-limit-day", "rate-limit-day"],
  ["test-limit", "rate-limit-minute"],
  ["test-timeout", "timeout"],
  ["test-network", "network"],
  ["test-busy", "unavailable"],
];

export function practiceProvider({ delayMs = 0 } = {}): MealProvider & { calls: MealInput[] } {
  const calls: MealInput[] = [];
  return {
    isPractice: true,
    calls,
    async recognise(input) {
      calls.push(input);
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      const failure = FAILURE_WORDS.find(([word]) => input.text.includes(word));
      if (failure) throw new ProviderError(failure[1], "practice failure");
      if (input.text.includes("test-invalid")) return '{"items": [{"name": "Dal"}]}';
      if (input.text.includes("test-empty")) return '{"items": []}';
      const half = /\bhalf\b/i.test(input.text);
      const items = THALI.map((one) => (half ? { ...one, share_eaten: 0.5 } : one));
      return JSON.stringify({ items } satisfies RecognisedMeal);
    },
  };
}
