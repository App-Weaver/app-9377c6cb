"use client";

import { useEffect, useState } from "react";

const CURRENT = process.env.APP_VERSION ?? "";

/** Lets open tabs know a new version was deployed. Never reloads on its own. */
export default function UpdateNotice() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !CURRENT) return;
    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version?: unknown };
        if (typeof version === "string" && version && version !== CURRENT) setAvailable(true);
      } catch {
        // Offline or mid-deploy: try again next time.
      }
    };
    const t = setInterval(check, 60_000);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!available || dismissed) return null;
  return (
    <div
      role="status"
      className="update-in fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-white p-3 text-sm font-semibold text-orange-950 shadow-lg ring-1 ring-orange-200 lg:bottom-4"
    >
      <span aria-hidden className="text-lg">✨</span>
      <span className="flex-1">A new version of Purrductive is available.</span>
      <button
        onClick={() => window.location.reload()}
        className="rounded-full bg-accent px-3 py-1 font-bold text-white transition hover:bg-accent-dark active:scale-95"
      >
        Refresh
      </button>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss update notice"
        className="rounded-full px-1.5 text-orange-900/50 transition hover:text-orange-900 active:scale-90"
      >
        ✕
      </button>
    </div>
  );
}
