"use client";

import { useState, type RefObject } from "react";
import { DECORATIONS, type HabitatDecor } from "@/lib/game";
import Draggable from "./Draggable";
import type { Actions } from "./PurrApp";

/** Placed decorations: drag them anywhere; tap one to show "Put away". */
export default function DecorLayer({ decor, sceneRef, actions }: { decor: HabitatDecor[]; sceneRef: RefObject<HTMLDivElement | null>; actions: Actions }) {
  const [selected, setSelected] = useState<string | null>(null);

  async function putAway(id: string) {
    setSelected(null);
    await actions.call(`/api/decor/${id}`, "PATCH", { placed: false });
  }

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
            className={`z-[4] p-1 leading-none drop-shadow-md ${item.size} ${selected === d.id ? "rounded-xl ring-2 ring-plum/70" : ""}`}
          >
            <span aria-hidden>{item.emoji}</span>
            {selected === d.id && (
              <button
                type="button"
                data-no-drag
                onClick={() => putAway(d.id)}
                className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-orange-900 shadow ring-1 ring-orange-200"
              >
                Put away
              </button>
            )}
          </Draggable>
        );
      })}
    </>
  );
}
