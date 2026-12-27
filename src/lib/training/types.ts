import type { DateKey } from "../dates.ts";
import type { SessionFields } from "../plan/types.ts";

/** The session as the plan first had it. Never changes. */
export type OriginalSession = SessionFields & { date: DateKey; position: number };

export type TrainingSession = SessionFields & {
  id: number;
  date: DateKey;
  position: number;
  completedAt: number | null;
  skippedAt: number | null;
  /** I chose to keep this session after leg pain on that day. */
  painKeptOn: DateKey | null;
  original: OriginalSession;
  /** Added by repeating a week, so it is not part of the original plan. */
  isRepeat: boolean;
};

export type TrainingWeek = {
  id: number;
  number: number;
  startDate: DateKey;
  focus: string;
  km: number;
  isRepeat: boolean;
  /** I chose to carry on with the plan after missing this week. */
  isMissAccepted: boolean;
};

/** What I logged about my leg on one day. Days without one are unknown, not pain-free. */
export type LegEntry = { date: DateKey; pain: number; isSharp: boolean };
export type WeightEntry = { date: DateKey; kg: number };
export type RunLog = {
  sessionId: number;
  km: number | null;
  seconds: number | null;
  effort: number | null;
};

/** Where a number came from: typed by me, or read from an imported file. */
export const LOG_SOURCES = ["me", "file"] as const;
export type LogSource = (typeof LOG_SOURCES)[number];
export type LoggedRun = RunLog & { kmSource: LogSource; secondsSource: LogSource };
