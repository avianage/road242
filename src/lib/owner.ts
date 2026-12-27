import { isDateKey } from "./dates.ts";
import type { Body } from "./targets/calculate.ts";

export type Owner = Omit<Body, "heightCm">;

/** My starting details, from .env so they are never in the code. Settings can change them later. */
export function readOwner(env: Record<string, string | undefined>): Owner {
  const sex = env.OWNER_SEX?.trim();
  const birthDate = env.OWNER_BIRTH_DATE?.trim() ?? "";
  const weightKg = Number(env.OWNER_WEIGHT_KG?.trim() || NaN);
  // The messages name the setting, never the value, because they end up in the logs.
  if (sex !== "male" && sex !== "female") {
    throw new Error("OWNER_SEX must be male or female. See .env.example.");
  }
  if (!isDateKey(birthDate)) {
    throw new Error("OWNER_BIRTH_DATE must be a date like 1990-06-15. See .env.example.");
  }
  if (!(weightKg >= 35 && weightKg <= 250)) {
    throw new Error("OWNER_WEIGHT_KG must be your weight in kg. See .env.example.");
  }
  return { sex, birthDate, weightKg };
}
