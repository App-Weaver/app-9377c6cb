"use client";

import { useEffect, useState } from "react";
import { DEFAULT_REMINDER_SETTINGS, MAX_DAILY_REMINDERS, type ReminderSettings } from "@/lib/game";
import { api } from "./api";

type Props = { catName: string; toast: (msg: string, tone?: "info" | "success" | "error") => void };

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function hourLabel(h: number) {
  const suffix = h < 12 ? "AM" : "PM";
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Opt-in Web Push reminders that reach you while the app is closed, with quiet hours and a daily limit. */
export default function ReminderMenu({ catName, toast }: Props) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      const ok = pushSupported();
      const res = await api<{ publicKey: string; settings: ReminderSettings }>("/api/push");
      if (!live) return;
      setSupported(ok);
      if (!res.ok) return;
      setPublicKey(res.publicKey);
      setSettings(res.settings);
      const sub = ok && Notification.permission === "granted" ? await currentSubscription().catch(() => null) : null;
      if (live) setOn(res.settings.enabled && !!sub);
    })();
    return () => {
      live = false;
    };
  }, []);

  async function enable() {
    if (!supported) {
      toast("This browser can't receive reminders while closed. On iPhone, add the app to your Home Screen first.", "error");
      return;
    }
    if (!publicKey) {
      toast("Reminders aren't ready yet. Try again in a moment.", "error");
      return;
    }
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast("Notifications are blocked in your browser settings.", "error");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
      const res = await api<{ settings: ReminderSettings }>("/api/push", "POST", { subscription: sub.toJSON(), settings });
      if (!res.ok) {
        toast(res.error, "error");
        return;
      }
      setSettings(res.settings);
      setOn(true);
      toast(`${catName} can now nudge you even when the app is closed.`, "success");
    } catch {
      toast("Couldn't turn on reminders in this browser.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const sub = await currentSubscription().catch(() => null);
      await sub?.unsubscribe().catch(() => false);
      const res = await api<{ settings: ReminderSettings }>("/api/push", "DELETE", sub ? { endpoint: sub.endpoint } : {});
      if (res.ok) setSettings(res.settings);
      setOn(false);
      toast("Reminders turned off on this device.");
    } finally {
      setBusy(false);
    }
  }

  async function update(patch: Partial<ReminderSettings>) {
    const prev = settings;
    setSettings({ ...settings, ...patch });
    const res = await api<{ settings: ReminderSettings }>("/api/push", "PATCH", { settings: patch });
    if (!res.ok) {
      setSettings(prev);
      toast(res.error, "error");
    } else setSettings(res.settings);
  }

  async function test() {
    setBusy(true);
    const res = await api("/api/push/test", "POST");
    setBusy(false);
    toast(res.ok ? "Test reminder sent. It may take a few seconds to arrive." : res.error, res.ok ? "success" : "error");
  }

  const kinds: { key: "hungry" | "weekly" | "household"; label: string }[] = [
    { key: "hungry", label: `${catName} is getting hungry` },
    { key: "weekly", label: "A weekly chore is due today" },
    { key: "household", label: "One household chore left for the bonus" },
  ];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="rounded-full bg-orange-50 px-2.5 py-1 transition hover:bg-orange-100 active:scale-95"
        title="Reminders"
        aria-label={on ? "Reminders are on. Open reminder settings" : "Reminders are off. Open reminder settings"}
        aria-expanded={open}
      >
        {on ? "🔔" : "🔕"}
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close reminder settings" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="Reminder settings" className="pop-menu absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl bg-white p-3 text-left text-sm font-normal shadow-xl ring-1 ring-orange-200">
            <div className="flex items-center justify-between gap-2">
              <p className="font-extrabold">🔔 Reminders</p>
              <button
                onClick={on ? disable : enable}
                disabled={busy}
                aria-pressed={on}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-emerald-500" : "bg-orange-200"}`}
                aria-label={on ? "Turn reminders off" : "Turn reminders on"}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-200 ${on ? "left-[1.375rem]" : "left-0.5"}`} />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-orange-900/60">
              {supported ? "Sent to this device even when the app is closed." : "This browser can't get reminders while closed. On iPhone, add the app to your Home Screen first."}
            </p>
            <fieldset disabled={!on || busy} className={`mt-3 space-y-3 transition-opacity ${on ? "" : "opacity-50"}`}>
              <div className="space-y-1.5">
                {kinds.map((k) => (
                  <label key={k.key} className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                    <input type="checkbox" checked={settings[k.key]} onChange={(e) => update({ [k.key]: e.target.checked })} className="h-4 w-4 accent-orange-500" />
                    {k.label}
                  </label>
                ))}
              </div>
              <div>
                <p className="text-xs font-bold">Quiet hours</p>
                <div className="mt-1 flex items-center gap-1.5 text-xs">
                  <select aria-label="Quiet hours start" value={settings.quietStart} onChange={(e) => update({ quietStart: Number(e.target.value) })} className="rounded-lg border border-orange-200 bg-white px-1.5 py-1">
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                  </select>
                  <span>to</span>
                  <select aria-label="Quiet hours end" value={settings.quietEnd} onChange={(e) => update({ quietEnd: Number(e.target.value) })} className="rounded-lg border border-orange-200 bg-white px-1.5 py-1">
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                  </select>
                </div>
              </div>
              <label className="flex items-center justify-between gap-2 text-xs font-bold">
                Daily limit
                <select value={settings.dailyLimit} onChange={(e) => update({ dailyLimit: Number(e.target.value) })} className="rounded-lg border border-orange-200 bg-white px-1.5 py-1 font-normal">
                  {Array.from({ length: MAX_DAILY_REMINDERS }, (_, i) => <option key={i} value={i + 1}>{i + 1} a day</option>)}
                </select>
              </label>
              <button onClick={test} className="w-full rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold ring-1 ring-orange-200 transition hover:bg-orange-100 active:scale-95">
                Send a test reminder
              </button>
            </fieldset>
          </div>
        </>
      )}
    </div>
  );
}
