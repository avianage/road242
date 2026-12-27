import { addDays } from "../dates.ts";
import type {
  Exercise,
  Milestone,
  PlanSeed,
  SeedSession,
  SeedWeek,
  SessionFields,
} from "./types.ts";

const BLANK: Omit<SessionFields, "title" | "kind"> = {
  km: null,
  isLong: false,
  reps: null,
  repKm: null,
  strides: null,
  strength: null,
  isLight: false,
};

const REST = new Set(["Rest", "Rest or walk", "Rest or easy walk", "Rest or 15 min walk"]);

type Rule = [RegExp, (m: RegExpMatchArray) => Partial<SessionFields> & Pick<SessionFields, "kind">];

const KM = String.raw`(\d+(?:\.\d+)?)`;
const rule = (source: string) => new RegExp(`^${source}$`);

// Every pattern matches the whole text. Anything unrecognised is an error, not a guess.
const RULES: Rule[] = [
  [
    rule(String.raw`Strength ([AB])( \(light\))?`),
    (m) => ({ kind: "strength", strength: m[1] as "A" | "B", isLight: Boolean(m[2]) }),
  ],
  [rule(`Easy walk ${KM} km`), (m) => ({ kind: "walk", km: Number(m[1]) })],
  [
    rule(String.raw`Easy ${KM} km \+ (\d+) strides`),
    (m) => ({ kind: "easy", km: Number(m[1]), strides: Number(m[2]) }),
  ],
  [
    rule(`Easy ${KM} km, run-walk practice`),
    (m) => ({ kind: "long", km: Number(m[1]), isLong: true }),
  ],
  [rule(`Easy ${KM} km`), (m) => ({ kind: "easy", km: Number(m[1]), isLong: Number(m[1]) >= 10 })],
  [rule(`Long easy ${KM} km`), (m) => ({ kind: "long", km: Number(m[1]), isLong: true })],
  [
    rule(String.raw`Longest run, ${KM} km \(stop at 5 hours\)`),
    (m) => ({ kind: "long", km: Number(m[1]), isLong: true }),
  ],
  [
    rule(`Half marathon distance, easy, ${KM} km`),
    (m) => ({ kind: "long", km: Number(m[1]), isLong: true }),
  ],
  [
    rule(String.raw`Intervals (\d+)×(\d+) m \(${KM} km total\)`),
    (m) => ({
      kind: "intervals",
      reps: Number(m[1]),
      repKm: Number(m[2]) / 1000,
      km: Number(m[3]),
    }),
  ],
  [
    rule(String.raw`Tempo (\d+)×${KM} km \(${KM} km total\)`),
    (m) => ({ kind: "tempo", reps: Number(m[1]), repKm: Number(m[2]), km: Number(m[3]) }),
  ],
  [
    rule(String.raw`Marathon pace ${KM} km \(${KM} km total\)`),
    (m) => ({ kind: "marathon_pace", reps: 1, repKm: Number(m[1]), km: Number(m[2]) }),
  ],
  [
    rule(String.raw`Timed (\d+)K \(${KM} km with warm-up and cool-down\)`),
    (m) => ({ kind: "timed", reps: 1, repKm: Number(m[1]), km: Number(m[2]) }),
  ],
  [
    rule(String.raw`Timed (\d+)K \(warm up by walking\)`),
    (m) => ({
      kind: "timed",
      reps: 1,
      repKm: Number(m[1]),
      km: Number(m[1]),
      isLong: Number(m[1]) >= 10,
    }),
  ],
  [
    rule(String.raw`Long (\d+)K, easy run-walk \(about 4 hours\)`),
    (m) => ({ kind: "event", km: Number(m[1]), isLong: true }),
  ],
  [rule(`Marathon, ${KM} km`), (m) => ({ kind: "event", km: Number(m[1]), isLong: true })],
];

export function parseSession(title: string): SessionFields {
  if (REST.has(title)) return { ...BLANK, kind: "rest", title };
  for (const [pattern, build] of RULES) {
    const match = title.match(pattern);
    if (match) return { ...BLANK, title, ...build(match) };
  }
  throw new Error(`Plan session not understood: "${title}"`);
}

/** "Easy 5 km, then Strength B" is two sessions; every other cell is one. */
export function parseDay(originalText: string, date: string): SeedSession[] {
  return originalText.split(", then ").map((title, index) => ({
    key: `${date}#${index + 1}`,
    date,
    position: index + 1,
    originalText,
    ...parseSession(title),
  }));
}

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n${heading}\n`);
  if (start < 0) throw new Error(`Section missing from the spec: ${heading}`);
  const body = markdown.slice(start + heading.length + 2);
  const end = body.search(/\n## /);
  return end < 0 ? body : body.slice(0, end);
}

function parseWeeks(markdown: string): SeedWeek[] {
  const rows = section(markdown, "## My 35-week plan")
    .split("\n")
    .filter((line) => /^\| \d{4}-/.test(line));
  return rows.map((row, index) => {
    const cells = row
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 10) throw new Error(`Expected 10 columns: ${row}`);
    const [startDate, focus, ...rest] = cells;
    const days = rest.slice(0, 7);
    return {
      number: index + 1,
      startDate,
      focus,
      km: Number(rest[7]),
      sessions: days.flatMap((text, day) => parseDay(text, addDays(startDate, day))),
    };
  });
}

function parseMilestones(markdown: string): Milestone[] {
  return [...section(markdown, "## My goal").matchAll(/^- (\d{4}-\d{2}-\d{2}): (.+)$/gm)].map(
    (m) => ({ date: m[1], label: m[2].trim() }),
  );
}

function parseStrength(markdown: string, which: "A" | "B"): Exercise[] {
  const line = section(markdown, "## Strength sessions").match(
    new RegExp(String.raw`^- \*\*Strength ${which}:\*\* (.+)\.$`, "m"),
  );
  if (!line) throw new Error(`Strength ${which} missing from the spec`);
  return line[1].split(", ").map((text) => {
    const m = text.match(/^(.+?) (\d+ to \d+(?: seconds)?)(?: (each \w+))?$/);
    if (!m) throw new Error(`Exercise not understood: "${text}"`);
    return { name: m[1], amount: m[2], per: m[3] ?? null };
  });
}

export function parsePlan(specMarkdown: string): PlanSeed {
  const markdown = specMarkdown.replaceAll("\r\n", "\n");
  return {
    weeks: parseWeeks(markdown),
    milestones: parseMilestones(markdown),
    strength: { A: parseStrength(markdown, "A"), B: parseStrength(markdown, "B") },
  };
}
