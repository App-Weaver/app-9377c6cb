"use client";

import { useEffect, useState } from "react";
import type { AppState } from "@/lib/game";
import { loadGuestState } from "@/lib/guest";
import { setGuestMode } from "./api";
import PurrApp from "./PurrApp";

/** Runs the app without an account; progress lives in this browser's storage. */
export default function GuestApp() {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    setGuestMode(true);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- guest data only exists in browser storage
    setState(loadGuestState());
  }, []);
  if (!state) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-orange-900/70">
        <div className="text-5xl animate-bounce">🐾</div>
        <p className="font-semibold">Waking up your cat…</p>
      </div>
    );
  }
  return <PurrApp initial={state} guest />;
}
