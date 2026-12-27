import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckMeal, WatchCheck } from "../../../components/check-meal.tsx";
import { DeleteMeal } from "../../../components/delete-meal.tsx";
import { MealEditor } from "../../../components/meal-editor.tsx";
import { Shell } from "../../../components/shell.tsx";
import { FAILURES } from "../../../lib/meals/failure.ts";
import { readTypedMeal } from "../../../lib/meals/typed.ts";
import { requireUser } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { editorData } from "../../../server/editor-data.ts";
import { getMeal } from "../../../server/meals.ts";

export const metadata: Metadata = { title: "Meal" };

export default async function MealPage(props: PageProps<"/meal/[id]">) {
  const userId = await requireUser();
  const db = getDb();
  const [{ id }, search] = await Promise.all([props.params, props.searchParams]);
  const meal = /^\d+$/.test(id) ? getMeal(db, userId, Number(id)) : null;
  if (!meal) notFound();

  const isSaved = meal.status === "saved";
  const isTyped = meal.photo === null;
  const byHand = search.by === "hand";
  const isChecking = !isSaved && meal.step === "checking";
  const canCheck = !isSaved && (meal.step === "failed" || (meal.step === "new" && !byHand));
  const showEditor = isSaved || meal.step === "ready" || meal.step === "failed" || byHand;
  const data = editorData(db, userId, meal.id);
  // A typed meal the AI couldn't check still starts with the foods I already know.
  const items =
    meal.items.length || !isTyped
      ? meal.items
      : readTypedMeal(meal.note, data.foods).map(({ item }) => ({ ...item, id: null }));

  return (
    <Shell>
      <h1>{isSaved ? "Edit meal" : showEditor ? "Check your meal" : "New meal"}</h1>
      {meal.photo && (
        // eslint-disable-next-line @next/next/no-img-element -- private photo, never optimised or cached
        <img className="meal-photo" src={`/api/meals/${meal.id}/photo`} alt="Your meal" />
      )}
      {meal.isSample && !isSaved && meal.step === "ready" && (
        <p className="notice">
          These foods are made up. Practice mode doesn&apos;t look at your photo.
        </p>
      )}
      {meal.note && (isSaved || meal.step === "ready") && (
        <p className="meal-note">“{meal.note}”</p>
      )}
      {isChecking && <WatchCheck />}
      {!isSaved && meal.step === "failed" && meal.failure && (
        <p className="notice" role="alert">
          {FAILURES[meal.failure]} Your draft is saved.
        </p>
      )}
      {canCheck && (
        <CheckMeal
          key={meal.step}
          mealId={meal.id}
          note={meal.note}
          isTyped={isTyped}
          isRetry={meal.step === "failed"}
          autoStart={isTyped && meal.step === "new"}
        />
      )}
      {meal.step === "new" && !isSaved && !byHand && !isTyped && (
        <p>
          <a className="text-link" href={`/meal/${meal.id}?by=hand`}>
            Add the food myself
          </a>
        </p>
      )}
      {showEditor && !isChecking && (
        <MealEditor
          key={`${meal.step}-${byHand}`}
          {...data}
          initialItems={items}
          initialDate={meal.date}
          note={meal.note}
          isSaved={isSaved}
        />
      )}
      <DeleteMeal id={meal.id} isSaved={isSaved} />
    </Shell>
  );
}
