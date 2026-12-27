"use client";

import { useState } from "react";
import { removeMeal } from "../server/meal-actions.ts";

export function DeleteMeal({ id, isSaved }: { id: number; isSaved: boolean }) {
  const [isAsking, setIsAsking] = useState(false);
  const what = isSaved ? "meal" : "draft";
  if (!isAsking) {
    return (
      <button type="button" className="quiet" onClick={() => setIsAsking(true)}>
        Delete this {what}
      </button>
    );
  }
  return (
    <form action={removeMeal} className="confirm">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={isSaved ? "meals" : "today"} />
      <p>Delete this {what} and its photo for good?</p>
      <button type="submit" className="danger">
        Delete
      </button>
      <button type="button" className="secondary" onClick={() => setIsAsking(false)}>
        Keep it
      </button>
    </form>
  );
}
