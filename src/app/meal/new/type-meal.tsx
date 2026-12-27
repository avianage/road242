"use client";

import { useActionState } from "react";
import { Submit } from "../../../components/form.tsx";
import { EMPTY_FORM } from "../../../lib/forms.ts";
import { typeMeal } from "../../../server/meal-actions.ts";

export function TypeMeal() {
  const [state, action] = useActionState(typeMeal, EMPTY_FORM);
  return (
    <form action={action} className="stack">
      <div className="field">
        <label htmlFor="text">What did you eat?</label>
        <div className="input">
          <textarea
            id="text"
            name="text"
            rows={4}
            maxLength={500}
            placeholder="3 rotis, 1 katori dal and 200 g curd"
            defaultValue={state.values.text}
            autoFocus
          />
        </div>
        {state.errors.text && (
          <p className="error" role="alert">
            {state.errors.text}
          </p>
        )}
        <p className="hint">
          Foods in your list are added without using the AI. Nothing counts until you save it.
        </p>
      </div>
      <Submit busy="Reading">Continue</Submit>
    </form>
  );
}
