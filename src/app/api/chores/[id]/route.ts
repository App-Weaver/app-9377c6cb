import { db } from "@/lib/db";
import { pointsForDifficulty } from "@/lib/game";
import { HttpError, isUuid, parseSchedule, str, withUser, readJson } from "@/lib/state";

export const PATCH = withUser(async (user, request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const body = await readJson(request);
  const sql = await db();
  const [existing] = await sql`SELECT parent_id, title, notes, difficulty, recurrence, weekday FROM chores WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing) throw new HttpError(404, "Chore not found.");

  const title = body.title !== undefined ? str(body.title, 120, "Title") : existing.title;
  const notes = body.notes !== undefined ? str(body.notes, 500, "Notes", { required: false }) : existing.notes;
  let difficulty = Number(existing.difficulty);
  let recurrence = existing.recurrence as string;
  let weekday = (existing.weekday ?? null) as number | null;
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
      points = COALESCE(${points ?? null}::int, points), recurrence = ${recurrence}, weekday = ${weekday}
    WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing.parent_id && (recurrence !== existing.recurrence || weekday !== (existing.weekday ?? null))) {
    await sql`UPDATE chores SET recurrence = ${recurrence}, weekday = ${weekday} WHERE parent_id = ${id} AND user_id = ${user.id}`;
  }
  return null;
});

export const DELETE = withUser(async (user, _request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const rows = await sql`DELETE FROM chores WHERE id = ${id} AND user_id = ${user.id} RETURNING id`;
  if (rows.length === 0) throw new HttpError(404, "Chore not found.");
  return null;
});
