// Reads a backup archive from stdin and puts it in place. The app must be stopped.
// What was there before is moved to before-restore-*, never deleted.
// Run it through scripts/restore.sh.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const dataDir = path.resolve(process.env.DATA_DIR ?? "data");
mkdirSync(dataDir, { recursive: true });
const incoming = mkdtempSync(path.join(dataDir, ".restore-"));

try {
  execFileSync("tar", ["-xzf", "-", "-C", incoming], { stdio: ["inherit", "inherit", "inherit"] });
  for (const name of ["road242.db", "photos"]) {
    if (!existsSync(path.join(incoming, name))) throw new Error(`No ${name} in this backup.`);
  }
  const db = new Database(path.join(incoming, "road242.db"));
  const result = db.pragma("integrity_check", { simple: true });
  db.close();
  if (result !== "ok") throw new Error(`The backup is damaged: ${result}`);

  const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "").replace("T", "-");
  const previous = path.join(dataDir, `before-restore-${stamp}Z`);
  mkdirSync(previous);
  for (const name of ["road242.db", "road242.db-wal", "road242.db-shm", "photos"]) {
    const current = path.join(dataDir, name);
    if (existsSync(current)) renameSync(current, path.join(previous, name));
  }
  for (const name of ["road242.db", "photos"]) {
    renameSync(path.join(incoming, name), path.join(dataDir, name));
  }
  console.log(`Restored. The previous data is in ${previous}`);
} finally {
  rmSync(incoming, { recursive: true, force: true });
}
