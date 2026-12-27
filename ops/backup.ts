// Writes one .tar.gz with a consistent copy of the database and all photos, then prints
// its path. Uses SQLite's online backup, so the app can keep running.
// Run it through scripts/backup.sh.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

const dataDir = path.resolve(process.env.DATA_DIR ?? "data");
const work = mkdtempSync(path.join(tmpdir(), "road242-backup-"));
const contents = path.join(work, "contents");
mkdirSync(contents);

try {
  // Database first: every photo it mentions is then already on disk when photos are copied.
  const copy = path.join(contents, "road242.db");
  const live = new Database(path.join(dataDir, "road242.db"), { fileMustExist: true });
  await live.backup(copy);
  live.close();

  const check = new Database(copy);
  check.pragma("journal_mode = DELETE");
  const result = check.pragma("integrity_check", { simple: true });
  check.close();
  if (result !== "ok") throw new Error(`The copy failed its integrity check: ${result}`);

  const photos = path.join(dataDir, "photos");
  if (existsSync(photos)) cpSync(photos, path.join(contents, "photos"), { recursive: true });
  else mkdirSync(path.join(contents, "photos"));

  const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "").replace("T", "-");
  const name = `road242-${stamp}Z.tar.gz`;
  execFileSync("tar", ["-czf", name, "-C", "contents", "road242.db", "photos"], { cwd: work });
  const archive = path.join(tmpdir(), name);
  renameSync(path.join(work, name), archive);
  console.log(archive);
} finally {
  rmSync(work, { recursive: true, force: true });
}
