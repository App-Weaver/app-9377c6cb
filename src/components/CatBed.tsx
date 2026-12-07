/** A plush cat bed drawn under the sleeping cat: the back rim sits behind the cat, the front lip in front. */
export default function CatBed({ part }: { part: "back" | "front" }) {
  return (
    <svg
      viewBox="0 0 150 50"
      width={150}
      height={50}
      className={`cat-bed pointer-events-none absolute bottom-[-10px] left-[14px] ${part === "front" ? "z-[2]" : "z-0"}`}
      aria-hidden
    >
      {part === "back" ? (
        <g>
          <ellipse cx="75" cy="44" rx="70" ry="6" fill="#000" opacity="0.12" />
          <ellipse cx="75" cy="28" rx="72" ry="20" fill="#7c3aed" />
          <ellipse cx="75" cy="26" rx="66" ry="16" fill="#a78bfa" />
          <ellipse cx="75" cy="30" rx="54" ry="11" fill="#ede9fe" />
          <ellipse cx="75" cy="31" rx="46" ry="7" fill="#ddd6fe" />
        </g>
      ) : (
        <g>
          <path d="M3 30 C 6 46, 144 46, 147 30 C 140 40, 10 40, 3 30 Z" fill="#8b5cf6" />
          <path d="M14 38 C 50 46, 100 46, 136 38" stroke="#ede9fe" strokeWidth="1.5" strokeDasharray="3 4" fill="none" opacity="0.8" />
        </g>
      )}
    </svg>
  );
}
