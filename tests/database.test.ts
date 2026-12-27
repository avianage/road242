import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type Db } from "../src/db/open.ts";
import { planSessions, users } from "../src/db/schema.ts";
import { ensureUser, seedPlan } from "../src/db/seed.ts";
import { DEFAULT_SETTINGS } from "../src/lib/targets/calculate.ts";
import { claimLoginAttempt, clearLoginAttempts } from "../src/server/login-attempts.ts";
import {
  getBody,
  getPlan,
  getSessionsOn,
  getSettings,
  saveBody,
  saveSettings,
  setSessionDone,
} from "../src/server/queries.ts";

let db: Db;
let me: number;
let other: number;

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db, { migrationsFolder: "drizzle" });
  me = ensureUser(db, "me");
  other = db.insert(users).values({ username: "other", createdAt: 1 }).returning().get().userId;
  seedPlan(db, me);
  seedPlan(db, other);
});

describe("seeding", () => {
  it("loads the whole plan", () => {
    const plan = getPlan(db, me);
    expect(plan.weeks).toHaveLength(35);
    expect(plan.sessions).toHaveLength(256);
  });

  it("never overwrites a session I changed", () => {
    const [run] = getSessionsOn(db, me, ["2026-12-28"]);
    setSessionDone(db, me, run.id, true, "2026-12-28", 123);
    const changed = { date: "2026-12-30", title: "Easy 3 km", km: 3 };
    db.update(planSessions).set(changed).where(eq(planSessions.id, run.id)).run();
    const before = getPlan(db, me);

    seedPlan(db, me);

    expect(getPlan(db, me)).toEqual(before);
    expect(getSessionsOn(db, me, ["2026-12-28"])).toEqual([]);
    expect(getSessionsOn(db, me, ["2026-12-30"])).toContainEqual({
      ...run,
      ...changed,
      completedAt: 123,
    });
  });

  it("keeps one account when the username changes", () => {
    expect(ensureUser(db, "renamed")).toBe(me);
    expect(db.select().from(users).all()).toHaveLength(2);
  });
});

describe("finishing sessions", () => {
  it("handles two sessions on one day separately", () => {
    const day = "2027-01-21";
    const [run, strength] = getSessionsOn(db, me, [day]);
    setSessionDone(db, me, run.id, true, day);
    expect(getSessionsOn(db, me, [day]).map((s) => s.completedAt !== null)).toEqual([true, false]);
    setSessionDone(db, me, strength.id, true, day);
    setSessionDone(db, me, run.id, false, day);
    expect(getSessionsOn(db, me, [day]).map((s) => s.completedAt !== null)).toEqual([false, true]);
  });

  it("ignores sessions that haven't come yet", () => {
    const [run] = getSessionsOn(db, me, ["2027-01-21"]);
    setSessionDone(db, me, run.id, true, "2027-01-20");
    expect(getSessionsOn(db, me, ["2027-01-21"])[0].completedAt).toBeNull();
  });

  it("can't touch another user's session", () => {
    const [theirs] = getSessionsOn(db, other, ["2026-12-28"]);
    setSessionDone(db, me, theirs.id, true, "2026-12-28");
    expect(getSessionsOn(db, other, ["2026-12-28"])[0].completedAt).toBeNull();
  });
});

describe("profile and settings", () => {
  it("are saved for one user only", () => {
    const body = { sex: "male" as const, birthDate: "1990-06-15", heightCm: 180, weightKg: 80 };
    saveBody(db, me, body);
    saveBody(db, me, { ...body, weightKg: 74 });
    saveSettings(db, me, { ...DEFAULT_SETTINGS, proteinMinG: 110 });
    expect(getBody(db, me)).toMatchObject({ weightKg: 74 });
    expect(getSettings(db, me).proteinMinG).toBe(110);
    expect(getBody(db, other)).toBeNull();
    expect(getSettings(db, other)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("login attempts", () => {
  const minute = 60_000;

  it("allows 5 from one address, then waits 15 minutes", () => {
    for (let i = 0; i < 5; i++) expect(claimLoginAttempt(db, me, "a", 1000)).toBe(0);
    expect(claimLoginAttempt(db, me, "a", 1000 + minute)).toBe(14 * minute);
    expect(claimLoginAttempt(db, me, "b", 1000 + minute)).toBe(0);
    expect(claimLoginAttempt(db, me, "a", 1000 + 15 * minute)).toBe(0);
  });

  it("limits guessing from many addresses", () => {
    for (let i = 0; i < 30; i++) expect(claimLoginAttempt(db, me, `a${i}`, 1000)).toBe(0);
    expect(claimLoginAttempt(db, me, "new", 1000)).toBeGreaterThan(0);
  });

  it("forgets earlier mistakes after a correct login", () => {
    for (let i = 0; i < 5; i++) claimLoginAttempt(db, me, "a", 1000);
    clearLoginAttempts(db, me, "a");
    expect(claimLoginAttempt(db, me, "a", 1000)).toBe(0);
  });
});
