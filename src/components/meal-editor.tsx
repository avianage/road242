"use client";

import { useState, useTransition } from "react";
import { addDays, formatDate, type DateKey } from "../lib/dates.ts";
import { findFood, tableNutrition } from "../lib/meals/foods.ts";
import type { MealDraftItem } from "../lib/meals/form.ts";
import {
  add,
  itemToAskAbout,
  itemTotal,
  mealTotal,
  rounded,
  sameNutrition,
} from "../lib/meals/totals.ts";
import { readTypedMeal } from "../lib/meals/typed.ts";
import type { Food, Nutrition } from "../lib/meals/types.ts";
import { amountLabel, isWeight } from "../lib/meals/words.ts";
import { saveMealForm } from "../server/meal-actions.ts";
import { NumberInput } from "./number-input.tsx";

type Row = Omit<MealDraftItem, "quantity"> & { key: number; quantity: number | null };

const countable = (row: Row) => ({ ...row, quantity: row.quantity ?? 0 });
const format = (n: number) => n.toLocaleString("en-IN");

export function MealEditor(props: {
  mealId: number | null;
  initialItems: MealDraftItem[];
  initialDate: DateKey;
  note: string;
  isSaved: boolean;
  today: DateKey;
  foods: Food[];
  /** What other saved meals add up to, for recent days. */
  otherMeals: Record<DateKey, Nutrition>;
  oldestDay: DateKey;
  proteinMin: number;
}) {
  const { mealId, note, today, foods } = props;
  const [asked] = useState(() => itemToAskAbout(props.initialItems));
  const [rows, setRows] = useState<Row[]>(() => {
    const all = props.initialItems.map((item, key) => ({ ...item, key }));
    // The item with a question goes first, so that I see it.
    return asked === null ? all : [all[asked], ...all.filter((row) => row.key !== asked)];
  });
  const [question, setQuestion] = useState<number | null>(asked);
  const [date, setDate] = useState(props.initialDate);
  const [adding, setAdding] = useState("");
  const [nextKey, setNextKey] = useState(props.initialItems.length);
  const [error, setError] = useState("");
  const [isSaving, startSaving] = useTransition();

  const change = (key: number, update: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...update } : row)));

  function addFood() {
    const found = readTypedMeal(adding, foods);
    if (!found.length) return;
    setRows((all) => [
      ...all,
      ...found.map(({ item }, i) => ({ ...item, id: null, key: nextKey + i })),
    ]);
    setNextKey(nextKey + found.length);
    setAdding("");
  }

  function save() {
    setError("");
    startSaving(async () => {
      const items = rows.map((row) => ({ ...row, key: undefined }));
      try {
        const answer = await saveMealForm({ id: mealId, date, note, items });
        if (answer?.error) setError(answer.error);
      } catch {
        setError("Couldn't reach your server. Nothing is lost, so try again.");
      }
    });
  }

  const total = mealTotal(rows.map(countable));
  const others = date >= props.oldestDay ? (props.otherMeals[date] ?? null) : undefined;
  const day = others === undefined ? null : others ? add(others, total) : total;
  const shown = rounded(total);

  return (
    <div className="editor">
      <ul className="items">
        {rows.map((row) => (
          <Item
            key={row.key}
            row={row}
            foods={foods}
            question={question === row.key ? row.question : null}
            onAnswer={() => setQuestion(null)}
            onChange={(update) => change(row.key, update)}
            onRemove={() => setRows((all) => all.filter((one) => one.key !== row.key))}
          />
        ))}
      </ul>

      <form
        className="add-food"
        onSubmit={(event) => {
          event.preventDefault();
          addFood();
        }}
      >
        <label htmlFor="add-food">Add food</label>
        <div className="add-food-row">
          <div className="input">
            <input
              id="add-food"
              value={adding}
              onChange={(event) => setAdding(event.target.value)}
              placeholder="2 rotis"
              list="known-foods"
              autoComplete="off"
            />
          </div>
          <button type="submit" className="secondary" disabled={!adding.trim()}>
            Add
          </button>
        </div>
        <datalist id="known-foods">
          {foods.map((food) => (
            <option key={food.id} value={food.name} />
          ))}
        </datalist>
      </form>

      <DayPicker date={date} today={today} onChange={setDate} />

      <div className="save-bar">
        {error && (
          <p className="save-error" role="alert">
            {error}
          </p>
        )}
        <div className="meal-total" aria-live="polite">
          <p className="meal-total-numbers">
            <strong>{format(shown.proteinG)} g</strong> protein{" "}
            <strong>{format(shown.kcal)}</strong> kcal
          </p>
          <p>
            Estimated, with {shown.carbsG} g carbs, {shown.fatG} g fat
          </p>
          {day && (
            <p>
              {formatDate(date)}: {format(Math.round(day.proteinG))} of {props.proteinMin} g protein
            </p>
          )}
        </div>
        <button type="button" className="primary" onClick={save} disabled={isSaving}>
          {isSaving ? "Saving" : "Save"}
        </button>
      </div>
    </div>
  );
}

function DayPicker(props: { date: DateKey; today: DateKey; onChange: (date: DateKey) => void }) {
  const { date, today, onChange } = props;
  const yesterday = addDays(today, -1);
  return (
    <fieldset className="day-picker">
      <legend>Day</legend>
      {[
        { day: yesterday, label: "Yesterday" },
        { day: today, label: "Today" },
      ].map(({ day, label }) => (
        <button key={day} type="button" aria-pressed={date === day} onClick={() => onChange(day)}>
          {label}
          <small>{formatDate(day)}</small>
        </button>
      ))}
      <input
        type="date"
        aria-label="Another day"
        value={date}
        max={today}
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
    </fieldset>
  );
}

function Item(props: {
  row: Row;
  foods: Food[];
  question: string | null;
  onAnswer: () => void;
  onChange: (update: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const { row, foods, question, onChange, onAnswer } = props;
  const total = rounded(itemTotal(countable(row)));
  const step = isWeight(row.unit) ? 10 : 0.5;
  const [startsOpen] = useState(row.perUnit === null);
  const id = `item-${row.key}`;

  function setQuantity(quantity: number | null) {
    onChange({ quantity });
    onAnswer();
  }

  /** Picking a name my table knows brings its numbers along. */
  function finishName() {
    const food = findFood(foods, row.name);
    const known = food && tableNutrition(food, row);
    if (!food || row.source === "table") return;
    onChange(
      known
        ? { ...known, source: "table" }
        : {
            unit: food.unit,
            gramsPerUnit: food.gramsPerUnit,
            perUnit: food.perUnit,
            source: "table",
          },
    );
  }

  function setNumber(field: keyof Nutrition, value: number | null) {
    const current = row.perUnit ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    onChange({ perUnit: { ...current, [field]: value ?? 0 }, source: "me" });
  }

  const known = findFood(foods, row.name);
  const inTable = known && tableNutrition(known, row);
  const matchesTable = Boolean(
    inTable && row.perUnit && sameNutrition(inTable.perUnit, row.perUnit),
  );

  return (
    <li className="item" data-asked={question !== null}>
      {question !== null && (
        <div className="question">
          <p>{question}</p>
          <button type="button" className="quiet" onClick={onAnswer}>
            It&apos;s right
          </button>
        </div>
      )}
      <div className="row">
        <h3>{row.name || "Unnamed food"}</h3>
        <p>{row.perUnit ? `${total.kcal} kcal, ${total.proteinG} g protein` : "Needs numbers"}</p>
      </div>
      <div className="stepper">
        <button
          type="button"
          aria-label={`Less ${row.name}`}
          disabled={(row.quantity ?? 0) <= step}
          onClick={() => setQuantity(Math.max(step, (row.quantity ?? 0) - step))}
        >
          −
        </button>
        <NumberInput value={row.quantity} onChange={setQuantity} label={`Amount of ${row.name}`} />
        <button
          type="button"
          aria-label={`More ${row.name}`}
          onClick={() => setQuantity((row.quantity ?? 0) + step)}
        >
          +
        </button>
        <span className="unit-name">
          {amountLabel(row.quantity ?? 0, row.unit).replace(/^\S+ /, "")}
          {row.servedQuantity !== null && (
            <small>of {Math.round(row.servedQuantity * 100) / 100} served</small>
          )}
        </span>
        <button
          type="button"
          className="quiet"
          onClick={props.onRemove}
          aria-label={`Remove ${row.name}`}
        >
          Remove
        </button>
      </div>
      <details open={startsOpen}>
        <summary>
          {matchesTable
            ? "From your foods"
            : row.source === "me"
              ? "Your numbers"
              : row.confidence === "low"
                ? "AI estimate, not sure"
                : "AI estimate"}
          <span>Edit food</span>
        </summary>
        <div className="numbers">
          <div className="field wide">
            <label htmlFor={`${id}-name`}>Food</label>
            <div className="input">
              <input
                id={`${id}-name`}
                value={row.name}
                list="known-foods"
                autoComplete="off"
                onChange={(event) =>
                  onChange({
                    name: event.target.value,
                    source: row.source === "table" ? "model" : row.source,
                  })
                }
                onBlur={finishName}
              />
            </div>
          </div>
          <p className="hint wide">
            Numbers for 1 {row.unit}
            {row.gramsPerUnit && !isWeight(row.unit)
              ? ` (about ${Math.round(row.gramsPerUnit)} g)`
              : ""}
            . If you change them, your foods list remembers them.
          </p>
          {(
            [
              ["proteinG", "Protein, g"],
              ["kcal", "Calories"],
              ["carbsG", "Carbs, g"],
              ["fatG", "Fat, g"],
            ] as const
          ).map(([field, label]) => (
            <div className="field" key={field}>
              <label htmlFor={`${id}-${field}`}>{label}</label>
              <div className="input">
                <NumberInput
                  id={`${id}-${field}`}
                  value={row.perUnit?.[field] ?? null}
                  onChange={(value) => setNumber(field, value)}
                />
              </div>
            </div>
          ))}
        </div>
      </details>
    </li>
  );
}
