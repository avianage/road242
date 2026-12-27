"use client";

import { useActionState } from "react";
import { Field, Submit } from "../../components/form.tsx";
import type { DayTimes } from "../../lib/day/defaults.ts";
import { toClock } from "../../lib/day/schedule.ts";
import { EMPTY_FORM } from "../../lib/forms.ts";
import { saveTimesForm } from "../../server/day-actions.ts";

export function TimesForm({ times }: { times: DayTimes }) {
  const [state, action] = useActionState(saveTimesForm, EMPTY_FORM);
  const field = (name: keyof DayTimes, label: string) => (
    <Field name={name} label={label} type="time" state={state} initial={toClock(times[name])} />
  );
  return (
    <form action={action} className="stack" noValidate>
      <div className="pair">
        {field("breakfast", "Breakfast")}
        {field("lunch", "Lunch")}
      </div>
      <div className="pair">
        {field("run", "Run")}
        {field("longRun", "Long run")}
      </div>
      <div className="pair">{field("dinner", "Dinner")}</div>
      <p className="hint">
        The food before a run is 45 minutes before it, and the food after it 30 minutes after you
        finish.
      </p>
      <Submit busy="Saving">Save times</Submit>
      <p className="saved" role="status">
        {state.saved ? "Saved." : ""}
      </p>
    </form>
  );
}
