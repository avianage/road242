// Dates are ISO text and moments are epoch milliseconds, so the schema moves to Postgres
// without special types. Every table has user_id, and every query filters by it.
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { FailureKind } from "../lib/meals/failure.ts";
import { LISTS, SLOTS, type SlotId } from "../lib/day/types.ts";
import { SESSION_KINDS } from "../lib/plan/types.ts";
import { LOG_SOURCES, type OriginalSession } from "../lib/training/types.ts";

/** The user's own row: here `user_id` is the primary key. */
export const users = sqliteTable("users", {
  userId: integer("user_id").primaryKey(),
  username: text("username").notNull(),
  createdAt: integer("created_at").notNull(),
});

const owner = () =>
  integer("user_id")
    .notNull()
    .references(() => users.userId, { onDelete: "cascade" });

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: owner(),
    /** Changes with the password hash, so a new password signs out old devices. */
    credentialTag: text("credential_tag").notNull(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("auth_sessions_user").on(t.userId)],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    address: text("address").notNull(),
    attemptedAt: integer("attempted_at").notNull(),
  },
  (t) => [index("login_attempts_user_time").on(t.userId, t.attemptedAt)],
);

export const profiles = sqliteTable("profiles", {
  userId: owner().primaryKey(),
  sex: text("sex", { enum: ["male", "female"] }).notNull(),
  birthDate: text("birth_date").notNull(),
  heightCm: real("height_cm").notNull(),
  weightKg: real("weight_kg").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const targetSettings = sqliteTable("target_settings", {
  userId: owner().primaryKey(),
  proteinMinG: integer("protein_min_g").notNull(),
  proteinMaxG: integer("protein_max_g").notNull(),
  activityFactor: real("activity_factor").notNull(),
  restDayKcal: integer("rest_day_kcal"),
  fatPercent: integer("fat_percent").notNull(),
  fatPercentLong: integer("fat_percent_long").notNull(),
  carbsG: integer("carbs_g"),
  carbsLongG: integer("carbs_long_g"),
  fuelAfterMin: integer("fuel_after_min").notNull(),
  fuelMinGPerHour: integer("fuel_min_g_per_hour").notNull(),
  fuelMaxGPerHour: integer("fuel_max_g_per_hour").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const planWeeks = sqliteTable(
  "plan_weeks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    number: integer("number").notNull(),
    startDate: text("start_date").notNull(),
    focus: text("focus").notNull(),
    km: real("km").notNull(),
    /** Added by repeating an earlier week. */
    isRepeat: integer("is_repeat", { mode: "boolean" }).notNull().default(false),
    /** I missed this week and chose to carry on with the plan. */
    isMissAccepted: integer("is_miss_accepted", { mode: "boolean" }).notNull().default(false),
    /** Taken out of the plan by a repeat. Kept, so that I can undo it. */
    removedAt: integer("removed_at"),
  },
  (t) => [index("plan_weeks_user_start").on(t.userId, t.startDate)],
);

export const planSessions = sqliteTable(
  "plan_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    /** Where the session sat in the original plan. Never changes, even if it is moved. */
    seedKey: text("seed_key").notNull(),
    date: text("date").notNull(),
    position: integer("position").notNull(),
    originalText: text("original_text").notNull(),
    title: text("title").notNull(),
    kind: text("kind", { enum: SESSION_KINDS }).notNull(),
    km: real("km"),
    isLong: integer("is_long", { mode: "boolean" }).notNull(),
    reps: integer("reps"),
    repKm: real("rep_km"),
    strides: integer("strides"),
    strength: text("strength", { enum: ["A", "B"] }),
    isLight: integer("is_light", { mode: "boolean" }).notNull(),
    completedAt: integer("completed_at"),
    skippedAt: integer("skipped_at"),
    /** Where the plan has it now: the original date plus any weeks moved back. */
    planDate: text("plan_date").notNull().default(""),
    /** The session as it first was. Never changes. */
    original: text("original", { mode: "json" })
      .$type<OriginalSession>()
      .notNull()
      .default({} as OriginalSession),
    /** The painful day after which I chose to keep this session. */
    painKeptOn: text("pain_kept_on"),
    isRepeat: integer("is_repeat", { mode: "boolean" }).notNull().default(false),
    removedAt: integer("removed_at"),
  },
  (t) => [
    uniqueIndex("plan_sessions_user_seed").on(t.userId, t.seedKey),
    index("plan_sessions_user_date").on(t.userId, t.date),
  ],
);

const planSession = () =>
  integer("session_id")
    .notNull()
    .references(() => planSessions.id, { onDelete: "cascade" });

/** Each time I repeated a week, with what it changed, so that it can be undone. */
export const planShifts = sqliteTable(
  "plan_shifts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    option: text("option", { enum: ["move", "hold"] }).notNull(),
    startDate: text("start_date").notNull(),
    movedSessions: text("moved_sessions", { mode: "json" }).$type<number[]>().notNull(),
    movedWeeks: text("moved_weeks", { mode: "json" }).$type<number[]>().notNull(),
    removedSessions: text("removed_sessions", { mode: "json" }).$type<number[]>().notNull(),
    removedWeeks: text("removed_weeks", { mode: "json" }).$type<number[]>().notNull(),
    addedSessions: text("added_sessions", { mode: "json" }).$type<number[]>().notNull(),
    addedWeek: integer("added_week").notNull(),
    createdAt: integer("created_at").notNull(),
    undoneAt: integer("undone_at"),
  },
  (t) => [index("plan_shifts_user").on(t.userId)],
);

/** A booked race. Its date is fixed. */
export const races = sqliteTable("races", {
  userId: owner().primaryKey(),
  date: text("date").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const runLogs = sqliteTable(
  "run_logs",
  {
    sessionId: planSession().primaryKey(),
    userId: owner(),
    km: real("km"),
    seconds: integer("seconds"),
    effort: integer("effort"),
    kmSource: text("km_source", { enum: LOG_SOURCES }).notNull().default("me"),
    secondsSource: text("seconds_source", { enum: LOG_SOURCES }).notNull().default("me"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("run_logs_user").on(t.userId)],
);

/** Runs read from a file. The file and its route are never stored. */
export const runImports = sqliteTable(
  "run_imports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at").notNull(),
    km: real("km").notNull(),
    seconds: integer("seconds").notNull(),
    format: text("format", { enum: ["FIT", "TCX", "GPX"] }).notNull(),
    /** Null until I confirm the match. */
    sessionId: integer("session_id").references(() => planSessions.id, { onDelete: "set null" }),
    confirmedAt: integer("confirmed_at"),
    /** The import marked the session done, so removing it may undo that. */
    didFinish: integer("did_finish", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("run_imports_user_start").on(t.userId, t.startedAt)],
);

/** One row per ticked set. */
export const strengthSets = sqliteTable(
  "strength_sets",
  {
    userId: owner(),
    sessionId: planSession(),
    exercise: text("exercise").notNull(),
    set: integer("set").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sessionId, t.exercise, t.set] })],
);

/** How my leg felt, after a run or on a day without one. */
export const legEntries = sqliteTable(
  "leg_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    date: text("date").notNull(),
    /** Null for an entry that isn't about a run. */
    sessionId: integer("session_id").references(() => planSessions.id, { onDelete: "set null" }),
    pain: integer("pain").notNull(),
    isSharp: integer("is_sharp", { mode: "boolean" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("leg_entries_user_date").on(t.userId, t.date)],
);

export const weightEntries = sqliteTable(
  "weight_entries",
  {
    userId: owner(),
    date: text("date").notNull(),
    kg: real("kg").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

/** My usual foods, with estimated nutrition for one portion. */
export const foods = sqliteTable(
  "foods",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    /** Set for foods that came with the app, so that seeding never adds one twice. */
    seedKey: text("seed_key"),
    name: text("name").notNull(),
    aliases: text("aliases", { mode: "json" }).$type<string[]>().notNull(),
    unit: text("unit").notNull(),
    gramsPerUnit: real("grams_per_unit").notNull(),
    isDry: integer("is_dry", { mode: "boolean" }).notNull(),
    kcal: real("kcal").notNull(),
    proteinG: real("protein_g").notNull(),
    carbsG: real("carbs_g").notNull(),
    fatG: real("fat_g").notNull(),
    /** Null while the numbers are still the ones the app came with. */
    editedAt: integer("edited_at"),
  },
  (t) => [uniqueIndex("foods_user_seed").on(t.userId, t.seedKey)],
);

export const meals = sqliteTable(
  "meals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    date: text("date").notNull(),
    /** Only saved meals count towards my totals. */
    status: text("status", { enum: ["draft", "saved"] }).notNull(),
    /** How far a draft has got. "checking" also needs `checkingSince`. */
    step: text("step", { enum: ["new", "checking", "ready", "failed"] }).notNull(),
    failure: text("failure").$type<FailureKind>(),
    checkingSince: integer("checking_since"),
    /** My note about the photo, or the whole meal when I typed it. */
    note: text("note").notNull(),
    photo: text("photo"),
    /** Items came from the practice provider, not from a real photo check. */
    isSample: integer("is_sample", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at").notNull(),
    savedAt: integer("saved_at"),
    /** Which of my usual meals this was. Null means it is worked out from the time. */
    slot: text("slot", { enum: SLOTS }),
  },
  (t) => [index("meals_user_date").on(t.userId, t.date)],
);

/** Items keep their own copy of the nutrition, so later food edits can't change a meal. */
export const mealItems = sqliteTable(
  "meal_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    mealId: integer("meal_id")
      .notNull()
      .references(() => meals.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    quantity: real("quantity").notNull(),
    unit: text("unit").notNull(),
    gramsPerUnit: real("grams_per_unit"),
    kcal: real("kcal"),
    proteinG: real("protein_g"),
    carbsG: real("carbs_g"),
    fatG: real("fat_g"),
    servedQuantity: real("served_quantity"),
    confidence: text("confidence", { enum: ["low", "medium", "high"] }).notNull(),
    question: text("question"),
    source: text("source", { enum: ["table", "model", "me"] }).notNull(),
  },
  (t) => [index("meal_items_user_meal").on(t.userId, t.mealId)],
);

/** My usual times, in minutes after midnight. */
export const mealTimes = sqliteTable("meal_times", {
  userId: owner().primaryKey(),
  breakfast: integer("breakfast").notNull(),
  lunch: integer("lunch").notNull(),
  run: integer("run").notNull(),
  longRun: integer("long_run").notNull(),
  dinner: integer("dinner").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** What I changed about one day. A day without a row is a normal day. */
export const days = sqliteTable(
  "days",
  {
    userId: owner(),
    date: text("date").notNull(),
    place: text("place", { enum: ["pg", "office"] }).notNull(),
    skipped: text("skipped", { mode: "json" }).$type<SlotId[]>().notNull(),
    /** Null means the usual time. */
    runStart: integer("run_start"),
    isRunCancelled: integer("is_run_cancelled", { mode: "boolean" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

/** The three lists of food I can get: at the PG, at the office, and my own. */
export const foodSources = sqliteTable(
  "food_sources",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    foodId: integer("food_id")
      .notNull()
      .references(() => foods.id, { onDelete: "cascade" }),
    list: text("list", { enum: LISTS }).notNull(),
    slots: text("slots", { mode: "json" }).$type<SlotId[]>().notNull(),
    /** ISO weekdays. Null means every day. */
    days: text("days", { mode: "json" }).$type<number[]>(),
    most: real("most").notNull(),
  },
  (t) => [uniqueIndex("food_sources_user_list_food").on(t.userId, t.list, t.foodId)],
);

export const usualMeals = sqliteTable(
  "usual_meals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: owner(),
    seedKey: text("seed_key").notNull(),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    slot: text("slot", { enum: SLOTS }).notNull(),
    place: text("place", { enum: ["pg", "office"] }).notNull(),
    days: text("days", { mode: "json" }).$type<number[]>(),
    items: text("items", { mode: "json" })
      .$type<{ foodId: number; quantity: number }[]>()
      .notNull(),
  },
  (t) => [uniqueIndex("usual_meals_user_seed").on(t.userId, t.seedKey)],
);

/** Friendly wording from the AI, one row per distinct suggestion. Null text: use the template. */
export const suggestionTexts = sqliteTable(
  "suggestion_texts",
  {
    userId: owner(),
    key: text("key").notNull(),
    date: text("date").notNull(),
    text: text("text"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);
