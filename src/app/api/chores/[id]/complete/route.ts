import { db } from "@/lib/db";
import { HttpError, isUuid, withUser } from "@/lib/state";

export const POST = withUser(async (user, _request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const rows = await sql`
    WITH today AS (
      SELECT (now() AT TIME ZONE (SELECT timezone FROM profiles WHERE user_id = ${user.id}))::date AS d
    ),
    c AS (
      UPDATE chores SET completed_at = now(), last_completed_on = (SELECT d FROM today)
      WHERE id = ${id} AND user_id = ${user.id}
        AND CASE recurrence
          WHEN 'daily' THEN last_completed_on IS DISTINCT FROM (SELECT d FROM today)
          WHEN 'weekly' THEN last_completed_on IS NULL OR last_completed_on < (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - weekday + 7) % 7)
          ELSE completed_at IS NULL END
      RETURNING id, points
    ),
    ins AS (
      INSERT INTO completions (user_id, chore_id, coins, completed_on)
      SELECT ${user.id}, id, points, (SELECT d FROM today) FROM c
    )
    UPDATE profiles
    SET coins = coins + (SELECT points FROM c),
        happiness = LEAST(100, happiness + 2 + (SELECT points FROM c) / 10.0),
        last_chore_at = now()
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM c)
    RETURNING (SELECT points FROM c) AS earned`;
  if (rows.length === 0) {
    const [exists] = await sql`SELECT 1 FROM chores WHERE id = ${id} AND user_id = ${user.id}`;
    if (!exists) throw new HttpError(404, "Chore not found.");
    return { earned: 0 };
  }
  return { earned: Number(rows[0].earned) };
});

export const DELETE = withUser(async (user, _request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  await sql`
    WITH today AS (
      SELECT (now() AT TIME ZONE (SELECT timezone FROM profiles WHERE user_id = ${user.id}))::date AS d
    ),
    c AS (
      UPDATE chores SET completed_at = NULL, last_completed_on = NULL
      WHERE id = ${id} AND user_id = ${user.id}
        AND CASE recurrence
          WHEN 'daily' THEN last_completed_on = (SELECT d FROM today)
          WHEN 'weekly' THEN last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - weekday + 7) % 7)
          ELSE completed_at IS NOT NULL END
      RETURNING id, points
    ),
    del AS (
      DELETE FROM completions WHERE id = (
        SELECT id FROM completions
        WHERE user_id = ${user.id} AND chore_id = (SELECT id FROM c)
        ORDER BY created_at DESC LIMIT 1
      )
    )
    UPDATE profiles
    SET coins = GREATEST(0, coins - (SELECT points FROM c))
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM c)`;
  return null;
});
