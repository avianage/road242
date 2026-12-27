import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readOwner } from "../../lib/owner.ts";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { getBody } from "../../server/queries.ts";
import { WelcomeForm } from "./welcome-form.tsx";

export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage() {
  const userId = await requireUser();
  if (getBody(getDb(), userId)) redirect("/");
  return (
    <main className="page narrow">
      <h1>Set your targets</h1>
      <p className="lead">
        Your height and weight set your daily calories. They stay on your server.
      </p>
      <WelcomeForm weightKg={readOwner(process.env).weightKg} />
    </main>
  );
}
