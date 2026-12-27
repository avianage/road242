import { z } from "zod";
import { ageOn, isDateKey, type DateKey } from "./dates.ts";
import {
  lowestRestDayKcal,
  MIN_FAT_PERCENT,
  type Body,
  type TargetSettings,
} from "./targets/calculate.ts";

export type FormState = {
  errors: Record<string, string>;
  /** What was typed, so that a mistake doesn't clear the form. */
  values: Record<string, string>;
  saved: boolean;
};

export const EMPTY_FORM: FormState = { errors: {}, values: {}, saved: false };

const number = (min: number, max: number, unit: string) =>
  z
    .string()
    .trim()
    .min(1, "Enter a number.")
    .transform(Number)
    .pipe(
      z
        .number("Enter a number.")
        .min(min, `Enter ${min} to ${max} ${unit}.`)
        .max(max, `Enter ${min} to ${max} ${unit}.`),
    );

const whole = (min: number, max: number, unit: string) =>
  number(min, max, unit).pipe(z.number().int("Use a whole number."));

const optionalWhole = (min: number, max: number, unit: string) =>
  z.union([
    z
      .string()
      .trim()
      .length(0)
      .transform(() => null),
    whole(min, max, unit),
  ]);

const bodyFields = {
  heightCm: number(120, 230, "cm"),
  weightKg: number(35, 250, "kg"),
};

const birthDate = z.string().refine(isDateKey, "Enter a date.");

const settingsFields = {
  proteinMinG: whole(60, 220, "g"),
  proteinMaxG: whole(60, 220, "g"),
  activityFactor: number(1.4, 2, ""),
  restDayKcal: optionalWhole(1200, 6000, "kcal"),
  fatPercent: whole(MIN_FAT_PERCENT, 40, "%"),
  fatPercentLong: whole(MIN_FAT_PERCENT, 40, "%"),
  carbsG: optionalWhole(100, 1200, "g"),
  carbsLongG: optionalWhole(100, 1200, "g"),
  fuelAfterMin: whole(45, 120, "minutes"),
  fuelMinGPerHour: whole(10, 90, "g"),
  fuelMaxGPerHour: whole(10, 90, "g"),
};

const settingsForm = z.object({ ...bodyFields, birthDate, ...settingsFields });

type Parsed<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

function firstErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    // A union reports its branches; the last one holds the useful message.
    const nested = issue.code === "invalid_union" ? issue.errors.at(-1)?.[0]?.message : undefined;
    errors[field] ??= nested ?? issue.message;
  }
  return errors;
}

export function formValues(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of form) {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  return values;
}

export function parseWelcome(
  values: Record<string, string>,
): Parsed<Pick<Body, "heightCm" | "weightKg">> {
  const result = z.object(bodyFields).safeParse(values);
  return result.success
    ? { ok: true, data: result.data }
    : { ok: false, errors: firstErrors(result.error) };
}

export function parseSettings(
  values: Record<string, string>,
  today: DateKey,
): Parsed<{ body: Body; settings: TargetSettings }> {
  const result = settingsForm.safeParse(values);
  if (!result.success) return { ok: false, errors: firstErrors(result.error) };

  const { heightCm, weightKg, birthDate: born, ...settings } = result.data;
  const body: Body = { sex: "male", heightCm, weightKg, birthDate: born };
  const errors: Record<string, string> = {};

  const age = ageOn(born, today);
  if (age < 18 || age > 100) errors.birthDate = "Check this date.";
  if (settings.proteinMinG > settings.proteinMaxG) {
    errors.proteinMaxG = "Must be at least the minimum.";
  }
  if (settings.fuelMinGPerHour > settings.fuelMaxGPerHour) {
    errors.fuelMaxGPerHour = "Must be at least the minimum.";
  }
  if (settings.fatPercentLong > settings.fatPercent) {
    errors.fatPercentLong = "Keep this at or below a normal day, so long runs get more carbs.";
  }
  if (
    settings.carbsG !== null &&
    settings.carbsLongG !== null &&
    settings.carbsLongG < settings.carbsG
  ) {
    errors.carbsLongG = "Must be at least the normal day.";
  }
  if (settings.restDayKcal !== null && !errors.birthDate) {
    const lowest = lowestRestDayKcal(body, settings.activityFactor, today);
    if (settings.restDayKcal < lowest) {
      errors.restDayKcal = `Too low to train on. The lowest allowed is ${lowest} kcal.`;
    }
  }
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, data: { body, settings } };
}
