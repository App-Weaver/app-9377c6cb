import { db } from "@/lib/db";
import { CONSUMABLES, TOY_HIT_DAMAGE, toyHitHappiness } from "@/lib/game";
import { HttpError, isUuid, withUser } from "@/lib/state";

/** The cat bats a toy: it loses health and disappears once worn out. */
export const POST = withUser(async (user, _request, params) => {
  const id = params.id ?? "";
  if (!isUuid(id)) throw new HttpError(404, "Toy not found.");
  const sql = await db();
  const [toy] = (await sql`
    UPDATE habitat_toys SET health = GREATEST(0, health - ${TOY_HIT_DAMAGE}), last_hit_at = now()
    WHERE id = ${id} AND user_id = ${user.id} AND health > 0
      AND (last_hit_at IS NULL OR last_hit_at < now() - interval '1 second')
    RETURNING item_id, health`) as { item_id: string; health: number }[];
  if (!toy) return { hit: false };
  const item = CONSUMABLES.find((c) => c.id === toy.item_id);
  const happiness = item ? toyHitHappiness(item) : 0;
  await sql`UPDATE profiles SET happiness = LEAST(100, happiness + ${happiness}) WHERE user_id = ${user.id}`;
  if (toy.health <= 0) await sql`DELETE FROM habitat_toys WHERE id = ${id} AND user_id = ${user.id}`;
  return { hit: true, health: toy.health, destroyed: toy.health <= 0 };
});
