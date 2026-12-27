import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUserId } from "../../server/auth.ts";
import { LoginForm } from "./login-form.tsx";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage() {
  if ((await currentUserId()) !== null) redirect("/");
  return (
    <main className="page narrow">
      <h1 className="wordmark large">Road242</h1>
      <LoginForm />
    </main>
  );
}
