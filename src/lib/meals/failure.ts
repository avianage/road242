// Why a photo or typed meal couldn't be checked, and what to tell me about it.

export const FAILURES = {
  "rate-limit-minute":
    "Google's free limit for this minute is used up. Try again in a minute or two, or add the food yourself.",
  "rate-limit-day":
    "Google's free limit for today is used up. It resets at about 1 pm. Try again then, or add the food yourself.",
  timeout: "Google took too long to answer. Try again, or add the food yourself.",
  network:
    "Your server couldn't reach Google. Check its internet connection and try again, or add the food yourself.",
  unavailable:
    "Google's service is busy or down right now. Try again later, or add the food yourself.",
  invalid:
    "The answer didn't make sense, even after a second try. Try again, or add the food yourself.",
  "no-food": "No food was found. Add it yourself, or change the note and try again.",
  setup:
    "Google didn't accept the request. Check GEMINI_API_KEY and GEMINI_MODEL on your server. You can still add the food yourself.",
  interrupted:
    "This check was interrupted before it finished. Try again, or add the food yourself.",
} as const;

export type FailureKind = keyof typeof FAILURES;
