import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDatabase, type Db } from "../db/open.ts";
import { ensureUser, seedDay, seedFoods, seedPlan } from "../db/seed.ts";
import { credentials, dataDir } from "./env.ts";
import { stopUnfinishedChecks } from "./meals.ts";

// Next bundles the startup hook and the pages separately, so the connection is kept on
// globalThis to make sure the process only ever opens one.
const store = globalThis as typeof globalThis & { __road242?: { db: Db; userId: number } };

function start() {
  const { username } = credentials();
  mkdirSync(path.join(dataDir(), "photos"), { recursive: true });
  const db = openDatabase(path.join(dataDir(), "road242.db"));
  migrate(db, { migrationsFolder: path.resolve(/* turbopackIgnore: true */ "drizzle") });
  const userId = ensureUser(db, username);
  seedPlan(db, userId);
  seedFoods(db, userId);
  seedDay(db, userId);
  stopUnfinishedChecks(db, userId);
  return { db, userId };
}

const instance = () => (store.__road242 ??= start());

export const getDb = (): Db => instance().db;

/** The single account. Only for login: everything else takes the id from the session. */
export const accountId = (): number => instance().userId;
