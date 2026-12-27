"use client";

import { useActionState } from "react";
import { Field, Submit } from "../../components/form.tsx";
import { EMPTY_FORM } from "../../lib/forms.ts";
import type { Body, TargetSettings } from "../../lib/targets/calculate.ts";
import { saveAllSettings } from "../../server/actions.ts";

export function SettingsForm(props: { body: Body; settings: TargetSettings; maintenance: number }) {
  const { body, settings, maintenance } = props;
  const [state, action] = useActionState(saveAllSettings, EMPTY_FORM);
  const failed = Object.keys(state.errors).length > 0;
  return (
    <form action={action} className="stack" noValidate>
      <fieldset>
        <legend>You</legend>
        <div className="pair">
          <Field
            name="heightCm"
            label="Height"
            unit="cm"
            step="0.5"
            state={state}
            initial={body.heightCm}
          />
          <Field
            name="weightKg"
            label="Weight"
            unit="kg"
            step="0.1"
            state={state}
            initial={body.weightKg}
          />
        </div>
        <Field
          name="birthDate"
          label="Birth date"
          type="date"
          state={state}
          initial={body.birthDate}
        />
      </fieldset>

      <fieldset>
        <legend>Protein a day</legend>
        <div className="pair">
          <Field
            name="proteinMinG"
            label="From"
            unit="g"
            state={state}
            initial={settings.proteinMinG}
          />
          <Field
            name="proteinMaxG"
            label="To"
            unit="g"
            state={state}
            initial={settings.proteinMaxG}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Calories</legend>
        <Field
          name="restDayKcal"
          label="Rest day"
          unit="kcal"
          state={state}
          initial={settings.restDayKcal}
          placeholder={String(maintenance)}
          hint={`Leave empty to use ${maintenance} kcal, worked out from your body and activity. Training is added on top.`}
        />
        <Field
          name="activityFactor"
          label="Activity outside training"
          step="0.05"
          state={state}
          initial={settings.activityFactor}
          hint="1.4 is sitting nearly all day, 1.5 is a desk job with some walking, 1.7 is on your feet."
        />
      </fieldset>

      <fieldset>
        <legend>Carbs and fat</legend>
        <p className="hint">
          Fat is a share of calories and carbs take the rest. Long days are long runs and the day
          before.
        </p>
        <div className="pair">
          <Field
            name="fatPercent"
            label="Fat, normal day"
            unit="%"
            state={state}
            initial={settings.fatPercent}
          />
          <Field
            name="fatPercentLong"
            label="Fat, long day"
            unit="%"
            state={state}
            initial={settings.fatPercentLong}
          />
        </div>
        <div className="pair">
          <Field
            name="carbsG"
            label="Carbs, normal day"
            unit="g"
            state={state}
            initial={settings.carbsG}
            placeholder="Auto"
          />
          <Field
            name="carbsLongG"
            label="Carbs, long day"
            unit="g"
            state={state}
            initial={settings.carbsLongG}
            placeholder="Auto"
          />
        </div>
        <p className="hint">If you set carbs yourself, fat takes the rest, down to 20%.</p>
      </fieldset>

      <fieldset>
        <legend>Fuel during long runs</legend>
        <Field
          name="fuelAfterMin"
          label="For runs longer than"
          unit="min"
          state={state}
          initial={settings.fuelAfterMin}
        />
        <div className="pair">
          <Field
            name="fuelMinGPerHour"
            label="Carbs from"
            unit="g/h"
            state={state}
            initial={settings.fuelMinGPerHour}
          />
          <Field
            name="fuelMaxGPerHour"
            label="Carbs to"
            unit="g/h"
            state={state}
            initial={settings.fuelMaxGPerHour}
          />
        </div>
      </fieldset>

      <Submit busy="Saving">Save settings</Submit>
      <p className={failed ? "error" : "saved"} role="status">
        {failed ? "Not saved. Check the fields marked above." : state.saved ? "Saved." : ""}
      </p>
    </form>
  );
}
