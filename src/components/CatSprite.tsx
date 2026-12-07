import { ACCESSORIES, COATS } from "@/lib/game";

export type CatPose = "idle" | "walk" | "sit" | "sleep" | "purr" | "roll" | "eat" | "play" | "groom" | "angry" | "run" | "jump" | "kick" | "highfive" | "loaf" | "backflip" | "twirl";

type Props = {
  coat: string;
  accessory: string;
  pose: CatPose;
  mood: "thriving" | "content" | "hungry" | "sad" | "sick";
  size?: number;
  /** Growth stage: kittens have a bigger head and eyes, adults a fuller cheek ruff. */
  stage?: "kitten" | "young" | "adult";
};

export default function CatSprite({ coat, accessory, pose, mood, size = 160, stage = "adult" }: Props) {
  const c = COATS.find((x) => x.id === coat) ?? COATS[0];
  const acc = ACCESSORIES.find((a) => a.id === accessory)?.id ?? "none";
  const loaf = pose === "loaf";
  const kitten = stage === "kitten";
  const eyesClosed = pose === "sleep" || pose === "purr" || pose === "eat" || loaf;
  const sad = mood === "sad" || mood === "sick" || mood === "hungry";
  const lying = pose === "sleep" || pose === "kick" || loaf;
  const angry = pose === "angry";
  const sitting = pose === "sit" || pose === "groom" || pose === "eat" || pose === "purr" || pose === "highfive";

  return (
    <svg
      viewBox="0 0 200 160"
      width={size}
      height={size * 0.8}
      className={`pose-${pose} stage-${stage} overflow-visible`}
      aria-hidden="true"
    >
      <ellipse cx="100" cy="150" rx={lying ? 62 : 52} ry="7" fill="#000" opacity="0.12" />
      <g className="cat-spin">
        <g className="cat-body-bob">
          {/* tail */}
          <path
            className="cat-tail"
            d={loaf ? "M154 132 C 166 150, 128 154, 98 148" : lying ? "M150 128 C 175 130, 185 120, 178 106" : angry ? "M146 108 C 160 84, 158 56, 162 40" : "M146 112 C 172 104, 180 80, 168 62"}
            stroke={c.dark}
            strokeWidth={angry ? 18 : kitten ? 9 : stage === "adult" ? 12 : 11}
            fill="none"
            strokeLinecap="round"
          />
          {/* back legs */}
          {!lying && (
            <>
              <rect className="leg-b" x="128" y={sitting ? 122 : 116} width="13" height={sitting ? 24 : 32} rx="6" fill={c.dark} />
              <rect className="leg-a" x="140" y={sitting ? 122 : 116} width="13" height={sitting ? 24 : 32} rx="6" fill={c.body} />
            </>
          )}
          {/* body */}
          <ellipse
            cx={sitting ? 122 : 112}
            cy={lying ? 128 : sitting ? 116 : 112}
            rx={lying ? 52 : sitting ? 34 : 44}
            ry={lying ? 20 : sitting ? 32 : 25}
            fill={c.body}
          />
          <ellipse
            cx={sitting ? 112 : 104}
            cy={lying ? 136 : sitting ? 124 : 122}
            rx={lying ? 30 : 22}
            ry={lying ? 8 : 13}
            fill={c.belly}
          />
          {c.stripes && (
            <g stroke={c.dark} strokeWidth="5" strokeLinecap="round" opacity="0.8">
              <path d={`M112 ${lying ? 110 : 90} q 4 8 0 16`} fill="none" />
              <path d={`M126 ${lying ? 110 : 90} q 4 8 0 16`} fill="none" />
              <path d={`M140 ${lying ? 112 : 94} q 3 7 0 13`} fill="none" />
            </g>
          )}
          {c.id === "calico" && (
            <g>
              <ellipse cx="128" cy={lying ? 120 : 100} rx="14" ry="10" fill="#e07a3a" />
              <ellipse cx="104" cy={lying ? 118 : 104} rx="10" ry="8" fill="#3a3a46" />
            </g>
          )}
          {angry && (
            <path d="M92 90 l 6 -9 l 6 9 l 6 -9 l 6 9 l 6 -9 l 6 9 l 6 -9 l 6 9" stroke={c.dark} strokeWidth="3" fill="none" strokeLinejoin="round" />
          )}
          {/* bunny kicks: back legs pedal at the hugged toy */}
          {pose === "kick" && (
            <>
              <rect className="kick-leg kick-leg-b" x="148" y="116" width="13" height="36" rx="6" fill={c.body} />
              <rect className="kick-leg" x="134" y="118" width="13" height="36" rx="6" fill={c.dark} />
            </>
          )}
          {/* front legs */}
          {!lying && (
            <>
              <rect className="leg-a" x="80" y="116" width="13" height="32" rx="6" fill={c.dark} />
              {pose === "highfive" ? (
                <g className="paw-up">
                  <rect x="94" y="112" width="13" height="34" rx="6" fill={c.body} />
                  <ellipse cx="100.5" cy="144" rx="9" ry="7" fill={c.belly} />
                  <g fill="#f9a8b8">
                    <circle cx="100.5" cy="145" r="3" />
                    <circle cx="95" cy="139.5" r="1.8" />
                    <circle cx="100.5" cy="138" r="1.8" />
                    <circle cx="106" cy="139.5" r="1.8" />
                  </g>
                </g>
              ) : (
                <rect className="leg-b" x="94" y="116" width="13" height="32" rx="6" fill={c.body} />
              )}
            </>
          )}
          {loaf && (
            <g fill={c.belly}>
              <ellipse cx="84" cy="146" rx="9" ry="4.5" />
              <ellipse cx="100" cy="147" rx="9" ry="4.5" />
            </g>
          )}
          {acc === "bandana" && <path d="M58 92 L 96 92 L 78 112 Z" fill="#3b82f6" />}
          {/* head */}
          <g className="cat-head" transform={[loaf ? "translate(2 22)" : lying ? "translate(-6 28)" : "", kitten ? "translate(84 70) scale(1.14) translate(-84 -70)" : ""].join(" ").trim() || undefined}>
            {stage === "adult" && (
              <g fill={c.body}>
                <path d="M46 70 l -8 6 l 9 2 l -6 6 l 10 0 z" />
                <path d="M122 70 l 8 6 l -9 2 l 6 6 l -10 0 z" />
              </g>
            )}
            <g transform={angry ? "rotate(-38 62 46)" : undefined}>
              <path d="M48 52 L 54 20 L 72 42 Z" fill={c.id === "siamese" ? c.dark : c.body} />
              <path d="M54 46 L 57 30 L 66 42 Z" fill="#f9a8b8" />
            </g>
            <g transform={angry ? "rotate(38 110 46)" : undefined}>
              <path d="M104 42 L 116 18 L 120 52 Z" fill={c.id === "siamese" ? c.dark : c.body} />
              <path d="M108 42 L 115 28 L 116 48 Z" fill="#f9a8b8" />
            </g>
            <ellipse cx="84" cy="66" rx="40" ry="34" fill={c.body} />
            {c.id === "siamese" && <ellipse cx="84" cy="76" rx="22" ry="18" fill={c.dark} opacity="0.85" />}
            {c.id === "calico" && <ellipse cx="104" cy="54" rx="14" ry="12" fill="#e07a3a" />}
            {c.stripes && (
              <g stroke={c.dark} strokeWidth="4" strokeLinecap="round">
                <path d="M84 34 v10" />
                <path d="M74 36 v8" />
                <path d="M94 36 v8" />
              </g>
            )}
            {/* eyes */}
            {angry ? (
              <g>
                <ellipse cx="69" cy="66" rx="6.5" ry="4" fill="#2b2222" />
                <ellipse cx="99" cy="66" rx="6.5" ry="4" fill="#2b2222" />
                <g stroke="#2b2222" strokeWidth="3.5" strokeLinecap="round">
                  <path d="M58 54 l 18 7" />
                  <path d="M110 54 l -18 7" />
                </g>
              </g>
            ) : eyesClosed ? (
              <g stroke="#2b2222" strokeWidth="3" fill="none" strokeLinecap="round">
                <path d="M62 66 q 7 6 14 0" />
                <path d="M92 66 q 7 6 14 0" />
              </g>
            ) : (
              <g className="blink">
                <ellipse cx="69" cy="64" rx={kitten ? 7.5 : 6.5} ry={kitten ? 9.5 : 8} fill="#2b2222" />
                <ellipse cx="99" cy="64" rx={kitten ? 7.5 : 6.5} ry={kitten ? 9.5 : 8} fill="#2b2222" />
                <circle cx="71" cy="61" r="2.2" fill="#fff" />
                <circle cx="101" cy="61" r="2.2" fill="#fff" />
              </g>
            )}
            {sad && !eyesClosed && !angry && (
              <g stroke="#2b2222" strokeWidth="2.5" strokeLinecap="round">
                <path d="M60 52 l 14 4" />
                <path d="M108 52 l -14 4" />
              </g>
            )}
            {/* nose & mouth */}
            <path d="M80 76 h8 l -4 5 z" fill="#f4728a" />
            {angry ? (
              <g>
                <path d="M74 86 q 10 -6 20 0 q -10 12 -20 0 z" fill="#5b1d2a" />
                <path d="M77 86 l 2.5 5 l 2.5 -5.5 z M91 86 l -2.5 5 l -2.5 -5.5 z" fill="#fff" />
              </g>
            ) : (
            <path
              d={sad ? "M76 88 q 8 -5 16 0" : "M84 81 q -4 6 -9 3 M84 81 q 4 6 9 3"}
              stroke="#2b2222"
              strokeWidth="2.2"
              fill="none"
              strokeLinecap="round"
            />
            )}
            {(pose === "purr" || mood === "thriving") && (
              <g fill="#f9a8b8" opacity="0.7">
                <ellipse cx="60" cy="78" rx="6" ry="3.5" />
                <ellipse cx="108" cy="78" rx="6" ry="3.5" />
              </g>
            )}
            {/* whiskers */}
            <g stroke="#2b2222" strokeWidth="1.4" opacity="0.6" strokeLinecap="round">
              <path d="M58 78 l -20 -3" />
              <path d="M58 82 l -20 3" />
              <path d="M110 78 l 20 -3" />
              <path d="M110 82 l 20 3" />
            </g>
            {acc === "bow" && (
              <g transform="translate(104 28)">
                <path d="M0 0 l -12 -8 v16 z M0 0 l 12 -8 v16 z" fill="#e11d48" />
                <circle r="4" fill="#be123c" />
              </g>
            )}
            {acc === "wizard" && (
              <g>
                <path d="M60 36 L 86 -18 L 108 36 Z" fill="#4c1d95" />
                <ellipse cx="84" cy="36" rx="32" ry="6" fill="#5b21b6" />
                <circle cx="80" cy="12" r="3" fill="#fde047" />
                <circle cx="92" cy="24" r="2" fill="#fde047" />
              </g>
            )}
            {acc === "crown" && (
              <g>
                <path d="M62 34 L 66 12 L 76 26 L 84 8 L 92 26 L 102 12 L 106 34 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="2" />
                <circle cx="84" cy="28" r="3" fill="#ef4444" />
              </g>
            )}
            {acc === "goldcrown" && (
              <g>
                <path d="M58 36 L 62 8 L 74 24 L 84 2 L 94 24 L 106 8 L 110 36 Z" fill="#fde047" stroke="#a16207" strokeWidth="2" />
                <path d="M58 36 H110 V30 H58 Z" fill="#eab308" />
                <circle cx="84" cy="24" r="4" fill="#38bdf8" stroke="#0369a1" strokeWidth="1" />
                <circle cx="68" cy="28" r="2.5" fill="#f472b6" />
                <circle cx="100" cy="28" r="2.5" fill="#a78bfa" />
                <circle cx="62" cy="8" r="2.5" fill="#fff" />
                <circle cx="84" cy="2" r="2.5" fill="#fff" />
                <circle cx="106" cy="8" r="2.5" fill="#fff" />
              </g>
            )}
            {acc === "chefhat" && (
              <g>
                <path d="M64 36 V 22 H 104 V 36 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
                <path d="M64 24 C 50 22, 52 2, 68 6 C 70 -6, 98 -6, 100 6 C 116 2, 118 22, 104 24 Z" fill="#fff" stroke="#cbd5e1" strokeWidth="1.5" />
                <path d="M76 22 V 12 M92 22 V 12" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
                <path d="M64 31 H104" stroke="#f59e0b" strokeWidth="3" />
              </g>
            )}
            {acc === "medal" && (
              <g>
                <path d="M70 92 L 80 112 M98 92 L 88 112" stroke="#2563eb" strokeWidth="6" strokeLinecap="round" />
                <circle cx="84" cy="116" r="9" fill="#facc15" stroke="#a16207" strokeWidth="2" />
                <path d="M84 110 l2 4 4 .5 -3 3 .8 4 -3.8 -2 -3.8 2 .8 -4 -3 -3 4 -.5 z" fill="#fff7cc" />
              </g>
            )}
            {acc === "santa" && (
              <g>
                <path d="M58 36 Q 70 -6 116 0 Q 104 16 110 36 Z" fill="#dc2626" />
                <ellipse cx="84" cy="36" rx="31" ry="7" fill="#fff" />
                <circle cx="117" cy="2" r="7" fill="#fff" />
              </g>
            )}
            {acc === "elf" && (
              <g>
                <path d="M60 36 Q 66 2 38 -12 Q 92 0 108 36 Z" fill="#16a34a" />
                <path d="M54 32 H114 V40 H54 Z" fill="#dc2626" />
                <path d="M54 32 H62 V40 H54 Z M70 32 H78 V40 H70 Z M86 32 H94 V40 H86 Z M102 32 H110 V40 H102 Z" fill="#fff" />
                <circle cx="38" cy="-12" r="5" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
              </g>
            )}
            {acc === "antlers" && (
              <g stroke="#92400e" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M66 32 L 56 4 M60 16 L 46 10 M57 8 L 62 -6" />
                <path d="M102 32 L 112 4 M108 16 L 122 10 M111 8 L 106 -6" />
              </g>
            )}
            {acc === "xmasscarf" && (
              <g>
                <path d="M54 94 q 30 16 60 0" stroke="#dc2626" strokeWidth="11" fill="none" strokeLinecap="round" />
                <path d="M54 94 q 30 16 60 0" stroke="#16a34a" strokeWidth="11" fill="none" strokeDasharray="5 9" />
                <rect x="94" y="98" width="13" height="30" rx="3" fill="#dc2626" transform="rotate(-8 100 98)" />
                <path d="M94 110 h13 M94 120 h13" stroke="#16a34a" strokeWidth="4" transform="rotate(-8 100 98)" />
              </g>
            )}
            {(acc === "bell" || acc === "bandana") && acc === "bell" && (
              <g>
                <path d="M56 96 q 28 12 56 0" stroke="#dc2626" strokeWidth="6" fill="none" strokeLinecap="round" />
                <circle cx="84" cy="104" r="6" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
              </g>
            )}
          </g>
        </g>
      </g>
    </svg>
  );
}
