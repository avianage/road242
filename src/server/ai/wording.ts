import { GoogleGenAI } from "@google/genai";
import { ALLOWED_WORDS, checkWording, type WordingFacts } from "../../lib/day/words.ts";
import { DEFAULT_GEMINI_MODEL, statusOf } from "./gemini.ts";
import { isPracticeMode } from "./index.ts";

/** Rewords one suggestion. One request, no retries. Throws or answers whatever it likes. */
export type Wording = (facts: WordingFacts) => Promise<string>;

const TIMEOUT_MS = 8_000;

export function wordingPrompt(facts: WordingFacts): string {
  return `Meal: ${facts.meal}
Foods to add: ${facts.foods.join(", ")}
Protein missing without them: ${facts.behindG} g
${facts.isCovered ? "The foods cover the gap." : "The foods help with the gap but don't cover all of it."}`;
}

const INSTRUCTIONS = `Write one or two short, warm sentences for a food diary, suggesting the foods given.
Copy each food exactly as written, with its amount, once. Don't name any other food, meal or number.
Apart from the foods and the missing grams of protein, use only these words: ${[...ALLOWED_WORDS].join(" ")}`;

export function geminiWording(options: {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
  baseUrl?: string;
}): Wording {
  const { apiKey, model = DEFAULT_GEMINI_MODEL, timeoutMs = TIMEOUT_MS, baseUrl } = options;
  const client = new GoogleGenAI({ apiKey, httpOptions: { baseUrl } });
  return async (facts) => {
    const answer = await client.interactions.create(
      {
        model,
        system_instruction: INSTRUCTIONS,
        input: wordingPrompt(facts),
        generation_config: { thinking_level: "low" },
        store: false,
        automatic_continuation: false,
      },
      { timeout: timeoutMs, maxRetries: 0 },
    );
    return answer.output_text ?? "";
  };
}

const practiceWording: Wording = async ({ foods, meal, behindG, isCovered }) =>
  `Nice work today. Add ${foods.join(" and ")} at ${meal}, and that ${isCovered ? "covers" : "helps with"} the ${behindG} g gap.`;

export function wording(env: Record<string, string | undefined> = process.env): Wording {
  if (isPracticeMode(env)) return practiceWording;
  return geminiWording({
    apiKey: env.GEMINI_API_KEY!.trim(),
    model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  });
}

/** The checked text, or null for the plain template. Never throws. */
export async function reword(ask: Wording, facts: WordingFacts): Promise<string | null> {
  try {
    const text = checkWording(await ask(facts), facts);
    if (!text) console.error("Suggestion wording didn't pass the checks. Using the template.");
    return text;
  } catch (error) {
    console.error("Suggestion wording failed:", statusOf(error) ?? (error as Error)?.name);
    return null;
  }
}
