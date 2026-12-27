"use client";

import { useFormStatus } from "react-dom";
import { toggleSession } from "../server/training-actions.ts";

function Button({ title, done }: { title: string; done: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      className="done"
      type="submit"
      data-done={done}
      aria-label={done ? `Done: ${title}. Tap to undo.` : `Mark done: ${title}`}
      disabled={pending}
    >
      {done && (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8.5 6.5 12 13 4.5" />
        </svg>
      )}
      {done ? "Done" : "Mark done"}
    </button>
  );
}

export function DoneButton({ id, title, done }: { id: number; title: string; done: boolean }) {
  return (
    <form action={toggleSession}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="done" value={String(!done)} />
      <Button title={title} done={done} />
    </form>
  );
}
