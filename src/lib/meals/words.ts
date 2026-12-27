// Small text helpers for food names, units and amounts.

const FILLER = new Set(["plain", "cooked", "homemade", "fresh", "steamed", "hot", "of", "the"]);

function singular(word: string): string {
  if (word.length <= 3 || word.endsWith("ss")) return word;
  if (/(ch|sh|ss|x|z|to)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(singular);
}

/** Same key for "Rotis", "roti" and "plain roti", or for "dal (yellow)" and "yellow dal". */
export function foodKey(name: string): string {
  const all = tokens(name);
  const useful = all.filter((word) => !FILLER.has(word));
  return (useful.length ? useful : all).sort().join(" ");
}

const UNIT_WORDS: Record<string, string> = {
  pc: "piece",
  pcs: "piece",
  whole: "piece",
  nos: "piece",
  no: "piece",
  gram: "g",
  gm: "g",
  gms: "g",
  gr: "g",
  millilitre: "ml",
  milliliter: "ml",
  katoris: "katori",
  vati: "katori",
  tbsp: "spoon",
  tablespoon: "spoon",
  plateful: "plate",
};

/** "rotis" of Roti, "piece" and "whole" all mean one piece. */
export function unitKey(unit: string, foodName: string): string {
  const words = tokens(unit).map((word) => UNIT_WORDS[word] ?? word);
  const name = new Set(tokens(foodName));
  if (!words.length || words.every((word) => name.has(word))) return "piece";
  return words.join(" ");
}

export const isWeight = (unit: string): boolean => ["g", "ml"].includes(unitKey(unit, ""));

const PLURAL_UNITS = /^(g|ml|kg|l)$/;

/** "2 rotis", "1 katori", "200 g". */
export function amountLabel(quantity: number, unit: string): string {
  const number = Math.round(quantity * 100) / 100;
  const plural = number > 1 && !PLURAL_UNITS.test(unit) && !unit.endsWith("s");
  return `${number} ${unit}${plural ? (/(ch|sh|x)$/.test(unit) ? "es" : "s") : ""}`;
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  double: 2,
  half: 0.5,
  quarter: 0.25,
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
};

/** Reads "2", "1.5", "1/2", "½", "two" or "double". */
export function readNumber(text: string): number | null {
  const word = text.toLowerCase();
  if (word in NUMBER_WORDS) return NUMBER_WORDS[word];
  const fraction = word.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  return /^\d+(\.\d+)?$/.test(word) ? Number(word) : null;
}
