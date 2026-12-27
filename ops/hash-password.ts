// Asks for a password and prints the AUTH_PASSWORD_HASH line for .env.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "../src/lib/password.ts";

async function ask(): Promise<string[]> {
  if (!process.stdin.isTTY) {
    let text = "";
    for await (const chunk of process.stdin) text += chunk;
    const password = text.replace(/\r?\n$/, "");
    return [password, password];
  }
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: true });
  const answers: string[] = [];
  for (const prompt of ["Password: ", "Again: "]) {
    process.stderr.write(prompt);
    answers.push(await new Promise<string>((resolve) => lines.question("", resolve)));
    process.stderr.write("\n");
  }
  lines.close();
  return answers;
}

const [password, again] = await ask();
if (password.length < 12) {
  console.error("Use at least 12 characters.");
  process.exit(1);
}
if (password !== again) {
  console.error("The two passwords don't match.");
  process.exit(1);
}
console.log(`AUTH_PASSWORD_HASH=${await hashPassword(password)}`);
