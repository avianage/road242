import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { planSessions, planWeeks, profiles, targetSettings } from "../db/schema.ts";
import type { DateKey } from "../lib/dates.ts";
import { DEFAULT_SETTINGS, type Body, type TargetSettings } from "../lib/targets/calculate.ts";

export type PlanSession = typeof planSessions.$inferSelect;

export function getBody(db: Db, userId: number): Body | null {
  return db.select().from(profiles).where(eq(profiles.userId, userId)).get() ?? null;
}

export function getSettings(db: Db, userId: number): TargetSettings {
  return (
    db.select().from(targetSettings).where(eq(targetSettings.userId, userId)).get() ??
    DEFAULT_SETTINGS
  );
}

export function saveBody(db: Db, userId: number, body: Body, now = Date.now()): void {
  const row = { ...body, updatedAt: now };
  db.insert(profiles)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: profiles.userId, set: row })
    .run();
}

export function saveSettings(
  db: Db,
  userId: number,
  settings: TargetSettings,
  now = Date.now(),
): void {
  const row = { ...settings, updatedAt: now };
  db.insert(targetSettings)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: targetSettings.userId, set: row })
    .run();
}

export function getSessionsOn(db: Db, userId: number, dates: DateKey[]): PlanSession[] {
  return db
    .select()
    .from(planSessions)
    .where(
      and(
        eq(planSessions.userId, userId),
        inArray(planSessions.date, dates),
        isNull(planSessions.removedAt),
      ),
    )
    .orderBy(asc(planSessions.date), asc(planSessions.position))
    .all();
}

export function getPlan(db: Db, userId: number) {
  const weeks = db
    .select()
    .from(planWeeks)
    .where(and(eq(planWeeks.userId, userId), isNull(planWeeks.removedAt)))
    .orderBy(asc(planWeeks.startDate))
    .all();
  const sessions = db
    .select()
    .from(planSessions)
    .where(and(eq(planSessions.userId, userId), isNull(planSessions.removedAt)))
    .orderBy(asc(planSessions.date), asc(planSessions.position))
    .all();
  return { weeks, sessions };
}

/** Marks one session done or not done. Sessions still in the future can't be done. */
export function setSessionDone(
  db: Db,
  userId: number,
  sessionId: number,
  done: boolean,
  today: DateKey,
  now = Date.now(),
): void {
  db.update(planSessions)
    .set(done ? { completedAt: now, skippedAt: null } : { completedAt: null })
    .where(
      and(
        eq(planSessions.userId, userId),
        eq(planSessions.id, sessionId),
        lte(planSessions.date, today),
        isNull(planSessions.removedAt),
      ),
    )
    .run();
}
