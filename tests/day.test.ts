import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/dates.ts";
import { DEFAULT_SOURCES, DEFAULT_TIMES, DEFAULT_USUAL_MEALS } from "../src/lib/day/defaults.ts";
import { MEAL_KCAL_MAX, MEAL_PROTEIN_MAX_G, planDay } from "../src/lib/day/rules.ts";
import { daySlots, formatTime, fromClock, guessSlot, toClock } from "../src/lib/day/schedule.ts";
import {
  SLOTS,
  type DayPlan,
  type DayState,
  type EatenMeal,
  type FoodSource,
  type SlotId,
  type UsualMeal,
} from "../src/lib/day/types.ts";
import { mealTotal } from "../src/lib/meals/totals.ts";
import type { Nutrition } from "../src/lib/meals/types.ts";
import { USUAL_FOODS } from "../src/lib/meals/usual-foods.ts";
import { estimatedMinutes, isRun } from "../src/lib/plan/describe.ts";
import { planSeed } from "../src/lib/plan/seed.ts";
import { DEFAULT_SETTINGS, dayTargets, type Body } from "../src/lib/targets/calculate.ts";

const MON = "2026-12-28"; // Easy 4 km
const TUE = "2026-12-29"; // Strength A
const WED = "2026-12-30"; // Easy 4 km
const REST = "2027-01-01"; // Friday, rest
const SUN = "2027-01-03"; // Rest or walk

const at = (clock: string) => fromClock(clock)!;
const body: Body = { sex: "male", birthDate: "1990-06-15", heightCm: 180, weightKg: 80 };
const sessions = planSeed.weeks.flatMap((week) => week.sessions);
const on = (date: string) => sessions.filter((session) => session.date === date);
const idOf = (key: string) => USUAL_FOODS.findIndex((food) => food.seedKey === key) + 1;
const food = (key: string) => USUAL_FOODS[idOf(key) - 1];

const foods: FoodSource[] = DEFAULT_SOURCES.map(({ key, days = null, ...rest }) => ({
  ...rest,
  days,
  foodId: idOf(key),
  name: food(key).name,
  unit: food(key).unit,
  gramsPerUnit: food(key).gramsPerUnit,
  perUnit: food(key).perUnit,
}));
const usual: UsualMeal[] = DEFAULT_USUAL_MEALS.map(({ days = null, items, ...rest }, i) => ({
  ...rest,
  id: i + 1,
  days,
  items: items.map(([key, quantity]) => ({ foodId: idOf(key), quantity })),
}));

type Change = Partial<DayState> & { runAt?: string; isCancelled?: boolean };

function state(date: string, clock: string, change: Change = {}): DayState {
  const { runAt = "18:00", isCancelled = false, ...rest } = change;
  const today = on(date).filter((session) => !isCancelled || !isRun(session));
  const run = today.find(isRun);
  const { breakfast, lunch, dinner } = DEFAULT_TIMES;
  return {
    date,
    now: at(clock),
    place: "pg",
    times: { breakfast, lunch, dinner },
    run: run ? { start: at(runAt), minutes: estimatedMinutes(run)! } : null,
    targets: dayTargets({
      date,
      body,
      settings: DEFAULT_SETTINGS,
      today,
      tomorrow: on(addDays(date, 1)),
    }),
    eaten: [],
    skipped: [],
    foods,
    usual,
    fuel: { afterMin: 75, minGPerHour: 30, maxGPerHour: 50 },
    ...rest,
  };
}

const ate = (slot: SlotId, nutrition: Partial<Nutrition>, foodNames: string[] = []): EatenMeal => ({
  slot,
  foodNames,
  nutrition: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, ...nutrition },
});
const usualEaten = (key: string): EatenMeal => {
  const meal = DEFAULT_USUAL_MEALS.find((one) => one.key === key)!;
  const items = meal.items.map(([k, quantity]) => ({ quantity, perUnit: food(k).perUnit }));
  return ate(
    meal.slot,
    mealTotal(items),
    meal.items.map(([k]) => food(k).name),
  );
};
const mealOf = (plan: DayPlan, slot: SlotId) => plan.meals.find((meal) => meal.slot === slot);
const amounts = (plan: DayPlan, slot: SlotId) =>
  Object.fromEntries((mealOf(plan, slot)?.items ?? []).map((item) => [item.name, item.quantity]));
const changed = (plan: DayPlan) =>
  plan.meals.flatMap((meal) =>
    meal.items.filter((i) => i.change !== "same").map((i) => `${meal.slot} ${i.change} ${i.name}`),
  );

describe("the seven examples", () => {
  it("1. adds a concrete food to dinner after an office lunch with 12 g of protein", () => {
    const plan = planDay(
      state(MON, "15:00", {
        eaten: [
          usualEaten("oats"),
          ate("lunch", { kcal: 600, proteinG: 12, carbsG: 95, fatG: 18 }),
        ],
      }),
    );
    expect(changed(plan)).toEqual(["dinner added Boiled egg"]);
    expect(amounts(plan, "dinner")).toEqual({
      Roti: 2,
      Sabzi: 1,
      "Dry soya chunks": 1,
      "Boiled egg": 2,
    });
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["preRun", "postRun", "dinner"]);
    expect(plan.total.proteinG).toBeGreaterThanOrEqual(105);
    expect(plan.short.proteinG).toBe(0);
  });

  it("2. moves the food around the run by the same time", () => {
    const eaten = [usualEaten("oats"), usualEaten("dal-rice")];
    const six = planDay(state(MON, "16:00", { eaten }));
    const later = planDay(state(MON, "16:00", { eaten, runAt: "19:30" }));
    for (const slot of ["preRun", "postRun"] as const) {
      expect(mealOf(later, slot)!.time - mealOf(six, slot)!.time).toBe(90);
      expect(amounts(later, slot)).toEqual(amounts(six, slot));
    }
    expect(formatTime(mealOf(later, "preRun")!.time)).toBe("6:45 pm");
    expect(mealOf(later, "dinner")!.time).toBe(mealOf(six, "dinner")!.time);
  });

  it("3. adjusts the other meals after a skipped breakfast, without a make-up snack", () => {
    const plan = planDay(state(MON, "10:30", { skipped: ["breakfast"] }));
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["lunch", "preRun", "postRun", "dinner"]);
    expect(plan.total.proteinG).toBeGreaterThanOrEqual(105);
    expect(changed(plan).length).toBeGreaterThan(0);
    expect(changed(plan).every((text) => /^(lunch|dinner) /.test(text))).toBe(true);
    for (const meal of plan.meals) expect(meal.nutrition.kcal).toBeLessThanOrEqual(MEAL_KCAL_MAX);
  });

  it("4. gives a sensible dinner at 10:30 pm when 60 g short, and a normal tomorrow", () => {
    const eaten = [ate("lunch", { kcal: 900, proteinG: 45, carbsG: 120, fatG: 25 })];
    const plan = planDay(state(MON, "22:30", { eaten }));
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["dinner"]);
    const [dinner] = plan.meals;
    expect(dinner.nutrition.proteinG).toBeGreaterThan(36);
    expect(dinner.nutrition.proteinG).toBeLessThanOrEqual(MEAL_PROTEIN_MAX_G);
    expect(dinner.nutrition.kcal).toBeLessThanOrEqual(MEAL_KCAL_MAX);
    expect(plan.short.proteinG).toBeGreaterThan(5);

    const tomorrow = planDay(state(TUE, "08:00"));
    expect(state(TUE, "08:00").targets.protein).toEqual({ min: 105, max: 120, planned: 113 });
    expect(changed(tomorrow)).toEqual(["breakfast moved Milk", "breakfast moved Whey protein"]);
  });

  it("5. uses chicken, egg or paneer on Wednesday and Sunday, and soya on other days", () => {
    const meat = /Chicken|Egg curry|Paneer/;
    for (let i = 0; i < 7; i++) {
      const date = addDays(MON, i);
      const names = Object.keys(amounts(planDay(state(date, "20:00")), "dinner")).join(", ");
      const isMeatDay = [WED, SUN].includes(date);
      expect(meat.test(names), `${date}: ${names}`).toBe(isMeatDay);
      expect(names.includes("soya"), `${date}: ${names}`).toBe(!isMeatDay);
    }
  });

  it("6. puts the whey milk with breakfast on a rest day", () => {
    const plan = planDay(state(REST, "08:00"));
    expect(amounts(plan, "breakfast")).toMatchObject({ "Whey protein": 1, Milk: 2, Oats: 1 });
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["breakfast", "lunch", "dinner"]);
  });

  it("7. leaves a soya day alone, and sizes a Wednesday or Sunday dinner to reach 105 g", () => {
    const monday = planDay(state(MON, "08:00"));
    expect(changed(monday)).toEqual([]);
    expect(Math.abs(monday.total.proteinG - 107)).toBeLessThan(3);

    for (const date of [WED, SUN]) {
      const plan = planDay(state(date, "08:00"));
      // About 102 g as usual. Sunday has no banana before a run.
      expect(105 - plan.proteinBehindG).toBeGreaterThan(100);
      expect(105 - plan.proteinBehindG).toBeLessThan(103);
      expect(plan.total.proteinG).toBeGreaterThanOrEqual(105);
      expect(plan.total.proteinG).toBeLessThanOrEqual(120);
      expect(amounts(plan, "dinner")).toEqual({ Roti: 2, "Chicken curry": 1.5 });
    }
  });
});

describe("calories", () => {
  it("says plainly when a normal day is far under target, and what there is room for", () => {
    const plan = planDay(state(MON, "08:00"));
    expect(changed(plan)).toEqual([]);
    expect(plan.short.kcal).toBeGreaterThan(500);
    expect(plan.room.map((one) => `${one.slot} ${one.name}`)).toEqual(
      expect.arrayContaining(["lunch Rice", "dinner Roti"]),
    );
    expect(plan.room.every((one) => one.slot !== "preRun" && one.slot !== "postRun")).toBe(true);
  });

  it("stops saying so once my usual portions are large enough", () => {
    const larger = usual.map((meal) => ({
      ...meal,
      items: meal.items.map((i) => ({
        ...i,
        quantity: [idOf("rice"), idOf("roti")].includes(i.foodId) ? i.quantity + 2 : i.quantity,
      })),
    }));
    const plan = planDay(state(REST, "08:00", { usual: larger }));
    expect(plan.short.kcal).toBeLessThan(planDay(state(REST, "08:00")).short.kcal);
  });
});

describe("where I am", () => {
  const officeNames = new Set(foods.filter((f) => f.list === "office").map((f) => f.name));

  it("uses only office food for the meals left, and undo gives the same day back", () => {
    const eaten = [usualEaten("oats")];
    const home = planDay(state(MON, "12:00", { eaten }));
    const office = planDay(state(MON, "12:00", { eaten, place: "office" }));
    expect(office.meals.map((meal) => meal.slot)).toEqual(home.meals.map((meal) => meal.slot));
    for (const item of office.meals.flatMap((meal) => meal.items)) {
      expect(officeNames.has(item.name), item.name).toBe(true);
    }
    expect(office.total.proteinG).toBeGreaterThanOrEqual(105);
    expect(planDay(state(MON, "12:00", { eaten, place: "pg" }))).toEqual(home);
  });

  it("follows the lists when I edit them", () => {
    const noChicken = foods.filter((f) => f.name !== "Chicken curry");
    expect(amounts(planDay(state(WED, "20:00", { foods: noChicken })), "dinner")).toHaveProperty(
      "Egg curry",
    );
    const nothing = planDay(state(MON, "12:00", { foods: [] }));
    expect(nothing.meals).toEqual([]);
    expect(nothing.short.proteinG).toBeGreaterThan(100);
  });
});

describe("one main dish", () => {
  it("never puts paneer and chicken curry in the same dinner", () => {
    for (const lunch of [5, 12, 25]) {
      const eaten = [usualEaten("oats"), ate("lunch", { kcal: 500, proteinG: lunch })];
      const plan = planDay(state(WED, "15:00", { eaten, place: "office" }));
      const mains = Object.keys(amounts(plan, "dinner")).filter((name) => /curry/.test(name));
      expect(mains).toHaveLength(1);
    }
  });
});

describe("skipping", () => {
  it("closes only that meal, and undo opens it again", () => {
    const plan = planDay(state(MON, "17:00", { skipped: ["dinner"] }));
    expect(mealOf(plan, "dinner")).toBeUndefined();
    expect(plan.slots.find((slot) => slot.id === "dinner")?.status).toBe("skipped");
    expect(mealOf(planDay(state(MON, "17:00")), "dinner")).toBeDefined();
  });

  it("suggests nothing once every meal is behind me", () => {
    const plan = planDay(state(MON, "22:30", { skipped: ["dinner"] }));
    expect(plan.meals).toEqual([]);
    expect(plan.short.proteinG).toBeGreaterThan(0);
  });
});

describe("the run", () => {
  const eaten = [usualEaten("oats"), usualEaten("dal-rice")];

  it("combines the whey milk with dinner when the run is late", () => {
    const plan = planDay(state(MON, "19:00", { eaten, runAt: "21:00" }));
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["preRun", "dinner"]);
    const dinner = mealOf(plan, "dinner")!;
    expect(dinner.hasPostRun).toBe(true);
    expect(dinner.time).toBeGreaterThan(at("21:30"));
    expect(amounts(plan, "dinner")).toMatchObject({ Milk: 1, "Whey protein": 1, Roti: 2 });
    expect(plan.slots.find((slot) => slot.id === "postRun")?.status).toBe("combined");
  });

  it("drops the pre-run food and moves the whey milk when it is cancelled", () => {
    const on = state(MON, "16:00", { eaten });
    const off = state(MON, "16:00", { eaten, isCancelled: true });
    const plan = planDay(off);
    expect(plan.meals.map((meal) => meal.slot)).toEqual(["dinner"]);
    expect(amounts(plan, "dinner")).toMatchObject({ Milk: 1, "Whey protein": 1 });
    expect(on.targets.trainingKcal).toBe(320);
    expect(off.targets.trainingKcal).toBe(0);
    expect(off.targets.kcal).toBeLessThan(on.targets.kcal);
  });

  it("doesn't move whey milk I already had", () => {
    const had = [...eaten, usualEaten("whey-milk")];
    const plan = planDay(state(MON, "20:00", { eaten: had, isCancelled: true }));
    expect(amounts(plan, "dinner")).not.toHaveProperty("Whey protein");
  });

  it("keeps strength in the targets when only the run is cancelled", () => {
    const thursday = "2027-01-21"; // Easy 5 km, then Strength B
    expect(state(thursday, "12:00", { isCancelled: true }).targets.trainingKcal).toBe(133);
  });

  it("shows fuel only above 75 minutes", () => {
    const short = state(MON, "12:00");
    const fuel = (minutes: number) =>
      planDay({ ...short, run: { start: at("18:00"), minutes } }).fuel;
    expect(fuel(75)).toBeNull();
    expect(fuel(150)).toEqual({ minGPerHour: 30, maxGPerHour: 50, minG: 75, maxG: 125 });
  });

  it("gives larger portions around a long run, within reason", () => {
    const friday = planDay(state("2027-05-21", "08:00")); // Half marathon tomorrow
    const rice = mealOf(friday, "lunch")!.items.find((item) => item.name === "Rice")!;
    expect(rice.quantity).toBeGreaterThan(1);
    expect(rice.quantity).toBeLessThanOrEqual(3);
    expect(friday.total.kcal).toBeLessThanOrEqual(state("2027-05-21", "08:00").targets.kcal + 50);
  });
});

describe("whatever happens", () => {
  /** Every day of the plan, at many times, in both places, with all sorts of days so far. */
  const cases: DayState[] = [];
  const pasts: Partial<DayState>[] = [
    {},
    { skipped: ["breakfast"] },
    { skipped: ["breakfast", "lunch"] },
    { eaten: [ate("breakfast", { kcal: 900, proteinG: 80, carbsG: 90, fatG: 20 })] },
    { eaten: [ate("lunch", { kcal: 2600, proteinG: 130, carbsG: 300, fatG: 90 })] },
  ];
  for (let i = 0; i < 245; i += 1) {
    const date = addDays(MON, i);
    for (const clock of ["07:00", "14:00", "19:00", "23:30"]) {
      for (const place of ["pg", "office"] as const) {
        for (const past of pasts) {
          for (const runAt of ["06:30", "18:00", "20:30"]) {
            cases.push(state(date, clock, { place, runAt, ...past }));
          }
        }
      }
    }
  }
  const plans = cases.map((one) => ({ one, plan: planDay(one) }));

  // One list of problems per rule: an expect for every item of every plan would be slow.
  const problems = (find: (one: DayState, plan: DayPlan) => (string | false)[]) =>
    plans.flatMap(({ one, plan }) =>
      find(one, plan)
        .filter((text) => text !== false)
        .map((text) => `${one.date} ${one.now} ${one.place}: ${text}`),
    );

  it("only uses my usual meals, each once, and only those ahead of me", () => {
    expect(
      problems((one, plan) => {
        const slots = plan.meals.map((meal) => meal.slot);
        return slots.flatMap((slot, i) => [
          slots.indexOf(slot) !== i && `${slot} twice`,
          !SLOTS.includes(slot) && `${slot} is new`,
          one.skipped.includes(slot) && `${slot} was skipped`,
          plan.slots.find((s) => s.id === slot)?.status !== "open" && `${slot} isn't open`,
          !one.run && !isMainSlot(slot) && `${slot} without a run`,
        ]);
      }),
    ).toEqual([]);
  });

  it("only uses food I can get there, in realistic amounts", () => {
    expect(
      problems((one, plan) =>
        plan.meals.flatMap((meal) => {
          const changes = meal.items.map((item) => item.change);
          return [
            // Two for protein and one staple.
            changes.filter((change) => change === "added").length > 3 && `${meal.slot}: too many`,
            (changes.includes("added") || changes.includes("more")) &&
              meal.nutrition.kcal > 1200 &&
              `${meal.slot}: too large`,
            ...meal.items.map((item) => {
              const source = foods.find(
                (f) =>
                  f.foodId === item.foodId &&
                  f.slots.includes(meal.slot) &&
                  (one.place === "office") === (f.list === "office"),
              );
              return (!source || item.quantity > source.most) && `${meal.slot}: ${item.name}`;
            }),
          ];
        }),
      ),
    ).toEqual([]);
  });

  it("never suggests less than my usual portion, or whey twice", () => {
    expect(
      problems((_, plan) => {
        const items = plan.meals.flatMap((meal) => meal.items);
        return [
          items.some((item) => item.quantity < item.usualQuantity) && "less than usual",
          items.filter((item) => item.name === "Whey protein").length > 1 && "whey twice",
        ];
      }),
    ).toEqual([]);
  });

  it("adds up", () => {
    for (const { one, plan } of plans) {
      const eatenKcal = one.eaten.reduce((sum, meal) => sum + meal.nutrition.kcal, 0);
      const planned = plan.meals.reduce((sum, meal) => sum + meal.nutrition.kcal, 0);
      expect(plan.total.kcal).toBeCloseTo(eatenKcal + planned, 6);
    }
  });

  it("never suggests peanut butter or sattu, even from my own lists", () => {
    const bad = ["Peanut butter", "Sattu drink"].map((name, i) => ({
      ...foods[0],
      foodId: 900 + i,
      name,
      list: "pg" as const,
      slots: [...SLOTS],
      days: null,
      perUnit: { kcal: 100, proteinG: 20, carbsG: 2, fatG: 1 },
    }));
    const plan = planDay(state(MON, "22:30", { foods: [...bad, ...foods] }));
    expect(plan.meals[0].items.some((item) => item.foodId >= 900)).toBe(false);
  });
});

const isMainSlot = (slot: SlotId) => slot !== "preRun" && slot !== "postRun";

describe("which meals are still ahead", () => {
  const status = (clock: string, change: Change = {}) =>
    Object.fromEntries(daySlots(state(MON, clock, change)).map((slot) => [slot.id, slot.status]));

  it("follows the clock", () => {
    expect(status("11:59").breakfast).toBe("open");
    expect(status("12:00")).toMatchObject({ breakfast: "missed", lunch: "open" });
    expect(status("18:00")).toMatchObject({ lunch: "missed", preRun: "missed", postRun: "open" });
    expect(daySlots({ ...state(MON, "10:00"), now: 26 * 60 }).at(-1)?.status).toBe("open");
    expect(daySlots({ ...state(MON, "10:00"), now: 27 * 60 }).at(-1)?.status).toBe("missed");
  });

  it("closes earlier meals once a later one is eaten", () => {
    expect(status("11:30", { eaten: [ate("lunch", { kcal: 500 })] }).breakfast).toBe("missed");
  });
});

describe("which meal I logged", () => {
  const { breakfast, lunch, dinner } = DEFAULT_TIMES;
  const guess = (clock: string, kcal: number) =>
    guessSlot(
      { time: at(clock), nutrition: { kcal, proteinG: 0, carbsG: 0, fatG: 0 } },
      { breakfast, lunch, dinner },
      { start: at("18:00"), minutes: 35 },
    );
  it.each([
    ["09:30", 400, "breakfast"],
    ["14:30", 700, "lunch"],
    ["15:30", 700, "lunch"],
    ["17:15", 165, "preRun"],
    ["17:45", 700, "dinner"],
    ["19:10", 273, "postRun"],
    ["20:30", 600, "dinner"],
    ["16:00", 5, null],
  ])("at %s with %i kcal is %s", (clock, kcal, slot) => {
    expect(guess(clock, kcal)).toBe(slot);
  });
});

it("reads and writes times", () => {
  expect(fromClock("18:30")).toBe(1110);
  expect(fromClock("24:00")).toBeNull();
  expect(toClock(545)).toBe("09:05");
  expect([0, 720, 1110, 1470].map(formatTime)).toEqual([
    "12:00 am",
    "12:00 pm",
    "6:30 pm",
    "12:30 am",
  ]);
});
