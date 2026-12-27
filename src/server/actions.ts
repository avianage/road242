"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { formValues, parseSettings, parseWelcome, type FormState } from "../lib/forms.ts";
import { verifyPassword } from "../lib/password.ts";
import { todayInIndia } from "../lib/today.ts";
import { endSession, requireUser, startSession } from "./auth.ts";
import { accountId, getDb } from "./db.ts";
import { credentials } from "./env.ts";
import { claimLoginAttempt, clearLoginAttempts } from "./login-attempts.ts";
import { readOwner } from "../lib/owner.ts";
import { getBody, saveBody, saveSettings } from "./queries.ts";
import { saveWeight } from "./training.ts";

const digest = (value: string) => createHash("sha256").update(value).digest();
const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const fail = (message: string): FormState => ({
    errors: { form: message },
    values: { username },
    saved: false,
  });
  if (!username || !password || password.length > 1000) {
    return fail("Enter your username and password.");
  }

  // The last address is the one the reverse proxy itself saw; earlier ones can be made up.
  const forwarded = (await headers()).get("x-forwarded-for") ?? "";
  const address = forwarded.split(",").at(-1)?.trim() || "unknown";
  const wait = claimLoginAttempt(getDb(), accountId(), address);
  if (wait > 0) {
    return fail(`Too many attempts. Try again in ${Math.ceil(wait / 60_000)} min.`);
  }

  const expected = credentials();
  const passwordOk = await verifyPassword(password, expected.passwordHash);
  if (!passwordOk || !sameText(username, expected.username)) {
    return fail("That username and password don't match.");
  }
  clearLoginAttempts(getDb(), accountId(), address);
  await startSession();
  redirect("/");
}

export async function logOut(): Promise<void> {
  await endSession(await requireUser());
  redirect("/login");
}

export async function saveWelcome(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseWelcome(values);
  if (!parsed.ok) return { errors: parsed.errors, values, saved: false };
  const known = getBody(getDb(), userId) ?? readOwner(process.env);
  saveBody(getDb(), userId, {
    sex: known.sex,
    birthDate: known.birthDate,
    ...parsed.data,
  });
  redirect("/");
}

export async function saveAllSettings(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseSettings(values, todayInIndia());
  if (!parsed.ok) return { errors: parsed.errors, values, saved: false };
  const db = getDb();
  const before = getBody(db, userId);
  db.transaction(() => {
    // A changed weight is a new entry in the trend, not a correction of an old one.
    if (before && before.weightKg !== parsed.data.body.weightKg) {
      saveWeight(db, userId, todayInIndia(), parsed.data.body.weightKg);
    }
    saveBody(db, userId, parsed.data.body);
    saveSettings(db, userId, parsed.data.settings);
  });
  revalidatePath("/", "layout");
  return { errors: {}, values, saved: true };
}
