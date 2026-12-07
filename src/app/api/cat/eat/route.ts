import { db } from "@/lib/db";
import { CONSUMABLES, XP_FEED } from "@/lib/game";
import { recordFullness, withUser } from "@/lib/state";

/** The cat eats whatever is in its bowl; the empty bowl is then cleared away. */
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
      xp = xp + ${XP_FEED},
      fullness = LEAST(100, fullness + ${fullness}),
      happiness = LEAST(100, happiness + ${happiness}),
      health = LEAST(100, health + ${health})
    WHERE user_id = ${user.id} AND bowl_item = ${item.id}
    RETURNING timezone, fullness`;
  if (rows[0]) await recordFullness(user.id, String(rows[0].timezone), Number(rows[0].fullness));
  return { ate: rows.length > 0 ? item.id : null };
});
