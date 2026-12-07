import { FLOORS, WALLPAPERS } from "@/lib/game";
import CatSprite from "./CatSprite";

/** Small preview of an achievement's exclusive cosmetic. */
export default function RewardPreview({ reward, coat, locked }: { reward: string; coat: string; locked: boolean }) {
  const [kind, id] = reward.split(":");
  const dim = locked ? "opacity-50 grayscale-[60%]" : "";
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

