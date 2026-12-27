"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/** The note and the button that asks the AI. Used for a new draft and to try again. */
export function CheckMeal(props: {
  mealId: number;
  note: string;
  isTyped: boolean;
  isRetry: boolean;
  /** A new typed meal has nothing left to add, so it is checked straight away. */
  autoStart: boolean;
}) {
  const { mealId, isTyped, isRetry, autoStart } = props;
  const router = useRouter();
  const [note, setNote] = useState(props.note);
  const [state, setState] = useState<"idle" | "starting" | "failed">(
    autoStart ? "starting" : "idle",
  );
  const started = useRef(false);

  const start = useCallback(
    async (text: string) => {
      setState("starting");
      try {
        const response = await fetch(`/api/meals/${mealId}/check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: text }),
        });
        if (!response.ok) throw new Error();
        router.refresh();
      } catch {
        setState("failed");
      }
    },
    [mealId, router],
  );

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    void start(props.note);
  }, [autoStart, start, props.note]);

  if (state === "starting") return <Waiting />;
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void start(note);
      }}
    >
      <div className="field">
        <label htmlFor="note">{isTyped ? "What you ate" : "Note, if it helps"}</label>
        <div className="input">
          <textarea
            id="note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={isTyped ? undefined : "Office lunch, ate half"}
          />
        </div>
      </div>
      {state === "failed" && (
        <p className="error" role="alert">
          Couldn&apos;t reach your server. Your meal is saved as a draft, so try again.
        </p>
      )}
      <button type="submit" className={isRetry ? "secondary" : "primary"}>
        {isRetry ? "Try again" : "Check this meal"}
      </button>
    </form>
  );
}

function Waiting() {
  return (
    <p className="waiting" role="status">
      Working out what&apos;s in it. You can close the app, and it will be here when you come back.
    </p>
  );
}

/** Asks the server again until the check is finished. */
export function WatchCheck() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(timer);
  }, [router]);
  return <Waiting />;
}
