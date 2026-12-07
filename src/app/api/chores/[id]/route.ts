import { db } from "@/lib/db";
import { pointsForDifficulty } from "@/lib/game";
import { HttpError, isUuid, str, withUser, readJson } from "@/lib/state";

export const PATCH = withUser(async (user, request, params) => {
  const id = params.id;
  if (!isUuid(id)) throw new HttpError(400, "Invalid chore.");
  const body = await readJson(request);
  const sql = await db();
  const [existing] = await sql`SELECT parent_id, title, notes, difficulty, recurrence FROM chores WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing) throw new HttpError(404, "Chore not found.");

  const title = body.title !== undefined ? str(body.title, 120, "Title") : existing.title;
  const notes = body.notes !== undefined ? str(body.notes, 500, "Notes", { required: false }) : existing.notes;
  let difficulty = Number(existing.difficulty);
  let recurrence = existing.recurrence as string;
  if (!existing.parent_id) {
    if (body.difficulty !== undefined) {
      difficulty = Number(body.difficulty);
      if (![1, 2, 3, 4].includes(difficulty)) throw new HttpError(400, "Pick a difficulty.");
    }
    if (body.recurrence !== undefined) recurrence = body.recurrence === "daily" ? "daily" : "once";
  }
  const points = existing.parent_id ? undefined : pointsForDifficulty(difficulty);

  await sql`
    UPDATE chores SET title = ${title}, notes = ${notes}, difficulty = ${difficulty},
      points = COALESCE(${points ?? null}::int, points), recurrence = ${recurrence}
    WHERE id = ${id} AND user_id = ${user.id}`;
  if (!existing.parent_id && recurrence !== existing.recurrence) {
    await sql`UPDATE chores SET recurrence = ${recurrence} WHERE parent_id = ${id} AND user_id = ${user.id}`;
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
