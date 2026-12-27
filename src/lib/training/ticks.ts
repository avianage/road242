/** Round axis steps from zero to at least `highest`. */
export function ticksTo(highest: number, steps = [1, 2, 5, 10, 20, 25, 50, 100, 200]): number[] {
  const step = steps.find((one) => highest / one <= 4) ?? Math.ceil(highest / 400) * 100;
  const count = Math.max(1, Math.ceil(highest / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** Whole-kilo steps around the weights, at least 4 kg apart so small wobbles stay small. */
export function ticksAround(values: number[]): number[] {
  const middle = Math.round((Math.min(...values) + Math.max(...values)) / 2);
  const reach = Math.max(2, Math.ceil(Math.max(...values.map((v) => Math.abs(v - middle)))));
  return [middle - reach, middle, middle + reach];
}
