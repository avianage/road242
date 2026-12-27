import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "../../components/shell.tsx";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { getFoods } from "../../server/meals.ts";

export const metadata: Metadata = { title: "Your foods" };

export default async function FoodsPage() {
  const userId = await requireUser();
  const foods = getFoods(getDb(), userId);
  return (
    <Shell current="/meals">
      <h1>Your foods</h1>
      <p className="muted">
        These estimates are used before the AI&apos;s. Meals you&apos;ve already saved don&apos;t
        change when you edit them.
      </p>
      <ul className="meal-list foods">
        {foods.map((food) => (
          <li key={food.id}>
            <Link href={`/foods/${food.id}`} className="meal-link">
              <strong>{food.name}</strong>
              <span className="muted">
                1 {food.unit}
                {food.isDry ? `, ${food.gramsPerUnit} g dry` : ""}: {Math.round(food.perUnit.kcal)}{" "}
                kcal, {Math.round(food.perUnit.proteinG * 10) / 10} g protein
              </span>
            </Link>
            <span className="muted">{food.isEdited ? "Yours" : "Estimate"}</span>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
