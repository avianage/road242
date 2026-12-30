"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addDays, isDateKey } from "../lib/dates.ts";
import { formValues, type FormState } from "../lib/forms.ts";
import { parseMeal } from "../lib/meals/form.ts";
import { readTypedMeal } from "../lib/meals/typed.ts";
import { mealDayInIndia, todayInIndia } from "../lib/today.ts";
import { requireUser } from "./auth.ts";
import { getDb } from "./db.ts";
import { createDraft, deleteMeal, getFoods, saveFood, saveMeal } from "./meals.ts";
import { removePhoto } from "./photos.ts";

/** A typed meal. If my foods table knows all of it, the AI isn't needed. */
export async function typeMeal(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const note = String(form.get("text") ?? "").trim();
  if (!note || note.length > 500) {
    const message = note ? "Keep it under 500 characters." : "Type what you ate.";
    return { errors: { text: message }, values: { text: note }, saved: false };
  }
  const db = getDb();
  const today = todayInIndia();
  const asked = String(form.get("date") ?? "");
  // A chosen day must be real, not in the future, and within the window the editor shows.
  const date =
    isDateKey(asked) && asked <= today && asked >= addDays(today, -30) ? asked : mealDayInIndia();
  const read = readTypedMeal(note, getFoods(db, userId));
  const isKnown = read.length > 0 && read.every((one) => one.isCertain);
  const items = isKnown ? read.map((one) => one.item) : [];
  const id = createDraft(db, userId, { date, note, photo: null, items });
  redirect(`/meal/${id}`);
}

export async function saveMealForm(input: unknown): Promise<{ error: string }> {
  const userId = await requireUser();
  const today = todayInIndia();
  const parsed = parseMeal(input, today);
  if (!parsed.ok) return { error: parsed.error };
  if (saveMeal(getDb(), userId, parsed.data) === null) return { error: "This meal was deleted." };
  revalidatePath("/", "layout");
  redirect(parsed.data.date === today ? "/" : `/meals#${parsed.data.date}`);
}

export async function removeMeal(form: FormData): Promise<void> {
  const userId = await requireUser();
  const photo = deleteMeal(getDb(), userId, Number(form.get("id")));
  if (photo) await removePhoto(photo);
  revalidatePath("/", "layout");
  redirect(form.get("back") === "meals" ? "/meals" : "/");
}

const number = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .min(1, "Enter a number.")
    .transform(Number)
    .pipe(
      z
        .number("Enter a number.")
        .min(min, `Enter ${min} to ${max}.`)
        .max(max, `Enter ${min} to ${max}.`),
    );

const foodForm = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(60, "Use a shorter name."),
  unit: z.string().trim().min(1, "Enter a portion.").max(20, "Use a shorter word."),
  gramsPerUnit: number(5000, 1),
  kcal: number(5000),
  proteinG: number(500),
  carbsG: number(1000),
  fatG: number(500),
});

export async function saveFoodForm(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = foodForm.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { errors, values, saved: false };
  }
  const db = getDb();
  const food = getFoods(db, userId).find((one) => one.id === Number(values.id));
  if (!food) return { errors: { name: "This food no longer exists." }, values, saved: false };
  const { name, unit, gramsPerUnit, ...perUnit } = parsed.data;
  const isSaved = saveFood(db, userId, {
    foodId: food.id,
    name,
    unit,
    gramsPerUnit,
    isDry: food.isDry,
    perUnit,
  });
  if (!isSaved) {
    return { errors: { name: "Another food already has this name." }, values, saved: false };
  }
  revalidatePath("/", "layout");
  redirect("/foods");
}
