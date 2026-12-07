"use client";

import { useRef, useState, type RefObject } from "react";
import { DECORATIONS, type HabitatDecor } from "@/lib/game";
import type { Actions } from "./PurrApp";

type Pos = { x: number; y: number };
const MIN_X = 3;
const MAX_X = 97;
const MAX_Y = 85;

const clampPos = (p: Pos): Pos => ({
  x: Math.max(MIN_X, Math.min(MAX_X, p.x)),
  y: Math.max(0, Math.min(MAX_Y, p.y)),
});

/** Placed decorations; drag (or focus + arrow keys) to move them anywhere in the habitat. */
export default function DecorLayer({ decor, sceneRef, actions }: { decor: HabitatDecor[]; sceneRef: RefObject<HTMLDivElement | null>; actions: Actions }) {
  const [local, setLocal] = useState<Record<string, Pos>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<{ id: string; pointer: number; px: number; py: number; from: Pos; moved: boolean } | null>(null);

  const posOf = (d: HabitatDecor) => local[d.id] ?? { x: d.x, y: d.y };

  async function save(id: string, pos: Pos) {
    await actions.call(`/api/decor/${id}`, "PATCH", pos);
    setLocal((l) => {
      const next = { ...l };
      delete next[id];
      return next;
    });
  }

  async function putAway(id: string) {
    setSelected(null);
    await actions.call(`/api/decor/${id}`, "PATCH", { placed: false });
  }

  function onPointerDown(e: React.PointerEvent, d: HabitatDecor) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id: d.id, pointer: e.pointerId, px: e.clientX, py: e.clientY, from: posOf(d), moved: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = drag.current;
    const rect = sceneRef.current?.getBoundingClientRect();
    if (!g || g.pointer !== e.pointerId || !rect) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    if (!g.moved) {
      g.moved = true;
      setDragging(g.id);
      setSelected(null);
    }
    const pos = clampPos({ x: g.from.x + (dx / rect.width) * 100, y: g.from.y - (dy / rect.height) * 100 });
    setLocal((l) => ({ ...l, [g.id]: pos }));
  }

  function onPointerUp(e: React.PointerEvent) {
    const g = drag.current;
    if (!g || g.pointer !== e.pointerId) return;
    drag.current = null;
    setDragging(null);
    if (g.moved) {
      const pos = local[g.id];
      if (pos) void save(g.id, pos);
    } else {
      setSelected((s) => (s === g.id ? null : g.id));
    }
  }

  function onKeyDown(e: React.KeyboardEvent, d: HabitatDecor) {
    const step = e.shiftKey ? 8 : 2;
    const delta: Record<string, Pos> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: step }, ArrowDown: { x: 0, y: -step } };
    if (delta[e.key]) {
      e.preventDefault();
      const p = posOf(d);
      setLocal((l) => ({ ...l, [d.id]: clampPos({ x: p.x + delta[e.key].x, y: p.y + delta[e.key].y }) }));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void putAway(d.id);
    }
  }

  function onKeyUp(e: React.KeyboardEvent, d: HabitatDecor) {
    if (e.key.startsWith("Arrow") && local[d.id]) void save(d.id, local[d.id]);
  }

  return (
    <>
      {decor.filter((d) => d.placed).map((d) => {
        const item = DECORATIONS.find((x) => x.id === d.itemId);
        if (!item) return null;
        const pos = posOf(d);
        const isDragging = dragging === d.id;
        return (
          <div
            key={d.id}
            role="button"
            tabIndex={0}
            aria-label={`${item.name}. Drag or use arrow keys to move it; press Delete to put it away.`}
            title={`${item.name} · drag to move`}
            onPointerDown={(e) => onPointerDown(e, d)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={(e) => onKeyDown(e, d)}
            onKeyUp={(e) => onKeyUp(e, d)}
            onBlur={() => setSelected((s) => (s === d.id ? null : s))}
            className={`decor absolute -translate-x-1/2 leading-none outline-none focus-visible:ring-2 focus-visible:ring-plum ${item.size} ${
              isDragging ? "z-30 scale-110 cursor-grabbing drop-shadow-xl" : "z-[4] cursor-grab drop-shadow-md"
            } ${selected === d.id ? "rounded-xl ring-2 ring-plum/70" : ""}`}
            style={{ left: `${pos.x}%`, bottom: `${pos.y}%`, touchAction: "none" }}
          >
            <span aria-hidden>{item.emoji}</span>
            {selected === d.id && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => putAway(d.id)}
                className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-orange-900 shadow ring-1 ring-orange-200"
              >
                Put away
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
