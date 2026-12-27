"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "../lib/forms.ts";

export function Field(props: {
  name: string;
  label: string;
  state: FormState;
  initial?: string | number | null;
  unit?: string;
  hint?: ReactNode;
  type?: string;
  step?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { name, label, state, initial, unit, hint, type = "number", step, placeholder } = props;
  const error = state.errors[name];
  const described = [error && `${name}-error`, hint && `${name}-hint`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="input">
        <input
          id={name}
          name={name}
          type={type}
          inputMode={type === "number" ? "decimal" : undefined}
          step={type === "number" ? (step ?? "1") : undefined}
          defaultValue={state.values[name] ?? initial ?? ""}
          placeholder={placeholder}
          autoFocus={props.autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
        />
        {unit && <span className="unit">{unit}</span>}
      </div>
      {error && (
        <p className="error" id={`${name}-error`}>
          {error}
        </p>
      )}
      {hint && (
        <p className="hint" id={`${name}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Submit({ children, busy }: { children: ReactNode; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="primary" type="submit" disabled={pending}>
      {pending ? busy : children}
    </button>
  );
}
