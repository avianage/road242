"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { preparePhoto } from "./prepare-photo.ts";

type State =
  | { step: "idle" }
  | { step: "busy"; label: string }
  | { step: "failed"; message: string; photo: Blob };

export function AddMeal() {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "idle" });

  async function upload(photo: Blob) {
    setState({ step: "busy", label: "Saving your photo" });
    const form = new FormData();
    form.set("photo", photo, "meal");
    try {
      const response = await fetch("/api/meals", { method: "POST", body: form });
      const answer = (await response.json().catch(() => ({}))) as { id?: number; error?: string };
      if (answer.id) return router.push(`/meal/${answer.id}`);
      const tooLarge = "Your reverse proxy refused the photo as too large. See docs/DEPLOY.md.";
      const other = response.status === 413 ? tooLarge : "The photo wasn't saved. Try again.";
      setState({ step: "failed", message: answer.error ?? other, photo });
    } catch {
      const message = "Couldn't reach your server. Your photo is still here.";
      setState({ step: "failed", message, photo });
    }
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setState({ step: "busy", label: "Preparing your photo" });
    await upload(await preparePhoto(file));
  }

  return (
    <div className="add-meal">
      {state.step === "failed" && (
        <div className="add-meal-error" role="alert">
          <p>{state.message}</p>
          <button type="button" className="quiet" onClick={() => upload(state.photo)}>
            Try again
          </button>
        </div>
      )}
      {state.step === "busy" ? (
        <p className="primary busy" role="status">
          {state.label}
        </p>
      ) : (
        <>
          <label className="primary take">
            <input type="file" accept="image/*" capture="environment" onChange={choose} />
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            Take a photo
          </label>
          <label className="secondary">
            <input type="file" accept="image/*,.heic,.heif" onChange={choose} />
            Choose
          </label>
          <Link className="secondary" href="/meal/new">
            Type
          </Link>
        </>
      )}
    </div>
  );
}
