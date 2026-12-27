// "Ate half" is applied here and nowhere else. The model reports what is on the plate and
// is told not to reduce it, so the note can only be counted once.

const SHARES: [string, number][] = [
  [String.raw`three[- ]quarters?|3\/4|¾|75 ?%`, 0.75],
  [String.raw`half|1\/2|½|50 ?%`, 0.5],
  [String.raw`(?:a |one )?quarter|1\/4|¼|25 ?%`, 0.25],
  [String.raw`(?:a |one )?third|1\/3|33 ?%`, 1 / 3],
];
const LEAD = String.raw`\b(?:ate|eat|had|finished|eaten)\s+(?:only\s+|about\s+|just\s+|around\s+)?`;
const LEFT = String.raw`\bleft\s+(?:about\s+|around\s+)?(?:the\s+other\s+|the\s+)?`;
const END = String.raw`(?:\s+of\s+(?:it|this|that|everything|the\s+(?:meal|plate|food|thali)))?\s*(?=$|[.,;!)\n]|\band\b)`;

const find = (note: string, lead: string) => {
  for (const [words, share] of SHARES) {
    const match = note.match(new RegExp(`${lead}(?:${words})${END}`, "i"));
    if (match) return { share, text: match[0] };
  }
  return null;
};

function wholeMeal(note: string): { share: number; text: string } | null {
  const eaten = find(note, LEAD);
  if (eaten) return eaten;
  const left = find(note, LEFT);
  return left && { ...left, share: 1 - left.share };
}

/** The share of the whole meal I ate, if the note says so: "ate half" is 0.5. */
export function wholeMealShare(note: string): number | null {
  return wholeMeal(note)?.share ?? null;
}

export function withoutShare(note: string): string {
  const found = wholeMeal(note);
  return found ? note.replace(found.text, " ") : note;
}

/**
 * The share to use for one item. A clear "ate half" in the note always wins. Otherwise the
 * model's reading counts, such as 0.5 for the rice in "left half the rice". With no note,
 * nothing was left.
 */
export function shareEaten(note: string, modelShare: number): number {
  if (!note.trim()) return 1;
  return wholeMealShare(note) ?? Math.min(1, Math.max(0, modelShare));
}
