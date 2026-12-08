import { db } from "@/lib/db";
import { CONSUMABLES, DECORATIONS, FREE_FOOD_COOLDOWN_MS, FREE_FOOD_USED, MAX_PLACED_DECOR, canBuyNow, findCosmetic } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

const SEASON_OVER = "Christmas items were only available until December 31.";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const itemId = str(body.itemId, 64, "Item");
  const sql = await db();

  const consumable = CONSUMABLES.find((c) => c.id === itemId);
  if (consumable) {
    if (!canBuyNow(consumable)) throw new HttpError(400, SEASON_OVER);
    if (consumable.price === 0) {
      const claimed = await sql`
        WITH claim AS (
          UPDATE profiles SET free_food_at = now()
          WHERE user_id = ${user.id}
            AND (free_food_at IS NULL OR free_food_at <= now() - make_interval(secs => ${FREE_FOOD_COOLDOWN_MS / 1000}))
          RETURNING 1
        )
        INSERT INTO inventory (user_id, item_id, quantity)
        SELECT ${user.id}, ${itemId}, 1 FROM claim
        ON CONFLICT (user_id, item_id) DO UPDATE SET quantity = inventory.quantity + 1
        RETURNING quantity`;
      if (claimed.length === 0) throw new HttpError(429, FREE_FOOD_USED);
      return { purchased: itemId };
    }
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

  if (kind === "decor") {
    const deco = DECORATIONS.find((d) => d.id === id);
    if (!deco) throw new HttpError(404, "Item not found.");
    if (!canBuyNow(deco)) throw new HttpError(400, SEASON_OVER);
    const x = Math.round(15 + Math.random() * 70);
    const y = deco.flat ? Math.round(2 + Math.random() * 10) : Math.round(12 + Math.random() * 14);
    const rows = await sql`
      WITH paid AS (
        UPDATE profiles SET coins = coins - ${deco.price}
        WHERE user_id = ${user.id} AND coins >= ${deco.price}
        RETURNING 1
      )
      INSERT INTO habitat_decor (user_id, item_id, x, y, placed)
      SELECT ${user.id}, ${id}, ${x}, ${y},
        (SELECT count(*) FROM habitat_decor WHERE user_id = ${user.id} AND placed) < ${MAX_PLACED_DECOR}
      FROM paid
      RETURNING placed`;
    if (rows.length === 0) throw new HttpError(400, "Not enough coins. Finish a chore to earn more!");
    return { purchased: itemId, placed: Boolean(rows[0].placed) };
  }
  const cosmetic = findCosmetic(itemId);
  if (!cosmetic) throw new HttpError(404, "Item not found.");
  if (cosmetic.exclusive) throw new HttpError(403, "This is an achievement reward. Earn its badge to unlock it.");
  if (cosmetic.price === 0) throw new HttpError(400, "That item is already free.");
  if (!canBuyNow(cosmetic)) throw new HttpError(400, SEASON_OVER);

  const [owned] = await sql`SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id} AND item_id = ${itemId}`;
  if (owned) throw new HttpError(400, "You already own this.");

  const column = cosmetic.kind;
  const rows = await sql`
    WITH paid AS (
      UPDATE profiles SET coins = coins - ${cosmetic.price},
        coat = CASE WHEN ${column} = 'coat' THEN ${id} ELSE coat END,
        accessory = CASE WHEN ${column} = 'accessory' THEN ${id} ELSE accessory END,
        wallpaper = CASE WHEN ${column} = 'wallpaper' THEN ${id} ELSE wallpaper END,
        floor = CASE WHEN ${column} = 'floor' THEN ${id} ELSE floor END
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
