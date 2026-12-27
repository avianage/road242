import { gunzipSync } from "node:zlib";
import { readRunFile } from "../../../lib/training/run-file.ts";
import { currentUserId } from "../../../server/auth.ts";
import { getDb } from "../../../server/db.ts";
import { addImport } from "../../../server/run-imports.ts";
import { isSameOrigin } from "../../../server/same-origin.ts";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_UNPACKED = 60 * 1024 * 1024;
const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Reads one run from a file in memory. Nothing counts until I confirm the match. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Not allowed.", 403);
  const userId = await currentUserId();
  if (userId === null) return fail("You've been logged out. Log in and try again.", 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return fail("This file is too large for one run.", 413);
  }
  const file = await request
    .formData()
    .then((form) => form.get("file"))
    .catch(() => null);
  if (!(file instanceof File) || file.size === 0) return fail("No file arrived. Try again.", 400);

  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return fail("This is a ZIP. Export one activity from its own page instead.", 422);
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      bytes = gunzipSync(bytes, { maxOutputLength: MAX_UNPACKED });
    } catch {
      return fail("This file couldn't be unpacked. Export it again.", 422);
    }
  }
  const read = readRunFile(bytes, Date.now());
  if (!read.ok) return fail(read.error, 422);
  const { id } = addImport(getDb(), userId, read.run);
  return Response.json({ id }, { status: 201 });
}
