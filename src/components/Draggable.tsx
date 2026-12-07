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
  /** Size multiplier; with onScale the item can be resized by pinching, ctrl/trackpad wheel or +/- keys. */
  scale?: number;
  minScale?: number;
  maxScale?: number;
  onScale?: (scale: number) => Promise<boolean> | boolean;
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
export default function Draggable({
  pos, sceneRef, onDrop, onTap, label, maxY = 85, scale = 1, minScale = 0.4, maxScale = 2.5, onScale, className = "", style, children,
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; px: number; py: number; lx: number; ly: number; from: Pos; now: Pos; moved: boolean; slop: number } | null>(null);
  const frame = useRef(0);
  const keyPos = useRef<Pos | null>(null);
  const pinch = useRef<{ pts: Map<number, { x: number; y: number }>; d0: number; s0: number; now: number } | null>(null);
  const liveScale = useRef<number | null>(null);
  const wheelTimer = useRef(0);

  const clamp = (p: Pos): Pos => ({ x: Math.max(3, Math.min(97, p.x)), y: Math.max(0, Math.min(maxY, p.y)) });

  function paint(p: Pos) {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!el.current) return;
      el.current.style.left = `${p.x}%`;
      el.current.style.bottom = `${p.y}%`;
    });
  }

  const clampScale = (v: number) => Math.round(Math.max(minScale, Math.min(maxScale, v)) * 100) / 100;

  function paintScale(v: number) {
    liveScale.current = v;
    el.current?.style.setProperty("--s", String(v));
  }

  async function commitScale(v: number) {
    if (!onScale) return;
    const ok = await onScale(v);
    if (!ok) paintScale(scale);
    liveScale.current = null;
  }

  function lockScene(on: boolean) {
    if (sceneRef.current) sceneRef.current.style.touchAction = on ? "none" : "";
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

  // Pinch to resize: the second finger may land anywhere, so listen on the window while a drag is active.
  useEffect(() => {
    const node = el.current;
    if (!onScale || !node) return;
    const dist = (m: Map<number, { x: number; y: number }>) => {
      const [a, b] = [...m.values()];
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };
    const down = (e: PointerEvent) => {
      const g = drag.current;
      if (!g || pinch.current || e.pointerId === g.id) return;
      e.stopPropagation();
      e.preventDefault();
      const pts = new Map([[g.id, { x: g.lx, y: g.ly }], [e.pointerId, { x: e.clientX, y: e.clientY }]]);
      const s0 = liveScale.current ?? scale;
      pinch.current = { pts, d0: dist(pts), s0, now: s0 };
      node.setAttribute("data-dragging", "true");
    };
    const move = (e: PointerEvent) => {
      const pc = pinch.current;
      if (!pc || !pc.pts.has(e.pointerId)) return;
      e.preventDefault();
      pc.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pc.now = clampScale(pc.s0 * (dist(pc.pts) / pc.d0));
      paintScale(pc.now);
    };
    const up = (e: PointerEvent) => {
      const pc = pinch.current;
      if (!pc || !pc.pts.has(e.pointerId)) return;
      pinch.current = null;
      const g = drag.current;
      drag.current = null;
      node.removeAttribute("data-dragging");
      lockScene(false);
      if (g?.moved) void commit(g.now);
      if (pc.now !== scale) void commitScale(pc.now);
    };
    const wheel = (e: WheelEvent) => {
      // Trackpad pinches arrive as ctrl+wheel.
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const v = clampScale((liveScale.current ?? scale) * Math.exp(-e.deltaY * 0.01));
      paintScale(v);
      clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => void commitScale(v), 350);
    };
    // Safari (macOS trackpad / iOS) page-zoom gestures.
    let g0 = 1;
    const gStart = (e: Event) => {
      e.preventDefault();
      g0 = liveScale.current ?? scale;
    };
    const gChange = (e: Event) => {
      e.preventDefault();
      if (pinch.current) return;
      paintScale(clampScale(g0 * ((e as unknown as { scale: number }).scale || 1)));
    };
    const gEnd = (e: Event) => {
      e.preventDefault();
      if (!pinch.current && liveScale.current !== null && liveScale.current !== scale) void commitScale(liveScale.current);
    };
    const opts = { capture: true, passive: false } as const;
    window.addEventListener("pointerdown", down, opts);
    window.addEventListener("pointermove", move, opts);
    window.addEventListener("pointerup", up, opts);
    window.addEventListener("pointercancel", up, opts);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("gesturestart", gStart);
    node.addEventListener("gesturechange", gChange);
    node.addEventListener("gestureend", gEnd);
    return () => {
      window.removeEventListener("pointerdown", down, opts);
      window.removeEventListener("pointermove", move, opts);
      window.removeEventListener("pointerup", up, opts);
      window.removeEventListener("pointercancel", up, opts);
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("gesturestart", gStart);
      node.removeEventListener("gesturechange", gChange);
      node.removeEventListener("gestureend", gEnd);
    };
  });

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    if (onScale) lockScene(true);
    drag.current = {
      id: e.pointerId, px: e.clientX, py: e.clientY, lx: e.clientX, ly: e.clientY, from: pos, now: pos, moved: false,
      slop: e.pointerType === "mouse" ? TAP_SLOP_MOUSE : TAP_SLOP_TOUCH,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = drag.current;
    const rect = sceneRef.current?.getBoundingClientRect();
    if (!g || g.id !== e.pointerId || !rect) return;
    g.lx = e.clientX;
    g.ly = e.clientY;
    if (pinch.current) return;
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
    lockScene(false);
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
    } else if (onScale && ["+", "=", "-", "_"].includes(e.key)) {
      e.preventDefault();
      const v = clampScale((liveScale.current ?? scale) + (e.key === "+" || e.key === "=" ? 0.1 : -0.1));
      paintScale(v);
      void commitScale(v);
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
      aria-label={`${label}. Drag or use the arrow keys to move it.${onScale ? " Pinch or press + and − to resize it." : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onLostPointerCapture={(e) => end(e, true)}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`draggable absolute -translate-x-1/2 cursor-grab outline-none focus-visible:ring-2 focus-visible:ring-plum ${className}`}
      style={{ left: `${pos.x}%`, bottom: `${pos.y}%`, ...(onScale ? { "--s": scale } : {}), ...style } as CSSProperties}
    >
      {children}
    </div>
  );
}
