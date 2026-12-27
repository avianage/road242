export const WINDOW_MS = 15 * 60_000;
export const MAX_PER_ADDRESS = 5;
/** Catches guessing spread over many addresses. */
export const MAX_IN_TOTAL = 30;

/** Milliseconds until another attempt is allowed; 0 means go ahead. */
export function loginWait(
  attempts: { address: string; attemptedAt: number }[],
  address: string,
  now: number,
): number {
  const recent = attempts
    .filter((a) => a.attemptedAt > now - WINDOW_MS)
    .sort((a, b) => b.attemptedAt - a.attemptedAt);
  const wait = (list: typeof recent, max: number) =>
    list.length < max ? 0 : list[max - 1].attemptedAt + WINDOW_MS - now;
  return Math.max(
    wait(
      recent.filter((a) => a.address === address),
      MAX_PER_ADDRESS,
    ),
    wait(recent, MAX_IN_TOTAL),
  );
}
