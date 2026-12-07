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
        AND (stack_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM chores p WHERE p.user_id = ${user.id} AND p.stack_id = chores.stack_id AND p.stack_pos < chores.stack_pos
            AND NOT COALESCE(CASE p.recurrence
            WHEN 'daily' THEN p.last_completed_on = (SELECT d FROM today)
            WHEN 'weekly' THEN p.last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - p.weekday + 7) % 7)
            ELSE p.completed_at IS NOT NULL END, false)))
      RETURNING id, points
    ),
    ins AS (
      INSERT INTO completions (user_id, chore_id, coins, completed_on)
      SELECT ${user.id}, id, points, (SELECT d FROM today) FROM c
    )
    UPDATE profiles
    SET coins = coins + (SELECT points FROM c),
        xp = xp + (SELECT points FROM c),
        happiness = LEAST(100, happiness + 2 + (SELECT points FROM c) / 10.0),
        last_chore_at = now()
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM c)
    RETURNING (SELECT points FROM c) AS earned`;
  if (rows.length === 0) {
    const [exists] = await sql`SELECT 1 FROM chores WHERE id = ${id} AND user_id = ${user.id}`;
    if (!exists) throw new HttpError(404, "Chore not found.");
    const [blocker] = (await sql`
      WITH today AS (
        SELECT (now() AT TIME ZONE (SELECT timezone FROM profiles WHERE user_id = ${user.id}))::date AS d
      )
      SELECT p.title FROM chores c JOIN chores p ON p.stack_id = c.stack_id AND p.stack_pos < c.stack_pos AND p.user_id = c.user_id
      WHERE c.id = ${id} AND c.user_id = ${user.id} AND NOT COALESCE(CASE p.recurrence
            WHEN 'daily' THEN p.last_completed_on = (SELECT d FROM today)
            WHEN 'weekly' THEN p.last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - p.weekday + 7) % 7)
            ELSE p.completed_at IS NOT NULL END, false)
      ORDER BY p.stack_pos LIMIT 1`) as { title: string }[];
    if (blocker) throw new HttpError(409, `Finish “${blocker.title}” first. It comes earlier in this stack.`);
    return { earned: 0 };
  }
  // Count a stack as finished when this completion leaves none of its chores open.
  await sql`
    WITH today AS (
      SELECT (now() AT TIME ZONE (SELECT timezone FROM profiles WHERE user_id = ${user.id}))::date AS d
    ),
    me AS (SELECT stack_id FROM chores WHERE id = ${id} AND user_id = ${user.id} AND stack_id IS NOT NULL)
    UPDATE profiles SET stacks_finished = stacks_finished + 1
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM me) AND NOT EXISTS (
      SELECT 1 FROM chores p WHERE p.user_id = ${user.id} AND p.stack_id = (SELECT stack_id FROM me)
        AND NOT COALESCE(CASE p.recurrence
          WHEN 'daily' THEN p.last_completed_on = (SELECT d FROM today)
          WHEN 'weekly' THEN p.last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - p.weekday + 7) % 7)
          ELSE p.completed_at IS NOT NULL END, false))`;
  return { earned: Number(rows[0].earned) };
});

export const DELETE = withUser(async (user, _request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const undone = await sql`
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
        AND (stack_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM chores n WHERE n.user_id = ${user.id} AND n.stack_id = chores.stack_id AND n.stack_pos > chores.stack_pos
            AND COALESCE(CASE n.recurrence
            WHEN 'daily' THEN n.last_completed_on = (SELECT d FROM today)
            WHEN 'weekly' THEN n.last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - n.weekday + 7) % 7)
            ELSE n.completed_at IS NOT NULL END, false)))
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
    SET coins = GREATEST(0, coins - (SELECT points FROM c)),
        xp = GREATEST(0, xp - (SELECT points FROM c))
    WHERE user_id = ${user.id} AND EXISTS (SELECT 1 FROM c)
    RETURNING 1`;
  if (undone.length === 0) {
    const [later] = await sql`
      WITH today AS (
        SELECT (now() AT TIME ZONE (SELECT timezone FROM profiles WHERE user_id = ${user.id}))::date AS d
      )
      SELECT 1 FROM chores c JOIN chores n ON n.stack_id = c.stack_id AND n.stack_pos > c.stack_pos AND n.user_id = c.user_id
      WHERE c.id = ${id} AND c.user_id = ${user.id}
        AND COALESCE(CASE n.recurrence
          WHEN 'daily' THEN n.last_completed_on = (SELECT d FROM today)
          WHEN 'weekly' THEN n.last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - n.weekday + 7) % 7)
          ELSE n.completed_at IS NOT NULL END, false)
      LIMIT 1`;
    if (later) throw new HttpError(409, "Undo the later chores in this stack first.");
  }
  return null;
});
