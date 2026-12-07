import { db } from "@/lib/db";
import { CONSUMABLES, MAX_HABITAT_TOYS, TOY_MAX_HEALTH } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const item = CONSUMABLES.find((c) => c.id === itemId);
  if (!item) throw new HttpError(404, "Item not found.");
  const sql = await db();
  const outOfStock = new HttpError(400, `You don't have any ${item.name} left. Visit the store!`);

  if (item.kind === "food") {
    // Food fills the bowl; the cat eats it via /api/cat/eat.
    const [bowl] = (await sql`SELECT bowl_item FROM profiles WHERE user_id = ${user.id}`) as { bowl_item: string | null }[];
    if (bowl?.bowl_item) throw new HttpError(409, "The bowl is already full. Let your cat finish eating first!");
    const rows = await sql`
      WITH used AS (
        UPDATE inventory SET quantity = quantity - 1
        WHERE user_id = ${user.id} AND item_id = ${itemId} AND quantity > 0
          AND EXISTS (SELECT 1 FROM profiles WHERE user_id = ${user.id} AND bowl_item IS NULL)
        RETURNING 1
      )
      UPDATE profiles SET bowl_item = ${itemId}
      WHERE user_id = ${user.id} AND bowl_item IS NULL AND EXISTS (SELECT 1 FROM used)
      RETURNING 1`;
    if (rows.length === 0) throw outOfStock;
    return { used: itemId, kind: item.kind };
  }

  if (item.kind === "toy") {
    const rows = await sql`
      WITH used AS (
        UPDATE inventory SET quantity = quantity - 1
        WHERE user_id = ${user.id} AND item_id = ${itemId} AND quantity > 0
          AND (SELECT count(*) FROM habitat_toys WHERE user_id = ${user.id} AND health > 0) < ${MAX_HABITAT_TOYS}
        RETURNING 1
      )
      INSERT INTO habitat_toys (user_id, item_id, health)
      SELECT ${user.id}, ${itemId}, ${TOY_MAX_HEALTH} WHERE EXISTS (SELECT 1 FROM used)
      RETURNING id`;
    if (rows.length === 0) {
      const [{ n }] = (await sql`SELECT count(*)::int AS n FROM habitat_toys WHERE user_id = ${user.id} AND health > 0`) as { n: number }[];
      if (n >= MAX_HABITAT_TOYS) throw new HttpError(409, `The habitat already has ${MAX_HABITAT_TOYS} toys. Let your cat wear one out first!`);
      throw outOfStock;
    }
    await sql`INSERT INTO toy_tries (user_id, item_id) VALUES (${user.id}, ${itemId}) ON CONFLICT DO NOTHING`;
    return { used: itemId, kind: item.kind, toyId: String(rows[0].id) };
  }

  const { fullness = 0, happiness = 0, health = 0 } = item.effect;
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
  if (rows.length === 0) throw outOfStock;
  return { used: itemId, kind: item.kind };
});
