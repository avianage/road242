// What to do after a week without a single run: repeat the last week I finished, and move
// the later weeks back by seven days. Weeks are never squeezed together.
import { addDays, daysBetween, type DateKey } from "../dates.ts";
import { isRun } from "../plan/describe.ts";
import type { Milestone, SessionFields } from "../plan/types.ts";
import { FULL_RUNS_FROM, isHard, MIN_RUN_KM, mondayOf } from "./sessions.ts";
import type { TrainingSession, TrainingWeek } from "./types.ts";

export const LONG_23K: DateKey = "2027-03-05";
/** Around a fixed event there is only rest and walking, as in the original plan. */
const QUIET_BEFORE = 2;
const QUIET_AFTER = 7;

function inWeek(sessions: TrainingSession[], start: DateKey): TrainingSession[] {
  const end = addDays(start, 7);
  return sessions.filter((s) => s.date >= start && s.date < end);
}

/** A week with runs in it, none of them done. */
export function isMissed(sessions: TrainingSession[], start: DateKey): boolean {
  const runs = inWeek(sessions, start).filter(isRun);
  return runs.length > 0 && runs.every((run) => run.completedAt === null);
}

/** Every run done, apart from ones I chose to skip, and at least one done. */
function isFinished(sessions: TrainingSession[], start: DateKey): boolean {
  const runs = inWeek(sessions, start).filter(isRun);
  return (
    runs.some((run) => run.completedAt !== null) &&
    runs.every((run) => run.completedAt !== null || run.skippedAt !== null)
  );
}

export type MilestoneChange = { label: string; from: DateKey; to: DateKey | null };

/** Milestones follow their session. Null means it is no longer in the plan. */
export function currentMilestones(
  milestones: Milestone[],
  sessions: Pick<TrainingSession, "date" | "isRepeat" | "original">[],
): (Omit<Milestone, "date"> & { date: DateKey | null })[] {
  return milestones.map(({ date, label }) => ({
    label,
    date:
      sessions.find((s) => !s.isRepeat && s.original.date === date && isRun(s.original))?.date ??
      null,
  }));
}

export type NewSession = SessionFields & { date: DateKey; position: number };

export type RepeatOption = {
  /** move: later weeks go back seven days. hold: the repeat replaces this week only. */
  id: "move" | "hold";
  milestones: MilestoneChange[];
  /** Sessions taken out of the plan by this choice. */
  leftOut: { title: string; date: DateKey }[];
  changes: {
    sessionDates: Map<number, DateKey>;
    weekDates: Map<number, DateKey>;
    droppedSessions: number[];
    droppedWeeks: number[];
    newWeek: Pick<TrainingWeek, "number" | "startDate" | "focus" | "km">;
    newSessions: NewSession[];
  };
};

export type RepeatOffer = {
  missed: TrainingWeek;
  source: TrainingWeek;
  startDate: DateKey;
  /** The plan's own week for these dates, which the repeat pushes back or replaces. */
  current: TrainingWeek | null;
  /** Runs made 5 km because repeats never go below that any more. */
  isLengthened: boolean;
  /** Fixed events that the shift collides with. */
  clashes: { title: string; date: DateKey }[];
  options: RepeatOption[];
};

type Input = {
  weeks: TrainingWeek[];
  sessions: TrainingSession[];
  milestones: Milestone[];
  today: DateKey;
  /** A booked race is fixed. Without one the marathon moves with the plan. */
  raceDate: DateKey | null;
};

export const isLong23K = (s: Pick<TrainingSession, "original">) =>
  s.original.kind === "event" && s.original.date === LONG_23K;
export const isMarathon = (s: Pick<TrainingSession, "original">) =>
  s.original.kind === "event" && !isLong23K(s);

const isQuiet = (s: Pick<SessionFields, "kind">) => s.kind === "rest" || s.kind === "walk";

export function repeatOffer(input: Input): RepeatOffer | null {
  const { weeks, sessions, today, raceDate } = input;
  const monday = mondayOf(today);
  const missed = weeks.find((week) => week.startDate === addDays(monday, -7));
  const current = weeks.find((week) => week.startDate === monday) ?? null;
  if (!missed || missed.isMissAccepted || !isMissed(sessions, missed.startDate)) return null;
  if (current?.isRepeat) return null;
  // Once I have started this week, or the marathon is over, there is nothing to repeat.
  if (inWeek(sessions, monday).some((s) => s.completedAt !== null)) return null;
  const marathon = sessions.find(isMarathon);
  if (!marathon || marathon.date < monday || marathon.completedAt !== null) return null;

  const hasEvent = (week: TrainingWeek) =>
    inWeek(sessions, week.startDate).some((s) => s.kind === "event");
  const earlier = weeks
    .filter((week) => week.startDate < missed.startDate && !hasEvent(week))
    .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  const source =
    earlier.find((week) => isFinished(sessions, week.startDate)) ??
    earlier.find(
      (week) => !isMissed(sessions, week.startDate) && inWeek(sessions, week.startDate).some(isRun),
    ) ??
    // Nothing finished yet: the missed week itself gets a second chance.
    missed;

  let isLengthened = false;
  const repeated = inWeek(sessions, source.startDate).map((s): NewSession => {
    const { kind, title, km, isLong, reps, repKm, strides, strength, isLight } = s;
    const date = addDays(monday, daysBetween(source.startDate, s.date));
    const fields = { kind, title, km, isLong, reps, repKm, strides, strength, isLight };
    if (isRun(s) && km !== null && km < MIN_RUN_KM && date >= FULL_RUNS_FROM) {
      isLengthened = true;
      const longer = title.replace(`${km} km`, `${MIN_RUN_KM} km`);
      return { ...fields, km: MIN_RUN_KM, title: longer, date, position: s.position };
    }
    return { ...fields, date, position: s.position };
  });

  const isFixed = (s: TrainingSession) =>
    s.completedAt === null &&
    s.date >= monday &&
    (isLong23K(s) || (isMarathon(s) && raceDate !== null));
  const fixed = sessions.filter(isFixed);
  const hasWeekAt = (date: DateKey) => weeks.some((week) => week.startDate === mondayOf(date));

  const newWeek = { number: source.number, startDate: monday, focus: source.focus, km: source.km };
  const milestonesWith = (dates: Map<number, DateKey>, dropped: number[]): MilestoneChange[] => {
    const after = sessions
      .filter((s) => !dropped.includes(s.id))
      .map((s) => ({ ...s, date: dates.get(s.id) ?? s.date }));
    const now = currentMilestones(input.milestones, sessions);
    const then = currentMilestones(input.milestones, after);
    return now.flatMap(({ label, date }, i) =>
      date !== null && date >= monday ? [{ label, from: date, to: then[i].date }] : [],
    );
  };

  function moveAll(): RepeatOption {
    const sessionDates = new Map<number, DateKey>();
    for (const s of sessions) {
      if (s.date >= monday && !isFixed(s) && s.completedAt === null) {
        sessionDates.set(s.id, addDays(s.date, 7));
      }
    }
    const weekDates = new Map(
      weeks
        .filter((week) => week.startDate >= monday)
        .map((week) => [week.id, addDays(week.startDate, 7)]),
    );
    // Make room around an event that stays where it is.
    const isInTheWay = (s: Pick<SessionFields, "kind" | "isLong"> & { date: DateKey }) =>
      fixed.some((event) => {
        if (isMarathon(event) && s.date > event.date) return true;
        if (isQuiet(s)) return false;
        const after = daysBetween(event.date, s.date);
        return (
          (after >= -QUIET_BEFORE && after <= QUIET_AFTER) ||
          (isHard(s) && mondayOf(s.date) === mondayOf(event.date))
        );
      });
    const moved = sessions.filter((s) => sessionDates.has(s.id));
    const dropped = moved.filter((s) => isInTheWay({ ...s, date: sessionDates.get(s.id)! }));
    const newSessions = repeated.filter((s) => !isInTheWay(s));
    const race = fixed.find(isMarathon);
    return {
      id: "move",
      milestones: milestonesWith(
        sessionDates,
        dropped.map((s) => s.id),
      ),
      leftOut: [
        ...repeated.filter(isInTheWay),
        ...dropped.map((s) => ({ ...s, date: sessionDates.get(s.id)! })),
      ]
        .filter((s) => !isQuiet(s))
        .map(({ title, date }) => ({ title, date })),
      changes: {
        sessionDates,
        weekDates,
        droppedSessions: dropped.map((s) => s.id),
        droppedWeeks: race
          ? [...weekDates].filter(([, start]) => start > race.date).map(([id]) => id)
          : [],
        newWeek,
        newSessions,
      },
    };
  }

  function holdDates(): RepeatOption {
    const replaced = inWeek(sessions, monday).filter((s) => s.completedAt === null);
    const ids = replaced.map((s) => s.id);
    return {
      id: "hold",
      milestones: milestonesWith(new Map(), ids),
      leftOut: replaced.filter((s) => !isQuiet(s)).map(({ title, date }) => ({ title, date })),
      changes: {
        sessionDates: new Map(),
        weekDates: new Map(),
        droppedSessions: ids,
        droppedWeeks: current ? [current.id] : [],
        newWeek,
        newSessions: repeated,
      },
    };
  }

  const clashing = fixed.filter((event) => hasWeekAt(event.date));
  // In the week of the event itself there is no room for a repeat without moving the rest.
  const canHold = clashing.length > 0 && !fixed.some((event) => mondayOf(event.date) === monday);
  return {
    missed,
    source,
    startDate: monday,
    current,
    isLengthened,
    clashes: clashing.map(({ title, date }) => ({ title, date })),
    options: canHold ? [moveAll(), holdDates()] : [moveAll()],
  };
}
