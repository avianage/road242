import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell } from "../../components/shell.tsx";
import { restDayMaintenance } from "../../lib/targets/calculate.ts";
import { todayInIndia } from "../../lib/today.ts";
import { logOut } from "../../server/actions.ts";
import { requireUser } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { getBody, getSettings } from "../../server/queries.ts";
import { TapButton } from "../../components/day-controls.tsx";
import { removeAllImports } from "../../server/import-actions.ts";
import { getConfirmed, getWaiting } from "../../server/run-imports.ts";
import { getRaceDate } from "../../server/training.ts";
import { RaceForm } from "./race-form.tsx";
import { SettingsForm } from "./settings-form.tsx";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const userId = await requireUser();
  const db = getDb();
  const body = getBody(db, userId);
  if (!body) redirect("/welcome");
  const settings = getSettings(db, userId);
  const maintenance = Math.round(restDayMaintenance(body, settings.activityFactor, todayInIndia()));
  const imported = getConfirmed(db, userId).length + getWaiting(db, userId).length;
  return (
    <Shell current="/settings">
      <h1>Settings</h1>
      <p>
        <Link className="text-link" href="/day">
          Meal times, usual meals and food lists
        </Link>
      </p>
      <RaceForm date={getRaceDate(db, userId)} />
      <SettingsForm key={body.weightKg} body={body} settings={settings} maintenance={maintenance} />
      {imported > 0 && (
        <details className="removed">
          <summary>
            {imported} {imported === 1 ? "run" : "runs"} imported from files
          </summary>
          <p>
            This deletes every distance and time that came from a file. What you typed stays. A run
            with nothing else logged goes back to not done.
          </p>
          <div className="gap">
            <TapButton action={removeAllImports} values={{}} className="danger">
              Delete all imported data
            </TapButton>
          </div>
        </details>
      )}
      <form action={logOut} className="logout">
        <button className="quiet" type="submit">
          Log out
        </button>
      </form>
    </Shell>
  );
}
