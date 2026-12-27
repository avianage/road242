"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DateKey } from "../lib/dates.ts";
import { formValues, type FormState } from "../lib/forms.ts";
import { parseLeg, parseRaceDate, parseRun, parseWeight } from "../lib/training/forms.ts";
import { LONG_23K } from "../lib/training/repeat.ts";
import { todayInIndia } from "../lib/today.ts";
import { requireUser } from "./auth.ts";
import { getDb } from "./db.ts";
import * as training from "./training.ts";

const refresh = () => revalidatePath("/", "layout");
const idIn = (form: FormData, name = "id") => Number(form.get(name));
const failed = (values: Record<string, string>, errors: Record<string, string>): FormState => ({
  errors,
  values,
  saved: false,
});
const done = (values: Record<string, string>): FormState => {
  refresh();
  return { errors: {}, values, saved: true };
};

export async function toggleSession(form: FormData): Promise<void> {
  const userId = await requireUser();
  const isDone = form.get("done") === "true";
  training.finishSession(getDb(), userId, idIn(form), isDone, todayInIndia());
  refresh();
}

export async function logRun(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseRun(values);
  if (!parsed.ok) return failed(values, parsed.errors);
  const problem = training.saveRun(getDb(), userId, idIn(form), parsed.data, todayInIndia());
  if (problem) return failed(values, { form: problem });
  refresh();
  redirect("/");
}

export async function tickSet(form: FormData): Promise<void> {
  const userId = await requireUser();
  const exercise = String(form.get("exercise"));
  const isTicked = form.get("ticked") === "true";
  const set = idIn(form, "set");
  training.tickSet(getDb(), userId, idIn(form), exercise, set, isTicked, todayInIndia());
  refresh();
}

/** Only today, so that a page left open overnight can't write to the new day. */
const isToday = (date: unknown): date is DateKey => date === todayInIndia();
const STALE = { form: "It's a new day. Check the page and save again." };

export async function logLeg(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseLeg(values);
  if (!parsed.ok) return failed(values, parsed.errors);
  if (!isToday(values.date)) {
    refresh();
    return failed(values, STALE);
  }
  training.saveLeg(getDb(), userId, { date: values.date, sessionId: null }, parsed.data);
  return done(values);
}

export async function logWeight(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseWeight(values);
  if (!parsed.ok) return failed(values, parsed.errors);
  if (!isToday(values.date)) {
    refresh();
    return failed(values, STALE);
  }
  training.saveWeight(getDb(), userId, values.date, parsed.data.kg);
  return done(values);
}

export async function removeEntry(form: FormData): Promise<void> {
  const userId = await requireUser();
  const date = String(form.get("date"));
  if (form.get("what") === "leg") training.removeLeg(getDb(), userId, date);
  if (form.get("what") === "weight") training.removeWeight(getDb(), userId, date);
  refresh();
}

export async function skipSession(form: FormData): Promise<void> {
  const userId = await requireUser();
  training.skipSession(getDb(), userId, idIn(form), form.get("skipped") === "true");
  refresh();
}

export async function putBack(form: FormData): Promise<void> {
  const userId = await requireUser();
  training.putBack(getDb(), userId, idIn(form));
  refresh();
}

export async function moveSession(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const problem = training.moveSession(getDb(), userId, idIn(form), values.to ?? "");
  return problem ? failed(values, { to: problem }) : done(values);
}

export async function editSession(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const km = (values.km ?? "").trim().replace(",", ".");
  const problem = training.changeSession(getDb(), userId, idIn(form), {
    km: km ? Number(km) : null,
    isEasy: values.isEasy === "on",
    isLight: values.isLight === "on",
  });
  return problem ? failed(values, { km: problem }) : done(values);
}

export async function answerPain(form: FormData): Promise<void> {
  const userId = await requireUser();
  const skip = form.get("skip") === "true";
  training.answerPain(getDb(), userId, idIn(form), skip, todayInIndia());
  refresh();
}

export async function acceptRepeat(form: FormData): Promise<void> {
  const userId = await requireUser();
  const option = form.get("option") === "hold" ? "hold" : "move";
  training.acceptRepeat(getDb(), userId, idIn(form, "missed"), option, todayInIndia());
  refresh();
}

export async function undoRepeat(form: FormData): Promise<void> {
  training.undoRepeat(getDb(), await requireUser(), idIn(form));
  refresh();
}

export async function acceptMiss(form: FormData): Promise<void> {
  const userId = await requireUser();
  training.acceptMiss(getDb(), userId, idIn(form), form.get("accepted") === "true");
  refresh();
}

export async function saveRace(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUser();
  const values = formValues(form);
  const parsed = parseRaceDate(values.raceDate ?? "", todayInIndia(), LONG_23K);
  if (!parsed.ok) return failed(values, parsed.errors);
  training.saveRaceDate(getDb(), userId, parsed.data.date);
  return done(values);
}
