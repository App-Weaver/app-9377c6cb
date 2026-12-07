import { db } from "@/lib/db";
import { loadHousehold, parseAssignees, requireMembership } from "@/lib/household";
import { HttpError, isUuid, readJson, withUser } from "@/lib/state";

/** Changes who a household chore is assigned to. Progress from people still assigned is kept. */
export const PATCH = withUser(async (user, request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const body = await readJson(request);
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const assignees = await parseAssignees(sql, householdId, body);
  const rows = await sql`
    UPDATE household_chores SET assignees = ${assignees}::text[], assignee = NULL
    WHERE id = ${params.id} AND household_id = ${householdId} RETURNING 1`;
  if (rows.length === 0) throw new HttpError(404, "Chore not found.");
  return { household: await loadHousehold(user.id) };
});

export const DELETE = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const rows = await sql`DELETE FROM household_chores WHERE id = ${params.id} AND household_id = ${householdId} RETURNING 1`;
  if (rows.length === 0) throw new HttpError(404, "Chore not found.");
  return { household: await loadHousehold(user.id) };
});
