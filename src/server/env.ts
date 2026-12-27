import path from "node:path";
import { isPasswordHash } from "../lib/password.ts";

export const dataDir = () =>
  path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? "data");

export function credentials(): { username: string; passwordHash: string } {
  const username = process.env.AUTH_USERNAME?.trim();
  const passwordHash = process.env.AUTH_PASSWORD_HASH?.trim();
  if (!username) throw new Error("AUTH_USERNAME is not set. See .env.example.");
  if (!passwordHash || !isPasswordHash(passwordHash)) {
    throw new Error(
      "AUTH_PASSWORD_HASH is missing or not a valid hash. Create one with ops/hash-password.ts; see README.md.",
    );
  }
  return { username, passwordHash };
}
