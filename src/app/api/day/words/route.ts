import { wording } from "../../../../server/ai/wording.ts";
import { currentUserId } from "../../../../server/auth.ts";
import { askForWording, getDayView } from "../../../../server/day.ts";
import { getDb } from "../../../../server/db.ts";
import { getBody } from "../../../../server/queries.ts";
import { isSameOrigin } from "../../../../server/same-origin.ts";

/** The page already shows the plain reason. This only swaps in friendlier words, if any. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const userId = await currentUserId();
  if (userId === null) return new Response(null, { status: 401 });
  const db = getDb();
  const body = getBody(db, userId);
  const text = body
    ? await askForWording(db, userId, getDayView(db, userId, body), wording())
    : null;
  return Response.json({ isNew: text !== null });
}
