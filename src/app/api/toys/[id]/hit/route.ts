import { db } from "@/lib/db";
import { CONSUMABLES, TOY_MAX_HEALTH, XP_PLAY, toyHitDamage, toyHitHappiness } from "@/lib/game";
import { HttpError, isUuid, withUser } from "@/lib/state";

/** The cat bats a toy: it loses health and disappears once worn out. */
export const POST = withUser(async (user, _request, params) => {
  const id = params.id ?? "";
  if (!isUuid(id)) throw new HttpError(404, "Toy not found.");
  const sql = await db();
  const [row] = (await sql`SELECT item_id FROM habitat_toys WHERE id = ${id} AND user_id = ${user.id}`) as { item_id: string }[];
  if (!row) return { hit: false };
  const toyItem = CONSUMABLES.find((c) => c.id === row.item_id);
  const damage = toyItem ? toyHitDamage(toyItem) : TOY_MAX_HEALTH;
  const [toy] = (await sql`
    UPDATE habitat_toys SET health = GREATEST(0, health - ${damage}), last_hit_at = now()
    WHERE id = ${id} AND user_id = ${user.id} AND health > 0
      AND (last_hit_at IS NULL OR last_hit_at < now() - interval '1 second')
    RETURNING item_id, health`) as { item_id: string; health: number }[];
  if (!toy) return { hit: false };
  const item = CONSUMABLES.find((c) => c.id === toy.item_id);
  const happiness = item ? toyHitHappiness(item) : 0;
  await sql`UPDATE profiles SET happiness = LEAST(100, happiness + ${happiness}), xp = xp + ${XP_PLAY} WHERE user_id = ${user.id}`;
  if (toy.health <= 0) await sql`DELETE FROM habitat_toys WHERE id = ${id} AND user_id = ${user.id}`;
  return { hit: true, health: toy.health, destroyed: toy.health <= 0 };
});
