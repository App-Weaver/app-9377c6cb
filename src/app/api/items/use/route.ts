import { db } from "@/lib/db";
import { CONSUMABLES } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const item = CONSUMABLES.find((c) => c.id === itemId);
  if (!item) throw new HttpError(404, "Item not found.");
  const { fullness = 0, happiness = 0, health = 0 } = item.effect;
  const sql = await db();
  const rows = await sql`
    WITH used AS (
      UPDATE inventory SET quantity = quantity - 1
      WHERE user_id = ${user.id} AND item_id = ${itemId} AND quantity > 0
      RETURNING 1
    )
    UPDATE profiles SET
      fullness = LEAST(100, fullness + ${fullness}),
      happiness = LEAST(100, happiness + ${happiness}),
      health = LEAST(100, health + ${health})
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM used)
    RETURNING 1`;
  if (rows.length === 0) throw new HttpError(400, `You don't have any ${item.name} left. Visit the store!`);
  return { used: itemId, kind: item.kind };
});
