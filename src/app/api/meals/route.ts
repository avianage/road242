import { mealDayInIndia } from "../../../lib/today.ts";
import { currentUserId } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { createDraft } from "../../../server/meals.ts";
import {
  cleanPhoto,
  MAX_UPLOAD_BYTES,
  PhotoError,
  removePhoto,
  storePhoto,
} from "../../../server/photos.ts";
import { isSameOrigin } from "../../../server/same-origin.ts";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Stores a photo as a draft meal. Nothing is sent to the AI yet. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Not allowed.", 403);
  const userId = await currentUserId();
  if (userId === null) return fail("You've been logged out. Log in and try again.", 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) {
    return fail("This photo is too large. Try one under 25 MB.", 413);
  }
  const photo = await request
    .formData()
    .then((form) => form.get("photo"))
    .catch(() => null);
  if (!(photo instanceof File) || photo.size === 0)
    return fail("No photo arrived. Try again.", 400);

  try {
    const name = await storePhoto(await cleanPhoto(Buffer.from(await photo.arrayBuffer())));
    try {
      const id = createDraft(getDb(), userId, { date: mealDayInIndia(), note: "", photo: name });
      return Response.json({ id }, { status: 201 });
    } catch (error) {
      await removePhoto(name);
      throw error;
    }
  } catch (error) {
    if (error instanceof PhotoError) return fail(error.message, 422);
    console.error("Saving a photo failed:", error);
    return fail("Your server couldn't save the photo. Try again.", 500);
  }
}
