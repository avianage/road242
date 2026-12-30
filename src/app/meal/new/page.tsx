import type { Metadata } from "next";
import { MealEditor } from "../../../components/meal-editor.tsx";
import { Shell } from "../../../components/shell.tsx";
import { mealDayInIndia, todayInIndia } from "../../../lib/today.ts";
import { requireUser } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { editorData } from "../../../server/editor-data.ts";
import { getMeal } from "../../../server/meals.ts";
import { TypeMeal } from "./type-meal.tsx";

export const metadata: Metadata = { title: "New meal" };

/** Types a meal, or with ?repeat=<id>, starts from a copy of an earlier one. */
export default async function NewMealPage(props: PageProps<"/meal/new">) {
  const userId = await requireUser();
  const db = getDb();
  const { repeat } = await props.searchParams;
  const earlier = typeof repeat === "string" ? getMeal(db, userId, Number(repeat) || 0) : null;
  if (!earlier) {
    return (
      <Shell>
        <h1>Type a meal</h1>
        <TypeMeal today={todayInIndia()} defaultDay={mealDayInIndia()} />
      </Shell>
    );
  }
  return (
    <Shell>
      <h1>Repeat a meal</h1>
      <MealEditor
        {...editorData(db, userId, null)}
        initialItems={earlier.items.map((item) => ({
          ...item,
          id: null,
          servedQuantity: null,
          // Old corrections aren't new ones. They must not undo later edits to my foods.
          source: item.source === "me" ? "model" : item.source,
        }))}
        initialDate={mealDayInIndia()}
        note=""
        isSaved={false}
      />
    </Shell>
  );
}
