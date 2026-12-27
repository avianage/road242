import { currentUserId } from "../../../../../server/auth.ts";
import { getDb } from "../../../../../server/db.ts";
import { getMeal } from "../../../../../server/meals.ts";
import { loadPhoto } from "../../../../../server/photos.ts";

/** The only way to see a photo: logged in, and only my own. */
export async function GET(_request: Request, context: RouteContext<"/api/meals/[id]/photo">) {
  const userId = await currentUserId();
  if (userId === null) return new Response(null, { status: 401 });
  const id = Number((await context.params).id);
  const name = Number.isInteger(id) ? getMeal(getDb(), userId, id)?.photo : null;
  if (!name) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await loadPhoto(name)), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
