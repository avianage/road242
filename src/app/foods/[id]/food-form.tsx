"use client";

import { useActionState } from "react";
import { Field, Submit } from "../../../components/form.tsx";
import { EMPTY_FORM } from "../../../lib/forms.ts";
import type { Food } from "../../../lib/meals/types.ts";
import { saveFoodForm } from "../../../server/meal-actions.ts";

const tidy = (n: number) => Math.round(n * 100) / 100;

export function FoodForm({ food }: { food: Food }) {
  const [state, action] = useActionState(saveFoodForm, EMPTY_FORM);
  const { perUnit } = food;
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="id" value={food.id} />
      <Field name="name" label="Name" type="text" state={state} initial={food.name} />
      <div className="pair">
        <Field name="unit" label="One portion is a" type="text" state={state} initial={food.unit} />
        <Field
          name="gramsPerUnit"
          label={food.isDry ? "It weighs, dry" : "It weighs"}
          unit="g"
          step="0.1"
          state={state}
          initial={tidy(food.gramsPerUnit)}
        />
      </div>
      <p className="hint">Numbers for one portion:</p>
      <div className="pair">
        <Field
          name="proteinG"
          label="Protein"
          unit="g"
          step="0.1"
          state={state}
          initial={tidy(perUnit.proteinG)}
        />
        <Field
          name="kcal"
          label="Calories"
          unit="kcal"
          step="0.1"
          state={state}
          initial={tidy(perUnit.kcal)}
        />
      </div>
      <div className="pair">
        <Field
          name="carbsG"
          label="Carbs"
          unit="g"
          step="0.1"
          state={state}
          initial={tidy(perUnit.carbsG)}
        />
        <Field
          name="fatG"
          label="Fat"
          unit="g"
          step="0.1"
          state={state}
          initial={tidy(perUnit.fatG)}
        />
      </div>
      <Submit busy="Saving">Save food</Submit>
    </form>
  );
}
