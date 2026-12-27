// Daily energy and macro targets. Plain arithmetic: no database, clock or AI calls.
// Formulas and sources are written up in docs/DECISIONS.md.
import { ageOn, type DateKey } from "../dates.ts";
import { RUN_KINDS, type SessionFields } from "../plan/types.ts";

export type Body = {
  sex: "male" | "female";
  birthDate: DateKey;
  heightCm: number;
  weightKg: number;
};

export type TargetSettings = {
  proteinMinG: number;
  proteinMaxG: number;
  /** Multiplies resting energy to cover a normal day without training. */
  activityFactor: number;
  /** Replaces the calculated rest-day calories. Training is still added on top. */
  restDayKcal: number | null;
  /** Share of calories from fat. Carbs take whatever is left. */
  fatPercent: number;
  fatPercentLong: number;
  /** Fixed carbs in grams. Fat then takes whatever is left. */
  carbsG: number | null;
  carbsLongG: number | null;
  /** Fuel during long runs. */
  fuelAfterMin: number;
  fuelMinGPerHour: number;
  fuelMaxGPerHour: number;
};

export const DEFAULT_SETTINGS: TargetSettings = {
  proteinMinG: 105,
  proteinMaxG: 120,
  activityFactor: 1.5,
  restDayKcal: null,
  fatPercent: 28,
  fatPercentLong: 20,
  carbsG: null,
  carbsLongG: null,
  fuelAfterMin: 75,
  fuelMinGPerHour: 30,
  fuelMaxGPerHour: 50,
};

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

/** Rest-day calories can never be set more than 10% under maintenance. */
export const MIN_SHARE_OF_MAINTENANCE = 0.9;
/** Fat never drops below a fifth of calories, whatever the carb setting. */
export const MIN_FAT_PERCENT = 20;
/** Top of the published carb range. Only marathon-length days reach it. */
export const MAX_CARBS_G_PER_KG = 12;

const RUN_KCAL_PER_KG_KM = 1.0;
const WALK_KCAL_PER_KG_KM = 0.5;
const STRENGTH_NET_MET = 2.5;
const STRENGTH_MINUTES = 40;
const STRENGTH_LIGHT_MINUTES = 30;

export type PlannedSession = Pick<SessionFields, "kind" | "km" | "isLong" | "isLight">;

/** Mifflin-St Jeor resting energy, in kcal a day. */
export function restingKcal(body: Body, on: DateKey): number {
  const base = 10 * body.weightKg + 6.25 * body.heightCm - 5 * ageOn(body.birthDate, on);
  return base + (body.sex === "male" ? 5 : -161);
}

export function restDayMaintenance(body: Body, activityFactor: number, on: DateKey): number {
  return restingKcal(body, on) * activityFactor;
}

export function lowestRestDayKcal(body: Body, activityFactor: number, on: DateKey): number {
  return Math.ceil(restDayMaintenance(body, activityFactor, on) * MIN_SHARE_OF_MAINTENANCE);
}

/** Energy a session uses on top of what the body would have used anyway. */
export function sessionKcal(session: PlannedSession, weightKg: number): number {
  if (session.kind === "strength") {
    const minutes = session.isLight ? STRENGTH_LIGHT_MINUTES : STRENGTH_MINUTES;
    return (STRENGTH_NET_MET * weightKg * minutes) / 60;
  }
  if (session.kind === "walk") return WALK_KCAL_PER_KG_KM * weightKg * (session.km ?? 0);
  if (RUN_KINDS.includes(session.kind)) {
    return RUN_KCAL_PER_KG_KM * weightKg * (session.km ?? 0);
  }
  return 0;
}

export type CarbDay = "normal" | "long-run" | "before-long-run";

export type DayTargets = {
  carbDay: CarbDay;
  kcal: number;
  trainingKcal: number;
  protein: { min: number; max: number; planned: number };
  carbsG: number;
  fatG: number;
};

export function dayTargets(input: {
  date: DateKey;
  body: Body;
  settings: TargetSettings;
  today: PlannedSession[];
  tomorrow: PlannedSession[];
}): DayTargets {
  const { date, body, settings, today, tomorrow } = input;

  const carbDay: CarbDay = today.some((s) => s.isLong)
    ? "long-run"
    : tomorrow.some((s) => s.isLong)
      ? "before-long-run"
      : "normal";
  const isHighCarb = carbDay !== "normal";

  const restDay =
    settings.restDayKcal === null
      ? restDayMaintenance(body, settings.activityFactor, date)
      : Math.max(settings.restDayKcal, lowestRestDayKcal(body, settings.activityFactor, date));
  const trainingKcal = today.reduce((sum, s) => sum + sessionKcal(s, body.weightKg), 0);
  const goal = restDay + trainingKcal;

  const proteinG = Math.round((settings.proteinMinG + settings.proteinMaxG) / 2);
  const afterProtein = goal - proteinG * KCAL_PER_G.protein;

  const fixedCarbs = isHighCarb ? settings.carbsLongG : settings.carbsG;
  const fatPercent = isHighCarb ? settings.fatPercentLong : settings.fatPercent;
  const lowestFatKcal = (goal * MIN_FAT_PERCENT) / 100;
  const mostCarbs = MAX_CARBS_G_PER_KG * body.weightKg;
  const wantedFatKcal =
    fixedCarbs === null
      ? Math.max((goal * fatPercent) / 100, afterProtein - mostCarbs * KCAL_PER_G.carbs)
      : afterProtein - fixedCarbs * KCAL_PER_G.carbs;
  const fatG = Math.round(Math.max(wantedFatKcal, lowestFatKcal) / KCAL_PER_G.fat);
  const carbsG = Math.max(0, Math.round((afterProtein - fatG * KCAL_PER_G.fat) / KCAL_PER_G.carbs));

  // The calorie target is the sum of the rounded grams, so the numbers on screen always
  // add up. Rounding moves it by 2 kcal at most.
  const kcal = proteinG * KCAL_PER_G.protein + carbsG * KCAL_PER_G.carbs + fatG * KCAL_PER_G.fat;

  return {
    carbDay,
    kcal,
    trainingKcal: Math.round(trainingKcal),
    protein: { min: settings.proteinMinG, max: settings.proteinMaxG, planned: proteinG },
    carbsG,
    fatG,
  };
}

/** What is still to eat. Going over leaves zero, never a debt. */
export function amountLeft(target: number, eaten: number): number {
  return Math.max(0, target - eaten);
}

export function shareEaten(target: number, eaten: number): number {
  return target <= 0 ? 0 : Math.min(1, Math.max(0, eaten / target));
}
