import Link from "next/link";
import { formatDate, type DateKey } from "../lib/dates.ts";
import { formatTime } from "../lib/day/schedule.ts";
import { isMain, SLOT_NAMES, type DaySlot, type PlannedMeal } from "../lib/day/types.ts";
import { foodPhrase, withWording } from "../lib/day/words.ts";
import { canUndo, type DayView } from "../server/day.ts";
import {
  logSuggestion,
  logUsualMeal,
  setPlace,
  setRunCancelled,
  setSkipped,
  undoMeal,
} from "../server/day-actions.ts";
import { AskForWording, MealSlot, RunTime, TapButton } from "./day-controls.tsx";

const amounts = (n: { proteinG: number; kcal: number }) =>
  `${Math.round(n.proteinG)} g protein, ${Math.round(n.kcal).toLocaleString("en-IN")} kcal`;

const nameOf = (meal: PlannedMeal) => SLOT_NAMES[meal.slot];

export function DayPanel({ view, today }: { view: DayView; today: DateKey }) {
  const { date, plan, state } = view;
  const isOffice = state.place === "office";
  return (
    <section aria-labelledby="next-meal" className="day">
      <div className="row day-head">
        <h2 id="next-meal">{plan.meals.length ? "Next meal" : "Meals"}</h2>
        <TapButton
          action={setPlace}
          values={{ date, place: isOffice ? "pg" : "office" }}
          className="secondary toggle"
          pressed={isOffice}
        >
          I&apos;m in the office
        </TapButton>
      </div>
      {date !== today && (
        <p className="hint day-note">Until 3 am this is still {formatDate(date)}.</p>
      )}
      <NextMeal view={view} />

      <Run view={view} />
      <RestOfDay view={view} />
      {view.oneTap.length > 0 && (
        <div className="one-tap">
          <h3>Ate one of your usual meals?</h3>
          <p className="hint">One tap logs it.</p>
          <div className="chips">
            {view.oneTap.map((meal) => (
              <TapButton key={meal.id} action={logUsualMeal} values={{ date, id: meal.id }}>
                {meal.name}
              </TapButton>
            ))}
          </div>
        </div>
      )}
      <p>
        <Link className="text-link" href="/day">
          Change times, portions and food lists
        </Link>
      </p>
    </section>
  );
}

function NextMeal({ view }: { view: DayView }) {
  const { date, plan, words } = view;
  const [next] = plan.meals;
  return (
    <article className="next-meal">
      {next && (
        <>
          <div className="row">
            <h3>{nameOf(next)}</h3>
            <p className="strong">{formatTime(next.time)}</p>
          </div>
          <ul className="foods-to-eat">
            {next.items.map((item) => (
              <li key={item.foodId} data-change={item.change}>
                {foodPhrase(item)}
                {item.change === "added" && <span>Added</span>}
                {item.change === "more" && <span>More than usual</span>}
                {item.change === "moved" && <span>Moved here</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="reason">{withWording(words, view.text)}</p>
      {view.canAsk && <AskForWording key={words.reason} />}
      {next && (
        <>
          <p className="muted">
            About {amounts(next.nutrition)}. If the rest goes to plan, today ends at{" "}
            {Math.round(plan.total.proteinG)} g protein.
          </p>
          <div className="meal-buttons">
            <TapButton
              action={logSuggestion}
              values={{
                date,
                slot: next.slot,
                items: JSON.stringify(
                  next.items.map(({ foodId, quantity }) => ({ foodId, quantity })),
                ),
              }}
              className="ate"
            >
              I ate this
            </TapButton>
            <TapButton
              action={setSkipped}
              values={{ date, slot: next.slot, skipped: "true" }}
              className="secondary"
            >
              I skipped it
            </TapButton>
          </div>
        </>
      )}
      {words.notes.map((note) => (
        <p key={note} className="day-note">
          {note}
        </p>
      ))}
    </article>
  );
}

function Run({ view }: { view: DayView }) {
  const { date, run, plan } = view;
  if (!run) return null;
  return (
    <div className="day-run">
      <div className="row">
        <h3>{run.isCancelled ? "Run cancelled" : `Run at ${formatTime(run.start)}`}</h3>
        <TapButton
          action={setRunCancelled}
          values={{ date, cancelled: String(!run.isCancelled) }}
          className="quiet"
        >
          {run.isCancelled ? "Undo" : "Not running today"}
        </TapButton>
      </div>
      {!run.isCancelled && <RunTime date={date} start={run.start} />}
      {plan.fuel && (
        <p className="hint">
          On the run: {plan.fuel.minGPerHour} to {plan.fuel.maxGPerHour} g of carbs an hour, about{" "}
          {plan.fuel.minG} to {plan.fuel.maxG} g in all, plus water with ORS.
        </p>
      )}
    </div>
  );
}

function RestOfDay({ view }: { view: DayView }) {
  const others = view.meals.filter((meal) => meal.countsAs === null);
  return (
    <div className="day-list">
      <h3>The whole day</h3>
      <ul>
        {view.plan.slots.map((slot) => (
          <Slot key={slot.id} slot={slot} view={view} />
        ))}
        {others.map((meal) => (
          <li key={meal.id}>
            <div>
              <strong>Something small</strong>
              <span className="muted">{meal.items.map(foodPhraseOf).join(", ")}</span>
            </div>
            <MealSlot date={view.date} mealId={meal.id} slot={null} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const foodPhraseOf = (item: {
  name: string;
  unit: string;
  gramsPerUnit: number | null;
  quantity: number;
}) => foodPhrase({ ...item, gramsPerUnit: item.gramsPerUnit ?? 0 });

function Slot({ slot, view }: { slot: DaySlot; view: DayView }) {
  const { date, plan } = view;
  const planned = plan.meals.find((meal) => meal.slot === slot.id);
  const eaten = view.meals.filter((meal) => meal.countsAs === slot.id);
  const text = {
    eaten: "",
    skipped: "Skipped",
    missed: "Not logged",
    combined: "Together with your next meal",
    open: planned ? planned.items.map(foodPhrase).join(", ") : "No food on your list for this",
  }[slot.status];
  const host = plan.meals.find((meal) => meal.hasPostRun && isMain(meal.slot));
  return (
    <li data-status={slot.status}>
      <div>
        <strong>
          {SLOT_NAMES[slot.id]} <span className="muted">{formatTime(slot.time)}</span>
        </strong>
        {text && (
          <span className="muted">
            {slot.status === "combined" && host ? `Together with ${host.slot}` : text}
          </span>
        )}
        {eaten.map((meal) => (
          <div key={meal.id} className="eaten">
            <span>Ate {meal.items.map(foodPhraseOf).join(", ")}</span>
            <MealSlot date={date} mealId={meal.id} slot={slot.id} />
            {canUndo(meal) && (
              <TapButton action={undoMeal} values={{ date, id: meal.id }} className="quiet">
                Undo
              </TapButton>
            )}
          </div>
        ))}
      </div>
      {slot.status === "skipped" && (
        <TapButton
          action={setSkipped}
          values={{ date, slot: slot.id, skipped: "false" }}
          className="quiet"
          label={`Undo skipping: ${SLOT_NAMES[slot.id]}`}
        >
          Undo
        </TapButton>
      )}
      {(slot.status === "open" || slot.status === "missed") && (
        <TapButton
          action={setSkipped}
          values={{ date, slot: slot.id, skipped: "true" }}
          className="quiet"
          label={`I skipped: ${SLOT_NAMES[slot.id]}`}
        >
          Skipped
        </TapButton>
      )}
    </li>
  );
}
