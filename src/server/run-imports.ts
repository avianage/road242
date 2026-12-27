import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { runImports, runLogs } from "../db/schema.ts";
import type { DateKey } from "../lib/dates.ts";
import { todayInIndia } from "../lib/today.ts";
import { fillFrom, isSameRun, matchRun } from "../lib/training/import.ts";
import type { RunFile } from "../lib/training/run-file.ts";
import { getPlan, setSessionDone, type PlanSession } from "./queries.ts";
import { finishSession, getLegEntries, getRunLog, getSession } from "./training.ts";

export type RunImport = typeof runImports.$inferSelect;

const all = (db: Db, userId: number) =>
  db
    .select()
    .from(runImports)
    .where(eq(runImports.userId, userId))
    .orderBy(asc(runImports.startedAt))
    .all();

export const getConfirmed = (db: Db, userId: number) =>
  all(db, userId).filter((one) => one.confirmedAt !== null);
export const getWaiting = (db: Db, userId: number) =>
  all(db, userId).filter((one) => one.confirmedAt === null);
export const getImport = (db: Db, userId: number, id: number): RunImport | null =>
  all(db, userId).find((one) => one.id === id) ?? null;

/**
 * Keeps the run until I confirm it. A run that was imported before gives back that import,
 * even if it came from another kind of file.
 */
export function addImport(db: Db, userId: number, run: RunFile, now = Date.now()): RunImport {
  return db.transaction(() => {
    const known = all(db, userId).find((one) => isSameRun(one, run));
    if (known?.confirmedAt) return known;
    const { startedAt, endedAt, km, seconds, format } = run;
    const row = { startedAt, endedAt, km, seconds, format, createdAt: now };
    if (known) {
      return db
        .update(runImports)
        .set(row)
        .where(and(eq(runImports.userId, userId), eq(runImports.id, known.id)))
        .returning()
        .get();
    }
    return db
      .insert(runImports)
      .values({ userId, ...row })
      .returning()
      .get();
  });
}

export const importDate = (one: Pick<RunImport, "startedAt">): DateKey =>
  todayInIndia(new Date(one.startedAt));

export function getMatch(db: Db, userId: number, one: RunImport): PlanSession | null {
  const taken = getConfirmed(db, userId).flatMap((other) => other.sessionId ?? []);
  return matchRun(getPlan(db, userId).sessions, importDate(one), one.km, taken);
}

/** Applies the match I was shown. False if it has changed since then. */
export function confirmImport(
  db: Db,
  userId: number,
  id: number,
  sessionId: number,
  today: DateKey,
  now = Date.now(),
): boolean {
  return db.transaction(() => {
    const one = getImport(db, userId, id);
    if (!one || one.confirmedAt !== null) return false;
    const session = getMatch(db, userId, one);
    if (session?.id !== sessionId || session.date > today) return false;
    const row = { ...fillFrom(getRunLog(db, userId, sessionId), one), updatedAt: now };
    db.insert(runLogs)
      .values({ userId, sessionId, ...row })
      .onConflictDoUpdate({ target: runLogs.sessionId, set: row })
      .run();
    const didFinish = session.completedAt === null;
    if (didFinish) finishSession(db, userId, sessionId, true, today);
    db.update(runImports)
      .set({ sessionId, confirmedAt: now, didFinish })
      .where(and(eq(runImports.userId, userId), eq(runImports.id, id)))
      .run();
    return true;
  });
}

function removeOne(db: Db, userId: number, one: RunImport, today: DateKey): void {
  const { sessionId } = one;
  if (sessionId !== null) {
    const mine = and(eq(runLogs.userId, userId), eq(runLogs.sessionId, sessionId));
    const log = getRunLog(db, userId, sessionId);
    const km = log?.kmSource === "me" ? log.km : null;
    const seconds = log?.secondsSource === "me" ? log.seconds : null;
    const effort = log?.effort ?? null;
    if (km === null && seconds === null && effort === null) {
      db.delete(runLogs).where(mine).run();
      const hasLeg = getLegEntries(db, userId).some((leg) => leg.sessionId === sessionId);
      // Done only because of the file, with nothing of mine to show for it.
      if (one.didFinish && !hasLeg && getSession(db, userId, sessionId)) {
        setSessionDone(db, userId, sessionId, false, today);
      }
    } else {
      db.update(runLogs)
        .set({ km, seconds, kmSource: "me", secondsSource: "me" })
        .where(mine)
        .run();
    }
  }
  db.delete(runImports)
    .where(and(eq(runImports.userId, userId), eq(runImports.id, one.id)))
    .run();
}

export function removeImport(db: Db, userId: number, id: number, today: DateKey): void {
  db.transaction(() => {
    const one = getImport(db, userId, id);
    if (one) removeOne(db, userId, one, today);
  });
}

/** Everything that ever came from a file. What I typed myself stays. */
export function removeAllImports(db: Db, userId: number, today: DateKey): void {
  db.transaction(() => {
    for (const one of all(db, userId)) removeOne(db, userId, one, today);
  });
}
