import Link from "next/link";
import { redirect } from "next/navigation";
import { AddMeal } from "../components/add-meal.tsx";
import { TapButton } from "../components/day-controls.tsx";
import { DayPanel } from "../components/day-panel.tsx";
import { DoneButton } from "../components/done-button.tsx";
import { LegForm, WeightForm } from "../components/log-forms.tsx";
import { DraftList, MealList } from "../components/meal-list.tsx";
import { PainCard } from "../components/pain-card.tsx";
import { RefreshOnReturn } from "../components/refresh-on-return.tsx";
import { Shell } from "../components/shell.tsx";
import { addDays, daysBetween, formatDate } from "../lib/dates.ts";
import { mealTotal, rounded } from "../lib/meals/totals.ts";
import type { Nutrition } from "../lib/meals/types.ts";
import {
  estimatedMinutes,
  formatMinutes,
  formatPace,
  isRun,
  nextMilestone,
  targetPace,
} from "../lib/plan/describe.ts";
import { PLAN_START, planSeed } from "../lib/plan/seed.ts";
import {
  amountLeft,
  dayTargets,
  shareEaten,
  type DayTargets,
  type TargetSettings,
} from "../lib/targets/calculate.ts";
import { legDays } from "../lib/training/pain.ts";
import { currentMilestones, isMarathon } from "../lib/training/repeat.ts";
import { formatDuration, paceOf } from "../lib/training/sessions.ts";
import type { LegEntry, LoggedRun } from "../lib/training/types.ts";
import { todayInIndia } from "../lib/today.ts";
import { requireUser } from "../server/auth.ts";
import { getDay, getDayView, sessionsToFuel } from "../server/day.ts";
import { getDb } from "../server/db.ts";
import { getDrafts, getSavedSince } from "../server/meals.ts";
import {
  getBody,
  getPlan,
  getSessionsOn,
  getSettings,
  type PlanSession,
} from "../server/queries.ts";
import { removeEntry, skipSession } from "../server/training-actions.ts";
import {
  getLegEntries,
  getPainAdvice,
  getRepeatOffer,
  getRunLogs,
  getWeights,
  setsOf,
} from "../server/training.ts";

const days = (count: number) => (count === 1 ? "1 day" : `${count} days`);

export default async function TodayPage() {
  const userId = await requireUser();
  const db = getDb();
  const body = getBody(db, userId);
  if (!body) redirect("/welcome");

  const today = todayInIndia();
  const tomorrow = addDays(today, 1);
  const settings = getSettings(db, userId);
  const both = getSessionsOn(db, userId, [today, tomorrow]);
  const sessions = both.filter((s) => s.date === today);
  const targets = dayTargets({
    date: today,
    body,
    settings,
    today: sessionsToFuel(sessions, getDay(db, userId, today).isRunCancelled),
    tomorrow: sessionsToFuel(
      both.filter((s) => s.date === tomorrow),
      false,
    ),
  });
  const plan = getPlan(db, userId);
  const week = plan.weeks.find((w) => w.startDate <= today && today < addDays(w.startDate, 7));

  const advice = getPainAdvice(db, userId, today);
  const logs = getRunLogs(db, userId);
  const legs = getLegEntries(db, userId);
  const meals = getSavedSince(db, userId, today).filter((meal) => meal.date === today);

  return (
    <Shell current="/">
      <RefreshOnReturn />
      <header className="top">
        <p className="wordmark">Road242</p>
        <h1>{formatDate(today, "long")}</h1>
        {week && (
          <p className="muted">
            Week {week.number} of {planSeed.weeks.length}: {week.focus}
            {week.isRepeat && " (repeat)"}
          </p>
        )}
      </header>
      {advice && <PainCard advice={advice} today={today} />}
      {getRepeatOffer(db, userId, today) && (
        <div className="notice row">
          <p>You didn&apos;t run last week. That&apos;s fine: see how to pick up again.</p>
          <Link className="secondary small" href="/plan#repeat">
            Options
          </Link>
        </div>
      )}
      <DraftList drafts={getDrafts(db, userId)} />
      <DayPanel view={getDayView(db, userId, body)} today={today} />
      <Countdown today={today} sessions={plan.sessions} />
      <section aria-labelledby="training">
        <h2 id="training">Training</h2>
        {sessions.length ? (
          sessions.map((session) => (
            <Session
              key={session.id}
              session={session}
              settings={settings}
              log={logs.find((one) => one.sessionId === session.id)}
              leg={legs.find((one) => one.sessionId === session.id)}
            />
          ))
        ) : (
          <OutsidePlan today={today} />
        )}
      </section>
      <Food targets={targets} eaten={rounded(mealTotal(meals.flatMap((meal) => meal.items)))} />
      {meals.length > 0 && (
        <section aria-labelledby="eaten">
          <h2 id="eaten">Eaten today</h2>
          <MealList meals={meals} />
        </section>
      )}
      <Check
        today={today}
        entry={legs.find((one) => one.date === today && one.sessionId === null)}
        worst={legDays(legs).find((day) => day.date === today)?.pain}
        kg={body.weightKg}
        isWeighed={getWeights(db, userId).some((one) => one.date === today)}
      />
      <AddMeal />
    </Shell>
  );
}

type LegNow = Pick<LegEntry, "pain" | "isSharp">;

function Check(props: {
  today: string;
  entry: LegNow | undefined;
  worst: number | undefined;
  kg: number;
  isWeighed: boolean;
}) {
  const { today, entry, worst, kg, isWeighed } = props;
  return (
    <section aria-labelledby="check">
      <h2 id="check">Leg and weight</h2>
      <div className="folds">
        <details>
          <summary>
            Leg pain today
            <span className="muted">
              {worst === undefined ? "Not logged" : `${worst} out of 10`}
            </span>
          </summary>
          <LegForm
            key={`${today} ${entry?.pain} ${entry?.isSharp}`}
            date={today}
            leg={entry ? { pain: entry.pain, isSharp: entry.isSharp } : null}
          />
          {entry && (
            <TapButton action={removeEntry} values={{ what: "leg", date: today }} className="quiet">
              Remove this entry
            </TapButton>
          )}
        </details>
        <details>
          <summary>
            Weight
            <span className="muted">
              {kg} kg{!isWeighed && ", not logged today"}
            </span>
          </summary>
          <WeightForm key={`${today} ${kg}`} date={today} kg={kg} />
          {isWeighed && (
            <TapButton
              action={removeEntry}
              values={{ what: "weight", date: today }}
              className="quiet"
            >
              Remove today&apos;s weight
            </TapButton>
          )}
        </details>
      </div>
    </section>
  );
}

function Countdown({ today, sessions }: { today: string; sessions: PlanSession[] }) {
  const marathon = sessions.find(isMarathon);
  const milestones = currentMilestones(planSeed.milestones, sessions).flatMap(({ label, date }) =>
    date ? [{ label, date }] : [],
  );
  const next = nextMilestone(milestones, today);
  if (!marathon) return null;
  const toMarathon = daysBetween(today, marathon.date);
  const toNext = next ? daysBetween(today, next.date) : 0;
  return (
    <section className="countdown" aria-label="Countdown">
      <div className="stone">
        <span className="cap">Marathon</span>
        {toMarathon === 0 ? (
          <span className="number word">Today</span>
        ) : (
          <>
            <span className="number">{Math.abs(toMarathon)}</span>
            <span>
              {Math.abs(toMarathon) === 1 ? "day" : "days"}
              {toMarathon < 0 && " ago"}
            </span>
          </>
        )}
      </div>
      <div className="next">
        {next ? (
          <>
            <p className="muted">Next milestone</p>
            <p className="strong">{next.label}</p>
            <p>
              {formatDate(next.date)}, {toNext === 0 ? "today" : `in ${days(toNext)}`}
            </p>
          </>
        ) : (
          <p className="strong">Every milestone is behind you.</p>
        )}
      </div>
    </section>
  );
}

function OutsidePlan({ today }: { today: string }) {
  const toStart = daysBetween(today, PLAN_START);
  return (
    <article className="session">
      {toStart > 0 ? (
        <>
          <h3>Nothing planned today</h3>
          <p>
            Your plan starts {toStart === 1 ? "tomorrow" : `in ${days(toStart)}`} with an{" "}
            {planSeed.weeks[0].sessions[0].title.toLowerCase()}.
          </p>
        </>
      ) : (
        <>
          <h3>The plan is finished</h3>
          <p>Rest, eat well and walk when you feel like it.</p>
        </>
      )}
    </article>
  );
}

function Session(props: {
  session: PlanSession;
  settings: TargetSettings;
  log: LoggedRun | undefined;
  leg: LegNow | undefined;
}) {
  const { session, settings, log, leg } = props;
  const done = session.completedAt !== null;
  const href = `/session/${session.id}`;
  if (session.skippedAt !== null) {
    return (
      <article className="session" data-skipped="true">
        <div className="row">
          <h3>{session.title}</h3>
          <TapButton action={skipSession} values={{ id: session.id, skipped: "false" }}>
            Undo skip
          </TapButton>
        </div>
        <p>Skipped. Rest or walk instead.</p>
      </article>
    );
  }
  return (
    <article className="session" data-done={done}>
      <div className="row">
        <h3>{session.title}</h3>
        {isRun(session) ? (
          <Link className="done" data-done={done} href={href}>
            {done ? "✓ Done" : "Log run"}
          </Link>
        ) : (
          session.kind !== "rest" && (
            <DoneButton id={session.id} title={session.title} done={done} />
          )
        )}
      </div>
      {done && isRun(session) && <RunResult log={log} leg={leg} href={href} />}
      {isRun(session) && <RunDetails session={session} settings={settings} />}
      {session.strength && <Exercises session={session} which={session.strength} />}
      {session.kind !== "rest" && !done && (
        <Link className="text-link" href={href}>
          {session.strength ? "Tick off sets, or change it" : "Move, skip or edit"}
        </Link>
      )}
    </article>
  );
}

function RunResult(props: { log: LoggedRun | undefined; leg: LegNow | undefined; href: string }) {
  const { log, leg, href } = props;
  const pace = log ? paceOf(log.km, log.seconds) : null;
  const isFromFile = log?.kmSource === "file" || log?.secondsSource === "file";
  const facts = [
    log?.km && `${log.km} km`,
    log?.seconds && formatDuration(log.seconds),
    pace && `${formatPace(pace)} per km`,
    log?.effort && `effort ${log.effort}`,
    leg && `leg pain ${leg.pain}`,
    isFromFile && "from a file",
  ].filter(Boolean);
  return (
    <>
      {facts.length > 0 && <p className="result">{facts.join(" · ")}</p>}
      {!leg && (
        <p>
          <Link className="text-link" href={href}>
            How did your leg feel?
          </Link>
        </p>
      )}
    </>
  );
}

function RunDetails({ session, settings }: { session: PlanSession; settings: TargetSettings }) {
  const pace = targetPace(session);
  const minutes = estimatedMinutes(session);
  return (
    <>
      <p>
        {pace && `${formatPace(pace.fastest)} to ${formatPace(pace.slowest)} per km. `}
        {minutes && `About ${formatMinutes(minutes)}.`}
      </p>
      {session.isLong && <p>Take walk breaks if you need them.</p>}
      {minutes && minutes > settings.fuelAfterMin && (
        <p className="note">
          On the run: {settings.fuelMinGPerHour} to {settings.fuelMaxGPerHour} g of carbs an hour,
          plus water with ORS.
        </p>
      )}
    </>
  );
}

function Exercises({ session, which }: { session: PlanSession; which: "A" | "B" }) {
  const sets = setsOf(session);
  return (
    <>
      <p>{sets} sets of each. Rest a minute between sets.</p>
      <ul className="exercises">
        {planSeed.strength[which].map((exercise) => (
          <li key={exercise.name}>
            <span>{exercise.name}</span>
            <span className="amount">
              {sets} × {exercise.amount}
              {exercise.per && <small>{exercise.per}</small>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Food({ targets, eaten }: { targets: DayTargets; eaten: Nutrition }) {
  const { protein } = targets;
  return (
    <section aria-labelledby="food">
      <h2 id="food">Food</h2>
      <div className="food">
        <div className="protein">
          <div className="row">
            <h3>Protein</h3>
            <p>
              {protein.min} to {protein.max} g
            </p>
          </div>
          <p className="big">
            {amountLeft(protein.min, eaten.proteinG)} <span>g left</span>
          </p>
          <Bar label="Protein" eaten={eaten.proteinG} target={protein.min} unit="g" />
          <p className="muted">{eaten.proteinG} g eaten</p>
        </div>
        <Macro label="Calories" unit="kcal" eaten={eaten.kcal} target={targets.kcal} />
        <Macro label="Carbs" unit="g" eaten={eaten.carbsG} target={targets.carbsG} />
        <Macro label="Fat" unit="g" eaten={eaten.fatG} target={targets.fatG} />
      </div>
      <p className="muted">
        {targets.trainingKcal > 0 &&
          `Includes ${targets.trainingKcal.toLocaleString("en-IN")} kcal for training. `}
        {targets.carbDay === "long-run" && "More carbs today for the long run."}
        {targets.carbDay === "before-long-run" &&
          "More carbs today, ready for tomorrow's long run."}
      </p>
      {targets.trainingKcal >= 1500 && (
        <p className="muted">
          That is a lot for one day. It&apos;s fine to eat some of it tomorrow.
        </p>
      )}
    </section>
  );
}

type Amounts = { label: string; eaten: number; target: number; unit: string };

function Bar({ label, eaten, target, unit }: Amounts) {
  return (
    <div
      className="bar"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={Math.min(eaten, target)}
      aria-valuetext={`${eaten} of ${target} ${unit}`}
    >
      <div style={{ width: `${shareEaten(target, eaten) * 100}%` }} />
    </div>
  );
}

function Macro(props: Amounts) {
  const { label, eaten, target, unit } = props;
  const format = (n: number) => n.toLocaleString("en-IN");
  return (
    <div className="macro">
      <div className="row">
        <h3>{label}</h3>
        <p>
          <strong>
            {format(amountLeft(target, eaten))} {unit}
          </strong>{" "}
          left
        </p>
      </div>
      <Bar {...props} />
      <p className="muted">
        {format(eaten)} of {format(target)} {unit}
      </p>
    </div>
  );
}
