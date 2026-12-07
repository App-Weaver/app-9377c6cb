"use client";

import { useState } from "react";
import { ACCESSORIES, COATS, CONSUMABLES, DECORATIONS, FREE_COSMETICS, type AppState } from "@/lib/game";
import CatSprite from "./CatSprite";
import type { Actions } from "./PurrApp";

export default function Store({ state, actions }: { state: AppState; actions: Actions }) {
  const [busy, setBusy] = useState<string | null>(null);
  const coins = state.profile.coins;
  const owns = (id: string) => FREE_COSMETICS.includes(id) || state.owned.includes(id);

  async function buy(itemId: string, name: string) {
    setBusy(itemId);
    const res = await actions.call("/api/store/buy", "POST", { itemId });
    setBusy(null);
    if (!res) return;
    if (itemId.startsWith("decor:")) {
      actions.toast(res.placed ? `${name} is in your habitat. Drag it anywhere!` : `Bought ${name}! It's in storage until you make room.`, "success");
    } else actions.toast(`Bought ${name}!`, "success");
  }

  async function equip(itemId: string) {
    setBusy(itemId);
    await actions.call("/api/cosmetics/equip", "POST", { itemId });
    setBusy(null);
  }

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <div className="card flex items-center justify-between p-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-orange-900/50">Your wallet</p>
          <p className="text-2xl font-black text-amber-700">🪙 {coins}</p>
        </div>
        <p className="max-w-[55%] text-right text-sm text-orange-900/70">Complete chores to earn more coins. Items go to your habitat inventory.</p>
      </div>

      {(["food", "toy", "care"] as const).map((kind) => (
        <section key={kind}>
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">
            {kind === "food" ? "🍽️ Food" : kind === "toy" ? "🧸 Toys" : "💖 Care"}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {CONSUMABLES.filter((c) => c.kind === kind).map((c) => (
              <div key={c.id} className="card flex flex-col p-3">
                <div className="text-3xl">{c.emoji}</div>
                <p className="mt-1 font-extrabold leading-tight">{c.name}</p>
                <p className="text-xs text-orange-900/60">{c.description}</p>
                <p className="mt-1 text-xs font-semibold text-emerald-700">
                  {[c.effect.fullness && `+${c.effect.fullness} hunger`, c.effect.happiness && `+${c.effect.happiness} happy`, c.effect.health && `+${c.effect.health} health`].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-auto flex items-center justify-between pt-2">
                  <span className="text-xs text-orange-900/50">Owned: {state.inventory[c.id] ?? 0}</span>
                  <button className="btn-primary px-3 py-1.5" disabled={coins < c.price || busy === c.id} onClick={() => buy(c.id, c.name)}>
                    🪙 {c.price}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section>
        <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🪴 Decorations</h2>
        <p className="-mt-1 mb-2 text-xs text-orange-900/60">Placed straight into the habitat. Drag them wherever you like.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {DECORATIONS.map((d) => {
            const id = `decor:${d.id}`;
            const count = state.decor.filter((x) => x.itemId === d.id).length;
            return (
              <div key={d.id} className="card flex flex-col p-3">
                <div className="text-3xl">{d.emoji}</div>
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
          })}
        </div>
      </section>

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
                <CosmeticButton id={id} price={c.price} owned={owns(id)} equipped={equipped} coins={coins} busy={busy === id} onBuy={() => buy(id, c.name)} onEquip={() => equip(id)} />
              </div>
            );
          })}
        </div>
      </section>

      <section className="pb-4">
        <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-orange-900/60">🎀 Accessories</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {ACCESSORIES.map((a) => {
            const id = `accessory:${a.id}`;
            const equipped = state.profile.accessory === a.id;
            return (
              <div key={a.id} className={`card flex flex-col items-center p-3 ${equipped ? "ring-2 ring-plum" : ""}`}>
                <CatSprite coat={state.profile.coat} accessory={a.id} pose="sit" mood="content" size={96} />
                <p className="mt-1 text-center font-extrabold leading-tight">{a.emoji} {a.name}</p>
                <CosmeticButton id={id} price={a.price} owned={owns(id)} equipped={equipped} coins={coins} busy={busy === id} onBuy={() => buy(id, a.name)} onEquip={() => equip(id)} />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function CosmeticButton(p: { id: string; price: number; owned: boolean; equipped: boolean; coins: number; busy: boolean; onBuy: () => void; onEquip: () => void }) {
  if (p.equipped) return <span className="mt-2 rounded-xl bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-800">Wearing</span>;
  if (p.owned) return <button className="btn mt-2 bg-plum px-3 py-1.5 text-white" disabled={p.busy} onClick={p.onEquip}>Wear</button>;
  return (
    <button className="btn-primary mt-2 px-3 py-1.5" disabled={p.coins < p.price || p.busy} onClick={p.onBuy}>
      🪙 {p.price}
    </button>
  );
}
