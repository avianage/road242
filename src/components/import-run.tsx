"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";

export function ImportRun() {
  const router = useRouter();
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", file, "run");
    try {
      const response = await fetch("/api/runs", { method: "POST", body: form });
      const answer = (await response.json().catch(() => ({}))) as { id?: number; error?: string };
      if (answer.id) return router.push(`/import/${answer.id}`);
      setError(answer.error ?? "The file wasn't read. Try again.");
    } catch {
      setError("Couldn't reach your server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="folds">
      <details>
        <summary>Import a run from a file</summary>
        <ol className="steps">
          <li>
            Open the run on{" "}
            <a
              className="text-link"
              href="https://www.strava.com/athlete/training"
              target="_blank"
              rel="noreferrer"
            >
              strava.com
            </a>{" "}
            in your browser. The Strava app can&apos;t export.
          </li>
          <li>In its &quot;…&quot; menu, choose Export Original or Export GPX.</li>
          <li>Choose that file here. You check the match before anything is saved.</li>
        </ol>
        {/* No file types are listed: phones grey out .fit and .gpx files when they are. */}
        <label className="secondary pick-file" aria-busy={isBusy}>
          <input type="file" onChange={choose} disabled={isBusy} />
          {isBusy ? "Reading the file" : "Choose the file"}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </details>
    </div>
  );
}
