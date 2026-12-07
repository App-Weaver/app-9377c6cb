import { FLOORS, GOLDEN_BOWL, WALLPAPERS } from "@/lib/game";
import CatSprite from "./CatSprite";

/** Small preview of an achievement's exclusive cosmetic. */
export default function RewardPreview({ reward, coat, locked }: { reward: string; coat: string; locked: boolean }) {
  const [kind, id] = reward.split(":");
  const dim = locked ? "opacity-50 grayscale-[60%]" : "";
  if (reward === GOLDEN_BOWL) return <span className={`shrink-0 ${dim}`} aria-hidden><GoldenBowlIcon /></span>;
  if (kind === "coat" || kind === "accessory") {
    return (
      <span className={`shrink-0 ${dim}`} aria-hidden>
        <CatSprite coat={kind === "coat" ? id : coat} accessory={kind === "accessory" ? id : "none"} pose="sit" mood="content" size={52} />
      </span>
    );
  }
  const surface = (kind === "wallpaper" ? WALLPAPERS : FLOORS).find((s) => s.id === id);
  return <span className={`h-10 w-12 shrink-0 rounded-lg ring-1 ring-amber-300 ${dim}`} style={{ background: surface?.background }} aria-hidden />;
}

export function GoldenBowlIcon({ label }: { label?: string }) {
  return (
    <span className="relative block h-7 w-16" role={label ? "img" : undefined} aria-label={label}>
      <span className="absolute inset-x-0 top-0 h-2.5 rounded-[50%] bg-amber-200 ring-2 ring-amber-500" />
      <span className="absolute inset-x-1 bottom-0 top-1 overflow-hidden rounded-b-[2rem] bg-gradient-to-b from-amber-300 via-yellow-400 to-amber-600 shadow-md">
        <span className="bowl-gleam absolute inset-y-0 w-3 bg-white/60" />
      </span>
      <span className="absolute inset-x-3 top-3.5 text-center text-[9px] font-black tracking-wider text-amber-900/80">★ ★ ★</span>
    </span>
  );
}
