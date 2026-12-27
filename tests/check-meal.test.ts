import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, type Db } from "../src/db/open.ts";
import { ensureUser, seedFoods } from "../src/db/seed.ts";
import { mealTotal } from "../src/lib/meals/totals.ts";
import { geminiProvider } from "../src/server/ai/gemini.ts";
import { isPracticeMode } from "../src/server/ai/index.ts";
import { practiceProvider } from "../src/server/ai/practice.ts";
import type { MealProvider } from "../src/server/ai/provider.ts";
import { recogniseMeal } from "../src/server/ai/recognise.ts";
import { checkMeal } from "../src/server/check-meal.ts";
import {
  CHECK_LIMIT_MS,
  createDraft,
  deleteMeal,
  eatenByDay,
  finishCheck,
  getDrafts,
  getFoods,
  getMeal,
  getSavedSince,
  saveFood,
  saveMeal,
  startCheck,
  stopUnfinishedChecks,
} from "../src/server/meals.ts";

const DAY = "2026-12-28";
const photo = Buffer.from("jpeg");
const loadPhoto = async () => photo;
let db: Db;
let me: number;

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db, { migrationsFolder: "drizzle" });
  me = ensureUser(db, "me");
  seedFoods(db, me);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const draft = () => createDraft(db, me, { date: DAY, note: "", photo: "a.jpg" });
const check = (id: number, note: string, provider: MealProvider = practiceProvider()) =>
  checkMeal(db, me, id, note, provider, loadPhoto);
const save = (id: number, change: Partial<{ date: string }> = {}) => {
  const meal = getMeal(db, me, id)!;
  return saveMeal(db, me, { id, date: meal.date, note: meal.note, items: meal.items, ...change });
};
const eaten = () => eatenByDay(getSavedSince(db, me, "2026-12-01")).get(DAY);
const answering = (...answers: string[]) => {
  const recognise = vi.fn(async () => answers.shift() ?? "");
  return { isPractice: false, recognise };
};
const oneDal = (change: object = {}) =>
  JSON.stringify({
    items: [
      {
        name: "Dal",
        quantity_served: 2,
        unit: "katori",
        share_eaten: 1,
        grams_per_unit: 150,
        kcal_per_unit: 999,
        protein_g_per_unit: 99,
        carbs_g_per_unit: 9,
        fat_g_per_unit: 9,
        confidence: "high",
        question: "",
        ...change,
      },
    ],
  });

describe("checking a photo", () => {
  it("sends one request and prefers my own numbers", async () => {
    const id = draft();
    const provider = practiceProvider();
    await check(id, "PG lunch", provider);
    expect(provider.calls).toEqual([{ photo, text: "PG lunch" }]);
    const meal = getMeal(db, me, id)!;
    expect(meal).toMatchObject({
      status: "draft",
      step: "ready",
      note: "PG lunch",
      isSample: true,
    });
    expect(meal.items.map((i) => [i.name, i.quantity, i.source])).toEqual([
      ["Roti", 4, "table"],
      ["Dal", 1, "table"],
      ["Bhindi sabzi", 1, "model"],
      ["Curd", 1, "table"],
    ]);
  });

  it("counts nothing until I save", async () => {
    const id = draft();
    await check(id, "");
    expect(eaten()).toBeUndefined();
    save(id);
    // 4 × 113 + 131 + 110 + 62
    expect(eaten()?.kcal).toBeCloseTo(755);
  });

  it("halves everything once for ate half", async () => {
    const [whole, half] = [draft(), draft()];
    await check(whole, "");
    await check(half, "ate half");
    const total = (id: number) => mealTotal(getMeal(db, me, id)!.items).kcal;
    expect(total(half)).toBeCloseTo(total(whole) / 2);
    expect(getMeal(db, me, half)!.items[0]).toMatchObject({ quantity: 2, servedQuantity: 4 });
  });

  it("halves once even if the model forgets the share", async () => {
    const id = draft();
    await check(id, "ate half", answering(oneDal({ share_eaten: 1 })));
    expect(getMeal(db, me, id)!.items[0].quantity).toBe(1);
  });
});

describe("a check that goes wrong", () => {
  it("retries an invalid answer once, then succeeds", async () => {
    const provider = answering("not json", oneDal());
    expect((await recogniseMeal(provider, { photo, text: "" }, getFoods(db, me))).ok).toBe(true);
    expect(provider.recognise).toHaveBeenCalledTimes(2);
  });

  it("stops after the second invalid answer and keeps the draft", async () => {
    const id = draft();
    const provider = answering(oneDal({ kcal_per_unit: -5 }), '{"items":[{}]}', oneDal());
    await check(id, "thali", provider);
    expect(provider.recognise).toHaveBeenCalledTimes(2);
    expect(getMeal(db, me, id)).toMatchObject({
      status: "draft",
      step: "failed",
      failure: "invalid",
      photo: "a.jpg",
      note: "thali",
      items: [],
    });
  });

  it.each([
    ["test-limit", "rate-limit-minute"],
    ["test-limit-day", "rate-limit-day"],
    ["test-timeout", "timeout"],
    ["test-network", "network"],
  ])("keeps photo and note after %s, without retrying", async (note, failure) => {
    const id = draft();
    const provider = practiceProvider();
    await check(id, note, provider);
    expect(provider.calls).toHaveLength(1);
    expect(getMeal(db, me, id)).toMatchObject({ step: "failed", failure, photo: "a.jpg", note });
    expect(getDrafts(db, me)).toHaveLength(1);
    await check(id, "second try");
    expect(getMeal(db, me, id)?.step).toBe("ready");
  });

  it("says so when there is no food", async () => {
    const id = draft();
    await check(id, "test-empty");
    expect(getMeal(db, me, id)?.failure).toBe("no-food");
  });

  it("can be finished by hand", async () => {
    const id = draft();
    await check(id, "test-timeout");
    const [food] = getFoods(db, me).filter((f) => f.name === "Poha");
    const item = {
      id: null,
      name: "Poha",
      quantity: 1,
      unit: food.unit,
      gramsPerUnit: food.gramsPerUnit,
      perUnit: food.perUnit,
      servedQuantity: null,
      confidence: "high",
      question: null,
      source: "table",
    } as const;
    saveMeal(db, me, { id, date: DAY, note: "", items: [item] });
    expect(getMeal(db, me, id)).toMatchObject({ status: "saved", failure: null, photo: "a.jpg" });
  });

  it("ignores a second tap while one check is running", async () => {
    const id = draft();
    const provider = practiceProvider();
    await Promise.all([check(id, "", provider), check(id, "", provider)]);
    expect(provider.calls).toHaveLength(1);
  });

  it("shows a check cut off by a restart as interrupted, and lets me retry", () => {
    const id = draft();
    expect(startCheck(db, me, id, "", 1000)).toBe(true);
    expect(getMeal(db, me, id, 1000 + CHECK_LIMIT_MS - 1)?.step).toBe("checking");
    expect(startCheck(db, me, id, "", 1000 + CHECK_LIMIT_MS - 1)).toBe(false);
    expect(getMeal(db, me, id, 1000 + CHECK_LIMIT_MS)).toMatchObject({
      step: "failed",
      failure: "interrupted",
    });
    expect(startCheck(db, me, id, "", 1000 + CHECK_LIMIT_MS)).toBe(true);
    // The first check comes back late. It must not overwrite the second.
    finishCheck(db, me, id, 1000, { ok: false, failure: "timeout" }, false);
    expect(getMeal(db, me, id, 1001 + CHECK_LIMIT_MS)?.step).toBe("checking");
  });
});

describe("starting the server", () => {
  it("frees a check that was cut off, and leaves other meals alone", async () => {
    const [cut, done] = [draft(), draft()];
    await check(done, "");
    startCheck(db, me, cut, "thali");
    stopUnfinishedChecks(db, me);
    expect(getMeal(db, me, cut)).toMatchObject({ failure: "interrupted", note: "thali" });
    expect(getMeal(db, me, done)?.step).toBe("ready");
  });
});

describe("saved meals", () => {
  const dalId = () => getFoods(db, me).find((f) => f.name === "Dal")!;

  it("keep their numbers when the foods table changes", async () => {
    const id = draft();
    await check(id, "");
    save(id);
    const before = eaten();
    const dal = dalId();
    saveFood(db, me, { ...dal, foodId: dal.id, perUnit: { ...dal.perUnit, kcal: 500 } });
    seedFoods(db, me);
    expect(eaten()).toEqual(before);
    expect(dalId()).toMatchObject({ isEdited: true, perUnit: { kcal: 500 } });
  });

  it("teach the table corrected nutrition, but not a changed portion", async () => {
    const id = draft();
    await check(id, "");
    const meal = getMeal(db, me, id)!;
    const items = meal.items.map((i) =>
      i.name === "Roti"
        ? { ...i, quantity: 2 }
        : i.name === "Dal"
          ? { ...i, perUnit: { ...i.perUnit!, proteinG: 9 } }
          : i,
    );
    saveMeal(db, me, { id, date: DAY, note: "", items });
    const table = getFoods(db, me);
    expect(table.find((f) => f.name === "Roti")?.isEdited).toBe(false);
    expect(table.find((f) => f.name === "Dal")).toMatchObject({
      isEdited: true,
      unit: "katori",
      perUnit: { proteinG: 9 },
    });

    const next = draft();
    await check(next, "");
    expect(getMeal(db, me, next)!.items.find((i) => i.name === "Dal")?.perUnit?.proteinG).toBe(9);
  });

  it("can be moved to another day, edited again and deleted", async () => {
    const id = draft();
    await check(id, "");
    save(id);
    save(id, { date: "2026-12-27" });
    expect(eaten()).toBeUndefined();
    expect(getMeal(db, me, id)!.items).toHaveLength(4);
    expect(deleteMeal(db, me, id)).toBe("a.jpg");
    expect(getMeal(db, me, id)).toBeNull();
    expect(save.bind(null, 0)).toThrow();
    expect(saveMeal(db, me, { id, date: DAY, note: "", items: [] })).toBeNull();
  });

  it("belong to one user", async () => {
    const id = draft();
    await check(id, "");
    expect(getMeal(db, me + 1, id)).toBeNull();
    expect(deleteMeal(db, me + 1, id)).toBeNull();
    expect(startCheck(db, me + 1, id, "")).toBe(false);
  });

  it("don't let two foods share a name", () => {
    const dal = dalId();
    expect(saveFood(db, me, { ...dal, foodId: dal.id, name: "Chapati" })).toBe(false);
    expect(saveFood(db, me, { ...dal, foodId: dal.id, name: "PG dal" })).toBe(true);
    seedFoods(db, me);
    expect(getFoods(db, me).filter((f) => f.name === "Dal")).toHaveLength(0);
  });
});

describe("Gemini", () => {
  let server: Server;
  let baseUrl: string;
  let requests: { url: string; body: Record<string, unknown> }[];
  let reply: { status: number; body: unknown; delayMs?: number };

  beforeEach(async () => {
    requests = [];
    server = createServer((req, res) => {
      let text = "";
      req.on("data", (chunk) => (text += chunk));
      req.on("end", () => {
        requests.push({ url: req.url!, body: JSON.parse(text) });
        setTimeout(() => {
          res.writeHead(reply.status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(reply.body));
        }, reply.delayMs ?? 0);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  const ask = (text = "ate half", timeoutMs?: number) =>
    recogniseMeal(
      geminiProvider({ apiKey: "test-key", baseUrl, timeoutMs }),
      { photo, text },
      getFoods(db, me),
    );
  const answer = (text: string) => ({
    status: 200,
    body: {
      id: "x",
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text }] }],
    },
  });

  it("gets the photo, the note and the schema, and is told not to keep them", async () => {
    reply = answer(oneDal());
    const result = await ask();
    expect(result).toMatchObject({ ok: true, items: [{ name: "Dal", quantity: 1 }] });
    expect(requests).toHaveLength(1);
    const { url, body } = requests[0];
    expect(url).toContain("interactions");
    expect(body).toMatchObject({
      model: "gemini-3.8-flash",
      store: false,
      input: [
        { type: "text", text: expect.stringContaining("ate half") },
        { type: "image", data: photo.toString("base64"), mime_type: "image/jpeg" },
      ],
      response_format: { type: "text", mime_type: "application/json" },
    });
    expect(Object.keys(body).sort()).toEqual([
      "generation_config",
      "input",
      "model",
      "response_format",
      "store",
      "system_instruction",
    ]);
  });

  it.each([
    [429, "Quota exceeded: GenerateRequestsPerMinutePerProject", "rate-limit-minute"],
    [429, "Quota exceeded: GenerateRequestsPerDayPerProject", "rate-limit-day"],
    [503, "Overloaded", "unavailable"],
    [400, "API key not valid", "setup"],
    [404, "Model not found", "setup"],
  ])("sends one request only when it answers %i %s", async (status, message, failure) => {
    reply = { status, body: { error: { code: status, message } } };
    expect(await ask()).toEqual({ ok: false, failure });
    expect(requests).toHaveLength(1);
  });

  it("gives up on a slow answer", async () => {
    reply = { ...answer(oneDal()), delayMs: 1500 };
    expect(await ask("", 200)).toEqual({ ok: false, failure: "timeout" });
    expect(requests).toHaveLength(1);
  });

  it("says when it can't be reached", async () => {
    const provider = geminiProvider({ apiKey: "k", baseUrl: "http://127.0.0.1:1" });
    expect(await recogniseMeal(provider, { photo, text: "" }, [])).toEqual({
      ok: false,
      failure: "network",
    });
  });
});

describe("practice mode", () => {
  it("is on without a key, or when asked for", () => {
    expect(isPracticeMode({})).toBe(true);
    expect(isPracticeMode({ GEMINI_API_KEY: " " })).toBe(true);
    expect(isPracticeMode({ GEMINI_API_KEY: "k" })).toBe(false);
    expect(isPracticeMode({ GEMINI_API_KEY: "k", AI_PROVIDER: "practice" })).toBe(true);
  });
});
