"use client";

import { useSyncExternalStore } from "react";
import { isSeasonOpen } from "@/lib/game";

const listeners = new Set<() => void>();

function bannerKey() {
  const now = new Date();
  // Early January still belongs to last December's season.
  return `purr-xmas-banner-${now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear()}`;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  const timer = window.setInterval(cb, 60_000);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
    window.clearInterval(timer);
  };
}

/** Bit 1: shop open. Bit 2: banner dismissed. */
function snapshot() {
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(bannerKey()) === "1";
  } catch {}
  return (isSeasonOpen("christmas") ? 1 : 0) | (dismissed ? 2 : 0);
}

export function dismissChristmasBanner() {
  try {
    localStorage.setItem(bannerKey(), "1");
  } catch {}
  listeners.forEach((l) => l());
}

export function useChristmas() {
  const v = useSyncExternalStore(subscribe, snapshot, () => 2);
  return { open: (v & 1) === 1, showBanner: v === 1 };
}
