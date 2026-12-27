// The rules for the rest of my day. One pure function: no clock, database or AI.
//
// It starts from my usual meals and only ever adds to them, in this order: protein, carbs
// for the run, calories. It never adds a meal, and it knows nothing about other days, so
// nothing can carry over.
import { isoWeekday } from "../dates.ts";
import { add, mealTotal } from "../meals/totals.ts";
import { NO_FOOD, type Nutrition } from "../meals/types.ts";
import { foodKey, unitKey } from "../meals/words.ts";
import { daySlots } from "./schedule.ts";
import {
  isMain,
  MAIN_SLOTS,
  type DayPlan,
  type DaySlot,
  type DayState,
  type FoodSource,
  type ItemChange,
  type PlannedItem,
  type SlotId,
  type UsualMeal,
} from "./types.ts";

/** Nothing is added to a meal beyond these. My usual meals may be larger by themselves. */
export const MEAL_PROTEIN_MAX_G = 50;
export const MEAL_KCAL_MAX = 1000;
const LONG_DAY_MEAL_KCAL_MAX = 1200;
/** New foods in one meal, so a gap never turns into a pile of side dishes. */
const MAX_ADDED_FOODS = 2;
const PRE_RUN_CARBS_G = 30;
/** Differences smaller than this aren't worth a change. */
const SMALL_KCAL = 100;
const SHORT_SHARE = 0.1;

/** I never want these, whatever a list says. */
export const isUnwanted = (name: string): boolean => /peanut|groundnut|sattu/i.test(name);

const share = (n: Nutrition, grams: number, kcalPerG: number) =>
  n.kcal > 0 ? (grams * kcalPerG) / n.kcal : 0;
const isProteinFood = (f: FoodSource) => share(f.perUnit, f.perUnit.proteinG, 4) >= 0.2;
const isCarbFood = (f: FoodSource) => share(f.perUnit, f.perUnit.carbsG, 4) >= 0.6;
/** Protein powder: once a day, and only in milk. */
const isPowder = (f: Pick<FoodSource, "perUnit">) => share(f.perUnit, f.perUnit.proteinG, 4) >= 0.7;

/** Chicken, egg or paneer curry. One in a meal is enough. */
const isMainDish = (f: Pick<FoodSource, "perUnit">) =>
  f.perUnit.kcal >= 200 && share(f.perUnit, f.perUnit.proteinG, 4) >= 0.15;

/** Things I count go up by one, a katori or plate by half. */
const stepOf = (food: Pick<FoodSource, "unit" | "name">) =>
  ["piece", "slice", "scoop", "glass", "cup", "spoon"].includes(unitKey(food.unit, food.name))
    ? 1
    : 0.5;

type Meal = { slot: SlotId; time: number; items: PlannedItem[]; hasPostRun: boolean };

const totalOf = (meals: Meal[]) => meals.map((m) => mealTotal(m.items)).reduce(add, NO_FOOD);

/** Foods I can get at a place and meal today. */
function available(state: DayState, slot: SlotId, place = state.place): FoodSource[] {
  const weekday = isoWeekday(state.date);
  const found = state.foods.filter(
    (food) =>
      (place === "office" ? food.list === "office" : food.list !== "office") &&
      food.slots.includes(slot) &&
      (food.days === null || food.days.includes(weekday)) &&
      !isUnwanted(food.name),
  );
  // The same food can be on two lists. Its first entry counts.
  return found.filter((food, i) => found.findIndex((f) => f.foodId === food.foodId) === i);
}

function toItem(food: FoodSource, quantity: number, change: ItemChange): PlannedItem {
  const { foodId, name, unit, gramsPerUnit, perUnit } = food;
  const usualQuantity = change === "added" ? 0 : quantity;
  return { foodId, name, unit, gramsPerUnit, perUnit, quantity, usualQuantity, change };
}

export function usualMealsFor(
  state: Pick<DayState, "date" | "usual">,
  slot: SlotId,
  place: DayState["place"],
): UsualMeal[] {
  const weekday = isoWeekday(state.date);
  return state.usual.filter(
    (meal) =>
      meal.slot === slot &&
      meal.place === place &&
      (meal.days === null || meal.days.includes(weekday)),
  );
}

/** My usual meal, made of what I can really get. Prefers the first one I can get in full. */
function usualItems(state: DayState, slot: SlotId, place = state.place): PlannedItem[] {
  const foods = available(state, slot, place);
  const choices = usualMealsFor(state, slot, place).map((meal) => {
    const items = meal.items.flatMap(({ foodId, quantity }) => {
      const food = foods.find((one) => one.foodId === foodId);
      return food ? [toItem(food, quantity, "same")] : [];
    });
    return { items, missing: meal.items.length - items.length };
  });
  return choices.sort((a, b) => a.missing - b.missing)[0]?.items ?? [];
}

function addItems(meal: Meal, extra: PlannedItem[], change: ItemChange) {
  for (const item of extra) {
    const same = meal.items.find((one) => one.foodId === item.foodId);
    if (same) {
      same.quantity += item.quantity;
      same.usualQuantity += item.usualQuantity;
      same.change = change;
    } else {
      meal.items.push({ ...item, change });
    }
  }
}

/** The day as I usually eat it, with the food around the run in the right meals. */
function usualDay(state: DayState, slots: DaySlot[], place = state.place): Meal[] {
  const isAhead = (slot: DaySlot) => slot.status === "open";
  const meals = slots.filter(isAhead).map(({ id, time }): Meal => ({
    slot: id,
    time,
    items: usualItems(state, id, place),
    hasPostRun: id === "postRun",
  }));

  // Whey milk belongs after a run. When that meets a usual meal, they are eaten together.
  // Without a run it goes with the next usual meal, which is breakfast on a rest day.
  const post = slots.find((slot) => slot.id === "postRun");
  const hadPowder = state.eaten.some((meal) =>
    meal.foodNames.some((name) =>
      state.foods.some((food) => isPowder(food) && foodKey(food.name) === foodKey(name)),
    ),
  );
  const host = post
    ? post.status === "combined"
      ? meals.find((meal) => isMain(meal.slot) && meal.time === post.time)
      : undefined
    : hadPowder || state.skipped.includes("postRun")
      ? undefined
      : meals.find((meal) => isMain(meal.slot));
  if (host) {
    const foods = available(state, host.slot, place);
    // Two meals in one still keep to sensible amounts.
    const extra = usualItems(state, "postRun", place).flatMap((item) => {
      const most = foods.find((food) => food.foodId === item.foodId)?.most ?? 0;
      const has = host.items.find((one) => one.foodId === item.foodId)?.quantity ?? 0;
      const quantity = Math.min(item.quantity, most - has);
      return quantity > 0 ? [{ ...item, quantity, usualQuantity: quantity }] : [];
    });
    if (extra.length) {
      addItems(host, extra, "moved");
      host.hasPostRun = true;
    }
  }
  return meals;
}

type Option = {
  meal: Meal;
  foods: { food: FoodSource; by: number }[];
  gain: number;
  rank: number[];
};

function applyOption({ meal, foods }: Option) {
  for (const { food, by } of foods) {
    const item = meal.items.find((one) => one.foodId === food.foodId);
    if (!item) meal.items.push(toItem(food, by, "added"));
    else {
      item.quantity += by;
      if (item.change !== "added") item.change = "more";
    }
  }
}

const compareRanks = (a: Option, b: Option) => {
  const i = a.rank.findIndex((value, at) => value !== b.rank[at]);
  return i < 0 ? 0 : a.rank[i] - b.rank[i];
};

const addedCount = (meal: Meal) => meal.items.filter((item) => item.change === "added").length;

/** Every sensible way to get more protein into one of the remaining usual meals. */
function proteinOptions(state: DayState, meals: Meal[], dayProtein: number): Option[] {
  const powderUsed =
    meals.some((meal) => meal.items.some(isPowder)) ||
    state.eaten.some((meal) =>
      meal.foodNames.some((name) =>
        state.foods.some((food) => isPowder(food) && foodKey(food.name) === foodKey(name)),
      ),
    );
  const options: Option[] = [];
  // Dinner first: it is the meal I size, while lunch is whatever the PG or office serves.
  [...meals].reverse().forEach((meal, order) => {
    if (!isMain(meal.slot)) return;
    const now = mealTotal(meal.items);
    const foods = available(state, meal.slot);
    for (const food of foods.filter(isProteinFood)) {
      const has = meal.items.find((item) => item.foodId === food.foodId)?.quantity ?? 0;
      const isNew = has === 0;
      if (isNew && addedCount(meal) >= MAX_ADDED_FOODS) continue;
      if (isNew && isMainDish(food) && meal.items.some(isMainDish)) continue;
      const milk = isPowder(food) ? foods.find((one) => foodKey(one.name) === "milk") : undefined;
      if (isPowder(food) && (powderUsed || !milk)) continue;
      const step = stepOf(food);
      for (let by = step; has + by <= food.most + 1e-9; by += step) {
        const parts = [{ food, by }, ...(milk ? [{ food: milk, by: 1 }] : [])];
        const extra = mealTotal(
          parts.map((part) => ({ quantity: part.by, perUnit: part.food.perUnit })),
        );
        if (now.proteinG + extra.proteinG > MEAL_PROTEIN_MAX_G) break;
        if (now.kcal + extra.kcal > MEAL_KCAL_MAX) break;
        const over = dayProtein + extra.proteinG > state.targets.protein.max ? 1 : 0;
        const rank = [over, isPowder(food) ? 1 : 0, isNew ? 1 : 0, order, extra.proteinG];
        options.push({ meal, foods: parts, gain: extra.proteinG, rank });
      }
    }
  });
  return options;
}

function fixProtein(state: DayState, meals: Meal[], eaten: Nutrition) {
  for (;;) {
    const protein = eaten.proteinG + totalOf(meals).proteinG;
    const gap = state.targets.protein.min - protein;
    if (gap <= 0.5) return;
    const options = proteinOptions(state, meals, protein);
    if (!options.length) return;
    // One change that covers it is best. Otherwise take the biggest step and look again.
    const enough = options.filter((option) => option.gain >= gap - 0.5).sort(compareRanks);
    applyOption(enough[0] ?? options.sort((a, b) => b.gain - a.gain || compareRanks(a, b))[0]);
  }
}

/** Calories lost earlier in a normal day add at most this much of a staple to a meal. */
const NORMAL_DAY_EXTRA = 1;

/** One more step of a carb food in a meal, or a new one if the meal has none. */
function growCarbs(state: DayState, meal: Meal, kcalMax: number, extraMax = Infinity): boolean {
  const foods = available(state, meal.slot).filter(isCarbFood);
  const present = foods.filter((food) => meal.items.some((item) => item.foodId === food.foodId));
  const { kcal, proteinG } = mealTotal(meal.items);
  const usualProtein = mealTotal(
    meal.items.map((item) => ({ ...item, quantity: item.usualQuantity })),
  ).proteinG;
  const proteinMax = Math.max(MEAL_PROTEIN_MAX_G, usualProtein + 10);
  const usualAmount = (food: FoodSource) =>
    meal.items.find((item) => item.foodId === food.foodId)?.usualQuantity ?? 0;
  const amount = (food: FoodSource) =>
    meal.items.find((item) => item.foodId === food.foodId)?.quantity ?? 0;
  const next = (present.length ? present : foods)
    // The plain staple grows, not the coffee or the honey.
    .filter((food) => food.perUnit.kcal >= 70 && amount(food) + stepOf(food) <= food.most + 1e-9)
    .filter((food) => amount(food) + stepOf(food) <= usualAmount(food) + extraMax)
    .filter((food) => kcal + food.perUnit.kcal * stepOf(food) <= kcalMax)
    .filter((food) => proteinG + food.perUnit.proteinG * stepOf(food) <= proteinMax)
    .sort((a, b) => b.perUnit.kcal * b.most - a.perUnit.kcal * a.most)[0];
  if (!next) return false;
  applyOption({ meal, foods: [{ food: next, by: stepOf(next) }], gain: 0, rank: [] });
  return true;
}

function fixCarbsAndCalories(state: DayState, meals: Meal[], eaten: Nutrition, usual: Nutrition) {
  const { targets } = state;
  const isLongDay = targets.carbDay !== "normal";

  const pre = meals.find((meal) => meal.slot === "preRun");
  if (pre) {
    while (mealTotal(pre.items).carbsG < PRE_RUN_CARBS_G) {
      if (!growCarbs(state, pre, MEAL_KCAL_MAX)) break;
    }
  }

  // On a normal day the aim is what my usual meals come to, so that a day eaten as planned
  // needs no change. Around a long run it is the full target.
  const aim = isLongDay
    ? { kcal: targets.kcal, carbsG: targets.carbsG }
    : {
        kcal: Math.min(targets.kcal, usual.kcal),
        carbsG: Math.min(targets.carbsG, usual.carbsG),
      };
  const kcalMax = isLongDay ? LONG_DAY_MEAL_KCAL_MAX : MEAL_KCAL_MAX;
  const extraMax = isLongDay ? Infinity : NORMAL_DAY_EXTRA;
  const full = new Set<Meal>();
  for (;;) {
    const day = add(eaten, totalOf(meals));
    const carbsGap = aim.carbsG - day.carbsG;
    const kcalGap = aim.kcal - day.kcal;
    if (kcalGap < SMALL_KCAL && carbsGap < SMALL_KCAL / 4) return;
    // Never past the calorie target, even if carbs are short.
    if (day.kcal + SMALL_KCAL > targets.kcal) return;
    const smallest = meals
      .filter((meal) => isMain(meal.slot) && !full.has(meal))
      .sort((a, b) => mealTotal(a.items).kcal - mealTotal(b.items).kcal)[0];
    if (!smallest) return;
    if (!growCarbs(state, smallest, kcalMax, extraMax)) full.add(smallest);
  }
}

/** How much more of my staples would fit in the meals left, up to the calorie target. */
function roomFor(state: DayState, planned: Meal[], eaten: Nutrition): DayPlan["room"] {
  const { targets } = state;
  const meals = structuredClone(planned);
  const full = new Set<Meal>();
  for (;;) {
    if (add(eaten, totalOf(meals)).kcal + SMALL_KCAL > targets.kcal) break;
    const smallest = meals
      .filter((meal) => isMain(meal.slot) && !full.has(meal))
      .sort((a, b) => mealTotal(a.items).kcal - mealTotal(b.items).kcal)[0];
    if (!smallest) break;
    if (!growCarbs(state, smallest, MEAL_KCAL_MAX)) full.add(smallest);
  }
  return meals.flatMap((meal, i) =>
    meal.items.flatMap(({ foodId, name, unit, gramsPerUnit, quantity }) => {
      const has = planned[i].items.find((item) => item.foodId === foodId)?.quantity ?? 0;
      const more = { slot: meal.slot, name, unit, gramsPerUnit, quantity: quantity - has };
      return quantity > has ? [more] : [];
    }),
  );
}

/** What to eat in the usual meals I still have today, and what will be short anyway. */
export function planDay(state: DayState): DayPlan {
  const { targets, run } = state;
  const eaten = state.eaten.map((meal) => meal.nutrition).reduce(add, NO_FOOD);
  const slots = daySlots(state);
  const meals = usualDay(state, slots);

  const untouched: DayState = { ...state, now: 0, eaten: [], skipped: [], place: "pg" };
  const usual = totalOf(usualDay(untouched, daySlots(untouched)));

  const before = eaten.proteinG + totalOf(meals).proteinG;
  fixProtein(state, meals, eaten);
  fixCarbsAndCalories(state, meals, eaten, usual);

  const total = add(eaten, totalOf(meals));
  const lacking = (target: number, has: number) =>
    has < target * (1 - SHORT_SHARE) ? target - has : 0;
  const proteinShort = targets.protein.min - total.proteinG;
  return {
    slots,
    meals: meals
      .filter((meal) => meal.items.length > 0)
      .map((meal) => ({ ...meal, nutrition: mealTotal(meal.items) })),
    total,
    proteinBehindG: Math.max(0, targets.protein.min - before),
    short: {
      proteinG: proteinShort > 0.5 ? proteinShort : 0,
      carbsG: targets.carbDay === "normal" ? 0 : lacking(targets.carbsG, total.carbsG),
      kcal: lacking(targets.kcal, total.kcal),
    },
    room: total.kcal < targets.kcal * (1 - SHORT_SHARE) ? roomFor(state, meals, eaten) : [],
    fuel:
      run && run.minutes > state.fuel.afterMin
        ? {
            minGPerHour: state.fuel.minGPerHour,
            maxGPerHour: state.fuel.maxGPerHour,
            minG: Math.round((state.fuel.minGPerHour * run.minutes) / 60 / 5) * 5,
            maxG: Math.round((state.fuel.maxGPerHour * run.minutes) / 60 / 5) * 5,
          }
        : null,
  };
}

export { MAIN_SLOTS };
