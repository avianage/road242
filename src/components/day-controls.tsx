"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toClock } from "../lib/day/schedule.ts";
import { SLOT_NAMES, SLOTS, type SlotId } from "../lib/day/types.ts";
import { moveMeal, setRunTime } from "../server/day-actions.ts";

type Action = (form: FormData) => Promise<void>;

/** One tap, one change. */
export function TapButton(props: {
  action: Action;
  values: Record<string, string | number>;
  className?: string;
  label?: string;
  pressed?: boolean;
  children: ReactNode;
}) {
  const { action, values, ...button } = props;
  return (
    <form action={action}>
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Tap {...button} />
    </form>
  );
}

function Tap(props: {
  className?: string;
  label?: string;
  pressed?: boolean;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={props.className ?? "secondary small"}
      aria-label={props.label}
      aria-pressed={props.pressed}
      disabled={pending}
    >
      {props.children}
    </button>
  );
}

export function RunTime({ date, start }: { date: string; start: number }) {
  const [isPending, startChange] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function change(value: string, delay = 0) {
    clearTimeout(timer.current);
    if (!value) return;
    timer.current = setTimeout(() => {
      const form = new FormData();
      form.set("date", date);
      form.set("start", value);
      startChange(() => setRunTime(form));
    }, delay);
  }

  return (
    <div className="run-time" aria-busy={isPending}>
      <button
        type="button"
        className="secondary small"
        aria-label="Run 30 minutes earlier"
        disabled={isPending || start - 30 < 240}
        onClick={() => change(toClock(start - 30))}
      >
        −30 min
      </button>
      <input
        key={start}
        type="time"
        aria-label="Run time"
        defaultValue={toClock(start)}
        onChange={(event) => change(event.target.value, 700)}
      />
      <button
        type="button"
        className="secondary small"
        aria-label="Run 30 minutes later"
        disabled={isPending || start + 30 > 1380}
        onClick={() => change(toClock(start + 30))}
      >
        +30 min
      </button>
    </div>
  );
}

export function MealSlot(props: { date: string; mealId: number; slot: SlotId | null }) {
  const [isPending, startChange] = useTransition();
  return (
    <select
      key={props.slot}
      aria-label="Which meal this was"
      defaultValue={props.slot ?? ""}
      disabled={isPending}
      onChange={(event) => {
        const form = new FormData();
        form.set("date", props.date);
        form.set("id", String(props.mealId));
        form.set("slot", event.target.value);
        startChange(() => moveMeal(form));
      }}
    >
      {props.slot === null && <option value="">Not a meal</option>}
      {SLOTS.map((slot) => (
        <option key={slot} value={slot}>
          {SLOT_NAMES[slot]}
        </option>
      ))}
    </select>
  );
}

/** Asks for friendlier wording after the page is on screen. Nothing waits for it. */
export function AskForWording() {
  const router = useRouter();
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/day/words", { method: "POST", signal: stop.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((answer: { isNew?: boolean } | null) => {
        if (answer?.isNew) router.refresh();
      })
      .catch(() => {});
    return () => stop.abort();
  }, [router]);
  return null;
}
