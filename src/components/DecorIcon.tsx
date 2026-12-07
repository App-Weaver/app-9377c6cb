import type { Decoration } from "@/lib/game";

/** A decoration's picture. `size` is any CSS length; potted plants get a clay pot. */
export default function DecorIcon({ item, size }: { item: Decoration; size: string }) {
  if (!item.pot) return <span aria-hidden className="block leading-none" style={{ fontSize: size }}>{item.emoji}</span>;
  return (
    <span aria-hidden className="flex flex-col items-center leading-none" style={{ fontSize: size }}>
      <span className="relative z-0 block" style={{ fontSize: "0.76em", marginBottom: "-0.12em" }}>{item.emoji}</span>
      <svg viewBox="0 0 60 40" className="relative z-[1]" style={{ width: "0.48em", height: "0.32em" }}>
        <path d="M10 12 H50 L45 40 H15 Z" fill="#e2733d" />
        <path d="M10 12 H50 L49 17 H11 Z" fill="#9a3412" opacity="0.35" />
        <rect x="4" y="2" width="52" height="11" rx="3" fill="#c2552a" />
        <path d="M20 22 q 10 4 20 0" stroke="#fde6c8" strokeWidth="2" fill="none" opacity="0.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}
