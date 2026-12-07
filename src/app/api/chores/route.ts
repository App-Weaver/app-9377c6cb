import { db } from "@/lib/db";
import { pointsForDifficulty, SUBTASK_POINTS } from "@/lib/game";
import { joinStack } from "@/lib/stacks";
import { HttpError, isUuid, parsePriority, parseSchedule, str, withUser, readJson } from "@/lib/state";

const MAX_CHORES = 300;

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  const [{ count }] = (await sql`SELECT count(*)::int AS count FROM chores WHERE user_id = ${user.id}`) as { count: number }[];

  // Bulk sub-task creation (e.g. from an AI breakdown the user accepted).
  if (Array.isArray(body.subtasks)) {
    const parentId = str(body.parentId, 64, "Parent chore");
    if (!isUuid(parentId)) throw new HttpError(400, "Invalid parent chore.");
    const titles = body.subtasks.slice(0, 12).map((t, i) => str(t, 120, `Sub-task ${i + 1}`));
    if (titles.length === 0) throw new HttpError(400, "Add at least one sub-task.");
    if (count + titles.length > MAX_CHORES) throw new HttpError(400, "You have reached the chore limit.");
    const [parent] = await sql`SELECT recurrence, weekday FROM chores WHERE id = ${parentId} AND user_id = ${user.id} AND parent_id IS NULL`;
    if (!parent) throw new HttpError(404, "Parent chore not found.");
    await sql`
      INSERT INTO chores (user_id, parent_id, title, difficulty, points, recurrence, weekday)
      SELECT ${user.id}, ${parentId}, t, 1, ${SUBTASK_POINTS}, ${parent.recurrence}, ${parent.weekday}
      FROM unnest(${titles}::text[]) AS t`;
    return null;
  }

  const title = str(body.title, 120, "Title");
  const notes = str(body.notes, 500, "Notes", { required: false });
  const schedule = parseSchedule(body);
  const priority = body.priority === undefined ? 2 : parsePriority(body.priority);
  const difficulty = Number(body.difficulty);
  if (![1, 2, 3, 4].includes(difficulty)) throw new HttpError(400, "Pick a difficulty.");
  if (count >= MAX_CHORES) throw new HttpError(400, "You have reached the chore limit.");

  let parentId: string | null = null;
  let points: number = pointsForDifficulty(difficulty);
  let rec: string = schedule.recurrence;
  let weekday: number | null = schedule.weekday;
  if (body.parentId) {
    parentId = str(body.parentId, 64, "Parent chore");
    if (!isUuid(parentId)) throw new HttpError(400, "Invalid parent chore.");
    const [parent] = await sql`SELECT recurrence, weekday FROM chores WHERE id = ${parentId} AND user_id = ${user.id} AND parent_id IS NULL`;
    if (!parent) throw new HttpError(404, "Parent chore not found.");
    points = SUBTASK_POINTS;
    rec = parent.recurrence;
    weekday = parent.weekday;
  }

  const [row] = await sql`
    INSERT INTO chores (user_id, parent_id, title, notes, difficulty, points, recurrence, weekday, priority)
    VALUES (${user.id}, ${parentId}, ${title}, ${notes}, ${parentId ? 1 : difficulty}, ${points}, ${rec}, ${weekday}, ${priority})
    RETURNING id`;
  if (!parentId && body.stackAfter) {
    const afterId = str(body.stackAfter, 64, "Stack");
    if (!isUuid(afterId)) throw new HttpError(400, "Invalid stack.");
    await joinStack(user.id, String(row.id), afterId);
  }
  return { createdId: row.id };
});
