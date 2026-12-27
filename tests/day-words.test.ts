import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, type Db } from "../src/db/open.ts";
import { ensureUser, seedDay, seedFoods, seedPlan } from "../src/db/seed.ts";
import { checkWording, withWording, type WordingFacts } from "../src/lib/day/words.ts";
import { minutesInIndia } from "../src/lib/today.ts";
import { geminiWording, reword, wording, wordingPrompt } from "../src/server/ai/wording.ts";
import {
  addSource,
  askForWording,
  canUndo,
  changeDay,
  getDayView,
  getSources,
  getUsualMeals,
  logForSlot,
  removeSource,
  saveTimes,
  setMealSlot,
  undoLog,
} from "../src/server/day.ts";
import { getMeal, saveFood, saveMeal } from "../src/server/meals.ts";

const facts: WordingFacts = {
  meal: "dinner",
  foods: ["2 boiled eggs"],
  behindG: 9,
  isCovered: true,
};

describe("checking the AI's words", () => {
  it.each([
    "Add 2 boiled eggs at dinner and that covers the 9 g of protein.",
    "Nice and easy: have 2 boiled eggs with dinner. That closes the 9 g gap!",
    "Just add 2 boiled eggs.",
  ])("accepts: %s", (text) => expect(checkWording(text, facts)).toBe(text));

  it.each([
    ["a changed amount", "Add 3 boiled eggs at dinner."],
    ["an amount as a word", "Add 2 boiled eggs, or three for good measure."],
    ["a new number", "Add 2 boiled eggs at dinner for 14 g of protein."],
    ["a new food", "Add 2 boiled eggs and some paneer at dinner."],
    ["a food it could not know about", "Add 2 boiled eggs and makhana at dinner."],
    ["a snack", "Have 2 boiled eggs as a snack today."],
    ["peanut butter", "Add 2 boiled eggs and peanut butter."],
    ["the opposite", "Don't add 2 boiled eggs at dinner."],
    ["another meal", "Add 2 boiled eggs at lunch."],
    ["no food at all", "Have a good dinner."],
    ["the food twice", "Add 2 boiled eggs. Then add 2 boiled eggs."],
    ["too many sentences", "Good day. Add 2 boiled eggs. That is good. Well done."],
    ["nothing", ""],
  ])("rejects %s", (_, text) => expect(checkWording(text, facts)).toBeNull());

  it("doesn't let it promise more than the food does", () => {
    const text = "Add 2 boiled eggs at dinner and that covers the 9 g gap.";
    expect(checkWording(text, { ...facts, isCovered: false })).toBeNull();
  });
});

describe("Gemini wording", () => {
  const answer = "Add 2 boiled eggs at dinner and that covers the 9 g gap.";
  async function against(status: number, body: unknown, delayMs = 0, timeoutMs = 3000) {
    const requests: Record<string, unknown>[] = [];
    const server = createServer((req, res) => {
      let text = "";
      req.on("data", (chunk) => (text += chunk));
      req.on("end", () => {
        requests.push(JSON.parse(text));
        setTimeout(() => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(body));
        }, delayMs);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const text = await reword(geminiWording({ apiKey: "k", baseUrl, timeoutMs }), facts);
    server.closeAllConnections();
    server.close();
    return { text, requests };
  }
  const completed = {
    id: "x",
    status: "completed",
    steps: [{ type: "model_output", content: [{ type: "text", text: answer }] }],
  };

  it("sends one request, tells Google not to store it, and says nothing about me", async () => {
    const { text, requests } = await against(200, completed);
    expect(text).toBe(answer);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ store: false, input: wordingPrompt(facts) });
    expect(JSON.stringify(requests[0])).not.toMatch(/weight|height|birth|pain|80 kg/i);
  });

  it("falls back after one try when it is limited or slow", async () => {
    const [limited, slow] = await Promise.all([
      against(429, { error: { code: 429, message: "quota" } }),
      against(200, completed, 1000, 150),
    ]);
    expect([limited.text, limited.requests.length]).toEqual([null, 1]);
    expect([slow.text, slow.requests.length]).toEqual([null, 1]);
  });
});

describe("with a real database", () => {
  let db: Db;
  let me: number;
  const body = { sex: "male", birthDate: "1990-06-15", heightCm: 180, weightKg: 80 } as const;
  const at = (time: string) => new Date(`${time}:00+05:30`);
  const view = (time: string) => getDayView(db, me, body, at(time));
  const eat = (time: string, kcal: number, proteinG: number, name = "Thali") =>
    saveMeal(
      db,
      me,
      {
        id: null,
        date: "2026-12-28",
        note: "typed",
        items: [
          {
            id: null,
            name,
            quantity: 1,
            unit: "plate",
            gramsPerUnit: 400,
            servedQuantity: null,
            perUnit: { kcal, proteinG, carbsG: 90, fatG: 15 },
            confidence: "high",
            question: null,
            source: "model",
          },
        ],
      },
      at(time).getTime(),
    )!;

  beforeEach(() => {
    db = openDatabase(":memory:");
    migrate(db, { migrationsFolder: "drizzle" });
    me = ensureUser(db, "me");
    seedPlan(db, me);
    seedFoods(db, me);
    seedDay(db, me);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("starts from the plan, times and lists in the spec", () => {
    const { plan, words, run } = view("2026-12-28T09:00");
    expect(plan.meals.map((meal) => meal.slot)).toEqual([
      "breakfast",
      "lunch",
      "preRun",
      "postRun",
      "dinner",
    ]);
    expect(run).toEqual({ start: 1080, usualStart: 1080, isCancelled: false });
    expect(words).toMatchObject({ reason: "Your usual food, nothing to change.", facts: null });
  });

  it("explains an added food in plain words", () => {
    eat("2026-12-28T10:00", 400, 14.7);
    eat("2026-12-28T14:30", 600, 12);
    // By now the food before the run was missed too, so a little more is missing.
    expect(view("2026-12-28T20:15").words.reason).toMatch(/makes up for the 1[01] g/);
    const early = view("2026-12-28T15:00");
    expect(early.words.reason).toBe(
      "Have 2 boiled eggs at dinner: that makes up for the 9 g of protein you'd be missing.",
    );
  });

  it("logs a suggestion once, in the right slot, and can undo it", () => {
    const now = at("2026-12-28T13:05").getTime();
    const before = view("2026-12-28T13:05");
    const [lunch] = before.plan.meals;
    const id = logForSlot(db, me, before, "lunch", lunch.items, now)!;
    const after = view("2026-12-28T13:06");
    expect(after.plan.slots.find((slot) => slot.id === "lunch")?.status).toBe("eaten");
    expect(after.plan.meals[0].slot).toBe("preRun");
    expect(logForSlot(db, me, after, "lunch", lunch.items, now)).toBeNull();

    undoLog(db, me, id, now + 60_000);
    expect(view("2026-12-28T13:05").plan).toEqual(before.plan);
    expect(getMeal(db, me, id)).toBeNull();
  });

  it("never undoes a photo, a note or an older meal", () => {
    const id = eat("2026-12-28T13:00", 600, 20);
    setMealSlot(db, me, id, "lunch");
    const now = at("2026-12-28T13:01").getTime();
    undoLog(db, me, id, now);
    expect(canUndo(getMeal(db, me, id)!, now)).toBe(false);
  });

  it("lets me correct which meal it was", () => {
    const id = eat("2026-12-28T17:45", 700, 20);
    expect(view("2026-12-28T17:50").meals[0].countsAs).toBe("dinner");
    setMealSlot(db, me, id, "lunch");
    expect(view("2026-12-28T17:50").plan.meals.at(-1)?.slot).toBe("dinner");
  });

  it("applies and undoes office, skipping and the run", () => {
    const day = "2026-12-28";
    const normal = view(`${day}T12:30`).plan;
    changeDay(db, me, day, { place: "office" });
    expect(view(`${day}T12:30`).plan).not.toEqual(normal);
    changeDay(db, me, day, { place: "pg", skipped: ["lunch"] });
    expect(view(`${day}T12:30`).plan.meals[0].slot).toBe("preRun");
    changeDay(db, me, day, { skipped: [], runStart: 1170 });
    expect(view(`${day}T12:30`).run?.start).toBe(1170);
    changeDay(db, me, day, { runStart: null, isRunCancelled: true });
    const cancelled = view(`${day}T12:30`);
    expect(cancelled.state.targets.trainingKcal).toBe(0);
    expect(cancelled.words.reason).toContain(
      "There's no run today, so the whey milk goes with lunch.",
    );
    changeDay(db, me, day, { isRunCancelled: false });
    expect(view(`${day}T12:30`).plan).toEqual(normal);
  });

  it("carries nothing to the next day", () => {
    const clean = view("2026-12-29T09:00").plan;
    changeDay(db, me, "2026-12-28", { place: "office", skipped: ["lunch", "dinner"] });
    eat("2026-12-28T13:00", 3500, 5);
    expect(view("2026-12-29T09:00").plan).toEqual(clean);
  });

  it("stays on the evening before until 3 am", () => {
    expect(minutesInIndia(at("2026-12-29T01:30"), "2026-12-28")).toBe(1530);
    expect(view("2026-12-29T01:30").date).toBe("2026-12-28");
    expect(view("2026-12-29T01:30").plan.meals.map((meal) => meal.slot)).toEqual(["dinner"]);
    expect(view("2026-12-29T03:00").date).toBe("2026-12-29");
  });

  it("keeps my edits when the app starts again", () => {
    const whey = getSources(db, me).find((source) => source.name === "Whey protein")!;
    removeSource(db, me, whey.id);
    seedDay(db, me);
    expect(getSources(db, me).some((source) => source.name === "Whey protein")).toBe(false);
    saveTimes(db, me, { breakfast: 540, lunch: 750, run: 390, longRun: 390, dinner: 1260 });
    expect(view("2026-12-28T05:00").plan.meals[0]).toMatchObject({ slot: "preRun", time: 345 });
    expect(getUsualMeals(db, me)).toHaveLength(16);
  });

  it("never lists peanut butter or sattu", () => {
    const perUnit = { kcal: 190, proteinG: 8, carbsG: 6, fatG: 16 };
    saveFood(db, me, {
      foodId: null,
      name: "Peanut butter",
      unit: "spoon",
      gramsPerUnit: 32,
      isDry: false,
      perUnit,
    });
    const id = Number(db.$client.prepare("select max(id) id from foods").pluck().get());
    expect(addSource(db, me, "own", id)).toBe(false);
  });

  describe("asking the AI", () => {
    const now = "2026-12-28T15:00";
    beforeEach(() => {
      eat("2026-12-28T10:00", 400, 14.7);
      eat("2026-12-28T14:30", 600, 12);
    });

    it("sends only the meal, the foods and the gap", () => {
      const { words } = view(now);
      expect(wordingPrompt(words.facts!)).toBe(
        "Meal: dinner\nFoods to add: 2 boiled eggs\nProtein missing without them: 9 g\nThe foods cover the gap.",
      );
    });

    it("asks once, keeps a good answer and shows it", async () => {
      const ask = vi.fn(wording({}));
      const first = view(now);
      await Promise.all([askForWording(db, me, first, ask), askForWording(db, me, first, ask)]);
      expect(ask).toHaveBeenCalledTimes(1);
      const again = view(now);
      expect(again.canAsk).toBe(false);
      expect(withWording(again.words, again.text)).toBe(
        "Nice work today. Add 2 boiled eggs at dinner, and that covers the 9 g gap.",
      );
    });

    it.each([
      [
        "fails",
        async () => {
          throw new Error("429");
        },
      ],
      ["invents a food", async () => "Add 2 boiled eggs and almonds at dinner."],
    ])("keeps the template when it %s, and doesn't ask again", async (_, ask) => {
      expect(await askForWording(db, me, view(now), ask)).toBeNull();
      const { words, text, canAsk } = view(now);
      expect(canAsk).toBe(false);
      expect(withWording(words, text)).toBe(words.reason);
    });

    it("stops after six a day", async () => {
      const ask = vi.fn(async () => "");
      for (let i = 0; i < 9; i++) {
        const one = view(now);
        const words = { ...one.words, facts: { ...facts, behindG: 20 + i } };
        const used = i >= 6 ? { ...one, words } : { ...one, words, canAsk: true };
        await askForWording(db, me, used, ask);
      }
      expect(ask).toHaveBeenCalledTimes(6);
    });
  });

  it("gives up on wording that throws", async () => {
    expect(
      await reword(async () => {
        throw new Error("x");
      }, facts),
    ).toBeNull();
  });
});
