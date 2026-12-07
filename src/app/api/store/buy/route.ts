import { db } from "@/lib/db";
import { ACCESSORIES, COATS, CONSUMABLES } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const sql = await db();

  const consumable = CONSUMABLES.find((c) => c.id === itemId);
  if (consumable) {
    const rows = await sql`
      WITH paid AS (
        UPDATE profiles SET coins = coins - ${consumable.price}
        WHERE user_id = ${user.id} AND coins >= ${consumable.price}
        RETURNING 1
      )
      INSERT INTO inventory (user_id, item_id, quantity)
      SELECT ${user.id}, ${itemId}, 1 FROM paid
      ON CONFLICT (user_id, item_id) DO UPDATE SET quantity = inventory.quantity + 1
      RETURNING quantity`;
    if (rows.length === 0) throw new HttpError(400, "Not enough coins. Finish a chore to earn more!");
    return { purchased: itemId };
  }

  const [kind, id] = itemId.split(":");
  const cosmetic =
    kind === "coat" ? COATS.find((c) => c.id === id) : kind === "accessory" ? ACCESSORIES.find((a) => a.id === id) : undefined;
  if (!cosmetic) throw new HttpError(404, "Item not found.");
  if (cosmetic.price === 0) throw new HttpError(400, "That item is already free.");

  const [owned] = await sql`SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id} AND item_id = ${itemId}`;
  if (owned) throw new HttpError(400, "You already own this.");

  const column = kind === "coat" ? "coat" : "accessory";
  const rows = await sql`
    WITH paid AS (
      UPDATE profiles SET coins = coins - ${cosmetic.price},
        coat = CASE WHEN ${column} = 'coat' THEN ${id} ELSE coat END,
        accessory = CASE WHEN ${column} = 'accessory' THEN ${id} ELSE accessory END
      WHERE user_id = ${user.id} AND coins >= ${cosmetic.price}
        AND NOT EXISTS (SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id} AND item_id = ${itemId})
      RETURNING 1
    )
    INSERT INTO owned_cosmetics (user_id, item_id)
    SELECT ${user.id}, ${itemId} FROM paid
    ON CONFLICT DO NOTHING
    RETURNING item_id`;
  if (rows.length === 0) throw new HttpError(400, "Not enough coins. Finish a chore to earn more!");
  return { purchased: itemId };
});
