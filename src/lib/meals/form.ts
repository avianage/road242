import { z } from "zod";
import { isDateKey, type DateKey } from "../dates.ts";

const amount = (max: number) => z.number().min(0).max(max);

const nutrition = z.object({
  kcal: amount(5000),
  proteinG: amount(500),
  carbsG: amount(1000),
  fatG: amount(500),
});

const item = z.object({
  id: z.number().int().nullable(),
  name: z.string().trim().min(1).max(60),
  quantity: z.number().positive().max(5000),
  unit: z.string().trim().min(1).max(20),
  gramsPerUnit: z.number().positive().max(5000).nullable(),
  perUnit: nutrition,
  servedQuantity: z.number().positive().nullable(),
  confidence: z.enum(["low", "medium", "high"]),
  question: z.string().nullable(),
  source: z.enum(["table", "model", "me"]),
});

const meal = z.object({
  id: z.number().int().nullable(),
  date: z.string().refine(isDateKey),
  note: z.string().max(500),
  items: z.array(item).min(1).max(40),
});

export type MealForm = z.infer<typeof meal>;
export type MealDraftItem = Omit<MealForm["items"][number], "perUnit"> & {
  perUnit: z.infer<typeof nutrition> | null;
};

/** Checks what the editor sends. The message is for the screen. */
export function parseMeal(
  input: unknown,
  today: DateKey,
): { ok: true; data: MealForm } | { ok: false; error: string } {
  const parsed = meal.safeParse(input);
  if (parsed.success) {
    return parsed.data.date > today
      ? { ok: false, error: "A meal can't be in the future." }
      : { ok: true, data: parsed.data };
  }
  const { path } = parsed.error.issues[0];
  if (path[0] === "date") return { ok: false, error: "Choose a date." };
  if (path[0] !== "items" || typeof path[1] !== "number") {
    return { ok: false, error: "Add at least one food." };
  }
  const name = (input as MealForm).items[path[1]]?.name?.trim();
  if (!name) return { ok: false, error: "Give every food a name." };
  return path[2] === "quantity"
    ? { ok: false, error: `Check the amount of ${name}.` }
    : { ok: false, error: `Fill in the numbers for ${name}.` };
}
