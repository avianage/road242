import { readOwner } from "./lib/owner.ts";
import { getDb } from "./server/db.ts";

try {
  readOwner(process.env);
  getDb();
  console.log("Road242: database ready.");
} catch (error) {
  // Better to stop with a clear reason than to serve pages without a database.
  console.error("Road242 could not start:", error instanceof Error ? error.message : error);
  process.exit(1);
}
