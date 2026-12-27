"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { formatDate, type DateKey } from "../lib/dates.ts";
import { EMPTY_FORM, type FormState } from "../lib/forms.ts";
import { formatPace } from "../lib/plan/describe.ts";
import { parseRun } from "../lib/training/forms.ts";
import { hardNeighbours, paceOf } from "../lib/training/sessions.ts";
import type { TrainingSession } from "../lib/training/types.ts";
import { editSession, logLeg, logRun, logWeight, moveSession } from "../server/training-actions.ts";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** Sends a form without React clearing it, so a mistake never loses what I chose. */
function useSend(action: Action) {
  const [state, dispatch, isPending] = useActionState(action, EMPTY_FORM);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => dispatch(form));
  };
  return { state, isPending, onSubmit };
}

function Problem({ children }: { children?: string }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}

/** A row of numbers to tap. */
function Scale(props: {
  name: string;
  legend: string;
  from: number;
  initial: number | null;
  low: string;
  high: string;
  error?: string;
}) {
  const { name, legend, from, initial, low, high, error } = props;
  return (
    <fieldset className="scale">
      <legend>{legend}</legend>
      <div className="scale-options">
        {Array.from({ length: 11 - from }, (_, i) => i + from).map((value) => (
          <label key={value}>
            <input type="radio" name={name} value={value} defaultChecked={value === initial} />
            <span>{value}</span>
          </label>
        ))}
      </div>
      <p className="scale-ends hint">
        <span>{low}</span>
        <span>{high}</span>
      </p>
      <Problem>{error}</Problem>
    </fieldset>
  );
}

function LegFields(props: { initial: { pain: number; isSharp: boolean } | null; error?: string }) {
  return (
    <>
      <Scale
        name="pain"
        legend="Leg pain"
        from={0}
        initial={props.initial?.pain ?? null}
        low="0, none"
        high="10, worst"
        error={props.error}
      />
      <label className="tick">
        <input type="checkbox" name="isSharp" defaultChecked={props.initial?.isSharp} />
        Sharp or swollen
      </label>
    </>
  );
}

function Amount(props: {
  name: string;
  label: string;
  unit: string;
  value: string;
  onChange?: (value: string) => void;
  decimal?: boolean;
}) {
  const { name, label, unit, value, onChange, decimal } = props;
  return (
    <div className="input">
      <input
        name={name}
        aria-label={label}
        inputMode={decimal ? "decimal" : "numeric"}
        autoComplete="off"
        {...(onChange
          ? { value, onChange: (event) => onChange(event.target.value) }
          : { defaultValue: value })}
        onFocus={(event) => event.target.select()}
      />
      <span className="unit">{unit}</span>
    </div>
  );
}

const text = (value: number | null | undefined) => (value ? String(value) : "");

export function RunForm(props: {
  id: number;
  plannedKm: number | null;
  log: { km: number | null; seconds: number | null; effort: number | null } | null;
  leg: { pain: number; isSharp: boolean } | null;
}) {
  const { id, plannedKm, log, leg } = props;
  const { state, isPending, onSubmit } = useSend(logRun);
  const total = log?.seconds ?? null;
  const [km, setKm] = useState(text(log ? log.km : plannedKm));
  const [hours, setHours] = useState(total ? text(Math.floor(total / 3600)) : "");
  const [minutes, setMinutes] = useState(total ? String(Math.floor((total % 3600) / 60)) : "");
  const [seconds, setSeconds] = useState(total ? String(total % 60) : "");
  const typed = parseRun({ km, hours, minutes, seconds, pain: "0" });
  const pace = typed.ok ? paceOf(typed.data.km, typed.data.seconds) : null;
  return (
    <form onSubmit={onSubmit} className="stack">
      <input type="hidden" name="id" value={id} />
      <div className="field">
        <p className="field-label">Distance</p>
        <Amount decimal name="km" label="Distance" unit="km" value={km} onChange={setKm} />
        <Problem>{state.errors.km}</Problem>
      </div>
      <div className="field">
        <p className="field-label">Time</p>
        <div className="time-fields">
          <Amount name="hours" label="Hours" unit="h" value={hours} onChange={setHours} />
          <Amount name="minutes" label="Minutes" unit="min" value={minutes} onChange={setMinutes} />
          <Amount name="seconds" label="Seconds" unit="s" value={seconds} onChange={setSeconds} />
        </div>
        <Problem>{state.errors.time}</Problem>
        <p className="pace" aria-live="polite">
          {pace ? (
            <>
              <strong>{formatPace(pace)}</strong> per km
            </>
          ) : (
            <span className="muted">Your pace appears here.</span>
          )}
        </p>
      </div>
      <Scale
        name="effort"
        legend="Effort"
        from={1}
        initial={log?.effort ?? null}
        low="1, very easy"
        high="10, all out"
        error={state.errors.effort}
      />
      <LegFields initial={leg} error={state.errors.pain} />
      <button className="primary" type="submit" disabled={isPending}>
        {isPending ? "Saving" : "Save run"}
      </button>
      <Problem>
        {state.errors.form ??
          (Object.keys(state.errors).length ? "Not saved. Check the fields above." : undefined)}
      </Problem>
    </form>
  );
}

export function LegForm(props: { date: DateKey; leg: { pain: number; isSharp: boolean } | null }) {
  const { state, isPending, onSubmit } = useSend(logLeg);
  return (
    <form onSubmit={onSubmit} className="stack">
      <input type="hidden" name="date" value={props.date} />
      <LegFields initial={props.leg} error={state.errors.pain ?? state.errors.form} />
      <button className="secondary" type="submit" disabled={isPending}>
        {isPending ? "Saving" : "Save leg"}
      </button>
      <p className="saved" role="status">
        {state.saved && !isPending ? "Saved." : ""}
      </p>
    </form>
  );
}

export function WeightForm({ date, kg }: { date: DateKey; kg: number }) {
  const { state, isPending, onSubmit } = useSend(logWeight);
  return (
    <form onSubmit={onSubmit} className="stack">
      <input type="hidden" name="date" value={date} />
      <div className="add-source">
        <Amount decimal name="kg" label="Weight" unit="kg" value={String(kg)} />
        <button className="secondary" type="submit" disabled={isPending}>
          {isPending ? "Saving" : "Save weight"}
        </button>
      </div>
      <Problem>{state.errors.kg ?? state.errors.form}</Problem>
      <p className="saved" role="status">
        {state.saved && !isPending ? "Saved." : ""}
      </p>
    </form>
  );
}

type Movable = Pick<TrainingSession, "id" | "date" | "title" | "kind" | "isLong" | "skippedAt">;

export function MoveForm(props: {
  session: Movable;
  /** The other sessions, to warn about two hard days together. */
  others: Movable[];
  first: DateKey;
  last: DateKey;
}) {
  const { session, others, first, last } = props;
  const { state, isPending, onSubmit } = useSend(moveSession);
  const [to, setTo] = useState(session.date);
  const isValid = to >= first && to <= last;
  const near = isValid && to !== session.date ? hardNeighbours(others, session, to) : [];
  return (
    <form onSubmit={onSubmit} className="stack">
      <input type="hidden" name="id" value={session.id} />
      <div className="wide-field">
        <label htmlFor="to">New day</label>
        <input
          id="to"
          name="to"
          type="date"
          min={first}
          max={last}
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
      </div>
      {near.length > 0 && (
        <p className="notice" role="status">
          This puts hard days together:{" "}
          {near.map((s) => `${s.title} is on ${formatDate(s.date)}`).join(", and ")}. An easy day
          between them is safer for your leg, but it&apos;s your call.
        </p>
      )}
      <button className="secondary" disabled={isPending || !isValid || to === session.date}>
        {isPending ? "Moving" : near.length ? "Move it anyway" : "Move"}
      </button>
      <Problem>{state.errors.to}</Problem>
    </form>
  );
}

export function EditForm(props: {
  id: number;
  km: number | null;
  canBeEasy: boolean;
  isStrength: boolean;
  isLight: boolean;
  children?: ReactNode;
}) {
  const { id, km, canBeEasy, isStrength, isLight, children } = props;
  const { state, isPending, onSubmit } = useSend(editSession);
  return (
    <form onSubmit={onSubmit} className="stack">
      <input type="hidden" name="id" value={id} />
      {km !== null && <Amount decimal name="km" label="Distance" unit="km" value={String(km)} />}
      {canBeEasy && (
        <label className="tick">
          <input type="checkbox" name="isEasy" />
          Make it an easy run
        </label>
      )}
      {isStrength && (
        <label className="tick">
          <input type="checkbox" name="isLight" defaultChecked={isLight} />
          Light, 2 sets of each
        </label>
      )}
      {children}
      <button className="secondary" type="submit" disabled={isPending}>
        {isPending ? "Saving" : "Save change"}
      </button>
      <Problem>{state.errors.km}</Problem>
    </form>
  );
}
