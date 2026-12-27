import seed from "./seed.json" with { type: "json" };
import type { PlanSeed } from "./types.ts";

export const planSeed = seed as PlanSeed;
export const PLAN_START = planSeed.weeks[0].startDate;
export const MARATHON = planSeed.milestones[planSeed.milestones.length - 1];
