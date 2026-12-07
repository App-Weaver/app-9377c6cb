import type { Decoration } from "@/lib/game";

/** A decoration's picture. `size` is any CSS length; potted plants get a clay pot. */
export default function DecorIcon({ item, size }: { item: Decoration; size: string }) {
  if (!item.pot) return <span aria-hidden className="block leading-none" style={{ fontSize: size }}>{item.emoji}</span>;
  return (
    <span aria-hidden className="flex flex-col items-center leading-none" style={{ fontSize: size }}>
      {item.id === "palm" ? (
        <PalmTree />
      ) : (
        <span className="relative z-0 block" style={{ fontSize: "0.76em", marginBottom: "-0.12em" }}>{item.emoji}</span>
      )}
      <svg viewBox="0 0 60 40" className="relative z-[1]" style={{ width: "0.48em", height: "0.32em" }}>
        <path d="M10 12 H50 L45 40 H15 Z" fill="#e2733d" />
        <path d="M10 12 H50 L49 17 H11 Z" fill="#9a3412" opacity="0.35" />
        <rect x="4" y="2" width="52" height="11" rx="3" fill="#c2552a" />
        <path d="M20 22 q 10 4 20 0" stroke="#fde6c8" strokeWidth="2" fill="none" opacity="0.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Drawn palm whose trunk rises from the exact center, so it sits in the middle of its pot (emoji palms lean off to one side). */
function PalmTree() {
  return (
    <svg viewBox="0 0 100 100" className="relative z-0 block" style={{ width: "0.76em", height: "0.76em", marginBottom: "-0.1em" }}>
      <path d="M45 100 C 46 78, 48 58, 47 40 L 53 40 C 52 58, 54 78, 55 100 Z" fill="#9a6b3f" />
      <path d="M46 88 H54 M46.5 76 H53.5 M47 64 H53 M47 52 H53" stroke="#6f4a28" strokeWidth="2" strokeLinecap="round" />
      <path d="M50 40 C 38 40, 24 50, 18 64 C 28 54, 38 48, 50 43 Z" fill="#2f7d3a" />
      <path d="M50 40 C 62 40, 76 50, 82 64 C 72 54, 62 48, 50 43 Z" fill="#2f7d3a" />
      <path d="M50 38 C 36 22, 16 24, 4 40 C 18 32, 34 34, 50 41 Z" fill="#3f9d4a" />
      <path d="M50 38 C 64 22, 84 24, 96 40 C 82 32, 66 34, 50 41 Z" fill="#3f9d4a" />
      <path d="M50 38 C 42 18, 28 8, 14 10 C 28 16, 38 26, 48 40 Z" fill="#4cb35a" />
      <path d="M50 38 C 58 18, 72 8, 86 10 C 72 16, 62 26, 52 40 Z" fill="#4cb35a" />
      <circle cx="46" cy="43" r="3.6" fill="#6b4423" />
      <circle cx="54" cy="43" r="3.6" fill="#6b4423" />
    </svg>
  );
}
