"use client";

import { useState } from "react";

const show = (value: number | null) =>
  value === null ? "" : String(Math.round(value * 100) / 100);

/** Keeps what I type, such as "1.", while passing on real numbers only. */
export function NumberInput(props: {
  value: number | null;
  onChange: (value: number | null) => void;
  label?: string;
  id?: string;
}) {
  const { value, onChange, label, id } = props;
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      id={id}
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      value={typing ?? show(value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => setTyping(null)}
      onChange={(event) => {
        const text = event.target.value.replace(",", ".");
        if (!/^\d*\.?\d*$/.test(text)) return;
        setTyping(text);
        onChange(text === "" || text === "." ? null : Number(text));
      }}
    />
  );
}
