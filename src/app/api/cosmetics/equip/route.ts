import { db } from "@/lib/db";
import { FREE_COSMETICS, findCosmetic } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const cosmetic = findCosmetic(itemId);
  if (!cosmetic) throw new HttpError(404, "Item not found.");
  const { kind, id } = cosmetic;
  const sql = await db();
  if (!FREE_COSMETICS.includes(itemId)) {
    const [owned] = await sql`SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id} AND item_id = ${itemId}`;
    if (!owned) throw new HttpError(403, "Buy this item in the store first.");
  }
  await sql`
    UPDATE profiles SET
      coat = CASE WHEN ${kind} = 'coat' THEN ${id} ELSE coat END,
      accessory = CASE WHEN ${kind} = 'accessory' THEN ${id} ELSE accessory END,
      wallpaper = CASE WHEN ${kind} = 'wallpaper' THEN ${id} ELSE wallpaper END,
      floor = CASE WHEN ${kind} = 'floor' THEN ${id} ELSE floor END
    WHERE user_id = ${user.id}`;
  return null;
});
