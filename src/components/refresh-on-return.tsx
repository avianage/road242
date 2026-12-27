"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** An installed app can stay open overnight. Coming back to it asks the server for today. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);
  return null;
}
