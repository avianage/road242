import { describe, expect, it } from "vitest";
import { findFood, learnFrom, useTable } from "../src/lib/meals/foods.ts";
import { parseMeal } from "../src/lib/meals/form.ts";
import { shareEaten, wholeMealShare } from "../src/lib/meals/share.ts";
import { itemToAskAbout, mealTotal, rounded } from "../src/lib/meals/totals.ts";
import { readTypedMeal } from "../src/lib/meals/typed.ts";
import type { Food, MealItem } from "../src/lib/meals/types.ts";
import { USUAL_FOODS } from "../src/lib/meals/usual-foods.ts";
import { amountLabel, foodKey, readNumber, unitKey } from "../src/lib/meals/words.ts";
import { mealDayInIndia, todayInIndia } from "../src/lib/today.ts";

const foods: Food[] = USUAL_FOODS.map((food, i) => ({ ...food, id: i + 1 }));
const named = (name: string) => foods.find((food) => food.name === name)!;
const item = (change: Partial<MealItem> = {}): MealItem => ({
  name: "Bhindi sabzi",
  quantity: 1,
  unit: "katori",
  gramsPerUnit: 120,
  perUnit: { kcal: 110, proteinG: 2.5, carbsG: 9, fatG: 7 },
  servedQuantity: null,
  confidence: "high",
  question: null,
  source: "model",
  ...change,
});

describe("totals", () => {
  const roti = item({ name: "Roti", unit: "roti", quantity: 3, perUnit: named("Roti").perUnit });
  const dal = item({ name: "Dal", quantity: 2, perUnit: named("Dal").perUnit });

  it("multiply each portion and add them up", () => {
    // 3 × 113 + 2 × 131, 3 × 3.5 + 2 × 7, 3 × 21 + 2 × 18, 3 × 1.7 + 2 × 3.5
    const total = mealTotal([roti, dal]);
    expect(total.kcal).toBeCloseTo(601);
    expect(total.proteinG).toBeCloseTo(24.5);
    expect(total.carbsG).toBeCloseTo(99);
    expect(total.fatG).toBeCloseTo(12.1);
  });

  it("follow a portion change", () => {
    expect(mealTotal([{ ...roti, quantity: 2 }, dal]).kcal).toBeCloseTo(488);
  });

  it("round only at the end", () => {
    const small = item({ perUnit: { kcal: 0.4, proteinG: 0.4, carbsG: 0, fatG: 0 } });
    expect(rounded(mealTotal([small, small, small])).kcal).toBe(1);
  });

  it("count a food without numbers as nothing", () => {
    expect(mealTotal([item({ perUnit: null })]).kcal).toBe(0);
    expect(mealTotal([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });
});

describe("the one question", () => {
  it("is about the unsure item with the most calories", () => {
    const small = item({ confidence: "low", question: "How much chutney?", quantity: 0.2 });
    const large = item({ confidence: "low", question: "How many rotis?", quantity: 4 });
    const sure = item({ quantity: 10 });
    expect(itemToAskAbout([small, sure, large])).toBe(2);
    expect(itemToAskAbout([sure])).toBeNull();
  });
});

describe("ate half", () => {
  it.each([
    ["ate half", 0.5],
    ["Office lunch, ate half", 0.5],
    ["ate about half of it", 0.5],
    ["only ate 1/2", 0.5],
    ["ate only half.", 0.5],
    ["ate three quarters", 0.75],
    ["ate a quarter", 0.25],
    ["left half", 0.5],
    ["left a quarter", 0.75],
    ["left the other half", 0.5],
    ["ate half and left the rest", 0.5],
    ["ate half the rice", null],
    ["had half plate biryani", null],
    ["left half the dal", null],
    ["office lunch", null],
  ])("%s", (note, share) => {
    expect(wholeMealShare(note)).toBe(share);
  });

  it("wins over whatever the model says, so it is never counted twice", () => {
    expect(shareEaten("ate half", 1)).toBe(0.5);
    expect(shareEaten("ate half", 0.5)).toBe(0.5);
    expect(shareEaten("ate half", 0.25)).toBe(0.5);
  });

  it("uses the model's share for one food, and ignores it without a note", () => {
    expect(shareEaten("left half the rice", 0.5)).toBe(0.5);
    expect(shareEaten("", 0.5)).toBe(1);
  });
});

describe("food names", () => {
  it("match on plurals, order and aliases", () => {
    for (const [name, food] of [
      ["Rotis", "Roti"],
      ["chapatis", "Roti"],
      ["Dal (yellow)", "Dal"],
      ["steamed rice", "Rice"],
      ["2% dahi", null],
      ["Dahi", "Curd"],
      ["Boiled eggs", "Boiled egg"],
      ["Poori", "Puri"],
      ["chow mein", "Chowmin"],
    ] as const) {
      expect(findFood(foods, name)?.name ?? null, name).toBe(food);
    }
  });

  it("don't match on part of a name", () => {
    expect(findFood(foods, "Chicken biryani")?.name).toBe("Chicken biryani");
    for (const name of [
      "Mutton biryani",
      "Dal makhani",
      "Masala milk",
      "Rice kheer",
      "Egg roll",
      "",
    ]) {
      expect(findFood(foods, name), name).toBeNull();
    }
  });

  it("have no two foods with the same name or alias", () => {
    const keys = foods.flatMap((food) => [...new Set([food.name, ...food.aliases].map(foodKey))]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("read units and amounts", () => {
    expect(unitKey("rotis", "Roti")).toBe("piece");
    expect(unitKey("katoris", "Dal")).toBe("katori");
    expect(readNumber("1/2")).toBe(0.5);
    expect(readNumber("rice")).toBeNull();
    expect(amountLabel(2, "roti")).toBe("2 rotis");
    expect(amountLabel(0.5, "katori")).toBe("0.5 katori");
    expect(amountLabel(200, "g")).toBe("200 g");
    expect(amountLabel(2, "glass")).toBe("2 glass");
  });
});

describe("usual foods", () => {
  it("have calories that fit their protein, carbs and fat", () => {
    for (const { name, perUnit: n } of foods) {
      const fromMacros = n.proteinG * 4 + n.carbsG * 4 + n.fatG * 9;
      expect(Math.abs(fromMacros - n.kcal), name).toBeLessThanOrEqual(Math.max(5, n.kcal * 0.08));
    }
  });

  it("come close to the protein in my normal day", () => {
    const protein = (text: string) =>
      mealTotal(readTypedMeal(text, foods).map((one) => one.item)).proteinG;
    expect(protein("black coffee, 40 g oats, 250 ml milk, banana")).toBeCloseTo(14, -0.5);
    expect(protein("rice, double dal, 200 g curd")).toBeCloseTo(25, -0.5);
    expect(protein("banana, black coffee, 1 spoon honey")).toBeCloseTo(1, -0.5);
    expect(protein("250 ml milk and 1 scoop whey")).toBeCloseTo(32, 0);
    expect(protein("2 rotis, sabzi, 50 g dry soya chunks")).toBeCloseTo(35, -0.5);
  });
});

describe("using my foods table", () => {
  it("takes its numbers and name, and keeps the portion", () => {
    const found = useTable(item({ name: "Chapati", unit: "chapati", quantity: 4 }), foods);
    expect(found).toMatchObject({ name: "Roti", unit: "roti", quantity: 4, source: "table" });
    expect(found.perUnit).toEqual(named("Roti").perUnit);
  });

  it("goes by weight when the units differ", () => {
    const bowl = useTable(item({ name: "Dal", unit: "bowl", gramsPerUnit: 300 }), foods);
    expect(bowl.perUnit?.proteinG).toBeCloseTo(14);
    expect(bowl.gramsPerUnit).toBe(300);
  });

  it("doesn't compare a cooked bowl with a dry weight", () => {
    const porridge = item({ name: "Oats", unit: "bowl", gramsPerUnit: 250 });
    expect(useTable(porridge, foods)).toEqual(porridge);
  });

  it("leaves unknown foods alone", () => {
    expect(useTable(item(), foods)).toEqual(item());
  });
});

describe("learning from corrections", () => {
  const dal = named("Dal");
  const saved = item({ name: "Dal", unit: "katori", gramsPerUnit: 150, perUnit: dal.perUnit });
  const richer = { ...dal.perUnit, proteinG: 9 };

  it("ignores a change of portion", () => {
    expect(learnFrom({ ...saved, quantity: 3 }, dal.perUnit, foods)).toBeNull();
  });

  it("remembers changed nutrition", () => {
    expect(learnFrom({ ...saved, perUnit: richer }, dal.perUnit, foods)).toMatchObject({
      foodId: dal.id,
      unit: "katori",
      gramsPerUnit: 150,
      perUnit: richer,
    });
  });

  it("converts a correction made in another unit to the table's portion", () => {
    const bowl = {
      ...saved,
      unit: "bowl",
      gramsPerUnit: 300,
      perUnit: { ...richer, proteinG: 18 },
    };
    const learned = learnFrom(bowl, { ...richer, proteinG: 14 }, foods);
    expect(learned).toMatchObject({ foodId: dal.id, unit: "katori", gramsPerUnit: 150 });
    expect(learned?.perUnit.proteinG).toBeCloseTo(9);
  });

  it("adds a new food once I correct it, but not from the AI alone", () => {
    const guess = item();
    expect(learnFrom(guess, guess.perUnit, foods)).toBeNull();
    const corrected = { ...guess, perUnit: { ...guess.perUnit!, kcal: 150 } };
    expect(learnFrom(corrected, guess.perUnit, foods)).toMatchObject({
      foodId: null,
      name: "Bhindi sabzi",
    });
  });

  it("ignores an untouched estimate in a repeated meal", () => {
    expect(learnFrom(item(), null, foods)).toBeNull();
    expect(learnFrom(item({ source: "me" }), null, foods)).toMatchObject({ foodId: null });
  });

  it("ignores switching to a food the table already knows", () => {
    const kadhi = named("Kadhi");
    const renamed = { ...saved, name: "Kadhi", perUnit: kadhi.perUnit };
    expect(learnFrom(renamed, dal.perUnit, foods)).toBeNull();
  });
});

describe("typed meals", () => {
  const read = (text: string) =>
    readTypedMeal(text, foods).map(({ item: i, isCertain }) => [
      i.name,
      Math.round(i.quantity * 100) / 100,
      i.unit,
      isCertain,
    ]);

  it("read known foods without the AI", () => {
    expect(read("3 rotis, 1 katori dal and 200 g curd")).toEqual([
      ["Roti", 3, "roti", true],
      ["Dal", 1, "katori", true],
      ["Curd", 2, "katori", true],
    ]);
    expect(read("I had double dal with rice")).toEqual([
      ["Dal", 2, "katori", true],
      ["Rice", 1, "katori", true],
    ]);
    expect(read("half plate veg biryani")).toEqual([["Veg biryani", 0.5, "plate", true]]);
    expect(read("250ml milk")).toEqual([["Milk", 1, "glass", true]]);
  });

  it("apply ate half once", () => {
    expect(read("2 rotis and dal, ate half")).toEqual([
      ["Roti", 1, "roti", true],
      ["Dal", 0.5, "katori", true],
    ]);
  });

  it("say when they aren't sure", () => {
    expect(read("2 samosas")).toEqual([["Samosas", 2, "serving", false]]);
    expect(read("1 bowl dal")).toEqual([["Dal", 1, "katori", false]]);
    expect(read(" , ")).toEqual([]);
  });
});

describe("the day a meal belongs to", () => {
  const at = (time: string) => mealDayInIndia(new Date(`${time}+05:30`));
  it("is the evening before until 3 am in India", () => {
    expect(at("2026-12-28T23:59:59")).toBe("2026-12-28");
    expect(at("2026-12-29T00:00:00")).toBe("2026-12-28");
    expect(at("2026-12-29T02:59:59")).toBe("2026-12-28");
    expect(at("2026-12-29T03:00:00")).toBe("2026-12-29");
    expect(todayInIndia(new Date("2026-12-29T00:00:00+05:30"))).toBe("2026-12-29");
  });
});

describe("saving from the editor", () => {
  const good = { id: null, date: "2026-12-28", note: "", items: [{ id: null, ...item() }] };
  const error = (change: object) => {
    const result = parseMeal({ ...good, ...change }, "2026-12-28");
    return result.ok ? null : result.error;
  };
  it("explains what is missing", () => {
    expect(error({})).toBeNull();
    expect(error({ items: [] })).toBe("Add at least one food.");
    expect(error({ date: "2026-12-29" })).toBe("A meal can't be in the future.");
    expect(error({ items: [{ id: null, ...item({ perUnit: null }) }] })).toBe(
      "Fill in the numbers for Bhindi sabzi.",
    );
    expect(error({ items: [{ id: null, ...item({ quantity: 0 }) }] })).toBe(
      "Check the amount of Bhindi sabzi.",
    );
    expect(error({ items: [{ id: null, ...item({ name: " " }) }] })).toBe(
      "Give every food a name.",
    );
  });
});
