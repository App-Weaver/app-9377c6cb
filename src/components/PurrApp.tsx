"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { catMood, levelInfo, localDateStr, msUntilLocalMidnight, type AppState } from "@/lib/game";
import { clearGuestData, GUEST_INTENT_KEY, readGuestData } from "@/lib/guest";
import { api, setGuestMode } from "./api";
import ChoreList from "./ChoreList";
import ChatPanel from "./ChatPanel";
import { dismissChristmasBanner, useChristmas } from "./christmas";
import Habitat, { type HabitatEvent, type HabitatHandle } from "./Habitat";
import HouseholdPanel from "./HouseholdPanel";
import ProgressPanel from "./ProgressPanel";
import ReminderMenu from "./ReminderMenu";
import Store, { STORE_TAB_EVENT } from "./Store";
import { sfx, toggleSound, unlockAudio, useSoundOn } from "./sound";

export type Tab = "todo" | "habitat" | "chat" | "store" | "progress" | "home";
type LeftTab = "todo" | "progress" | "home" | "chat";
export type AiStatus = { state: "ok" | "disabled" | "quota" | "signin" | "rate_limited" | "unavailable"; message?: string };

export const GUEST_AI_STATUS: AiStatus = { state: "signin", message: "Create a free account or sign in to get AI help from your cat." };

let guestImportStarted = false;

export type Actions = {
  /** `coins` updates the coin count right away, before the server confirms it. */
  call: (path: string, method?: string, body?: unknown, opts?: { coins?: number }) => Promise<Record<string, unknown> | null>;
  toast: (msg: string, tone?: "info" | "error" | "success") => void;
  catEvent: (e: HabitatEvent) => void;
  ai: AiStatus;
  setAi: (s: AiStatus) => void;
};

type Toast = { id: number; msg: string; tone: "info" | "error" | "success" };

const LEFT_LABELS: Record<LeftTab, string> = { todo: "✅ To-Do", progress: "📈 Progress", home: "🏡 Home", chat: "💬 Ask" };

function reminderFor(state: AppState): string | null {
  const p = state.profile;
  const name = p.catName;
  const openChore = state.chores.find((c) => !c.done && !c.parentId);
  const task = openChore ? `that “${openChore.title}”` : "a quick chore";
  if (p.fullness < 30) return `${name} is looking hungry — time to tackle ${task}!`;
  if (p.happiness < 35) return `${name} misses you. Knock out ${task} and share a treat?`;
  if (p.health < 40) return `${name} isn't feeling great. Vitamin treats from the store could help.`;
  if (p.completedToday === 0 && openChore) return `${name} is curled up waiting for you to start ${task}.`;
  return null;
}

export default function PurrApp({ initial, guest = false }: { initial: AppState; guest?: boolean }) {
  setGuestMode(guest);
  const router = useRouter();
  const [state, setRawState] = useState<AppState>(initial);
  // Coins shown before the server confirms them, kept on top of any state the server sends meanwhile.
  const pendingCoins = useRef(0);
  const setState = useCallback((s: AppState) => {
    const extra = pendingCoins.current;
    setRawState(extra ? { ...s, profile: { ...s.profile, coins: Math.max(0, s.profile.coins + extra) } } : s);
  }, []);
  const shiftCoins = useCallback((delta: number) => {
    pendingCoins.current += delta;
    setRawState((s) => ({ ...s, profile: { ...s.profile, coins: Math.max(0, s.profile.coins + delta) } }));
  }, []);
  const [tab, setTab] = useState<Tab>("todo");
  const [leftTab, setLeftTab] = useState<LeftTab>("todo");
  const [rightTab, setRightTab] = useState<"habitat" | "store">("habitat");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ai, setAi] = useState<AiStatus>(guest ? GUEST_AI_STATUS : { state: "ok" });
  const [guestNoticeHidden, setGuestNoticeHidden] = useState(false);
  const christmas = useChristmas();
  const [notifyOn, setNotifyOn] = useState(false);
  const [dismissedReminder, setDismissedReminder] = useState(false);
  const toastId = useRef(0);
  const [bonusPop, setBonusPop] = useState<{ id: number; amount: number } | null>(null);
  const stateRef = useRef(state);
  const habitatRef = useRef<HabitatHandle>(null);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const soundOn = useSoundOn();
  const lastCoins = useRef(state.profile.coins);
  useEffect(() => {
    if (state.profile.coins > lastCoins.current) sfx.coin();
    lastCoins.current = state.profile.coins;
  }, [state.profile.coins]);

  const toast = useCallback((msg: string, tone: Toast["tone"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const catEvent = useCallback((e: HabitatEvent) => habitatRef.current?.trigger(e), []);

  const call = useCallback(
    async (path: string, method = "POST", body?: unknown, opts?: { coins?: number }) => {
      const coins = opts?.coins ?? 0;
      if (coins) {
        shiftCoins(coins);
        if (coins > 0) setBonusPop({ id: Date.now(), amount: coins });
      }
      const res = await api(path, method, body);
      if (coins) pendingCoins.current -= coins;
      if (!res.ok) {
        if (coins) setRawState((s) => ({ ...s, profile: { ...s.profile, coins: Math.max(0, s.profile.coins - coins) } }));
        toast(res.error, "error");
        return null;
      }
      if (res.state) {
        const before = levelInfo(stateRef.current.profile.xp ?? 0);
        const after = levelInfo(res.state.profile.xp ?? 0);
        setState(res.state);
        if (after.level > before.level) {
          const name = res.state.profile.catName;
          const grew = after.stage.id !== before.stage.id;
          const trick = after.tricks.find((t) => t.level === after.level);
          catEvent({ type: "levelup", level: after.level, text: grew ? `${name} grew into a ${after.stage.name.toLowerCase()}!` : `Level ${after.level}!` });
          toast(`${name} reached level ${after.level}!${trick ? ` New trick: ${trick.name}.` : ""}${grew ? ` Look how big ${name} is now.` : ""}`, "success");
        }
      }
      return res as Record<string, unknown>;
    },
    [toast, catEvent, setState, shiftCoins],
  );

  // Collects the once-a-day login bonus (a no-op if already collected today). Also syncs the
  // user's timezone so the day, and daily chores, reset at local midnight.
  const claimDailyBonus = useCallback(async (manual = false) => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await api<{ bonus?: number }>("/api/daily-bonus", "POST", { timezone, today: localDateStr() });
    if (!res.ok) {
      if (manual) toast(res.error, "error");
      return;
    }
    if (res.state) setState(res.state);
    if (res.bonus) {
      toast(`Daily login bonus: +${res.bonus} coins! See you tomorrow for more.`, "success");
      setBonusPop({ id: Date.now(), amount: res.bonus });
    }
  }, [toast, setState]);

  // After signing in: a brand-new account takes over the guest progress from this browser;
  // an existing account keeps its own data and the browser copy is discarded.
  // The daily bonus is claimed afterwards so it lands on top of the imported coins.
  useEffect(() => {
    const data = guest || guestImportStarted ? null : readGuestData();
    if (!guest && guestImportStarted) return;
    if (!data || localStorage.getItem(GUEST_INTENT_KEY) === "signin") {
      if (data) clearGuestData();
      const t = setTimeout(() => void claimDailyBonus(), 0);
      return () => clearTimeout(t);
    }
    guestImportStarted = true;
    void api<{ imported: boolean }>("/api/guest/import", "POST", { data }).then(async (res) => {
      guestImportStarted = false;
      if (!res.ok && res.status === 0) return;
      clearGuestData();
      if (res.ok && res.state) setState(res.state);
      if (res.ok && res.imported) toast("Your cat and all your progress moved into your new account!", "success");
      await claimDailyBonus();
    });
  }, [guest, toast, claimDailyBonus, setState]);

  // Periodically refresh meters (decay is computed on the server), claim the next day's bonus
  // right at local midnight while the app is open, and catch up when it returns from the background.
  useEffect(() => {
    const t = setInterval(() => void claimDailyBonus(), 5 * 60 * 1000);
    let midnight: ReturnType<typeof setTimeout>;
    const armMidnight = () => {
      midnight = setTimeout(() => {
        void claimDailyBonus();
        armMidnight();
      }, msUntilLocalMidnight() + 1000);
    };
    armMidnight();
    const onVisible = () => document.visibilityState === "visible" && void claimDailyBonus();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      clearTimeout(midnight);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [claimDailyBonus]);

  // Ticks once a minute for the countdown to the next daily bonus.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [state.profile.lastBonusOn]);
  const bonusClaimed = now !== null && (state.profile.lastBonusOn ?? "") >= localDateStr(now);
  const bonusLeft = now ? msUntilLocalMidnight(now) : 0;
  const bonusLabel = `${Math.floor(bonusLeft / 3_600_000)}h ${Math.floor((bonusLeft % 3_600_000) / 60_000)}m`;

  // Tapping the coin count shows when the next daily bonus arrives.
  const [bonusTip, setBonusTip] = useState(false);
  const coinRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!bonusTip) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !coinRef.current?.contains(e.target as Node)) setBonusTip(false);
    };
    const t = setTimeout(() => setBonusTip(false), 6000);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [bonusTip]);

  // Opt-in, pet-themed local reminders.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only permission state after hydration
    setNotifyOn(typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem("purr-notify") === "1");
  }, []);

  useEffect(() => {
    if (!notifyOn || !guest) return;
    const t = setInterval(async () => {
      if (document.visibilityState === "visible") return;
      const msg = reminderFor(stateRef.current);
      const last = Number(localStorage.getItem("purr-last-notify") || 0);
      if (!msg || Date.now() - last < 3 * 60 * 60 * 1000) return;
      localStorage.setItem("purr-last-notify", String(Date.now()));
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) await reg.showNotification("Purrductive", { body: msg, tag: "purr-reminder", icon: "/favicon.ico" });
        else new Notification("Purrductive", { body: msg, tag: "purr-reminder" });
      } catch {}
    }, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, [notifyOn, guest]);

  async function toggleNotifications() {
    if (typeof Notification === "undefined") {
      toast("Notifications aren't supported in this browser.", "error");
      return;
    }
    if (notifyOn) {
      localStorage.setItem("purr-notify", "0");
      setNotifyOn(false);
      toast("Reminders turned off.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      toast("Notifications are blocked in your browser settings.", "error");
      return;
    }
    try {
      await navigator.serviceWorker?.register("/sw.js");
    } catch {}
    localStorage.setItem("purr-notify", "1");
    setNotifyOn(true);
    toast(`${state.profile.catName} will gently remind you while this app is open in the background.`, "success");
  }

  async function signOut() {
    await authClient.signOut().catch(() => null);
    router.replace("/");
    router.refresh();
  }

  const actions: Actions = { call, toast, catEvent, ai, setAi };
  const reminder = dismissedReminder ? null : reminderFor(state);
  const mood = catMood(state.profile);

  return (
    <div className="flex h-dvh flex-col overflow-hidden" onPointerDownCapture={unlockAudio} onKeyDownCapture={unlockAudio}>
      {christmas.showBanner && (
        <div className="flex shrink-0 items-center gap-2 bg-gradient-to-r from-red-600 to-emerald-700 px-4 py-2 text-sm font-semibold text-white">
          <span aria-hidden>🎄</span>
          <span className="flex-1">Christmas items are in the store for a limited time, only until Dec 31!</span>
          <button
            onClick={() => {
              setTab("store");
              setRightTab("store");
              window.dispatchEvent(new CustomEvent(STORE_TAB_EVENT, { detail: "christmas" }));
            }}
            className="rounded-full bg-white/20 px-3 py-1 font-bold hover:bg-white/30"
          >
            Shop now
          </button>
          <button onClick={dismissChristmasBanner} className="font-bold text-white/70 hover:text-white" aria-label="Dismiss Christmas banner">✕</button>
        </div>
      )}

      <header className="relative z-30 flex shrink-0 items-center justify-between gap-2 border-b border-orange-100 bg-white/80 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="text-lg font-black text-accent-dark">🐾 Purrductive</span>
        </div>
        <div className="flex items-center gap-2 text-sm font-bold">
          <span ref={coinRef} className="relative">
            <button
              key={bonusPop?.id}
              onClick={() => {
                setNow(new Date());
                setBonusTip((o) => !o);
              }}
              aria-expanded={bonusTip}
              aria-controls="bonus-tip"
              aria-label={`${state.profile.coins} coins. Show daily bonus timer`}
              className={`inline-block rounded-full bg-amber-100 px-3 py-1 text-amber-800 transition hover:bg-amber-200 active:scale-95 ${bonusPop ? "coin-bump" : ""}`}
            >
              🪙 {state.profile.coins}
            </button>
            {bonusTip && now && (
              <span
                id="bonus-tip"
                role="status"
                className="tip-in absolute left-1/2 top-full z-40 mt-2 w-52 -translate-x-1/2 rounded-2xl bg-white p-3 text-center text-xs font-semibold text-orange-900/80 shadow-lg ring-1 ring-orange-100"
              >
                <span aria-hidden className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-white ring-1 ring-orange-100 [clip-path:polygon(0_0,100%_0,0_100%)]" />
                {bonusClaimed ? (
                  <>
                    <span className="block text-sm font-black text-amber-700">🎁 Next bonus in {bonusLabel}</span>
                    <span className="mt-0.5 block">+5 coins at midnight, your local time.</span>
                  </>
                ) : (
                  <>
                    <span className="block text-sm font-black text-emerald-700">🎁 Today&apos;s +5 is ready</span>
                    <button
                      onClick={() => {
                        setBonusTip(false);
                        void claimDailyBonus(true);
                      }}
                      className="mt-2 rounded-full bg-emerald-600 px-3 py-1 font-bold text-white transition hover:bg-emerald-700 active:scale-95"
                    >
                      Collect
                    </button>
                  </>
                )}
              </span>
            )}
            {bonusPop && (
              <span
                key={`pop-${bonusPop.id}`}
                aria-hidden
                onAnimationEnd={() => setBonusPop((b) => (b?.id === bonusPop.id ? null : b))}
                className="coin-pop pointer-events-none absolute -top-1 right-1 text-xs font-black text-amber-600"
              >
                +{bonusPop.amount}
              </span>
            )}
          </span>
          <span className="hidden rounded-full bg-rose-100 px-3 py-1 text-rose-700 sm:inline" title="Daily streak">🔥 {state.profile.streak} day{state.profile.streak === 1 ? "" : "s"}</span>
          <button onClick={toggleSound} className="rounded-full bg-orange-50 px-2.5 py-1 hover:bg-orange-100" title={soundOn ? "Mute sounds" : "Turn sounds on"} aria-label={soundOn ? "Mute sounds" : "Turn sounds on"} aria-pressed={soundOn}>
            {soundOn ? "🔊" : "🔇"}
          </button>
          {guest ? (
            <button onClick={toggleNotifications} className="rounded-full bg-orange-50 px-2.5 py-1 hover:bg-orange-100" title={notifyOn ? "Turn off reminders" : "Turn on gentle reminders"} aria-label={notifyOn ? "Turn off reminders" : "Turn on reminders"}>
              {notifyOn ? "🔔" : "🔕"}
            </button>
          ) : (
            <ReminderMenu catName={state.profile.catName} toast={toast} />
          )}
          {guest ? (
            <>
              <Link href="/auth/sign-in" className="hidden rounded-full px-2.5 py-1 text-orange-900/70 hover:bg-orange-50 sm:inline">Sign in</Link>
              <Link href="/auth/sign-up" className="rounded-full bg-accent px-3 py-1 text-white hover:bg-accent-dark">Save progress</Link>
            </>
          ) : (
            <button onClick={signOut} className="rounded-full px-2.5 py-1 text-orange-900/70 hover:bg-orange-50">Sign out</button>
          )}
        </div>
      </header>

      {guest && !guestNoticeHidden && (
        <div className="flex shrink-0 items-center gap-2 bg-violet-100/80 px-4 py-2 text-sm text-violet-950">
          <span aria-hidden>💾</span>
          <span className="flex-1">
            You&apos;re playing as a guest, so progress is saved in this browser only.{" "}
            <Link href="/auth/sign-up" className="font-bold underline">Create a free account</Link> to keep it, or{" "}
            <Link href="/auth/sign-in" className="font-bold underline">sign in</Link>.
          </span>
          <button onClick={() => setGuestNoticeHidden(true)} className="font-bold text-violet-900/60 hover:text-violet-950" aria-label="Dismiss">✕</button>
        </div>
      )}

      {reminder && (
        <div className="flex shrink-0 items-center gap-2 bg-orange-100/80 px-4 py-2 text-sm text-orange-950">
          <span aria-hidden>🐈</span>
          <span className="flex-1">{reminder}</span>
          <button onClick={() => setDismissedReminder(true)} className="font-bold text-orange-900/60 hover:text-orange-950" aria-label="Dismiss reminder">✕</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(360px,440px)_1fr] lg:grid-rows-[auto_1fr]">
        {/* Desktop: left column tabs (chores / chat) */}
        <div className="hidden shrink-0 gap-1 border-r border-orange-100 bg-white/50 p-3 pb-2 lg:col-start-1 lg:row-start-1 lg:flex">
          {(["todo", "progress", "home", "chat"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setLeftTab(t)}
              aria-pressed={leftTab === t}
              className={`flex-1 truncate rounded-xl px-2 py-2 text-sm font-bold transition active:scale-95 ${leftTab === t ? "bg-accent text-white" : "bg-orange-50 text-orange-900 hover:bg-orange-100"}`}
            >
              {LEFT_LABELS[t]}
            </button>
          ))}
        </div>
        <section className={`${tab === "todo" ? "flex" : "hidden"} ${leftTab === "todo" ? "lg:flex" : "lg:hidden"} min-h-0 flex-1 flex-col lg:col-start-1 lg:row-start-2 lg:border-r lg:border-orange-100 lg:bg-white/50`}>
          <ChoreList state={state} actions={actions} />
        </section>
        <section className={`${tab === "chat" ? "flex" : "hidden"} ${leftTab === "chat" ? "lg:flex" : "lg:hidden"} min-h-0 flex-1 flex-col lg:col-start-1 lg:row-start-2 lg:border-r lg:border-orange-100 lg:bg-white/50`}>
          <ChatPanel catName={state.profile.catName} actions={actions} />
        </section>

        <section className={`${tab === "progress" ? "flex" : "hidden"} ${leftTab === "progress" ? "lg:flex" : "lg:hidden"} min-h-0 flex-1 flex-col lg:col-start-1 lg:row-start-2 lg:border-r lg:border-orange-100 lg:bg-white/50`}>
          {(tab === "progress" || leftTab === "progress") && <ProgressPanel state={state} actions={actions} guest={guest} />}
        </section>
        <section className={`${tab === "home" ? "flex" : "hidden"} ${leftTab === "home" ? "lg:flex" : "lg:hidden"} min-h-0 flex-1 flex-col lg:col-start-1 lg:row-start-2 lg:border-r lg:border-orange-100 lg:bg-white/50`}>
          {(tab === "home" || leftTab === "home") && (
            <HouseholdPanel
              actions={actions}
              guest={guest}
              onPlaydate={() => {
                setTab("habitat");
                setRightTab("habitat");
              }}
            />
          )}
        </section>

        {/* Right column (desktop) / habitat + store (mobile) */}
        <section className={`${tab === "habitat" || tab === "store" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex`}>
          <div className="hidden shrink-0 gap-1 p-3 pb-0 lg:flex">
            {(["habitat", "store"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setRightTab(t)}
                className={`rounded-xl px-4 py-2 text-sm font-bold ${rightTab === t ? "bg-plum text-white" : "bg-violet-50 text-violet-900 hover:bg-violet-100"}`}
              >
                {t === "habitat" ? "🏠 Cat Habitat" : "🛍️ Store"}
              </button>
            ))}
          </div>
          <div className={`min-h-0 flex-1 flex-col ${tab === "habitat" ? "flex" : "hidden"} ${rightTab === "habitat" ? "lg:flex" : "lg:hidden"}`}>
            <Habitat state={state} mood={mood} actions={actions} handle={habitatRef} />
          </div>
          <div className={`min-h-0 flex-1 flex-col ${tab === "store" ? "flex" : "hidden"} ${rightTab === "store" ? "lg:flex" : "lg:hidden"}`}>
            <Store state={state} actions={actions} />
          </div>
        </section>
      </div>

      <nav className="grid shrink-0 grid-cols-6 border-t border-orange-100 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Main">
        {([
          ["todo", "✅", "To-Do"],
          ["habitat", "🐱", "Habitat"],
          ["progress", "📈", "Progress"],
          ["home", "🏡", "Home"],
          ["chat", "💬", "Ask"],
          ["store", "🛍️", "Store"],
        ] as const).map(([t, icon, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-current={tab === t ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold transition active:scale-90 ${tab === t ? "text-accent-dark" : "text-orange-900/50"}`}
          >
            <span className={`text-xl transition ${tab === t ? "scale-110" : ""}`}>{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pop-in pointer-events-auto max-w-md rounded-xl px-4 py-2 text-sm font-semibold shadow-lg ${
              t.tone === "error" ? "bg-rose-600 text-white" : t.tone === "success" ? "bg-emerald-600 text-white" : "bg-orange-950 text-white"
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
