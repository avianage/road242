import { and, eq, lte } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { loginAttempts } from "../db/schema.ts";
import { loginWait, WINDOW_MS } from "../lib/login-limit.ts";

/**
 * Counts the attempt before the password is checked, in one transaction, so that parallel
 * requests can't slip past the limit. Returns how long to wait, or 0 to continue.
 */
export function claimLoginAttempt(db: Db, userId: number, address: string, now = Date.now()) {
  return db.transaction((tx) => {
    tx.delete(loginAttempts)
      .where(and(eq(loginAttempts.userId, userId), lte(loginAttempts.attemptedAt, now - WINDOW_MS)))
      .run();
    const attempts = tx.select().from(loginAttempts).where(eq(loginAttempts.userId, userId)).all();
    const wait = loginWait(attempts, address, now);
    if (wait === 0) {
      tx.insert(loginAttempts).values({ userId, address, attemptedAt: now }).run();
    }
    return wait;
  });
}

export function clearLoginAttempts(db: Db, userId: number, address: string): void {
  db.delete(loginAttempts)
    .where(and(eq(loginAttempts.userId, userId), eq(loginAttempts.address, address)))
    .run();
}
