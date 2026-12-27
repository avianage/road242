import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TapButton } from "../../../components/day-controls.tsx";
import { Shell } from "../../../components/shell.tsx";
import { formatDate } from "../../../lib/dates.ts";
import { formatTime } from "../../../lib/day/schedule.ts";
import { formatPace } from "../../../lib/plan/describe.ts";
import { formatDuration, paceOf } from "../../../lib/training/sessions.ts";
import { minutesInIndia } from "../../../lib/today.ts";
import { requireUser } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { confirmImport, removeImport } from "../../../server/import-actions.ts";
import { getImport, getMatch, importDate } from "../../../server/run-imports.ts";
import { getRunLog, getSession } from "../../../server/training.ts";

export const metadata: Metadata = { title: "Import a run" };

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireUser();
  const db = getDb();
  const run = getImport(db, userId, Number((await params).id));
  if (!run) notFound();
  const date = importDate(run);
  const isImported = run.confirmedAt !== null;
  const match = isImported
    ? run.sessionId === null
      ? null
      : getSession(db, userId, run.sessionId)
    : getMatch(db, userId, run);
  const log = match && getRunLog(db, userId, match.id);
  const kept = [
    log?.km != null && `${log.km} km`,
    log?.seconds != null && formatDuration(log.seconds),
    log?.effort != null && `effort ${log.effort}`,
  ].filter(Boolean);

  return (
    <Shell current="/plan">
      <h1>{isImported ? "Already imported" : "Is this the right run?"}</h1>
      <section className="session" aria-label="From your file">
        <p className="muted">From your {run.format} file</p>
        <p className="strong">
          {run.km} km in {formatDuration(run.seconds)}
        </p>
        <p>
          {formatDate(date, "long")}, {formatTime(minutesInIndia(new Date(run.startedAt), date))}.{" "}
          {formatPace(paceOf(run.km, run.seconds)!)} per km.
        </p>
        {run.format === "GPX" && (
          <p className="muted">
            Measured from the route, so it can differ a little from what Strava shows.
          </p>
        )}
      </section>
      <section className="session" aria-label="In your plan">
        <p className="muted">In your plan</p>
        {match ? (
          <>
            <p className="strong">{match.title}</p>
            <p>
              {formatDate(match.date, "long")}
              {match.completedAt !== null
                ? ", done"
                : match.skippedAt !== null
                  ? ", skipped until now"
                  : ""}
            </p>
            {!isImported && kept.length > 0 && (
              <p className="notice">
                You already logged {kept.join(", ")}. That stays as it is. The file only fills what
                is empty.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="strong">No open run on that day</p>
            <p>
              If this was a planned run from another day, move it to {formatDate(date)} in the plan
              first. Then come back here from the plan page.
            </p>
          </>
        )}
      </section>
      <section className="stack">
        {isImported ? (
          <p>This run isn&apos;t added a second time.</p>
        ) : (
          match && (
            <TapButton
              action={confirmImport}
              values={{ id: run.id, session: match.id }}
              className="primary wide"
            >
              {match.completedAt === null ? "Yes, mark it done" : "Yes, fill in what's empty"}
            </TapButton>
          )
        )}
        {match && isImported ? (
          <Link className="secondary" href={`/session/${match.id}`}>
            Open that run
          </Link>
        ) : (
          <Link className="secondary" href="/plan">
            Open the plan
          </Link>
        )}
        {!isImported && (
          <TapButton action={removeImport} values={{ id: run.id, then: "plan" }} className="quiet">
            Don&apos;t import this run
          </TapButton>
        )}
      </section>
    </Shell>
  );
}
