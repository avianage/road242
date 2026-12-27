// Turns a plan into plain sentences, and checks the AI's version of them.
import { unitKey } from "../meals/words.ts";
import {
  isMain,
  SLOT_NAMES,
  type DayPlan,
  type DayState,
  type PlannedItem,
  type PlannedMeal,
  type SlotId,
} from "./types.ts";

type Amount = Pick<PlannedItem, "name" | "unit" | "gramsPerUnit" | "quantity">;

const number = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
const plural = (word: string, n: number) =>
  n <= 1 ? word : /(ss|ch|sh|x)$/.test(word) ? `${word}es` : word.endsWith("s") ? word : `${word}s`;

/** "2 rotis", "2 boiled eggs", "1.5 katoris chicken curry", "50 g dry soya chunks". */
export function foodPhrase({ name, unit, gramsPerUnit, quantity }: Amount): string {
  const food = name.toLowerCase();
  if (unitKey(unit, name) === "piece") return `${number(quantity)} ${plural(food, quantity)}`;
  if (unit === "serving") return `${number(Math.round(quantity * gramsPerUnit))} g ${food}`;
  return `${number(quantity)} ${plural(unit, quantity)} ${food}`;
}

/** What is on top of my usual portion: "1 more roti", "0.5 katori more chicken curry". */
function extraPhrase(item: Amount & { usualQuantity: number }): string {
  const quantity = item.quantity - item.usualQuantity;
  if (item.usualQuantity === 0) return foodPhrase({ ...item, quantity });
  const food = item.name.toLowerCase();
  return unitKey(item.unit, item.name) === "piece"
    ? `${number(quantity)} more ${plural(food, quantity)}`
    : foodPhrase({ ...item, quantity }).replace(new RegExp(`${food}$`), `more ${food}`);
}

export function listed(parts: string[]): string {
  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

const isExtra = (item: PlannedItem) => item.change === "added" || item.change === "more";
const forProtein = (item: PlannedItem) =>
  isExtra(item) && (item.perUnit.proteinG * 4) / item.perUnit.kcal >= 0.2;
const forCarbs = (item: PlannedItem) => isExtra(item) && !forProtein(item);

const atMeal = (slot: SlotId) =>
  isMain(slot) ? `at ${slot}` : slot === "preRun" ? "before the run" : "after the run";

/** All the AI gets to see: a meal, the foods the rules added to it, and the gap they fill. */
export type WordingFacts = { meal: string; foods: string[]; behindG: number; isCovered: boolean };

export type DayWords = {
  /** Why the next meal looks the way it does. One or two sentences. */
  reason: string;
  /** Kind notes about what won't fit, or about a meal I didn't log. */
  notes: string[];
  /** Null when there is nothing for the AI to reword. */
  facts: WordingFacts | null;
};

function proteinFacts(plan: DayPlan): WordingFacts | null {
  const meal = plan.meals.find((one) => one.items.some(forProtein));
  if (!meal || plan.proteinBehindG <= 0.5) return null;
  return {
    meal: SLOT_NAMES[meal.slot].toLowerCase(),
    foods: meal.items.filter(forProtein).map(extraPhrase),
    behindG: Math.max(1, Math.round(plan.proteinBehindG)),
    isCovered: plan.short.proteinG === 0,
  };
}

function proteinSentence({ meal, foods, behindG, isCovered }: WordingFacts): string {
  const effect = isCovered ? "that makes up for" : "that helps with";
  return `Have ${listed(foods)} at ${meal}: ${effect} the ${behindG} g of protein you'd be missing.`;
}

function movedSentence(next: PlannedMeal, state: DayState): string | null {
  if (!next.hasPostRun || !isMain(next.slot)) return null;
  const moved = next.items.filter((item) => item.change === "moved").map((i) => i.name);
  if (!moved.length) return null;
  const food = moved.some((name) => /whey/i.test(name)) ? "whey milk" : "food after the run";
  return state.run
    ? `Your run ends close to ${next.slot}, so the ${food} comes with it.`
    : `There's no run today, so the ${food} goes with ${next.slot}.`;
}

export function describePlan(plan: DayPlan, state: DayState): DayWords {
  const [next] = plan.meals;
  const facts = proteinFacts(plan);
  const notes: string[] = [];

  const missed = plan.slots.filter((slot) => isMain(slot.id) && slot.status === "missed");
  if (missed.length && next) {
    const names = listed(missed.map((slot) => slot.id));
    notes.push(
      `${names[0].toUpperCase()}${names.slice(1)} ${missed.length > 1 ? "aren't" : "isn't"} logged, so this counts it as not eaten.`,
    );
  }
  if (plan.short.proteinG > 0) {
    const grams = Math.max(1, Math.round(plan.short.proteinG));
    notes.push(
      next
        ? `The day will still end about ${grams} g short on protein. That's fine: no need to force more in, and tomorrow is a normal day.`
        : `Today ended about ${grams} g short on protein. That's fine. Tomorrow is a normal day.`,
    );
  }
  if (plan.short.kcal > 0 && next) {
    const under = Math.round(plan.short.kcal / 50) * 50;
    // Only the next usual meal: the others get their own turn.
    const where = plan.room[0]?.slot;
    const extras = plan.room
      .filter((one) => one.slot === where)
      .map((one) => extraPhrase({ ...one, quantity: one.quantity + 1, usualQuantity: 1 }));
    notes.push(
      `Eaten like this, the day is about ${under.toLocaleString("en-IN")} kcal under your target.` +
        (where ? ` If you're hungry, there's room for ${listed(extras)} ${atMeal(where)}.` : ""),
    );
  }

  if (!next) return { reason: "That's every meal for today.", notes, facts: null };

  const sentences: string[] = [];
  const moved = movedSentence(next, state);
  if (moved) sentences.push(moved);
  if (facts) sentences.push(proteinSentence(facts));
  const carbs = next.items.filter(forCarbs);
  if (carbs.length && sentences.length < 2) {
    const extra = listed(carbs.map(extraPhrase));
    const why = {
      "long-run": "for today's long run",
      "before-long-run": "ready for tomorrow's long run",
      normal: next.slot === "preRun" ? "for energy on the run" : "to make up for earlier",
    }[state.targets.carbDay];
    sentences.push(`Have ${extra}, ${why}.`);
  }
  if (!sentences.length) {
    sentences.push(
      state.place === "office"
        ? "Office food, since you're there."
        : `Your usual food, nothing to change.`,
    );
  }
  return { reason: sentences.join(" "), notes, facts };
}

/** The part of the reason that the AI's sentences replace. */
export function withWording(words: DayWords, text: string | null): string {
  return words.facts && text
    ? words.reason.replace(proteinSentence(words.facts), text)
    : words.reason;
}

// The AI may only use these words around the foods it was given. A list of allowed words is
// stricter than looking for forbidden foods: an unknown food can't slip through.
export const ALLOWED_WORDS = new Set(
  `a about add adding additional after all along alongside also and are as at back be behind better both bring brings but
  by can close closes comes comfortably complete completes cover covers day did doing dinner easily easy eat end enough
  evening extra fill fills fine finish for from full gap gentle get gets getting gives go goal good great have having
  helps here hit i in include into is it it's its just keep keeps lands left let's little lovely lunch breakfast make
  makes meal missing more need needed nice nicely of off on plan plate please portion protein reach ready rest right
  round simple simply small so solid still strong support target that that's the them there these they this to today
  tonight top toward towards track up usual we well will with work works you you'd you'll you're your yourself`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Returns the AI's text if it says exactly what the rules decided, or null. Every food must
 * be there with its amount, the only other number allowed is the gap, and every other word
 * must be on the list above.
 */
export function checkWording(text: string, facts: WordingFacts): string | null {
  const clean = text.trim().replace(/\s+/g, " ").replaceAll("’", "'");
  if (!clean || clean.length > 220 || !/[.!]$/.test(clean)) return null;
  if ((clean.match(/[.!?](\s|$)/g) ?? []).length > 2) return null;

  let rest = clean.toLowerCase();
  for (const food of [...facts.foods].sort((a, b) => b.length - a.length)) {
    if (rest.split(food).length !== 2) return null;
    rest = rest.replace(food, " ");
  }
  rest = rest.replace(new RegExp(`\\b${facts.behindG} ?g\\b`, "g"), " ");
  // Only the meal they belong to may be named.
  for (const meal of ["breakfast", "lunch", "dinner"]) {
    if (meal !== facts.meal && new RegExp(`\\b${meal}\\b`).test(rest)) return null;
  }
  if (
    !facts.isCovered &&
    /\b(cover|covers|complete|completes|reach|hit|fill|fills|enough)\b/.test(rest)
  ) {
    return null;
  }
  const left = rest.split(/[^a-z0-9']+/).filter(Boolean);
  return left.every((word) => ALLOWED_WORDS.has(word)) ? clean : null;
}
