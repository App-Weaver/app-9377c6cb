import { db } from "@/lib/db";
import { CONSUMABLES } from "@/lib/game";
import { withUser } from "@/lib/state";

/** The cat eats whatever is in its bowl; the bowl stays in the habitat, empty. */
export const POST = withUser(async (user) => {
  const sql = await db();
  const [prev] = (await sql`SELECT bowl_item FROM profiles WHERE user_id = ${user.id}`) as { bowl_item: string | null }[];
  const item = CONSUMABLES.find((c) => c.id === prev?.bowl_item && c.kind === "food");
  if (!item) {
    await sql`UPDATE profiles SET bowl_item = NULL WHERE user_id = ${user.id} AND bowl_item IS NOT NULL`;
    return { ate: null };
  }
  const { fullness = 0, happiness = 0, health = 0 } = item.effect;
  const rows = await sql`
    UPDATE profiles SET
      bowl_item = NULL,
      fullness = LEAST(100, fullness + ${fullness}),
      happiness = LEAST(100, happiness + ${happiness}),
      health = LEAST(100, health + ${health})
    WHERE user_id = ${user.id} AND bowl_item = ${item.id}
    RETURNING 1`;
  return { ate: rows.length > 0 ? item.id : null };
});
