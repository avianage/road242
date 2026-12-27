import { after } from "next/server";
import { z } from "zod";
import { mealProvider } from "../../../../../server/ai/index.ts";
import { currentUserId } from "../../../../../server/auth.ts";
import { checkMeal } from "../../../../../server/check-meal.ts";
import { getDb } from "../../../../../server/db.ts";
import { loadPhoto } from "../../../../../server/photos.ts";
import { isSameOrigin } from "../../../../../server/same-origin.ts";

const body = z.object({ note: z.string().trim().max(500) });

/** Starts a check and answers at once. The page then watches the draft for the result. */
export async function POST(request: Request, context: RouteContext<"/api/meals/[id]/check">) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const userId = await currentUserId();
  if (userId === null) return new Response(null, { status: 401 });
  const id = Number((await context.params).id);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!Number.isInteger(id) || !parsed.success) return new Response(null, { status: 400 });

  const work = checkMeal(getDb(), userId, id, parsed.data.note, mealProvider(), loadPhoto);
  after(() => work);
  return new Response(null, { status: 202 });
}
