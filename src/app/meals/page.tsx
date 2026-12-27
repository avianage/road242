import type { Metadata } from "next";
import Link from "next/link";
import { DraftList, MealList } from "../../components/meal-list.tsx";
import { Shell } from "../../components/shell.tsx";
import { addDays, formatDate } from "../../lib/dates.ts";
import { rounded } from "../../lib/meals/totals.ts";
import { todayInIndia } from "../../lib/today.ts";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { eatenByDay, getDrafts, getSavedSince } from "../../server/meals.ts";

export const metadata: Metadata = { title: "Meals" };

const DAYS = 30;

export default async function MealsPage() {
  const userId = await requireUser();
  const db = getDb();
  const today = todayInIndia();
  const saved = getSavedSince(db, userId, addDays(today, -DAYS));
  const days = [...eatenByDay(saved)];
  return (
    <Shell current="/meals">
      <h1>Meals</h1>
      <p className="muted">
        The last {DAYS} days. All numbers are estimates.{" "}
        <Link className="text-link" href="/foods">
          Your foods
        </Link>
      </p>
      <DraftList drafts={getDrafts(db, userId)} />
      {days.length === 0 && <p className="empty">No meals saved yet. Add one from Today.</p>}
      {days.map(([date, eaten]) => {
        const total = rounded(eaten);
        return (
          <section key={date} id={date} aria-label={formatDate(date)}>
            <div className="row day-head">
              <h2>{date === today ? "Today" : formatDate(date)}</h2>
              <p>
                <strong>{total.proteinG} g</strong> protein, {total.kcal.toLocaleString("en-IN")}{" "}
                kcal
              </p>
            </div>
            <MealList meals={saved.filter((meal) => meal.date === date)} />
          </section>
        );
      })}
    </Shell>
  );
}
