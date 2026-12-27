import type { ReactNode } from "react";
import { isPracticeMode } from "../server/ai/index.ts";
import { Nav, type NavPage } from "./nav.tsx";

export function Shell({ current, children }: { current?: NavPage; children: ReactNode }) {
  return (
    <>
      {isPracticeMode() && (
        <p className="practice" role="note">
          Practice mode: meal checks return made-up food. Set GEMINI_API_KEY for real ones.
        </p>
      )}
      <main className="page">{children}</main>
      <Nav current={current} />
    </>
  );
}
