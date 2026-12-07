import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { pointsForDifficulty, type Recurrence } from "@/lib/game";
import { MAX_HOUSEHOLD_CHORES, loadHousehold, parseAssignees, requireMembership } from "@/lib/household";
import { HttpError, isUuid, readJson, str, withUser } from "@/lib/state";

/**
 * Moves one of your own chores into the household. A chore in a stack brings its whole stack,
 * which stays in order. Steps inside a chore aren't shared, so they're removed with it.
 */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const choreId = str(body.choreId, 64, "Chore");
  if (!isUuid(choreId)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const assignees = await parseAssignees(sql, householdId, body);

  const [picked] = (await sql`SELECT stack_id FROM chores WHERE id = ${choreId} AND user_id = ${user.id} AND parent_id IS NULL`) as { stack_id: string | null }[];
  if (!picked) throw new HttpError(404, "Chore not found.");
  const chores = (picked.stack_id
    ? await sql`
        SELECT id, title, difficulty, recurrence, weekday FROM chores
        WHERE user_id = ${user.id} AND stack_id = ${picked.stack_id} AND parent_id IS NULL ORDER BY stack_pos ASC NULLS LAST, created_at ASC`
    : await sql`SELECT id, title, difficulty, recurrence, weekday FROM chores WHERE id = ${choreId} AND user_id = ${user.id}`) as {
    id: string; title: string; difficulty: number; recurrence: Recurrence; weekday: number | null;
  }[];

  const [{ n }] = (await sql`SELECT count(*)::int AS n FROM household_chores WHERE household_id = ${householdId}`) as { n: number }[];
  if (n + chores.length > MAX_HOUSEHOLD_CHORES) throw new HttpError(400, "Your household doesn't have room for that many more chores.");

  const stackId = chores.length > 1 ? randomUUID() : null;
  await sql.transaction([
    ...chores.map((c, i) => sql`
      INSERT INTO household_chores (household_id, title, difficulty, points, recurrence, weekday, assignees, created_by, stack_id, stack_pos, created_at)
      VALUES (${householdId}, ${c.title}, ${c.difficulty}, ${pointsForDifficulty(Number(c.difficulty))}, ${c.recurrence},
        ${c.recurrence === "weekly" ? c.weekday : null}, ${assignees}::text[], ${user.id}, ${stackId}, ${stackId ? i : null}, now())`),
    sql`DELETE FROM chores WHERE user_id = ${user.id} AND id = ANY(${chores.map((c) => String(c.id))}::uuid[])`,
  ]);
  return { moved: chores.length, household: await loadHousehold(user.id) };
});
