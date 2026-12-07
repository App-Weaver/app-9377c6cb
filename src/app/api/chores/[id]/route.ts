import { db } from "@/lib/db";
import { pointsForDifficulty } from "@/lib/game";
import { joinStack, leaveStack } from "@/lib/stacks";
import { HttpError, isUuid, parsePriority, parseSchedule, str, withUser, readJson } from "@/lib/state";

export const PATCH = withUser(async (user, request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const body = await readJson(request);
  const sql = await db();
  const [existing] = await sql`SELECT parent_id, title, notes, difficulty, recurrence, weekday, priority, stack_id FROM chores WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing) throw new HttpError(404, "Chore not found.");

  const title = body.title !== undefined ? str(body.title, 120, "Title") : existing.title;
  const notes = body.notes !== undefined ? str(body.notes, 500, "Notes", { required: false }) : existing.notes;
  let difficulty = Number(existing.difficulty);
  let recurrence = existing.recurrence as string;
  let weekday = (existing.weekday ?? null) as number | null;
  const priority = body.priority !== undefined && !existing.parent_id ? parsePriority(body.priority) : Number(existing.priority ?? 2);
  if (!existing.parent_id) {
    if (body.difficulty !== undefined) {
      difficulty = Number(body.difficulty);
      if (![1, 2, 3, 4].includes(difficulty)) throw new HttpError(400, "Pick a difficulty.");
    }
    if (body.recurrence !== undefined) ({ recurrence, weekday } = parseSchedule(body));
  }
  const points = existing.parent_id ? undefined : pointsForDifficulty(difficulty);

  await sql`
    UPDATE chores SET title = ${title}, notes = ${notes}, difficulty = ${difficulty},
      points = COALESCE(${points ?? null}::int, points), recurrence = ${recurrence}, weekday = ${weekday},
      priority = ${priority}
    WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing.parent_id && (recurrence !== existing.recurrence || weekday !== (existing.weekday ?? null))) {
    await sql`UPDATE chores SET recurrence = ${recurrence}, weekday = ${weekday} WHERE parent_id = ${id} AND user_id = ${user.id}`;
    // Every chore in a stack shares one schedule.
    if (existing.stack_id) {
      await sql`
        UPDATE chores SET recurrence = ${recurrence}, weekday = ${weekday}
        WHERE user_id = ${user.id} AND (stack_id = ${existing.stack_id}
          OR parent_id IN (SELECT id FROM chores WHERE stack_id = ${existing.stack_id} AND user_id = ${user.id}))`;
    }
  }
  if (!existing.parent_id) {
    if (body.leaveStack === true) await leaveStack(user.id, id);
    else if (body.stackAfter) {
      const afterId = str(body.stackAfter, 64, "Stack");
      if (!isUuid(afterId)) throw new HttpError(400, "Invalid stack.");
      await joinStack(user.id, id, afterId);
    }
  }
  return null;
});

export const DELETE = withUser(async (user, _request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const rows = await sql`DELETE FROM chores WHERE id = ${id} AND user_id = ${user.id} RETURNING stack_id`;
  if (rows.length === 0) throw new HttpError(404, "Chore not found.");
  if (rows[0].stack_id) {
    await sql`
      UPDATE chores SET stack_id = NULL, stack_pos = NULL
      WHERE user_id = ${user.id} AND stack_id = ${rows[0].stack_id}
        AND (SELECT count(*) FROM chores WHERE user_id = ${user.id} AND stack_id = ${rows[0].stack_id}) < 2`;
  }
  return null;
});
