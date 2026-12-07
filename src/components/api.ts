"use client";

import type { AppState } from "@/lib/game";
import { guestApi } from "@/lib/guest";

export type ApiResult<T = Record<string, unknown>> =
  | ({ ok: true; state?: AppState } & T)
  | { ok: false; error: string; status: number; aiState?: string };

let guestMode = false;

/** In guest mode every app API call is handled in the browser (see lib/guest). */
export function setGuestMode(on: boolean) {
  guestMode = on;
}

export async function api<T = Record<string, unknown>>(path: string, method = "GET", body?: unknown): Promise<ApiResult<T>> {
  if (guestMode) return guestApi(path, method, body) as ApiResult<T>;
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (res.status === 401) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears the expired session
      window.location.href = "/auth/sign-in";
      return { ok: false, error: "Please sign in again.", status: 401 };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        status: res.status,
        error: (data.error || data.message || "Something went wrong.") as string,
        aiState: data.state,
      };
    }
    return { ok: true, ...data } as ApiResult<T>;
  } catch {
    return { ok: false, error: "You seem to be offline. Please try again.", status: 0 };
  }
}
