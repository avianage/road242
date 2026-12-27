import Link from "next/link";
import { mealTotal, rounded } from "../lib/meals/totals.ts";
import { amountLabel } from "../lib/meals/words.ts";
import type { Meal } from "../server/meals.ts";

const summary = (meal: Meal) =>
  meal.items
    .map(({ name, quantity, unit }) => {
      const isCount = name.toLowerCase().includes(unit.toLowerCase());
      return isCount
        ? amountLabel(quantity, name.toLowerCase())
        : `${amountLabel(quantity, unit)} ${name.toLowerCase()}`;
    })
    .join(", ");

export function MealList({ meals }: { meals: Meal[] }) {
  return (
    <ul className="meal-list">
      {meals.map((meal) => {
        const total = rounded(mealTotal(meal.items));
        return (
          <li key={meal.id}>
            <Link href={`/meal/${meal.id}`} className="meal-link">
              <strong>{summary(meal)}</strong>
              <span className="muted">
                {total.proteinG} g protein, {total.kcal} kcal
              </span>
            </Link>
            <Link href={`/meal/new?repeat=${meal.id}`} className="secondary small">
              Repeat
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DraftList({ drafts }: { drafts: Meal[] }) {
  if (!drafts.length) return null;
  return (
    <section aria-labelledby="drafts">
      <h2 id="drafts">Not saved yet</h2>
      <ul className="meal-list">
        {drafts.map((draft) => (
          <li key={draft.id}>
            <Link href={`/meal/${draft.id}`} className="meal-link">
              <strong>
                {draft.items.length ? summary(draft) : draft.note || "Photo of a meal"}
              </strong>
              <span className="muted">
                {draft.step === "checking"
                  ? "Being checked"
                  : draft.step === "failed"
                    ? "Couldn't be checked. Tap to try again or add it yourself."
                    : "Tap to finish. It doesn't count yet."}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
