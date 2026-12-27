import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Shell } from "../../../components/shell.tsx";
import { requireUser } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { getFoods } from "../../../server/meals.ts";
import { FoodForm } from "./food-form.tsx";

export const metadata: Metadata = { title: "Edit food" };

export default async function FoodPage(props: PageProps<"/foods/[id]">) {
  const userId = await requireUser();
  const { id } = await props.params;
  const food = getFoods(getDb(), userId).find((one) => one.id === Number(id));
  if (!food) notFound();
  return (
    <Shell current="/meals">
      <h1>{food.name}</h1>
      <FoodForm food={food} />
    </Shell>
  );
}
