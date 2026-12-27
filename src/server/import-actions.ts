"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayInIndia } from "../lib/today.ts";
import { requireUser } from "./auth.ts";
import { getDb } from "./db.ts";
import * as imports from "./run-imports.ts";

const refresh = () => revalidatePath("/", "layout");

export async function confirmImport(form: FormData): Promise<void> {
  const userId = await requireUser();
  const session = Number(form.get("session"));
  const id = Number(form.get("id"));
  const isDone = imports.confirmImport(getDb(), userId, id, session, todayInIndia());
  refresh();
  if (isDone) redirect(`/session/${session}`);
}

export async function removeImport(form: FormData): Promise<void> {
  const userId = await requireUser();
  imports.removeImport(getDb(), userId, Number(form.get("id")), todayInIndia());
  refresh();
  if (form.get("then") === "plan") redirect("/plan");
}

export async function removeAllImports(): Promise<void> {
  imports.removeAllImports(getDb(), await requireUser(), todayInIndia());
  refresh();
}
