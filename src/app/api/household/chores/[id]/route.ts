import { db } from "@/lib/db";
import { loadHousehold, requireMembership } from "@/lib/household";
import { HttpError, isUuid, withUser } from "@/lib/state";

export const DELETE = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const rows = await sql`DELETE FROM household_chores WHERE id = ${params.id} AND household_id = ${householdId} RETURNING 1`;
  if (rows.length === 0) throw new HttpError(404, "Chore not found.");
  return { household: await loadHousehold(user.id) };
});
