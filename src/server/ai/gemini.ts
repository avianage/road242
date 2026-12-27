import { GoogleGenAI } from "@google/genai";
import type { FailureKind } from "../../lib/meals/failure.ts";
import { ProviderError, type MealInput, type MealProvider } from "./provider.ts";
import { INSTRUCTIONS, recognisedMealJsonSchema } from "./schema.ts";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const TIMEOUT_MS = 45_000;

type Options = { apiKey: string; model?: string; timeoutMs?: number; baseUrl?: string };

export function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown; statusCode?: unknown } | null)?.status;
  const code = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : typeof code === "number" ? code : null;
}

export function kindOf(error: unknown): FailureKind {
  const status = statusOf(error);
  const text = `${(error as Error)?.message ?? ""} ${JSON.stringify((error as { error?: unknown })?.error ?? "")} ${(error as { body?: unknown })?.body ?? ""}`;
  if (status === 429) return /per.?day/i.test(text) ? "rate-limit-day" : "rate-limit-minute";
  if (status === 408 || status === 504) return "timeout";
  if (status !== null && status >= 500) return "unavailable";
  if (status !== null) return "setup";
  return /abort|time.?out/i.test(`${(error as Error)?.name} ${text}`) ? "timeout" : "network";
}

export function geminiProvider(options: Options): MealProvider {
  const { apiKey, model = DEFAULT_GEMINI_MODEL, timeoutMs = TIMEOUT_MS, baseUrl } = options;
  const client = new GoogleGenAI({ apiKey, httpOptions: { baseUrl } });

  return {
    isPractice: false,
    async recognise({ photo, text }: MealInput) {
      const note = photo
        ? `Identify the food in this photo. Note from the person: ${text.trim() || "none"}`
        : `Identify the food in this description: ${text.trim()}`;
      try {
        const answer = await client.interactions.create(
          {
            model,
            system_instruction: INSTRUCTIONS,
            input: [
              { type: "text", text: note },
              ...(photo
                ? [
                    {
                      type: "image" as const,
                      data: photo.toString("base64"),
                      mime_type: "image/jpeg" as const,
                    },
                  ]
                : []),
            ],
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: recognisedMealJsonSchema,
            },
            generation_config: { thinking_level: "low" },
            // Google keeps requests for a day unless told not to.
            store: false,
            automatic_continuation: false,
          },
          // The SDK retries four times by default, which would use up the free limit.
          { timeout: timeoutMs, maxRetries: 0 },
        );
        return answer.output_text ?? "";
      } catch (error) {
        throw new ProviderError(
          kindOf(error),
          `Gemini: ${statusOf(error) ?? (error as Error)?.name}`,
        );
      }
    },
  };
}
