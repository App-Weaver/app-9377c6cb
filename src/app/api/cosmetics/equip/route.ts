import { db } from "@/lib/db";
import { ACCESSORIES, COATS, FREE_COSMETICS } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const [kind, id] = itemId.split(":");
  const exists = kind === "coat" ? COATS.some((c) => c.id === id) : kind === "accessory" ? ACCESSORIES.some((a) => a.id === id) : false;
  if (!exists) throw new HttpError(404, "Item not found.");
  const sql = await db();
  if (!FREE_COSMETICS.includes(itemId)) {
    const [owned] = await sql`SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id} AND item_id = ${itemId}`;
    if (!owned) throw new HttpError(403, "Buy this item in the store first.");
  }
  if (kind === "coat") await sql`UPDATE profiles SET coat = ${id} WHERE user_id = ${user.id}`;
  else await sql`UPDATE profiles SET accessory = ${id} WHERE user_id = ${user.id}`;
  return null;
});
