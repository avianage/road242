import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TapButton } from "../../../components/day-controls.tsx";
import { DoneButton } from "../../../components/done-button.tsx";
import { ImportRun } from "../../../components/import-run.tsx";
import { EditForm, MoveForm, RunForm } from "../../../components/log-forms.tsx";
import { Shell } from "../../../components/shell.tsx";
import { formatDate } from "../../../lib/dates.ts";
import { formatPace, isRun } from "../../../lib/plan/describe.ts";
import { planSeed } from "../../../lib/plan/seed.ts";
import { formatDuration, isHard, paceOf } from "../../../lib/training/sessions.ts";
import { todayInIndia } from "../../../lib/today.ts";
import { requireUser } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { getPlan, type PlanSession } from "../../../server/queries.ts";
import { removeImport } from "../../../server/import-actions.ts";
import { getConfirmed } from "../../../server/run-imports.ts";
import { putBack, skipSession, tickSet } from "../../../server/training-actions.ts";
import {
  getLegEntries,
  getRaceDate,
  getRunLogs,
  getSession,
  getTicks,
  isFixedDate,
  planRange,
  setsOf,
} from "../../../server/training.ts";

export const metadata: Metadata = { title: "Session" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireUser();
  const db = getDb();
  const session = getSession(db, userId, Number((await params).id));
  if (!session || session.kind === "rest") notFound();
  const today = todayInIndia();
  const isDone = session.completedAt !== null;
  const isSkipped = session.skippedAt !== null;
  const isAhead = session.date > today;
  const log = getRunLogs(db, userId).find((one) => one.sessionId === session.id) ?? null;
  const leg = getLegEntries(db, userId).find((one) => one.sessionId === session.id) ?? null;
  const imported = getConfirmed(db, userId).find((one) => one.sessionId === session.id);
  const fromFile = [
    log?.kmSource === "file" && "distance",
    log?.secondsSource === "file" && "time",
  ].filter(Boolean);
  const pace = log && paceOf(log.km, log.seconds);
  const isChanged = session.date !== session.planDate || session.title !== session.original.title;

  return (
    <Shell current="/plan">
      <p className="muted">
        <Link className="text-link" href="/plan">
          Plan
        </Link>
      </p>
      <h1>{session.title}</h1>
      <p className="muted">
        {formatDate(session.date, "long")}
        {isDone ? ", done" : isSkipped ? ", skipped" : ""}
      </p>
      {isChanged && (
        <div className="notice row">
          <p>
            The plan had {session.original.title} on {formatDate(session.planDate)}.
          </p>
          {!isDone && (
            <TapButton action={putBack} values={{ id: session.id }}>
              Put back
            </TapButton>
          )}
        </div>
      )}
      {isDone && isRun(session) && (
        <div className="notice row">
          <p>
            {log?.km ? `${log.km} km` : "Done"}
            {log?.seconds ? ` in ${formatDuration(log.seconds)}` : ""}
            {pace ? `, ${formatPace(pace)} per km` : ""}
            {leg ? `. Leg pain ${leg.pain}` : ""}
          </p>
          <DoneButton id={session.id} title={session.title} done />
        </div>
      )}

      {isRun(session) &&
        (isAhead ? (
          <p className="notice">You can log this run on the day. Did it early? Move it first.</p>
        ) : (
          <section aria-labelledby="log">
            <h2 id="log">
              {isDone ? (leg ? "Correct your log" : "How did it feel?") : "Log this run"}
            </h2>
            {!imported && <ImportRun />}
            {imported && (
              <div className="notice row">
                <p>
                  {fromFile.length
                    ? `Your ${imported.format} file gave the ${fromFile.join(" and ")}.`
                    : `Your ${imported.format} file is linked. The numbers are your own.`}
                </p>
                <TapButton action={removeImport} values={{ id: imported.id }}>
                  Remove
                </TapButton>
              </div>
            )}
            <RunForm
              key={`${imported?.id} ${log?.km} ${log?.seconds}`}
              id={session.id}
              plannedKm={session.km}
              log={log && { km: log.km, seconds: log.seconds, effort: log.effort }}
              leg={leg && { pain: leg.pain, isSharp: leg.isSharp }}
            />
          </section>
        ))}
      {session.strength && (
        <Strength
          session={session}
          canTick={!isAhead}
          ticks={getTicks(db, userId, session.id).map((one) => `${one.exercise}#${one.set}`)}
        />
      )}
      {session.kind === "walk" && !isAhead && (
        <div className="gap">
          <DoneButton id={session.id} title={session.title} done={isDone} />
        </div>
      )}

      {!isDone && <Changes session={session} isSkipped={isSkipped} />}
    </Shell>
  );
}

function Strength(props: { session: PlanSession; canTick: boolean; ticks: string[] }) {
  const { session, canTick, ticks } = props;
  const sets = Array.from({ length: setsOf(session) }, (_, i) => i + 1);
  return (
    <section aria-labelledby="sets">
      <div className="row">
        <h2 id="sets">Sets</h2>
        {canTick && (
          <DoneButton id={session.id} title={session.title} done={session.completedAt !== null} />
        )}
      </div>
      <p className="muted">Tap each set as you finish it. Rest a minute between sets.</p>
      <ul className="set-list">
        {planSeed.strength[session.strength!].map((exercise) => (
          <li key={exercise.name}>
            <p>
              <strong>{exercise.name}</strong>
              <span className="muted">
                {exercise.amount}
                {exercise.per && `, ${exercise.per}`}
              </span>
            </p>
            {canTick && (
              <div className="sets">
                {sets.map((set) => {
                  const isTicked = ticks.includes(`${exercise.name}#${set}`);
                  return (
                    <TapButton
                      key={set}
                      action={tickSet}
                      values={{
                        id: session.id,
                        exercise: exercise.name,
                        set,
                        ticked: String(!isTicked),
                      }}
                      className="set"
                      pressed={isTicked}
                      label={`${exercise.name}, set ${set}`}
                    >
                      {isTicked ? "✓" : set}
                    </TapButton>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Changes({ session, isSkipped }: { session: PlanSession; isSkipped: boolean }) {
  const db = getDb();
  const { userId } = session;
  const isFixed = isFixedDate(session, getRaceDate(db, userId));
  const { first, last } = planRange(db, userId);
  const lean = (s: PlanSession) => {
    const { id, date, title, kind, isLong, skippedAt } = s;
    return { id, date, title, kind, isLong, skippedAt };
  };
  const others = getPlan(db, userId)
    .sessions.filter((s) => s.id !== session.id && isHard(s))
    .map(lean);
  const canEdit = session.kind !== "event" && (session.km !== null || session.strength !== null);
  return (
    <section aria-labelledby="change">
      <h2 id="change">Change this session</h2>
      <TapButton
        action={skipSession}
        values={{ id: session.id, skipped: String(!isSkipped) }}
        className="secondary"
      >
        {isSkipped ? "Don't skip it after all" : "Skip it"}
      </TapButton>
      <div className="folds">
        {isFixed ? (
          <p className="fold-note muted">This date is fixed, so it can&apos;t be moved.</p>
        ) : (
          <details>
            <summary>Move it to another day</summary>
            <MoveForm
              key={session.date}
              session={lean(session)}
              others={others}
              first={first}
              last={last}
            />
          </details>
        )}
        {canEdit && (
          <details>
            <summary>Edit it</summary>
            <EditForm
              key={session.title}
              id={session.id}
              km={session.km}
              canBeEasy={isRun(session) && session.kind !== "easy"}
              isStrength={session.strength !== null}
              isLight={session.isLight}
            />
          </details>
        )}
      </div>
    </section>
  );
}
