import type { Metadata } from "next";
import { Shell } from "../../components/shell.tsx";
import { SLOT_NAMES, SLOTS, type ListId } from "../../lib/day/types.ts";
import { isUnwanted } from "../../lib/day/rules.ts";
import { listed } from "../../lib/day/words.ts";
import { requireUser } from "../../server/auth.ts";
import { addToList, deleteSource, saveSource, saveUsualMeal } from "../../server/day-actions.ts";
import { getSources, getTimes, getUsualMeals, type SourceRow } from "../../server/day.ts";
import { getDb } from "../../server/db.ts";
import { getFoods, type FoodRow } from "../../server/meals.ts";
import { TimesForm } from "./times-form.tsx";

export const metadata: Metadata = { title: "Your day" };

const LIST_TITLES: Record<ListId, { title: string; hint: string }> = {
  pg: { title: "PG food", hint: "What the PG kitchen or a shop next to it has at each meal." },
  office: { title: "Office food", hint: "Used when you tap “I'm in the office”." },
  own: { title: "Your own supplies", hint: "Kept at the PG. The kettle is enough for these." },
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function DayPage() {
  const userId = await requireUser();
  const db = getDb();
  const foods = getFoods(db, userId).filter((food) => !isUnwanted(food.name));
  const sources = getSources(db, userId);
  return (
    <Shell current="/settings">
      <h1>Your day</h1>
      <h2>Usual times</h2>
      <TimesForm times={getTimes(db, userId)} />

      <h2>Usual meals</h2>
      <p className="hint">
        These are your normal portions. Suggestions start from them, and a tap on Today logs them.
      </p>
      <div className="folds">
        {getUsualMeals(db, userId).map((meal) => (
          <details key={`${meal.id}-${JSON.stringify(meal.items)}`}>
            <summary>
              {meal.name}
              <span className="muted">
                {SLOT_NAMES[meal.slot]}
                {meal.place === "office" ? ", office" : ""}
                {meal.days ? `, ${daysText(meal.days)}` : ""}
              </span>
            </summary>
            <form action={saveUsualMeal} className="stack">
              <input type="hidden" name="id" value={meal.id} />
              <label className="wide-field">
                Name
                <input name="name" defaultValue={meal.name} maxLength={60} />
              </label>
              {meal.items.map(({ foodId, quantity }) => {
                const food = foods.find((one) => one.id === foodId);
                return (
                  food && (
                    <label key={foodId} className="amount-field">
                      {food.name}, {food.unit}s
                      <input
                        name={`quantity-${foodId}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="20"
                        step="0.5"
                        defaultValue={quantity}
                      />
                    </label>
                  )
                );
              })}
              <p className="hint">Set a food to 0 to take it out.</p>
              <FoodSelect name="add" foods={foods} label="Add a food" />
              <button type="submit" className="secondary">
                Save meal
              </button>
            </form>
          </details>
        ))}
      </div>

      {(["pg", "office", "own"] as const).map((list) => (
        <section key={list} id={list}>
          <h2>{LIST_TITLES[list].title}</h2>
          <p className="hint">{LIST_TITLES[list].hint}</p>
          <div className="folds">
            {sources
              .filter((source) => source.list === list)
              .map((source) => (
                <Source key={`${source.id}-${JSON.stringify(source)}`} source={source} />
              ))}
          </div>
          <form action={addToList} className="add-source">
            <input type="hidden" name="list" value={list} />
            <FoodSelect
              name="foodId"
              label="Add a food"
              foods={foods.filter(
                (food) => !sources.some((one) => one.list === list && one.foodId === food.id),
              )}
            />
            <button type="submit" className="secondary">
              Add
            </button>
          </form>
        </section>
      ))}
    </Shell>
  );
}

const daysText = (days: number[]) => listed(days.map((day) => WEEKDAYS[day - 1]));

function FoodSelect(props: { name: string; label: string; foods: FoodRow[] }) {
  return (
    <label className="wide-field">
      {props.label}
      <select name={props.name} defaultValue="">
        <option value="">Choose</option>
        {props.foods.map((food) => (
          <option key={food.id} value={food.id}>
            {food.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Source({ source }: { source: SourceRow }) {
  const where = source.slots.map((slot) => SLOT_NAMES[slot]).join(", ") || "Never";
  return (
    <details>
      <summary>
        {source.name}
        <span className="muted">
          {where}
          {source.days ? `, ${daysText(source.days)}` : ""}
        </span>
      </summary>
      <form action={saveSource} className="stack">
        <input type="hidden" name="id" value={source.id} />
        <input type="hidden" name="list" value={source.list} />
        <fieldset className="ticks">
          <legend>Can get it at</legend>
          {SLOTS.map((slot) => (
            <label key={slot}>
              <input
                type="checkbox"
                name="slots"
                value={slot}
                defaultChecked={source.slots.includes(slot)}
              />
              {SLOT_NAMES[slot]}
            </label>
          ))}
        </fieldset>
        <fieldset className="ticks">
          <legend>On</legend>
          {WEEKDAYS.map((name, i) => (
            <label key={name}>
              <input
                type="checkbox"
                name="days"
                value={i + 1}
                defaultChecked={!source.days || source.days.includes(i + 1)}
              />
              {name}
            </label>
          ))}
        </fieldset>
        <label className="amount-field">
          Most in one meal, {source.unit}s
          <input
            name="most"
            type="number"
            inputMode="decimal"
            min="0.5"
            max="20"
            step="0.5"
            defaultValue={source.most}
          />
        </label>
        <button type="submit" className="secondary">
          Save food
        </button>
      </form>
      <form action={deleteSource}>
        <input type="hidden" name="id" value={source.id} />
        <button type="submit" className="quiet">
          Take it off this list
        </button>
      </form>
    </details>
  );
}
