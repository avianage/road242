import { DEFAULT_GEMINI_MODEL, geminiProvider } from "./gemini.ts";
import { practiceProvider } from "./practice.ts";
import type { MealProvider } from "./provider.ts";

export function isPracticeMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.AI_PROVIDER?.trim() === "practice" || !env.GEMINI_API_KEY?.trim();
}

export function mealProvider(env: Record<string, string | undefined> = process.env): MealProvider {
  if (isPracticeMode(env)) return practiceProvider({ delayMs: 800 });
  return geminiProvider({
    apiKey: env.GEMINI_API_KEY!.trim(),
    model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  });
}
