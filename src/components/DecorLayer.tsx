"use client";

import { useState, type RefObject } from "react";
import { DECORATIONS, DECOR_SCALE_MAX, DECOR_SCALE_MIN, clampDecorScale, type HabitatDecor } from "@/lib/game";
import DecorIcon from "./DecorIcon";
import Draggable from "./Draggable";
import type { Actions } from "./PurrApp";

/** Placed decorations: drag them anywhere, pinch to resize; tap one for size buttons and "Put away". */
export default function DecorLayer({ decor, sceneRef, actions }: { decor: HabitatDecor[]; sceneRef: RefObject<HTMLDivElement | null>; actions: Actions }) {
  const [selected, setSelected] = useState<string | null>(null);

  async function putAway(id: string) {
    setSelected(null);
    await actions.call(`/api/decor/${id}`, "PATCH", { placed: false });
  }

  const resize = async (id: string, scale: number) => (await actions.call(`/api/decor/${id}`, "PATCH", { scale })) !== null;

  return (
    <>
      {decor.filter((d) => d.placed).map((d) => {
        const item = DECORATIONS.find((x) => x.id === d.itemId);
        if (!item) return null;
        return (
          <Draggable
            key={d.id}
            pos={{ x: d.x, y: d.y }}
            sceneRef={sceneRef}
            label={item.name}
            onDrop={async (pos) => {
              setSelected(null);
              return (await actions.call(`/api/decor/${d.id}`, "PATCH", pos)) !== null;
            }}
            onTap={() => setSelected((s) => (s === d.id ? null : d.id))}
            scale={d.scale}
            minScale={DECOR_SCALE_MIN}
            maxScale={DECOR_SCALE_MAX}
            onScale={(scale) => resize(d.id, scale)}
            maxY={item.flat ? 22 : undefined}
            className={`${item.flat ? "z-[1]" : "z-[4]"} p-1 leading-none drop-shadow-md ${selected === d.id ? "z-[25] rounded-xl ring-2 ring-plum/70" : ""}`}
          >
            <DecorIcon item={item} size={`calc(${item.px}px * var(--s, 1))`} />
            {selected === d.id && (
              <span
                data-no-drag
                className="absolute bottom-full left-1/2 mb-1 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-white p-1 text-[11px] font-bold text-orange-900 shadow ring-1 ring-orange-200"
              >
                <button type="button" aria-label="Make smaller" disabled={d.scale <= DECOR_SCALE_MIN} onClick={() => resize(d.id, clampDecorScale(d.scale - 0.15))} className="h-6 w-6 rounded-full bg-orange-100 text-sm disabled:opacity-40">−</button>
                <span className="w-9 text-center tabular-nums">{Math.round(d.scale * 100)}%</span>
                <button type="button" aria-label="Make bigger" disabled={d.scale >= DECOR_SCALE_MAX} onClick={() => resize(d.id, clampDecorScale(d.scale + 0.15))} className="h-6 w-6 rounded-full bg-orange-100 text-sm disabled:opacity-40">+</button>
                <button type="button" onClick={() => putAway(d.id)} className="rounded-full px-2 py-1">Put away</button>
              </span>
            )}
          </Draggable>
        );
      })}
    </>
  );
}
