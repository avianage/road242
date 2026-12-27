import type { Metadata } from "next";
import Link from "next/link";
import { Chart, type Mark } from "../../components/charts.tsx";
import { Shell } from "../../components/shell.tsx";
import { addDays, daysBetween, formatDate, isDateKey } from "../../lib/dates.ts";
import { mealTotal } from "../../lib/meals/totals.ts";
import { PLAN_START } from "../../lib/plan/seed.ts";
import { legDays, PAIN_LIMIT } from "../../lib/training/pain.ts";
import { reviewWeek, since, weeklyReview, weekKm, type Review } from "../../lib/training/review.ts";
import { mondayOf } from "../../lib/training/sessions.ts";
import { ticksAround, ticksTo } from "../../lib/training/ticks.ts";
import { mealDayInIndia } from "../../lib/today.ts";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { getSavedSince } from "../../server/meals.ts";
import { getPlan, getSettings } from "../../server/queries.ts";
import { getLegEntries, getRunLogs, getWeights } from "../../server/training.ts";

export const metadata: Metadata = { title: "Review" };

const KM_WEEKS = 6;
const LEG_DAYS = 28;
const WEIGHT_DAYS = 84;
const shortDate = (date: string) => formatDate(date).slice(4);

export default async function ReviewPage(props: {
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  const userId = await requireUser();
  const db = getDb();
  const today = mealDayInIndia();
  const thisWeek = mondayOf(today);
  const { week } = await props.searchParams;
  const legs = getLegEntries(db, userId);
  const weights = getWeights(db, userId);
  const allMeals = getSavedSince(db, userId, "0000-01-01");
  const began = [PLAN_START, legs[0]?.date, weights[0]?.date, ...allMeals.map((meal) => meal.date)]
    .filter((date) => date !== undefined)
    .reduce((a, b) => (a < b ? a : b));
  const start = reviewWeek(typeof week === "string" && isDateKey(week) ? week : null, today, began);
  const end = addDays(start, 6);

  const protein = new Map<string, number>();
  for (const meal of allMeals) {
    const grams = mealTotal(meal.items).proteinG;
    if (meal.items.length) protein.set(meal.date, (protein.get(meal.date) ?? 0) + grams);
  }
  const { sessions } = getPlan(db, userId);
  const logs = getRunLogs(db, userId);
  const { proteinMinG } = getSettings(db, userId);
  const review = weeklyReview({
    start,
    today,
    protein,
    proteinMinG,
    sessions,
    logs,
    legs,
    weights,
  });

  const kmWeeks = Array.from({ length: KM_WEEKS }, (_, i) =>
    addDays(start, (i - KM_WEEKS + 1) * 7),
  ).map((monday): Mark & { planned: number } => {
    const { planned, done } = weekKm(sessions, logs, monday);
    const text = `Week of ${shortDate(monday)}: ${done} of ${planned} km`;
    return { key: shortDate(monday), label: shortDate(monday), value: done, planned, text };
  });
  const highestKm = Math.max(5, ...kmWeeks.flatMap((one) => [one.value ?? 0, one.planned]));

  const proteinDays = review.protein.days.map((grams, i): Mark => {
    const date = addDays(start, i);
    const isNow = date === today;
    return {
      key: formatDate(date),
      label: formatDate(date).slice(0, 3),
      value: grams,
      text: `${formatDate(date)}: ${grams === null ? "no meals logged" : `${Math.round(grams)} g of protein`}${isNow ? ", so far" : ""}`,
    };
  });
  const highestProtein = Math.max(proteinMinG, ...proteinDays.map((one) => one.value ?? 0));

  const byDay = new Map(legDays(legs).map((day) => [day.date, day]));
  const legMarks = Array.from({ length: LEG_DAYS }, (_, i): Mark => {
    const date = addDays(end, i - LEG_DAYS + 1);
    const day = byDay.get(date);
    const words = day
      ? `${day.pain} out of 10${day.isSharp ? ", sharp or swollen" : ""}`
      : "not logged";
    return {
      key: formatDate(date),
      label: i % 7 === 0 ? shortDate(date) : "",
      value: day?.pain ?? null,
      text: `${formatDate(date)}: ${words}`,
    };
  });

  const weighed = since(weights, addDays(end, 1 - WEIGHT_DAYS), end);
  return (
    <Shell current="/review">
      <h1>Weekly review</h1>
      <nav className="week-nav" aria-label="Week">
        {start > began ? (
          <Link className="secondary small" href={`/review?week=${addDays(start, -7)}`}>
            Earlier
          </Link>
        ) : (
          <span />
        )}
        <p>
          <strong>
            {shortDate(start)} to {shortDate(end)}
          </strong>
          {!review.isOver && <span className="muted">So far</span>}
        </p>
        {start < thisWeek ? (
          <Link className="secondary small" href={`/review?week=${addDays(start, 7)}`}>
            Later
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <section className="next-changes" aria-labelledby="changes">
        <h2 id="changes">For next week</h2>
        <ol>
          {review.changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ol>
      </section>

      <Numbers review={review} proteinMinG={proteinMinG} />

      <section>
        <Chart
          form="columns"
          title="Protein each day"
          unit="g"
          valueName="Protein"
          marks={proteinDays}
          ticks={ticksTo(highestProtein)}
          limit={{ value: proteinMinG, label: `Target ${proteinMinG} g` }}
        />
        <Chart
          form="columns"
          title="Running each week"
          unit="km"
          valueName="Done"
          plannedName="Planned"
          marks={kmWeeks}
          ticks={ticksTo(highestKm)}
        />
        <Chart
          form="columns"
          title="Leg pain, last 4 weeks"
          unit="0 to 10"
          valueName="Pain"
          marks={legMarks}
          ticks={[0, 5, 10]}
          limit={{ value: PAIN_LIMIT, label: `${PAIN_LIMIT}: skip hard runs` }}
        />
        {weighed.length > 1 ? (
          <Chart
            form="line"
            title={`Weight, last ${Math.ceil((daysBetween(weighed[0].date, end) + 1) / 7)} weeks`}
            unit="kg"
            valueName="Weight"
            marks={weighed.map((one, i) => ({
              key: formatDate(one.date),
              label: i === 0 || i === weighed.length - 1 ? shortDate(one.date) : "",
              value: one.kg,
              text: `${formatDate(one.date)}: ${one.kg} kg`,
            }))}
            ticks={ticksAround(weighed.map((one) => one.kg))}
          />
        ) : (
          <div className="chart">
            <h3>Weight</h3>
            <p className="muted">
              {weighed.length
                ? `${weighed[0].kg} kg on ${formatDate(weighed[0].date)}. One more entry shows a trend.`
                : "Log it on Today, and the trend shows here."}
            </p>
          </div>
        )}
      </section>
    </Shell>
  );
}

function Numbers({ review, proteinMinG }: { review: Review; proteinMinG: number }) {
  const { protein, countedDays, km, runs, strength, weight, leg } = review;
  const change = weight.changeKg;
  const rows = [
    {
      name: "Average protein",
      value: protein.averageG === null ? "–" : `${Math.round(protein.averageG)} g`,
      note:
        countedDays === 0
          ? "The first day isn't over yet"
          : `From ${protein.loggedDays} logged of ${countedDays} ${countedDays === 1 ? "day" : "days"}`,
    },
    {
      name: "Days on target",
      value: protein.loggedDays ? `${protein.onTarget} of ${protein.loggedDays}` : "–",
      note: `Logged days with ${proteinMinG} g or more`,
    },
    {
      name: "Running",
      value: `${km.done} of ${km.planned} km`,
      note: `${runs.done} of ${runs.planned} runs`,
    },
    { name: "Strength", value: `${strength.done} of ${strength.planned}`, note: "Sessions done" },
    {
      name: "Weight",
      value: weight.averageKg === null ? "–" : `${Math.round(weight.averageKg * 10) / 10} kg`,
      note:
        change !== null
          ? change === 0
            ? "Same as last week"
            : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} kg on last week`
          : weight.entries
            ? "Nothing to compare with last week"
            : "Not logged this week",
    },
    {
      name: "Worst leg pain",
      value: leg.worst === null ? "–" : `${leg.worst} of 10`,
      note:
        leg.trend === null
          ? leg.loggedDays
            ? `Logged on ${leg.loggedDays} ${leg.loggedDays === 1 ? "day" : "days"}, none last week`
            : "Not logged this week"
          : leg.trend === "same"
            ? "Same as last week"
            : `${leg.trend === "up" ? "Up" : "Down"} from ${leg.lastWorst} last week`,
    },
  ];
  return (
    <dl className="numbers-grid">
      {rows.map((row) => (
        <div key={row.name}>
          <dt>{row.name}</dt>
          <dd>
            <strong>{row.value}</strong>
            <span className="muted">{row.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
