"use client";

import { useActionState, useState } from "react";
import { Submit } from "../../../components/form.tsx";
import { addDays, formatDate } from "../../../lib/dates.ts";
import { EMPTY_FORM } from "../../../lib/forms.ts";
import { typeMeal } from "../../../server/meal-actions.ts";

export function TypeMeal(props: { today: string; defaultDay: string }) {
  const { today, defaultDay } = props;
  const [state, action] = useActionState(typeMeal, EMPTY_FORM);
  const [date, setDate] = useState(defaultDay);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="date" value={date} />
      <fieldset className="day-picker">
        <legend>Day</legend>
        {[
          { day: addDays(today, -1), label: "Yesterday" },
          { day: today, label: "Today" },
        ].map(({ day, label }) => (
          <button key={day} type="button" aria-pressed={date === day} onClick={() => setDate(day)}>
            {label}
            <small>{formatDate(day)}</small>
          </button>
        ))}
        <input
          type="date"
          aria-label="Another day"
          value={date}
          min={addDays(today, -30)}
          max={today}
          onChange={(event) => event.target.value && setDate(event.target.value)}
        />
      </fieldset>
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
