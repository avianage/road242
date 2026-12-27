"use client";

import { useActionState } from "react";
import { Field, Submit } from "../../components/form.tsx";
import { EMPTY_FORM } from "../../lib/forms.ts";
import { saveWelcome } from "../../server/actions.ts";

export function WelcomeForm({ weightKg }: { weightKg: number }) {
  const [state, action] = useActionState(saveWelcome, EMPTY_FORM);
  return (
    <form action={action} className="stack" noValidate>
      <Field name="heightCm" label="Height" unit="cm" step="0.5" state={state} autoFocus />
      <Field
        name="weightKg"
        label="Weight"
        unit="kg"
        step="0.1"
        state={state}
        initial={weightKg}
        hint="From Strava. Change it if it's out of date."
      />
      <Submit busy="Saving">Save and see today</Submit>
    </form>
  );
}
