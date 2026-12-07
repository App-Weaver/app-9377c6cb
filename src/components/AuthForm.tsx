"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { GUEST_INTENT_KEY, hasGuestData, type GuestIntent } from "@/lib/guest";

function setIntent(intent: GuestIntent) {
  try {
    localStorage.setItem(GUEST_INTENT_KEY, intent);
  } catch {}
}

export default function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [guestProgress, setGuestProgress] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only storage after hydration
    setGuestProgress(hasGuestData());
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("email");
    setIntent(mode === "sign-up" ? "signup" : "signin");
    try {
      const res =
        mode === "sign-up"
          ? await authClient.signUp.email({ email: email.trim(), password, name: name.trim() || email.split("@")[0] })
          : await authClient.signIn.email({ email: email.trim(), password });
      if (res.error) {
        setError(res.error.message || "Could not sign you in. Please check your details.");
        setBusy(null);
        return;
      }
      router.replace("/app");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(null);
    }
  }

  async function onGoogle() {
    setError(null);
    setBusy("google");
    setIntent("social");
    try {
      const callbackURL = new URL("/app", window.location.origin).toString();
      const res = await authClient.signIn.social({ provider: "google", callbackURL });
      if (res?.error) {
        setError(res.error.message || "Google sign-in failed. Please try again.");
        setBusy(null);
      }
    } catch {
      setError("Google sign-in failed. Please try again.");
      setBusy(null);
    }
  }

  const isSignUp = mode === "sign-up";

  return (
    <div className="card w-full max-w-sm p-6 pop-in">
      <h1 className="text-2xl font-extrabold text-orange-950">{isSignUp ? "Adopt your cat" : "Welcome back"}</h1>
      <p className="mt-1 text-sm text-orange-900/70">
        {isSignUp ? "Create an account to start earning treats." : "Your cat missed you. Sign in to check on them."}
      </p>

      {guestProgress && (
        <p role="note" className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900 ring-1 ring-violet-200">
          {isSignUp
            ? "Your guest cat, chores, coins and items will move into your new account."
            : "Signing in to an existing account loads that account. Guest progress from this browser will be discarded."}
        </p>
      )}

      <button type="button" onClick={onGoogle} disabled={busy !== null} className="btn-ghost mt-5 w-full py-2.5 ring-1 ring-orange-200">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {busy === "google" ? "Redirecting…" : "Continue with Google"}
      </button>

      <div className="my-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-orange-900/40">
        <span className="h-px flex-1 bg-orange-200" /> or <span className="h-px flex-1 bg-orange-200" />
      </div>

      <form onSubmit={onSubmit} className="space-y-3">
        {isSignUp && (
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Your name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Email</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Password</span>
          <input
            className="input"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSignUp ? "new-password" : "current-password"}
          />
          {isSignUp && <span className="mt-1 block text-xs text-orange-900/60">At least 8 characters.</span>}
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy !== null} className="btn-primary w-full py-2.5">
          {busy === "email" ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-orange-900/70">
        {isSignUp ? "Already have a cat? " : "New here? "}
        <Link className="font-bold text-accent-dark hover:underline" href={isSignUp ? "/auth/sign-in" : "/auth/sign-up"}>
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
