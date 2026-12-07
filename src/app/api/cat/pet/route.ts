import { db } from "@/lib/db";
import { withUser } from "@/lib/state";

export const POST = withUser(async (user) => {
  const sql = await db();
  const rows = await sql`
    UPDATE profiles SET happiness = LEAST(100, happiness + 1), last_pet_at = now()
    WHERE user_id = ${user.id} AND (last_pet_at IS NULL OR last_pet_at < now() - interval '20 seconds')
    RETURNING 1`;
  return { rewarded: rows.length > 0 };
});
