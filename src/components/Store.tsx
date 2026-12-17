"use client";

import { useEffect, useRef, useState } from "react";
import { ACCESSORIES, COATS, achievementForReward, CONSUMABLES, DECORATIONS, FLOORS, FREE_COSMETICS, freeFoodWait, WALLPAPERS, toyLifetime, type Accessory, type AppState, type Consumable, type Decoration, type Surface } from "@/lib/game";
import { sfx } from "./sound";
import { useChristmas } from "./christmas";
import DecorIcon from "./DecorIcon";
import CatSprite from "./CatSprite";
import type { Actions } from "./PurrApp";

export type StoreTab = "christmas" | "food" | "toy" | "care" | "decor" | "room" | "style";
/** Window event that switches the store to a category tab (detail: StoreTab). */
export const STORE_TAB_EVENT = "purr-store-tab";

export default function Store({ state, actions }: { state: AppState; actions: Actions }) {
  const [busy, setBusy] = useState<string | null>(null);
  const coins = state.profile.coins;
  const christmas = useChristmas();
  const owns = (id: string) => FREE_COSMETICS.includes(id) || state.owned.includes(id);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const freeWait = freeFoodWait(state.profile.freeFoodAt, now);

  const tabs: { id: StoreTab; label: string }[] = [
    ...(christmas.open ? [{ id: "christmas" as const, label: "🎄 Christmas" }] : []),
    { id: "food", label: "🍽️ Food" },
    { id: "toy", label: "🧸 Toys" },
    { id: "care", label: "💖 Care" },
    { id: "decor", label: "🪴 Decor" },
    { id: "room", label: "🖌️ Room" },
    { id: "style", label: "🎀 Style" },
  ];
  // The Christmas tab appears after hydration, so until a tab is picked the first tab is selected.
  const [picked, setActive] = useState<StoreTab | null>(null);
  const active = picked && tabs.some((t) => t.id === picked) ? picked : tabs[0].id;
  const activeIndex = Math.max(0, tabs.findIndex((t) => t.id === active));
  const activeIndexRef = useRef(activeIndex);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  });
  const pager = useRef<HTMLDivElement>(null);
  const jumpTarget = useRef<number | null>(null);
  const tabRefs = useRef<Partial<Record<StoreTab, HTMLButtonElement | null>>>({});
  const motion = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

  function goTo(i: number, behavior: ScrollBehavior = motion()) {
    const el = pager.current;
    const t = tabs[Math.max(0, Math.min(tabs.length - 1, i))];
    setActive(t.id);
    jumpTarget.current = tabs.indexOf(t);
    if (el) el.scrollTo({ left: tabs.indexOf(t) * el.clientWidth, behavior });
  }

  function onPagerScroll() {
    const el = pager.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    // While a tab tap is scrolling across several panels, don't flicker through the ones in between.
    if (jumpTarget.current !== null) {
      if (i !== jumpTarget.current) return;
      jumpTarget.current = null;
    }
    const t = tabs[i];
    if (t && t.id !== active) setActive(t.id);
  }

  function onTabKey(e: React.KeyboardEvent) {
    const next = e.key === "ArrowRight" ? activeIndex + 1 : e.key === "ArrowLeft" ? activeIndex - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    goTo(next);
    tabRefs.current[tabs[Math.max(0, Math.min(tabs.length - 1, next))].id]?.focus();
  }

  // Keep the selected tab visible in the strip, and the pager lined up when tabs come and go.
  useEffect(() => {
    tabRefs.current[active]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: motion() });
  }, [active]);
  // The pager has no width while the store is hidden, so line it up whenever its size or tabs change.
  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    const align = () => {
      if (!el.clientWidth) return;
      jumpTarget.current = null;
      el.scrollTo({ left: activeIndexRef.current * el.clientWidth });
    };
    align();
    const ro = new ResizeObserver(align);
    ro.observe(el);
    return () => ro.disconnect();
  }, [christmas.open]);
  useEffect(() => {
    const open = (e: Event) => goTo(tabs.findIndex((t) => t.id === (e as CustomEvent<StoreTab>).detail), "auto");
    window.addEventListener(STORE_TAB_EVENT, open);
    return () => window.removeEventListener(STORE_TAB_EVENT, open);
  });

  async function buy(itemId: string, name: string) {
    setBusy(itemId);
    const res = await actions.call("/api/store/buy", "POST", { itemId });
    setBusy(null);
    if (!res) return;
    sfx.register();
    if (itemId.startsWith("decor:")) {
      actions.toast(res.placed ? `${name} is in your habitat. Drag it anywhere!` : `Bought ${name}! It's in storage until you make room.`, "success");
    } else if (CONSUMABLES.find((c) => c.id === itemId)?.price === 0) {
      actions.toast(`Got your free ${name}! Feed it from the habitat.`, "success");
    } else actions.toast(`Bought ${name}!`, "success");
  }

  async function equip(itemId: string) {
    setBusy(itemId);
    await actions.call("/api/cosmetics/equip", "POST", { itemId });
    setBusy(null);
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="shrink-0 space-y-3 px-4 pt-4">
        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-orange-900/50">Your wallet</p>
            <p className="text-2xl font-black text-amber-700">🪙 {coins}</p>
          </div>
          <p className="max-w-[55%] text-right text-sm text-orange-900/70">Complete chores to earn more coins. Items go to your habitat inventory.</p>
        </div>
        <div role="tablist" aria-label="Store categories" onKeyDown={onTabKey} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {tabs.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              role="tab"
              id={`store-tab-${t.id}`}
              aria-selected={active === t.id}
              aria-controls={`store-panel-${t.id}`}
              tabIndex={active === t.id ? 0 : -1}
              onClick={() => goTo(i)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-bold transition duration-200 active:scale-95 ${
                active === t.id
                  ? t.id === "christmas"
                    ? "bg-red-600 text-white shadow-sm"
                    : "bg-accent text-white shadow-sm"
                  : "bg-white text-orange-900/70 ring-1 ring-orange-100 hover:bg-orange-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={pager} onScroll={onPagerScroll}
        onScrollEnd={() => {
          jumpTarget.current = null;
          onPagerScroll();
        }}
        className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain">
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`store-panel-${t.id}`}
            aria-labelledby={`store-tab-${t.id}`}
            inert={active !== t.id}
            className="h-full w-full shrink-0 snap-start snap-always space-y-6 overflow-y-auto p-4 pb-6"
          >
            {panel(t.id)}
          </div>
        ))}
      </div>
    </div>
  );

  function panel(id: StoreTab) {
    switch (id) {
      case "christmas":
        return (
          <section id="christmas-shop" className="rounded-3xl bg-gradient-to-br from-red-50 via-white to-emerald-50 p-3 ring-2 ring-red-200">
            <h2 className="text-base font-black text-red-700">🎄 Christmas</h2>
            <p className="mb-3 text-xs font-semibold text-emerald-800">
              Limited time: these items are redeemable until Dec 31. Anything you buy is yours to keep.
            </p>
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-red-900/60">🎁 Decorations</h3>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {DECORATIONS.filter((d) => d.season === "christmas").map((d) => decorCard(d))}
            </div>
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-red-900/60">🔔 Toys</h3>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {CONSUMABLES.filter((c) => c.season === "christmas").map((c) => consumableCard(c))}
            </div>
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-red-900/60">🎅 Accessories</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {ACCESSORIES.filter((a) => a.season === "christmas").map((a) => accessoryCard(a))}
            </div>
          </section>
        );
      case "food":
      case "toy":
      case "care":
        return (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {CONSUMABLES.filter((c) => c.kind === id && !c.season).map((c) => consumableCard(c))}
          </div>
        );
      case "decor":
        return (
          <>
            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🪴 Decorations</h2>
              <p className="-mt-1 mb-2 text-xs text-orange-900/60">Placed straight into the habitat. Drag them wherever you like.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {DECORATIONS.filter((d) => !d.season && !d.flat).map((d) => decorCard(d))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🧶 Rugs</h2>
              <p className="-mt-1 mb-2 text-xs text-orange-900/60">Rugs lie on the floor under your cat and toys.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {DECORATIONS.filter((d) => !d.season && d.flat).map((d) => decorCard(d))}
              </div>
            </section>
          </>
        );
      case "room":
        return (
          <>
            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🖌️ Wallpaper</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {WALLPAPERS.filter((w) => !w.season || christmas.open || owns(`wallpaper:${w.id}`)).map((w) => surfaceCard("wallpaper", w))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🪵 Flooring</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {FLOORS.map((f) => surfaceCard("floor", f))}
              </div>
            </section>
          </>
        );
      case "style":
        return (
          <>
            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🎨 Coats</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {COATS.map((c) => {
                  const id = `coat:${c.id}`;
                  const equipped = state.profile.coat === c.id;
                  return (
                    <div key={c.id} className={`card flex flex-col items-center p-3 ${equipped ? "ring-2 ring-plum" : ""}`}>
                      <CatSprite coat={c.id} accessory="none" pose="sit" mood="content" size={96} />
                      <p className="mt-1 text-center font-extrabold leading-tight">{c.name}</p>
                      {c.exclusive && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600">Achievement reward</span>}
                      <CosmeticButton id={id} price={c.price} owned={owns(id)} equipped={equipped} coins={coins} busy={busy === id} onBuy={() => buy(id, c.name)} onEquip={() => equip(id)} exclusive={c.exclusive} />
                    </div>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🎀 Accessories</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {/* Out of season, owned holiday accessories stay here so they can still be worn. */}
                {ACCESSORIES.filter((a) => !a.season || (!christmas.open && owns(`accessory:${a.id}`))).map((a) => accessoryCard(a))}
              </div>
            </section>
          </>
        );
    }
  }

  function consumableCard(c: Consumable) {
    const free = c.price === 0;
    return (
      <div key={c.id} className={`group card flex flex-col p-3 ${free ? "ring-2 ring-emerald-200" : ""}`}>
        <div className="w-fit text-3xl transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110">{c.emoji}</div>
        <p className="mt-1 font-extrabold leading-tight">{c.name}</p>
        <p className="text-xs text-orange-900/60">{c.description}</p>
        {c.kind === "toy" && (
          <p className="mt-1 flex flex-wrap gap-1 text-[10px] font-bold">
            <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-sky-800">Lasts {toyLifetime(c)} plays</span>
            {c.toyStyle === "wand" && <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-violet-800">Wand · drag it</span>}
            {c.toyStyle === "kicker" && <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-violet-800">Kicker</span>}
            {c.sound === "crinkle" && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-800">Crinkly</span>}
            {c.sound === "jingle" && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-800">Jingly</span>}
          </p>
        )}
        <p className="mt-1 text-xs font-semibold text-emerald-700">
          {[c.effect.fullness && `+${c.effect.fullness} hunger`, c.effect.happiness && `+${c.effect.happiness} happy`, c.effect.health && `+${c.effect.health} health`].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-xs text-orange-900/50">Owned: {state.inventory[c.id] ?? 0}</span>
          {free ? (
            freeWait > 0 ? (
              <span key="wait" className="free-wait rounded-xl bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200" title="Free food can be claimed once every 24 hours">
                ⏳ {waitLabel(freeWait)}
              </span>
            ) : (
              <button key="claim" className="btn free-ready bg-emerald-500 px-3 py-1.5 text-white hover:bg-emerald-600" disabled={busy === c.id} onClick={() => buy(c.id, c.name)}>
                Free
              </button>
            )
          ) : (
            <button className="btn-primary px-3 py-1.5" disabled={coins < c.price || busy === c.id} onClick={() => buy(c.id, c.name)}>
              🪙 {c.price}
            </button>
          )}
        </div>
      </div>
    );
  }

  function decorCard(d: Decoration) {
    const id = `decor:${d.id}`;
    const count = state.decor.filter((x) => x.itemId === d.id).length;
    return (
      <div key={d.id} className="card flex flex-col p-3">
        <div className="flex h-12 items-end"><DecorIcon item={d} size={d.pot ? "3rem" : d.flat ? "1.4rem" : d.art ? "2.75rem" : "1.875rem"} /></div>
        <p className="mt-1 font-extrabold leading-tight">{d.name}</p>
        <p className="text-xs text-orange-900/60">{d.description}</p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-xs text-orange-900/50">Owned: {count}</span>
          <button className="btn-primary px-3 py-1.5" disabled={coins < d.price || busy === id} onClick={() => buy(id, d.name)}>
            🪙 {d.price}
          </button>
        </div>
      </div>
    );
  }

  function surfaceCard(kind: "wallpaper" | "floor", s: Surface) {
    const id = `${kind}:${s.id}`;
    const equipped = state.profile[kind] === s.id;
    const wall = kind === "wallpaper" ? s : WALLPAPERS.find((w) => w.id === state.profile.wallpaper) ?? WALLPAPERS[0];
    const floor = kind === "floor" ? s : FLOORS.find((f) => f.id === state.profile.floor) ?? FLOORS[0];
    return (
      <div key={s.id} className={`card flex flex-col items-center p-3 ${equipped ? "ring-2 ring-plum" : ""}`}>
        <div className="relative h-20 w-full overflow-hidden rounded-xl ring-1 ring-orange-200" style={{ background: wall.background }} aria-hidden>
          <div className="absolute inset-x-0 bottom-0 h-[32%]" style={{ background: floor.background }} />
        </div>
        <p className="mt-1 text-center font-extrabold leading-tight">{s.season === "christmas" && "🎄 "}{s.name}</p>
        {s.exclusive && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600">Achievement reward</span>}
        <CosmeticButton id={id} price={s.price} owned={owns(id)} equipped={equipped} coins={coins} busy={busy === id} onBuy={() => buy(id, s.name)} onEquip={() => equip(id)} labels={["In use", "Use"]} exclusive={s.exclusive} />
      </div>
    );
  }

  function accessoryCard(a: Accessory) {
    const id = `accessory:${a.id}`;
    const equipped = state.profile.accessory === a.id;
    return (
      <div key={a.id} className={`card flex flex-col items-center p-3 ${equipped ? "ring-2 ring-plum" : ""}`}>
        <CatSprite coat={state.profile.coat} accessory={a.id} pose="sit" mood="content" size={96} />
        <p className="mt-1 text-center font-extrabold leading-tight">{a.emoji} {a.name}</p>
        {a.exclusive && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600">Achievement reward</span>}
        <CosmeticButton id={id} price={a.price} owned={owns(id)} equipped={equipped} coins={coins} busy={busy === id} onBuy={() => buy(id, a.name)} onEquip={() => equip(id)} exclusive={a.exclusive} />
      </div>
    );
  }
}

function waitLabel(ms: number) {
  const mins = Math.max(1, Math.floor(ms / 60_000));
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
}

function CosmeticButton(p: { id: string; price: number; owned: boolean; equipped: boolean; coins: number; busy: boolean; onBuy: () => void; onEquip: () => void; labels?: [string, string]; exclusive?: boolean }) {
  const [on, use] = p.labels ?? ["Wearing", "Wear"];
  if (p.equipped) return <span className="mt-2 rounded-xl bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-800">{on}</span>;
  if (p.owned) return <button className="btn mt-2 bg-plum px-3 py-1.5 text-white" disabled={p.busy} onClick={p.onEquip}>{use}</button>;
  if (p.exclusive) {
    const badge = achievementForReward(p.id);
    return (
      <span className="mt-2 rounded-xl bg-amber-50 px-2 py-1.5 text-center text-[11px] font-bold leading-tight text-amber-800 ring-1 ring-amber-200" title={badge?.description}>
        🔒 Earn {badge ? `${badge.emoji} ${badge.name}` : "a badge"}
      </span>
    );
  }
  return (
    <button className="btn-primary mt-2 px-3 py-1.5" disabled={p.coins < p.price || p.busy} onClick={p.onBuy}>
      🪙 {p.price}
    </button>
  );
}
