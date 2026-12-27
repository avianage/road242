import type { FailureKind } from "../../lib/meals/failure.ts";

export type MealInput = {
  /** A JPEG that has been re-encoded, so it carries no location. */
  photo: Buffer | null;
  /** My note about the photo, or the typed meal. Nothing else about me is ever sent. */
  text: string;
};

/** The one thing an AI provider has to do. Each call is one request, with no retries. */
export interface MealProvider {
  /** True for made-up results. The app says so on every page. */
  readonly isPractice: boolean;
  /** Returns the raw JSON text, or throws ProviderError. */
  recognise(input: MealInput): Promise<string>;
}

export class ProviderError extends Error {
  readonly kind: FailureKind;
  constructor(kind: FailureKind, detail: string) {
    super(detail);
    this.name = "ProviderError";
    this.kind = kind;
  }
}
