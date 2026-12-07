import { after } from "next/server";
import { db } from "@/lib/db";
import { notifyLastHouseholdChore } from "@/lib/push";
import { addEvent, choreDone, choreRows, loadHousehold, maybeAllDoneBonus, requireMembership, userToday } from "@/lib/household";
import { HttpError, isUuid, withUser } from "@/lib/state";

/** Completes a household chore; the person who did it earns its coins. */
export const POST = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const today = await userToday(sql, user.id);
  const chore = (await choreRows(sql, householdId)).find((c) => String(c.id) === params.id);
  if (!chore) throw new HttpError(404, "Chore not found.");
  if (chore.assignee && chore.assignee !== user.id) {
    const [owner] = await sql`SELECT 1 FROM household_members WHERE household_id = ${householdId} AND user_id = ${chore.assignee}`;
    if (owner) throw new HttpError(403, "This chore is assigned to someone else.");
  }
  if (choreDone(chore, today)) return { earned: 0, household: await loadHousehold(user.id) };
  const done = await sql`
    UPDATE household_chores SET completed_at = now(), last_completed_on = ${today}, completed_by = ${user.id}
    WHERE id = ${params.id} AND household_id = ${householdId}
      AND (last_completed_on IS DISTINCT FROM ${today}::date OR recurrence = 'once') AND (recurrence <> 'once' OR completed_at IS NULL)
    RETURNING points`;
  if (done.length === 0) return { earned: 0, household: await loadHousehold(user.id) };
  const points = Number(done[0].points);
  await sql`
    UPDATE profiles SET coins = coins + ${points}, xp = xp + ${points}, happiness = LEAST(100, happiness + 2 + ${points} / 10.0), last_chore_at = now()
    WHERE user_id = ${user.id}`;
  await addEvent(sql, householdId, user.id, "complete", today, chore.title, points, params.id);
  const bonusTo = await maybeAllDoneBonus(sql, householdId, today);
  after(() => notifyLastHouseholdChore(householdId, user.id, today));
  return { earned: points, allDoneBonus: bonusTo.includes(user.id), household: await loadHousehold(user.id) };
});

/** Undoes your own completion from the current cycle and takes its coins back. */
export const DELETE = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const today = await userToday(sql, user.id);
  const chore = (await choreRows(sql, householdId)).find((c) => String(c.id) === params.id);
  if (!chore) throw new HttpError(404, "Chore not found.");
  if (!choreDone(chore, today)) return { household: await loadHousehold(user.id) };
  if (chore.completed_by !== user.id) throw new HttpError(403, "Only the person who did this chore can undo it.");
  const undone = await sql`
    UPDATE household_chores SET completed_at = NULL, last_completed_on = NULL, completed_by = NULL
    WHERE id = ${params.id} AND household_id = ${householdId} AND completed_by = ${user.id} RETURNING points`;
  if (undone.length) {
    await sql`UPDATE profiles SET coins = GREATEST(0, coins - ${Number(undone[0].points)}), xp = GREATEST(0, xp - ${Number(undone[0].points)}) WHERE user_id = ${user.id}`;
    await sql`
      DELETE FROM household_events WHERE id = (
        SELECT id FROM household_events WHERE household_id = ${householdId} AND user_id = ${user.id} AND kind = 'complete' AND chore_id = ${params.id}
        ORDER BY created_at DESC LIMIT 1)`;
  }
  return { household: await loadHousehold(user.id) };
});
