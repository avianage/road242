import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { authSessions } from "../db/schema.ts";
import { accountId, getDb } from "./db.ts";
import { credentials } from "./env.ts";

const COOKIE = "road242_session";
const SESSION_DAYS = 60;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const credentialTag = () => sha256(credentials().passwordHash).slice(0, 16);

export async function startSession(): Promise<void> {
  const db = getDb();
  const userId = accountId();
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const maxAge = SESSION_DAYS * 86_400;
  db.delete(authSessions)
    .where(and(eq(authSessions.userId, userId), lte(authSessions.expiresAt, now)))
    .run();
  db.insert(authSessions)
    .values({
      tokenHash: sha256(token),
      userId,
      credentialTag: credentialTag(),
      createdAt: now,
      expiresAt: now + maxAge * 1000,
    })
    .run();
  const isHttps = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim() === "https";
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function endSession(userId: number): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    getDb()
      .delete(authSessions)
      .where(and(eq(authSessions.tokenHash, sha256(token)), eq(authSessions.userId, userId)))
      .run();
  }
  jar.delete(COOKIE);
}

/** The logged-in user's id, or null. Checked once per request. */
export const currentUserId = cache(async (): Promise<number | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = getDb()
    .select({ userId: authSessions.userId })
    .from(authSessions)
    .where(
      and(
        eq(authSessions.userId, accountId()),
        eq(authSessions.tokenHash, sha256(token)),
        eq(authSessions.credentialTag, credentialTag()),
        gt(authSessions.expiresAt, Date.now()),
      ),
    )
    .get();
  return row?.userId ?? null;
});

/** Every private page, action and route calls this itself. */
export async function requireUser(): Promise<number> {
  const userId = await currentUserId();
  if (userId === null) redirect("/login");
  return userId;
}
