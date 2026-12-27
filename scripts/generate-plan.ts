// Turns the plan in docs/SPEC.md into src/lib/plan/seed.json, which ships with the app.
// Run it with `npm run plan:generate` after editing the plan in the spec.
import { readFileSync, writeFileSync } from "node:fs";
import { parsePlan } from "../src/lib/plan/parse.ts";

const spec = readFileSync(new URL("../docs/SPEC.md", import.meta.url), "utf8");
const plan = parsePlan(spec);
writeFileSync(
  new URL("../src/lib/plan/seed.json", import.meta.url),
  `${JSON.stringify(plan, null, 2)}\n`,
);
const sessions = plan.weeks.flatMap((week) => week.sessions);
console.log(`Wrote ${plan.weeks.length} weeks and ${sessions.length} sessions.`);
