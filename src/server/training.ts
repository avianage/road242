import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import {
  legEntries,
  planSessions,
  planShifts,
  planWeeks,
  profiles,
  races,
  runLogs,
  strengthSets as strengthTicks,
  weightEntries,
} from "../db/schema.ts";
import { addDays, isDateKey, type DateKey } from "../lib/dates.ts";
import { isRun, strengthSets } from "../lib/plan/describe.ts";
import { PLAN_START, planSeed } from "../lib/plan/seed.ts";
import type { LegAnswer } from "../lib/training/forms.ts";
import { sourcesAfter } from "../lib/training/import.ts";
import { painAdvice } from "../lib/training/pain.ts";
import { isLong23K, isMarathon, repeatOffer, type RepeatOption } from "../lib/training/repeat.ts";
import { editSession, isTooShortToMove, type Edit } from "../lib/training/sessions.ts";
import type { RunLog } from "../lib/training/types.ts";
import { changeDay, getDay } from "./day.ts";
import { getPlan, setSessionDone, type PlanSession } from "./queries.ts";

/** Null means it worked. Otherwise the reason it didn't, in words for me. */
type Problem = string | null;
const GONE = "That session is no longer in the plan.";

export function getSession(db: Db, userId: number, id: number): PlanSession | null {
  return (
    db
      .select()
      .from(planSessions)
      .where(
        and(
          eq(planSessions.userId, userId),
          eq(planSessions.id, id),
          isNull(planSessions.removedAt),
        ),
      )
      .get() ?? null
  );
}

function change(
  db: Db,
  userId: number,
  id: number,
  set: Partial<typeof planSessions.$inferInsert>,
): void {
  db.update(planSessions)
    .set(set)
    .where(and(eq(planSessions.userId, userId), eq(planSessions.id, id)))
    .run();
}

// Logging

export const getRunLogs = (db: Db, userId: number) =>
  db.select().from(runLogs).where(eq(runLogs.userId, userId)).all();

export function getRunLog(db: Db, userId: number, sessionId: number) {
  return (
    db
      .select()
      .from(runLogs)
      .where(and(eq(runLogs.userId, userId), eq(runLogs.sessionId, sessionId)))
      .get() ?? null
  );
}

export const getLegEntries = (db: Db, userId: number) =>
  db
    .select()
    .from(legEntries)
    .where(eq(legEntries.userId, userId))
    .orderBy(asc(legEntries.date), asc(legEntries.id))
    .all();

export const getWeights = (db: Db, userId: number) =>
  db
    .select()
    .from(weightEntries)
    .where(eq(weightEntries.userId, userId))
    .orderBy(asc(weightEntries.date))
    .all();

export function getTicks(db: Db, userId: number, sessionId: number) {
  return db
    .select()
    .from(strengthTicks)
    .where(and(eq(strengthTicks.userId, userId), eq(strengthTicks.sessionId, sessionId)))
    .all();
}

/** One entry per run, and one per day that isn't about a run. A second one corrects the first. */
export function saveLeg(
  db: Db,
  userId: number,
  about: { date: DateKey; sessionId: number | null },
  answer: LegAnswer,
  now = Date.now(),
): void {
  const mine = eq(legEntries.userId, userId);
  const known = db
    .select({ id: legEntries.id })
    .from(legEntries)
    .where(
      about.sessionId === null
        ? and(mine, isNull(legEntries.sessionId), eq(legEntries.date, about.date))
        : and(mine, eq(legEntries.sessionId, about.sessionId)),
    )
    .get();
  const { pain, isSharp } = answer;
  const row = { ...about, pain, isSharp, updatedAt: now };
  if (known) {
    db.update(legEntries)
      .set(row)
      .where(and(mine, eq(legEntries.id, known.id)))
      .run();
  } else {
    db.insert(legEntries)
      .values({ userId, ...row })
      .run();
  }
}

/** Takes back an entry that isn't about a run. */
export function removeLeg(db: Db, userId: number, date: DateKey): void {
  db.delete(legEntries)
    .where(
      and(eq(legEntries.userId, userId), eq(legEntries.date, date), isNull(legEntries.sessionId)),
    )
    .run();
}

/** Marks a session done. Doing a run after all also brings its food back. */
export function finishSession(
  db: Db,
  userId: number,
  id: number,
  done: boolean,
  today: DateKey,
): void {
  setSessionDone(db, userId, id, done, today);
  const session = getSession(db, userId, id);
  if (done && session?.completedAt && isRun(session)) allowRun(db, userId, session.date);
}

function allowRun(db: Db, userId: number, date: DateKey): void {
  if (getDay(db, userId, date).isRunCancelled) {
    changeDay(db, userId, date, { isRunCancelled: false });
  }
}

export function saveRun(
  db: Db,
  userId: number,
  id: number,
  entry: Omit<RunLog, "sessionId"> & LegAnswer,
  today: DateKey,
  now = Date.now(),
): Problem {
  return db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session || !isRun(session)) return GONE;
    if (session.date > today) return "This run is still ahead. Move it to today first.";
    const { km, seconds, effort } = entry;
    const known = getRunLog(db, userId, id);
    const row = { km, seconds, effort, ...sourcesAfter(known, entry), updatedAt: now };
    db.insert(runLogs)
      .values({ userId, sessionId: id, ...row })
      .onConflictDoUpdate({ target: runLogs.sessionId, set: row })
      .run();
    saveLeg(db, userId, { date: session.date, sessionId: id }, entry, now);
    finishSession(db, userId, id, true, today);
    return null;
  });
}

/** Ticks one set. Ticking the last one finishes the session. */
export function tickSet(
  db: Db,
  userId: number,
  id: number,
  exercise: string,
  set: number,
  isTicked: boolean,
  today: DateKey,
): void {
  db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session?.strength || session.date > today) return;
    const names = planSeed.strength[session.strength].map((one) => one.name);
    const sets = setsOf(session);
    if (!names.includes(exercise) || !Number.isInteger(set) || set < 1 || set > sets) return;
    const row = { userId, sessionId: id, exercise, set };
    if (isTicked) db.insert(strengthTicks).values(row).onConflictDoNothing().run();
    else {
      db.delete(strengthTicks)
        .where(
          and(
            eq(strengthTicks.userId, userId),
            eq(strengthTicks.sessionId, id),
            eq(strengthTicks.exercise, exercise),
            eq(strengthTicks.set, set),
          ),
        )
        .run();
    }
    const ticked = getTicks(db, userId, id).filter((one) => one.set <= sets).length;
    if (isTicked && ticked === names.length * sets && !session.completedAt) {
      finishSession(db, userId, id, true, today);
    }
  });
}

/** The first two weeks go by the original plan, so moving a week back keeps its sets. */
export const setsOf = (session: PlanSession): number =>
  strengthSets(PLAN_START, session.original.date, session);

/** My newest weight is also the one my food targets use. */
function followWeight(db: Db, userId: number, now: number): void {
  const newest = getWeights(db, userId).at(-1);
  if (!newest) return;
  db.update(profiles)
    .set({ weightKg: newest.kg, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .run();
}

export function saveWeight(
  db: Db,
  userId: number,
  date: DateKey,
  kg: number,
  now = Date.now(),
): void {
  db.transaction(() => {
    db.insert(weightEntries)
      .values({ userId, date, kg, updatedAt: now })
      .onConflictDoUpdate({
        target: [weightEntries.userId, weightEntries.date],
        set: { kg, updatedAt: now },
      })
      .run();
    followWeight(db, userId, now);
  });
}

export function removeWeight(db: Db, userId: number, date: DateKey, now = Date.now()): void {
  db.transaction(() => {
    db.delete(weightEntries)
      .where(and(eq(weightEntries.userId, userId), eq(weightEntries.date, date)))
      .run();
    followWeight(db, userId, now);
  });
}

// Changing one session

export function skipSession(
  db: Db,
  userId: number,
  id: number,
  isSkipped: boolean,
  now = Date.now(),
): Problem {
  return db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session || session.kind === "rest") return GONE;
    if (session.completedAt !== null) return "This session is done. Undo that first.";
    change(db, userId, id, { skippedAt: isSkipped ? now : null });
    if (!isSkipped && isRun(session)) allowRun(db, userId, session.date);
    return null;
  });
}

/** Cancelling today's run in the day view is the same as skipping it in the plan. */
export function cancelRunsOn(db: Db, userId: number, date: DateKey, isCancelled: boolean): void {
  db.transaction(() => {
    for (const session of getPlan(db, userId).sessions) {
      if (session.date === date && isRun(session) && session.completedAt === null) {
        change(db, userId, session.id, { skippedAt: isCancelled ? Date.now() : null });
      }
    }
    changeDay(db, userId, date, { isRunCancelled: isCancelled });
  });
}

/** The 23K and a booked race keep their dates. */
export function isFixedDate(session: PlanSession, raceDate: DateKey | null): boolean {
  return isLong23K(session) || (isMarathon(session) && raceDate !== null);
}

/** The dates a session may move to: anywhere in the plan. */
export function planRange(db: Db, userId: number): { first: DateKey; last: DateKey } {
  const { weeks, sessions } = getPlan(db, userId);
  const ends = [...weeks.map((week) => addDays(week.startDate, 6)), ...sessions.map((s) => s.date)];
  return { first: PLAN_START, last: ends.reduce((a, b) => (a > b ? a : b), PLAN_START) };
}

export function moveSession(db: Db, userId: number, id: number, date: DateKey): Problem {
  return db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session || session.kind === "rest") return GONE;
    if (session.completedAt !== null) return "This session is done. Undo that first.";
    if (isFixedDate(session, getRaceDate(db, userId))) return "This date is fixed.";
    const { first, last } = planRange(db, userId);
    if (!isDateKey(date) || date < first || date > last) return "Choose a date in the plan.";
    if (isTooShortToMove(session, date)) {
      return "From 4 January every run is at least 5 km. Put its distance back first.";
    }
    change(db, userId, id, { date });
    return null;
  });
}

export function changeSession(db: Db, userId: number, id: number, edit: Edit): Problem {
  return db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session) return GONE;
    if (session.completedAt !== null) return "This session is done. Undo that first.";
    const result = editSession(session, edit);
    if (!result.ok) return result.error;
    change(db, userId, id, result.fields);
    return null;
  });
}

/** Back to what the plan says, on the day the plan now has it. */
export function putBack(db: Db, userId: number, id: number): Problem {
  return db.transaction(() => {
    const session = getSession(db, userId, id);
    if (!session) return GONE;
    if (session.completedAt !== null) return "This session is done. Undo that first.";
    change(db, userId, id, { ...session.original, date: session.planDate });
    return null;
  });
}

// Leg pain

export function getPainAdvice(db: Db, userId: number, today: DateKey) {
  return painAdvice(getLegEntries(db, userId), getPlan(db, userId).sessions, today);
}

export function answerPain(
  db: Db,
  userId: number,
  id: number,
  skip: boolean,
  today: DateKey,
  now = Date.now(),
): void {
  db.transaction(() => {
    const advice = getPainAdvice(db, userId, today);
    if (advice?.hard?.session.id !== id) return;
    if (!skip) change(db, userId, id, { painKeptOn: advice.since.date });
    skipSession(db, userId, id, skip, now);
  });
}

// Repeating a week

export function getRaceDate(db: Db, userId: number): DateKey | null {
  return db.select().from(races).where(eq(races.userId, userId)).get()?.date ?? null;
}

/** Books the race, which moves the marathon to it. The rest of the plan stays. */
export function saveRaceDate(db: Db, userId: number, date: DateKey | null, now = Date.now()) {
  db.transaction(() => {
    if (date === null) {
      db.delete(races).where(eq(races.userId, userId)).run();
      return;
    }
    const row = { date, updatedAt: now };
    db.insert(races)
      .values({ userId, ...row })
      .onConflictDoUpdate({ target: races.userId, set: row })
      .run();
    const marathon = getPlan(db, userId).sessions.find(isMarathon);
    if (marathon && marathon.completedAt === null) {
      change(db, userId, marathon.id, { date, planDate: date });
    }
  });
}

export function getRepeatOffer(db: Db, userId: number, today: DateKey) {
  const { weeks, sessions } = getPlan(db, userId);
  const raceDate = getRaceDate(db, userId);
  return repeatOffer({ weeks, sessions, milestones: planSeed.milestones, today, raceDate });
}

export function acceptMiss(db: Db, userId: number, weekId: number, isAccepted: boolean): void {
  db.update(planWeeks)
    .set({ isMissAccepted: isAccepted })
    .where(and(eq(planWeeks.userId, userId), eq(planWeeks.id, weekId)))
    .run();
}

function moveBy(
  db: Db,
  userId: number,
  shift: { sessions: number[]; weeks: number[]; days: number },
) {
  for (const id of shift.sessions) {
    const row = db
      .select({ date: planSessions.date, planDate: planSessions.planDate })
      .from(planSessions)
      .where(and(eq(planSessions.userId, userId), eq(planSessions.id, id)))
      .get();
    if (!row) continue;
    change(db, userId, id, {
      date: addDays(row.date, shift.days),
      planDate: addDays(row.planDate, shift.days),
    });
  }
  for (const id of shift.weeks) {
    const mine = and(eq(planWeeks.userId, userId), eq(planWeeks.id, id));
    const row = db.select({ start: planWeeks.startDate }).from(planWeeks).where(mine).get();
    if (!row) continue;
    db.update(planWeeks)
      .set({ startDate: addDays(row.start, shift.days) })
      .where(mine)
      .run();
  }
}

function setRemoved(
  db: Db,
  userId: number,
  rows: { sessions: number[]; weeks: number[] },
  removedAt: number | null,
) {
  db.update(planSessions)
    .set({ removedAt })
    .where(and(eq(planSessions.userId, userId), inArray(planSessions.id, rows.sessions)))
    .run();
  db.update(planWeeks)
    .set({ removedAt })
    .where(and(eq(planWeeks.userId, userId), inArray(planWeeks.id, rows.weeks)))
    .run();
}

/** Works the offer out again, so what I accept is always what is true now. */
export function acceptRepeat(
  db: Db,
  userId: number,
  missedWeek: number,
  option: RepeatOption["id"],
  today: DateKey,
  now = Date.now(),
): void {
  db.transaction(() => {
    const offer = getRepeatOffer(db, userId, today);
    const chosen = offer?.options.find((one) => one.id === option);
    if (!offer || !chosen || offer.missed.id !== missedWeek) return;
    const { changes } = chosen;
    const movedSessions = [...changes.sessionDates.keys()];
    const movedWeeks = [...changes.weekDates.keys()];
    moveBy(db, userId, { sessions: movedSessions, weeks: movedWeeks, days: 7 });
    const removed = { sessions: changes.droppedSessions, weeks: changes.droppedWeeks };
    setRemoved(db, userId, removed, now);

    const week = db
      .insert(planWeeks)
      .values({ userId, ...changes.newWeek, isRepeat: true })
      .returning()
      .get();
    const added = changes.newSessions.map(
      (session, index) =>
        db
          .insert(planSessions)
          .values({
            userId,
            seedKey: `repeat-${week.id}#${index + 1}`,
            originalText: session.title,
            ...session,
            planDate: session.date,
            original: session,
            isRepeat: true,
          })
          .returning({ id: planSessions.id })
          .get().id,
    );
    db.insert(planShifts)
      .values({
        userId,
        option,
        startDate: offer.startDate,
        movedSessions,
        movedWeeks,
        removedSessions: removed.sessions,
        removedWeeks: removed.weeks,
        addedSessions: added,
        addedWeek: week.id,
        createdAt: now,
      })
      .run();
  });
}

export type Shift = typeof planShifts.$inferSelect;

/** The last repeat, as long as I haven't trained on the changed plan yet. */
export function getUndoableShift(db: Db, userId: number): Shift | null {
  const shift = db
    .select()
    .from(planShifts)
    .where(and(eq(planShifts.userId, userId), isNull(planShifts.undoneAt)))
    .orderBy(desc(planShifts.id))
    .limit(1)
    .get();
  if (!shift) return null;
  const touched = new Set([...shift.movedSessions, ...shift.addedSessions]);
  const { sessions } = getPlan(db, userId);
  return sessions.some((s) => touched.has(s.id) && s.completedAt !== null) ? null : shift;
}

export function undoRepeat(db: Db, userId: number, shiftId: number, now = Date.now()): void {
  db.transaction(() => {
    const shift = getUndoableShift(db, userId);
    if (shift?.id !== shiftId) return;
    setRemoved(db, userId, { sessions: shift.addedSessions, weeks: [shift.addedWeek] }, now);
    setRemoved(db, userId, { sessions: shift.removedSessions, weeks: shift.removedWeeks }, null);
    moveBy(db, userId, { sessions: shift.movedSessions, weeks: shift.movedWeeks, days: -7 });
    // A race booked since then stays where it is.
    const raceDate = getRaceDate(db, userId);
    if (raceDate) saveRaceDate(db, userId, raceDate, now);
    db.update(planShifts)
      .set({ undoneAt: now })
      .where(and(eq(planShifts.userId, userId), eq(planShifts.id, shiftId)))
      .run();
  });
}

/** Sessions a repeat took out, newest repeat first, so that nothing vanishes silently. */
export function getRemoved(db: Db, userId: number): PlanSession[] {
  return db
    .select()
    .from(planSessions)
    .where(and(eq(planSessions.userId, userId), eq(planSessions.isRepeat, false)))
    .orderBy(asc(planSessions.date))
    .all()
    .filter((s) => s.removedAt !== null && s.kind !== "rest");
}
