import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/state";

/** Removes a chore from its stack; a stack left with one chore is dissolved. */
export async function leaveStack(userId: string, choreId: string) {
  const sql = await db();
  const [row] = (await sql`
    UPDATE chores SET stack_id = NULL, stack_pos = NULL
    WHERE id = ${choreId} AND user_id = ${userId} AND stack_id IS NOT NULL
    RETURNING (SELECT stack_id FROM chores WHERE id = ${choreId}) AS old_stack`) as { old_stack: string | null }[];
  if (!row?.old_stack) return;
  await sql`
    UPDATE chores SET stack_id = NULL, stack_pos = NULL
    WHERE user_id = ${userId} AND stack_id = ${row.old_stack}
      AND (SELECT count(*) FROM chores WHERE user_id = ${userId} AND stack_id = ${row.old_stack}) < 2`;
}

/** Puts a chore right after another chore in its stack (creating the stack if needed); it adopts the stack's schedule. */
export async function joinStack(userId: string, choreId: string, afterId: string) {
  if (choreId === afterId) throw new HttpError(400, "A chore can't follow itself.");
  const sql = await db();
  const [after] = (await sql`
    SELECT id, stack_id, stack_pos, recurrence, weekday, sort_order FROM chores
    WHERE id = ${afterId} AND user_id = ${userId} AND parent_id IS NULL`) as {
    stack_id: string | null; stack_pos: number | null; recurrence: string; weekday: number | null; sort_order: number | null;
  }[];
  if (!after) throw new HttpError(404, "The chore to stack after wasn't found.");
  const [self] = (await sql`SELECT stack_id FROM chores WHERE id = ${choreId} AND user_id = ${userId} AND parent_id IS NULL`) as { stack_id: string | null }[];
  if (!self) throw new HttpError(404, "Chore not found.");
  if (self.stack_id && self.stack_id !== after.stack_id) await leaveStack(userId, choreId);

  let stackId = after.stack_id;
  let pos: number;
  if (!stackId) {
    stackId = randomUUID();
    await sql`UPDATE chores SET stack_id = ${stackId}, stack_pos = 0 WHERE id = ${afterId} AND user_id = ${userId}`;
    pos = 1;
  } else {
    pos = Number(after.stack_pos ?? 0) + 1;
    await sql`
      UPDATE chores SET stack_pos = stack_pos + 1
      WHERE user_id = ${userId} AND stack_id = ${stackId} AND stack_pos >= ${pos} AND id <> ${choreId}`;
  }
  await sql`
    UPDATE chores SET stack_id = ${stackId}, stack_pos = ${pos}, recurrence = ${after.recurrence}, weekday = ${after.weekday},
      sort_order = ${after.sort_order}
    WHERE id = ${choreId} AND user_id = ${userId}`;
  await sql`UPDATE chores SET recurrence = ${after.recurrence}, weekday = ${after.weekday} WHERE parent_id = ${choreId} AND user_id = ${userId}`;
}
