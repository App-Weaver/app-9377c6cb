import { Suspense } from "react";
import GuestApp from "@/components/GuestApp";
import PurrApp from "@/components/PurrApp";
import { getSessionUser } from "@/lib/auth/server";
import { loadState } from "@/lib/state";
import type { AppState } from "@/lib/game";

export const metadata = { title: "My cat — Purrductive" };

async function AppLoader() {
  // Verify the session on the server before loading any account data.
  // Without a session the game runs as a guest, saved only in this browser.
  const user = await getSessionUser();
  if (!user) return <GuestApp />;
  let state: AppState | null = null;
  try {
    state = await loadState(user);
  } catch (err) {
    console.error("Failed to load app state", err instanceof Error ? err.message : "unknown");
  }
  if (!state) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="card max-w-sm p-6 text-center">
          <p className="text-4xl">😿</p>
          <h1 className="mt-2 text-xl font-extrabold">We couldn&apos;t reach your cat&apos;s home</h1>
          <p className="mt-1 text-orange-900/70">Please refresh the page in a moment.</p>
        </div>
      </div>
    );
  }
  return <PurrApp initial={state} />;
}

function Loading() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-orange-900/70">
      <div className="text-5xl animate-bounce">🐾</div>
      <p className="font-semibold">Waking up your cat…</p>
    </div>
  );
}

export default function AppPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AppLoader />
    </Suspense>
  );
}
