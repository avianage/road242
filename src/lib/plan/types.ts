import type { DateKey } from "../dates.ts";

export const SESSION_KINDS = [
  "easy",
  "long",
  "intervals",
  "tempo",
  "marathon_pace",
  "timed",
  "event",
  "strength",
  "walk",
  "rest",
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const RUN_KINDS: readonly SessionKind[] = [
  "easy",
  "long",
  "intervals",
  "tempo",
  "marathon_pace",
  "timed",
  "event",
];

export type SessionFields = {
  kind: SessionKind;
  /** This session's own words from the plan, for example "Strength B". */
  title: string;
  /** Total distance, including warm-up. Null for rest, strength and untimed walks. */
  km: number | null;
  /** Counts as a long-run day when working out food. */
  isLong: boolean;
  /** Faster efforts inside the run: 6×400 m is reps 6, repKm 0.4. */
  reps: number | null;
  repKm: number | null;
  strides: number | null;
  strength: "A" | "B" | null;
  isLight: boolean;
};

export type SeedSession = SessionFields & {
  /** Stable identity, so that seeding again can never duplicate or overwrite a session. */
  key: string;
  date: DateKey;
  position: number;
  /** The whole table cell, word for word. */
  originalText: string;
};

export type SeedWeek = {
  number: number;
  startDate: DateKey;
  focus: string;
  km: number;
  sessions: SeedSession[];
};

export type Milestone = { date: DateKey; label: string };
export type Exercise = { name: string; amount: string; per: string | null };

export type PlanSeed = {
  weeks: SeedWeek[];
  milestones: Milestone[];
  strength: Record<"A" | "B", Exercise[]>;
};
