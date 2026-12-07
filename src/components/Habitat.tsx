"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { CONSUMABLES, type AppState } from "@/lib/game";
import CatSprite, { type CatPose } from "./CatSprite";
import type { Actions } from "./PurrApp";

export type HabitatEvent = { type: "celebrate" | "purr" | "eat" | "play"; emoji?: string };

type Props = {
  state: AppState;
  mood: "thriving" | "content" | "hungry" | "sad" | "sick";
  actions: Actions;
  handle: Ref<HabitatHandle>;
};

export type HabitatHandle = { trigger: (e: HabitatEvent) => void };

type Floater = { id: number; emoji: string; x: number };

const MOOD_TEXT: Record<Props["mood"], string> = {
  thriving: "is thriving and full of zoomies!",
  content: "is content and curious.",
  hungry: "is hungry. Some food would help!",
  sad: "feels a bit lonely. Finish a chore or play together.",
  sick: "isn't feeling well. Food, rest and vitamins will help.",
};

export default function Habitat({ state, mood, actions, handle }: Props) {
  const p = state.profile;
  const sceneRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(45);
  const [facing, setFacing] = useState<"left" | "right">("right");
  const [pose, setPose] = useState<CatPose>("idle");
  const [duration, setDuration] = useState(0);
  const [prop, setProp] = useState<string | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(p.catName);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyUntil = useRef(0);
  const xRef = useRef(x);
  const floaterId = useRef(0);
  const moodRef = useRef(mood);
  useEffect(() => {
    moodRef.current = mood;
    xRef.current = x;
  }, [mood, x]);

  const currentX = useCallback(() => {
    const scene = sceneRef.current;
    const cat = catRef.current;
    if (!scene || !cat) return xRef.current;
    const sceneRect = scene.getBoundingClientRect();
    const catRect = cat.getBoundingClientRect();
    return ((catRect.left + catRect.width / 2 - sceneRect.left) / sceneRect.width) * 100;
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  }, []);

  const wander = useCallback(() => {
    if (Date.now() < busyUntil.current) {
      schedule(wander, busyUntil.current - Date.now() + 50);
      return;
    }
    setProp(null);
    const m = moodRef.current;
    const r = Math.random();
    const sleepy = m === "sick" || m === "sad";
    if (r < (sleepy ? 0.3 : 0.5)) {
      const from = xRef.current;
      let to = 10 + Math.random() * 78;
      if (Math.abs(to - from) < 12) to = from > 50 ? from - 25 : from + 25;
      const ms = Math.abs(to - from) * (sleepy ? 140 : 85);
      setFacing(to > from ? "right" : "left");
      setPose("walk");
      setDuration(ms);
      setX(to);
      schedule(() => { setPose("idle"); schedule(wander, 600 + Math.random() * 1200); }, ms);
    } else if (r < 0.65) {
      setPose("sit");
      schedule(wander, 2500 + Math.random() * 2500);
    } else if (r < (sleepy ? 0.95 : 0.8)) {
      setPose("sleep");
      schedule(wander, 5000 + Math.random() * 5000);
    } else if (r < 0.9) {
      setPose("groom");
      schedule(wander, 2500 + Math.random() * 1500);
    } else {
      setPose("idle");
      setFacing((f) => (f === "left" ? "right" : "left"));
      schedule(wander, 1500 + Math.random() * 1500);
    }
  }, [schedule]);

  useEffect(() => {
    schedule(wander, 800);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [schedule, wander]);

  const float = useCallback((emoji: string, count = 3) => {
    const base = currentX();
    const items = Array.from({ length: count }, (_, i) => ({ id: ++floaterId.current, emoji, x: base + (i - (count - 1) / 2) * 5 }));
    setFloaters((f) => [...f, ...items]);
    setTimeout(() => setFloaters((f) => f.filter((x) => !items.some((i) => i.id === x.id))), 1700);
  }, [currentX]);

  const react = useCallback(
    (nextPose: CatPose, ms: number, opts?: { emoji?: string; prop?: string | null }) => {
      const here = currentX();
      setDuration(0);
      setX(here);
      setPose(nextPose);
      setProp(opts?.prop ?? null);
      if (opts?.emoji) float(opts.emoji);
      busyUntil.current = Date.now() + ms;
      schedule(() => { setPose("idle"); setProp(null); schedule(wander, 800); }, ms);
    },
    [currentX, float, schedule, wander],
  );

  // External events (chore completed, chat reply, etc.)
  useImperativeHandle(
    handle,
    () => ({
      trigger: (e: HabitatEvent) => {
        if (e.type === "celebrate") {
          react("play", 2200, { emoji: "🪙" });
          setTimeout(() => float("💖", 2), 500);
        } else if (e.type === "purr") react("purr", 1800, { emoji: "💬" });
      },
    }),
    [react, float],
  );

  // Tap = purr, swipe across = roll over.
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  function onCatPointerDown(e: React.PointerEvent) {
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  }
  function onCatPointerUp(e: React.PointerEvent) {
    const s = pointer.current;
    pointer.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 35) {
      react("roll", 1700, { emoji: "✨" });
    } else {
      react("purr", 2000, { emoji: "💕" });
    }
    void pet();
  }
  async function pet() {
    const res = await actions.call("/api/cat/pet", "POST");
    if (res?.rewarded) actions.toast(`${p.catName} purrs happily. +1 happiness`);
  }

  async function giveItem(itemId: string) {
    const item = CONSUMABLES.find((c) => c.id === itemId);
    if (!item) return;
    const res = await actions.call("/api/items/use", "POST", { itemId });
    if (!res) return;
    if (item.kind === "food") react("eat", 2600, { prop: item.emoji, emoji: "😋" });
    else if (item.kind === "toy") react("play", 2600, { prop: item.emoji, emoji: "🎉" });
    else react("purr", 2200, { emoji: "✨" });
    actions.toast(`${p.catName} enjoyed the ${item.name}!`, "success");
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === p.catName) { setEditingName(false); setName(p.catName); return; }
    const res = await actions.call("/api/profile", "PATCH", { catName: trimmed });
    if (res) setEditingName(false);
  }

  const owned = CONSUMABLES.filter((c) => (state.inventory[c.id] ?? 0) > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editingName ? (
          <form onSubmit={saveName} className="flex gap-2">
            <input className="input py-1 text-lg font-extrabold" value={name} maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} aria-label="Cat name" />
            <button className="btn-primary">Save</button>
          </form>
        ) : (
          <button onClick={() => setEditingName(true)} className="group text-left" title="Rename your cat">
            <h2 className="text-2xl font-black text-orange-950">{p.catName} <span className="text-sm text-orange-900/30 group-hover:text-orange-900/70">✎</span></h2>
          </button>
        )}
        <p className="text-sm text-orange-900/70">{p.catName} {MOOD_TEXT[mood]}</p>
      </div>

      <div
        ref={sceneRef}
        className="relative min-h-[260px] flex-1 select-none overflow-hidden rounded-3xl bg-gradient-to-b from-[#ffe9d1] to-[#ffd9b3] shadow-inner ring-1 ring-orange-200 lg:min-h-[360px]"
      >
        {/* window */}
        <div className="absolute left-[8%] top-[8%] h-[34%] w-[26%] max-w-48 overflow-hidden rounded-xl border-[6px] border-white bg-gradient-to-b from-sky-300 to-sky-100 shadow">
          <div className="cloud absolute top-[20%] text-3xl opacity-90">☁️</div>
          <div className="cloud absolute top-[55%] text-xl opacity-80" style={{ animationDelay: "-25s" }}>☁️</div>
          <div className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 bg-white" />
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 bg-white" />
        </div>
        {/* wall art */}
        <div className="absolute right-[10%] top-[10%] rounded-lg border-4 border-amber-700/60 bg-amber-50 px-3 py-2 text-2xl shadow">🐟</div>
        {/* floor */}
        <div className="absolute inset-x-0 bottom-0 h-[32%] bg-gradient-to-b from-[#d9a273] to-[#c48a5c]" />
        <div className="absolute bottom-[6%] left-1/2 h-[14%] w-[55%] -translate-x-1/2 rounded-[50%] bg-rose-300/60" />
        {/* furniture */}
        <div className="absolute bottom-[24%] right-[5%] text-5xl" aria-hidden>🪴</div>
        <div className="absolute bottom-[8%] left-[4%] h-8 w-24 rounded-[50%] bg-violet-400 shadow-md ring-4 ring-violet-300" aria-hidden />
        {owned.some((c) => c.kind === "toy") && <div className="absolute bottom-[10%] right-[22%] text-2xl" aria-hidden>{owned.find((c) => c.kind === "toy")?.emoji}</div>}

        {/* the cat */}
        <div
          ref={catRef}
          className="cat-root absolute bottom-[10%] z-10 -translate-x-1/2 cursor-pointer"
          style={{ left: `${x}%`, transitionDuration: `${duration}ms` }}
          onPointerDown={onCatPointerDown}
          onPointerUp={onCatPointerUp}
          role="button"
          tabIndex={0}
          aria-label={`Pet ${p.catName}`}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); react("purr", 2000, { emoji: "💕" }); void pet(); } }}
        >
          <div className="cat-flip relative" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>
            <CatSprite coat={p.coat} accessory={p.accessory} pose={pose} mood={mood} size={150} />
            {prop && <span className="absolute bottom-0 left-[-6px] text-3xl" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>{prop}</span>}
          </div>
          {pose === "sleep" && <span className="zzz absolute -top-2 right-6 text-lg font-black text-violet-500">z</span>}
          {pose === "purr" && <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-orange-900 shadow">purrr…</span>}
        </div>

        {floaters.map((f) => (
          <span key={f.id} className="float-up pointer-events-none absolute bottom-[45%] z-20 text-2xl" style={{ left: `${f.x}%` }}>
            {f.emoji}
          </span>
        ))}
        <p className="absolute bottom-2 right-3 text-[11px] font-semibold text-orange-950/50">Tap to pet · swipe to roll over</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Meter label="Health" icon="❤️" value={p.health} color="bg-rose-500" />
        <Meter label="Happiness" icon="😺" value={p.happiness} color="bg-amber-400" />
        <Meter label="Hunger" icon="🍗" value={p.fullness} color="bg-emerald-500" hint={p.fullness < 30 ? "Starving" : p.fullness < 60 ? "Peckish" : "Full"} />
      </div>

      <div className="card p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-extrabold">Inventory</p>
          <span className="text-xs text-orange-900/50">Tap an item to give it to {p.catName}</span>
        </div>
        {owned.length === 0 ? (
          <p className="text-sm text-orange-900/60">Empty! Earn coins from chores and visit the store for food and toys.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {owned.map((c) => (
              <button key={c.id} onClick={() => giveItem(c.id)} className="flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-2 text-sm font-bold ring-1 ring-orange-200 hover:bg-orange-100 active:scale-95">
                <span className="text-xl">{c.emoji}</span> {c.name} <span className="rounded-full bg-white px-1.5 text-xs">×{state.inventory[c.id]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Meter({ label, icon, value, color, hint }: { label: string; icon: string; value: number; color: string; hint?: string }) {
  const low = value < 30;
  return (
    <div className={`card p-2.5 ${low ? "ring-2 ring-rose-300" : ""}`}>
      <div className="flex items-center justify-between text-xs font-bold">
        <span>{icon} {label}</span>
        <span className={low ? "text-rose-600" : "text-orange-900/60"}>{hint ?? `${value}%`}</span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-orange-100" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
