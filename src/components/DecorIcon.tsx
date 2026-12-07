import type { ReactNode } from "react";
import type { Decoration } from "@/lib/game";

/** A decoration's picture. `size` is any CSS length (the picture's height); potted plants get a clay pot. */
export default function DecorIcon({ item, size }: { item: Decoration; size: string }) {
  if (item.art && item.art !== "palm") {
    const art = ART[item.art];
    return (
      <svg aria-hidden viewBox={art.viewBox} className="block overflow-visible" style={{ height: size, width: `calc(${size} * ${art.aspect})` }}>
        {art.draw}
      </svg>
    );
  }
  if (!item.pot) return <span aria-hidden className="block leading-none" style={{ fontSize: size }}>{item.emoji}</span>;
  return (
    <span aria-hidden className="flex flex-col items-center leading-none" style={{ fontSize: size }}>
      {item.art === "palm" ? (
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

const ART: Record<Exclude<NonNullable<Decoration["art"]>, "palm">, { viewBox: string; aspect: number; draw: ReactNode }> = {
  fireplace: {
    viewBox: "0 0 120 110",
    aspect: 120 / 110,
    draw: (
      <g>
        <rect x="2" y="6" width="116" height="12" rx="3" fill="#7c4a2d" />
        <rect x="10" y="18" width="100" height="92" fill="#b4533a" />
        <g stroke="#8f3d29" strokeWidth="1.5" opacity="0.7">
          <path d="M10 33 H110 M10 48 H110 M10 63 H110 M10 78 H110 M10 93 H110" />
          <path d="M35 18 V33 M70 18 V33 M52 33 V48 M88 33 V48 M30 48 V63 M95 48 V63 M20 63 V78 M100 63 V78 M28 78 V93 M92 78 V93 M22 93 V110 M98 93 V110" />
        </g>
        <path d="M30 110 V62 Q 60 36 90 62 V110 Z" fill="#2b1d1a" />
        <g className="flame">
          <path d="M60 104 C 40 100, 42 80, 52 70 C 52 80, 58 82, 58 74 C 58 64, 64 58, 66 52 C 70 64, 82 74, 76 92 C 74 100, 68 104, 60 104 Z" fill="#f97316" />
          <path d="M60 104 C 50 102, 50 90, 56 84 C 57 90, 61 90, 62 84 C 66 88, 72 96, 66 102 Z" fill="#fde047" />
        </g>
        <rect x="38" y="100" width="44" height="7" rx="3.5" fill="#6b4226" transform="rotate(-6 60 103)" />
        <rect x="38" y="100" width="44" height="7" rx="3.5" fill="#7c4f2e" transform="rotate(6 60 103)" />
        <rect x="6" y="104" width="108" height="6" rx="2" fill="#57534e" />
      </g>
    ),
  },
  "rug-braided": {
    viewBox: "0 0 160 50",
    aspect: 3.2,
    draw: (
      <g>
        <ellipse cx="80" cy="25" rx="79" ry="24" fill="#c2410c" />
        <ellipse cx="80" cy="25" rx="66" ry="20" fill="#f59e0b" />
        <ellipse cx="80" cy="25" rx="52" ry="15.5" fill="#0f766e" />
        <ellipse cx="80" cy="25" rx="38" ry="11" fill="#fde68a" />
        <ellipse cx="80" cy="25" rx="22" ry="6.5" fill="#c2410c" />
        <ellipse cx="80" cy="25" rx="79" ry="24" fill="none" stroke="#7c2d12" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.5" />
      </g>
    ),
  },
  "rug-runner": {
    viewBox: "0 0 200 40",
    aspect: 5,
    draw: (
      <g>
        <rect x="6" y="2" width="188" height="36" rx="3" fill="#1d4ed8" />
        <rect x="6" y="8" width="188" height="5" fill="#fef3c7" />
        <rect x="6" y="18" width="188" height="4" fill="#f87171" />
        <rect x="6" y="27" width="188" height="5" fill="#fef3c7" />
        <path d="M6 4 h-5 M6 10 h-5 M6 16 h-5 M6 22 h-5 M6 28 h-5 M6 34 h-5 M194 4 h5 M194 10 h5 M194 16 h5 M194 22 h5 M194 28 h5 M194 34 h5" stroke="#fef3c7" strokeWidth="2" strokeLinecap="round" />
      </g>
    ),
  },
  "rug-shag": {
    viewBox: "0 0 160 50",
    aspect: 3.2,
    draw: (
      <g>
        <path d="M6 25 C 6 2, 154 2, 154 25 C 154 48, 6 48, 6 25 Z" fill="#f9a8d4" />
        <g stroke="#ec4899" strokeWidth="2.2" strokeLinecap="round" opacity="0.55">
          {Array.from({ length: 34 }, (_, i) => {
            const x = 14 + (i % 17) * 8;
            const y = i < 17 ? 16 : 32;
            return <path key={i} d={`M${x} ${y} l ${i % 2 ? 2 : -2} 5`} />;
          })}
        </g>
        <g stroke="#f9a8d4" strokeWidth="4" strokeLinecap="round">
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2;
            const x = 80 + Math.cos(a) * 74;
            const y = 25 + Math.sin(a) * 21;
            return <path key={i} d={`M${x.toFixed(1)} ${y.toFixed(1)} l ${(Math.cos(a) * 5).toFixed(1)} ${(Math.sin(a) * 3).toFixed(1)}`} />;
          })}
        </g>
      </g>
    ),
  },
  "rug-cat": {
    viewBox: "0 0 150 60",
    aspect: 2.5,
    draw: (
      <g>
        <path d="M34 22 L 40 0 L 58 14 Z M116 22 L 110 0 L 92 14 Z" fill="#a1a1aa" />
        <path d="M40 18 L 42 7 L 52 14 Z M110 18 L 108 7 L 98 14 Z" fill="#f9a8b8" />
        <ellipse cx="75" cy="36" rx="72" ry="23" fill="#a1a1aa" />
        <ellipse cx="75" cy="36" rx="64" ry="19" fill="none" stroke="#e4e4e7" strokeWidth="2" strokeDasharray="4 4" />
        <ellipse cx="55" cy="32" rx="5" ry="6" fill="#3f3f46" />
        <ellipse cx="95" cy="32" rx="5" ry="6" fill="#3f3f46" />
        <path d="M71 40 h8 l -4 4 z" fill="#f4728a" />
        <path d="M75 44 q -4 5 -9 2 M75 44 q 4 5 9 2" stroke="#3f3f46" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M40 40 l -22 -3 M40 44 l -22 3 M110 40 l 22 -3 M110 44 l 22 3" stroke="#52525b" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    ),
  },
  "rug-persian": {
    viewBox: "0 0 160 52",
    aspect: 160 / 52,
    draw: (
      <g>
        <rect x="6" y="2" width="148" height="48" rx="2" fill="#991b1b" />
        <rect x="12" y="7" width="136" height="38" fill="none" stroke="#fbbf24" strokeWidth="3" />
        <rect x="18" y="12" width="124" height="28" fill="#1e3a8a" />
        <path d="M80 14 L 112 26 L 80 38 L 48 26 Z" fill="#b91c1c" stroke="#fbbf24" strokeWidth="2" />
        <path d="M80 20 L 96 26 L 80 32 L 64 26 Z" fill="#fbbf24" />
        <g fill="#fbbf24">
          <circle cx="28" cy="26" r="3.5" /><circle cx="132" cy="26" r="3.5" />
          <circle cx="40" cy="18" r="2" /><circle cx="40" cy="34" r="2" /><circle cx="120" cy="18" r="2" /><circle cx="120" cy="34" r="2" />
        </g>
        <path d="M6 6 h-5 M6 14 h-5 M6 22 h-5 M6 30 h-5 M6 38 h-5 M6 46 h-5 M154 6 h5 M154 14 h5 M154 22 h5 M154 30 h5 M154 38 h5 M154 46 h5" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" />
      </g>
    ),
  },
};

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
