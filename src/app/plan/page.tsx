import type { Metadata } from "next";
import Link from "next/link";
import { TapButton } from "../../components/day-controls.tsx";
import { DoneButton } from "../../components/done-button.tsx";
import { ImportRun } from "../../components/import-run.tsx";
import { RepeatCard, ShiftNote } from "../../components/repeat-card.tsx";
import { Shell } from "../../components/shell.tsx";
import { addDays, daysBetween, formatDate, type DateKey } from "../../lib/dates.ts";
import { isRun, sumRunKm } from "../../lib/plan/describe.ts";
import { MARATHON } from "../../lib/plan/seed.ts";
import { isMarathon } from "../../lib/training/repeat.ts";
import { changeFrom, mondayOf } from "../../lib/training/sessions.ts";
import { todayInIndia } from "../../lib/today.ts";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { getPlan, type PlanSession } from "../../server/queries.ts";
import { getWaiting, importDate } from "../../server/run-imports.ts";
import { acceptMiss } from "../../server/training-actions.ts";
import {
  getRaceDate,
  getRemoved,
  getRepeatOffer,
  getUndoableShift,
} from "../../server/training.ts";

export const metadata: Metadata = { title: "Plan" };

type Week = {
  startDate: DateKey;
  number: number | null;
  focus: string;
  isRepeat: boolean;
};

/** The plan's weeks, plus one for any session that sits outside them, such as a later race. */
function allWeeks(weeks: Week[], sessions: PlanSession[]): Week[] {
  const known = new Set(weeks.map((week) => week.startDate));
  const extra = [...new Set(sessions.map((s) => mondayOf(s.date)))]
    .filter((start) => !known.has(start))
    .map((startDate) => ({ startDate, number: null, focus: "Extra week", isRepeat: false }));
  return [...weeks, ...extra].sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
}

export default async function PlanPage() {
  const userId = await requireUser();
  const db = getDb();
  const today = todayInIndia();
  const { weeks, sessions } = getPlan(db, userId);
  const shown = allWeeks(weeks, sessions);
  const openWeek = shown.find((w) => today < addDays(w.startDate, 7)) ?? shown.at(-1);
  const offer = getRepeatOffer(db, userId, today);
  const shift = getUndoableShift(db, userId);
  const removed = getRemoved(db, userId);
  const lastWeek = weeks.find((w) => w.startDate === addDays(mondayOf(today), -7));
  const active = sessions.filter((s) => s.skippedAt === null);
  return (
    <Shell current="/plan">
      <h1>Plan</h1>
      <p className="muted">
        {shown.length} weeks, {sumRunKm(active).toLocaleString("en-IN")} km of running
      </p>
      <RaceGap raceDate={getRaceDate(db, userId)} sessions={sessions} />
      {offer && <RepeatCard offer={offer} />}
      {shift && <ShiftNote shift={shift} />}
      {lastWeek?.isMissAccepted && !shift && (
        <div className="notice row">
          <p>You left the plan as it was after last week.</p>
          <TapButton action={acceptMiss} values={{ id: lastWeek.id, accepted: "false" }}>
            Show options
          </TapButton>
        </div>
      )}
      {getWaiting(db, userId).map((run) => (
        <div className="notice row" key={run.id}>
          <p>
            Your file from {formatDate(importDate(run))}, {run.km} km, isn&apos;t in your log yet.
          </p>
          <Link className="secondary small" href={`/import/${run.id}`}>
            Check
          </Link>
        </div>
      ))}
      <ImportRun />
      <div className="weeks">
        {shown.map((week) => {
          const end = addDays(week.startDate, 7);
          const own = sessions.filter((s) => s.date >= week.startDate && s.date < end);
          const isCurrent = week.startDate <= today && today < end;
          return (
            <details
              key={week.startDate}
              open={week.startDate === openWeek?.startDate}
              data-current={isCurrent}
            >
              <summary>
                <span className="week-number">{week.number ?? "+"}</span>
                <span className="week-name">
                  <strong>
                    {week.focus}
                    {week.isRepeat && " (repeat)"}
                  </strong>
                  <span className="muted">
                    {formatDate(week.startDate).slice(4)} to{" "}
                    {formatDate(addDays(week.startDate, 6)).slice(4)}
                  </span>
                </span>
                <span className="week-km">
                  {sumRunKm(own.filter((s) => s.skippedAt === null))} km
                </span>
              </summary>
              <ol>
                {own.map((session, index) => (
                  <Day
                    key={session.id}
                    session={session}
                    showDate={own[index - 1]?.date !== session.date}
                    today={today}
                  />
                ))}
              </ol>
            </details>
          );
        })}
      </div>
      {removed.length > 0 && (
        <details className="removed">
          <summary>
            {removed.length} original {removed.length === 1 ? "session" : "sessions"} left out by
            repeats
          </summary>
          <ul>
            {removed.map((s) => (
              <li key={s.id}>
                {formatDate(s.original.date)}: {s.original.title}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Shell>
  );
}

/** A booked race moves only the marathon, so say when the training no longer lines up. */
function RaceGap(props: { raceDate: DateKey | null; sessions: PlanSession[] }) {
  const { raceDate, sessions } = props;
  if (!raceDate) return null;
  const training = sessions.filter((s) => isRun(s) && !isMarathon(s));
  const last = training.at(-1);
  if (!last || !sessions.some(isMarathon)) return null;
  // In the original plan the last training run is four days before the marathon.
  const usual = daysBetween("2027-08-25", MARATHON.date);
  const gap = daysBetween(last.date, raceDate) - usual;
  if (Math.abs(gap) < 7) return null;
  return (
    <p className="notice">
      Your race is on {formatDate(raceDate)}, about {Math.abs(gap)} days{" "}
      {gap > 0 ? "after" : "before"} the training was meant to end. The other weeks haven&apos;t
      moved.
      {gap < 0 && " Skip the runs that fall after it, and keep two easier weeks before it."}
    </p>
  );
}

function Day(props: { session: PlanSession; showDate: boolean; today: string }) {
  const { session, showDate, today } = props;
  const isRest = session.kind === "rest";
  const isDone = session.completedAt !== null;
  const canFinish = !isRest && session.date <= today;
  const change = isRest ? null : changeFrom(session);
  return (
    <li data-today={session.date === today} data-rest={isRest}>
      <span className="day">{showDate && formatDate(session.date).replace(/ \w+$/, "")}</span>
      {isRest ? (
        <span className="what">{session.title}</span>
      ) : (
        <Link className="what" href={`/session/${session.id}`} data-skipped={!!session.skippedAt}>
          <span>{session.title}</span>
          {session.skippedAt !== null && <small>Skipped</small>}
          {change && (
            <small>
              Was{" "}
              {[change.title, change.date && formatDate(change.date)].filter(Boolean).join(", ")}
            </small>
          )}
        </Link>
      )}
      {canFinish &&
        (isRun(session) ? (
          <Link className="done" data-done={isDone} href={`/session/${session.id}`}>
            {isDone ? "✓ Done" : "Log run"}
          </Link>
        ) : (
          <DoneButton id={session.id} title={session.title} done={isDone} />
        ))}
    </li>
  );
}
