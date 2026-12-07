"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Pos } from "@/lib/game";

type Props = {
  pos: Pos;
  sceneRef: RefObject<HTMLDivElement | null>;
  /** Saves the new position; resolve false to snap back. */
  onDrop: (pos: Pos) => Promise<boolean> | boolean;
  onTap?: () => void;
  label: string;
  maxY?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

const TAP_SLOP_MOUSE = 4;
const TAP_SLOP_TOUCH = 10;

/**
 * Something in the habitat that can be dragged with mouse, pen or touch (pointer events with
 * pointer capture), or moved with the arrow keys. Short taps call onTap.
 */
export default function Draggable({ pos, sceneRef, onDrop, onTap, label, maxY = 85, className = "", style, children }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; px: number; py: number; from: Pos; now: Pos; moved: boolean; slop: number } | null>(null);
  const frame = useRef(0);
  const keyPos = useRef<Pos | null>(null);

  const clamp = (p: Pos): Pos => ({ x: Math.max(3, Math.min(97, p.x)), y: Math.max(0, Math.min(maxY, p.y)) });

  function paint(p: Pos) {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!el.current) return;
      el.current.style.left = `${p.x}%`;
      el.current.style.bottom = `${p.y}%`;
    });
  }

  async function commit(p: Pos) {
    const ok = await onDrop({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
    if (!ok) paint(pos);
  }

  // iOS Safari can still scroll the page during a drag; block touchmove while dragging.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const block = (e: TouchEvent) => {
      if (drag.current) e.preventDefault();
    };
    node.addEventListener("touchmove", block, { passive: false });
    return () => node.removeEventListener("touchmove", block);
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    drag.current = {
      id: e.pointerId, px: e.clientX, py: e.clientY, from: pos, now: pos, moved: false,
      slop: e.pointerType === "mouse" ? TAP_SLOP_MOUSE : TAP_SLOP_TOUCH,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = drag.current;
    const rect = sceneRef.current?.getBoundingClientRect();
    if (!g || g.id !== e.pointerId || !rect) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < g.slop) return;
      g.moved = true;
      el.current?.setAttribute("data-dragging", "true");
    }
    g.now = clamp({ x: g.from.x + (dx / rect.width) * 100, y: g.from.y - (dy / rect.height) * 100 });
    paint(g.now);
  }

  function end(e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    el.current?.removeAttribute("data-dragging");
    if (g.moved) void commit(g.now);
    else if (!cancelled) onTap?.();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 8 : 2;
    const moves: Record<string, Pos> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: step }, ArrowDown: { x: 0, y: -step } };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      const base = keyPos.current ?? pos;
      keyPos.current = clamp({ x: base.x + m.x, y: base.y + m.y });
      paint(keyPos.current);
    } else if ((e.key === "Enter" || e.key === " ") && onTap) {
      e.preventDefault();
      onTap();
    }
  }

  function onKeyUp(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key.startsWith("Arrow") && keyPos.current) {
      const p = keyPos.current;
      keyPos.current = null;
      void commit(p);
    }
  }

  return (
    <div
      ref={el}
      role="button"
      tabIndex={0}
      aria-label={`${label}. Drag or use the arrow keys to move it.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onLostPointerCapture={(e) => end(e, true)}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`draggable absolute -translate-x-1/2 cursor-grab outline-none focus-visible:ring-2 focus-visible:ring-plum ${className}`}
      style={{ left: `${pos.x}%`, bottom: `${pos.y}%`, ...style }}
    >
      {children}
    </div>
  );
}
