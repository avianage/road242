"use client";

import { useActionState } from "react";
import { Field, Submit } from "../../components/form.tsx";
import { EMPTY_FORM } from "../../lib/forms.ts";
import { saveRace } from "../../server/training-actions.ts";

export function RaceForm({ date }: { date: string | null }) {
  const [state, action] = useActionState(saveRace, EMPTY_FORM);
  return (
    <form action={action} className="stack race-form" noValidate>
      <fieldset>
        <legend>Marathon race</legend>
        <Field
          name="raceDate"
          label="Booked race date"
          type="date"
          state={state}
          initial={date}
          hint="Leave empty until you have booked. The marathon moves to this date and stays there. Other weeks don't move."
        />
        <Submit busy="Saving">Save race date</Submit>
        <p className="saved" role="status">
          {state.saved ? "Saved." : ""}
        </p>
      </fieldset>
    </form>
  );
}
