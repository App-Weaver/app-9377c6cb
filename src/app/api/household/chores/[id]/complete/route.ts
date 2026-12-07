import { after } from "next/server";
import { db } from "@/lib/db";
import { notifyLastHouseholdChore } from "@/lib/push";
import { addEvent, choreDone, choreRows, cycleStart, loadHousehold, maybeAllDoneBonus, requireMembership, stackBlocker, userToday } from "@/lib/household";
import { HttpError, isUuid, withUser } from "@/lib/state";

/**
 * Completes a household chore; the person who did it earns its coins. A chore assigned to several
 * people needs each of them to do it before it counts as done.
 */
export const POST = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const today = await userToday(sql, user.id);
  const rows = await choreRows(sql, householdId, today);
  const chore = rows.find((c) => c.id === params.id);
  if (!chore) throw new HttpError(404, "Chore not found.");
  const assigned = chore.assignees.length > 0;
  if (assigned && !chore.assignees.includes(user.id)) throw new HttpError(403, "This chore is assigned to other people.");
  const noop = async () => ({ earned: 0, household: await loadHousehold(user.id) });
  if (assigned ? chore.done_users.includes(user.id) : choreDone(chore, today)) return noop();
  const blocker = stackBlocker(rows, chore, today);
  if (blocker) throw new HttpError(400, `Finish “${blocker.title}” first. This stack is done in order.`);

  if (assigned) {
    const inserted = await sql`
      INSERT INTO household_chore_done (chore_id, user_id, on_day) VALUES (${params.id}, ${user.id}, ${today})
      ON CONFLICT DO NOTHING RETURNING 1`;
    if (inserted.length === 0) return noop();
    if (chore.assignees.every((a) => a === user.id || chore.done_users.includes(a))) {
      await sql`UPDATE household_chores SET completed_at = now(), last_completed_on = ${today}, completed_by = ${user.id} WHERE id = ${params.id}`;
    }
  } else {
    const done = await sql`
      UPDATE household_chores SET completed_at = now(), last_completed_on = ${today}, completed_by = ${user.id}
      WHERE id = ${params.id} AND household_id = ${householdId}
        AND (last_completed_on IS DISTINCT FROM ${today}::date OR recurrence = 'once') AND (recurrence <> 'once' OR completed_at IS NULL)
      RETURNING 1`;
    if (done.length === 0) return noop();
  }
  const points = Number(chore.points);
  await sql`
    UPDATE profiles SET coins = coins + ${points}, xp = xp + ${points}, happiness = LEAST(100, happiness + 2 + ${points} / 10.0), last_chore_at = now()
    WHERE user_id = ${user.id}`;
  await addEvent(sql, householdId, user.id, "complete", today, chore.title, points, params.id);
  const bonusTo = await maybeAllDoneBonus(sql, householdId, today);
  after(() => notifyLastHouseholdChore(householdId, user.id, today));
  const remaining = assigned ? chore.assignees.filter((a) => a !== user.id && !chore.done_users.includes(a)).length : 0;
  return { earned: points, waitingOn: remaining, allDoneBonus: bonusTo.includes(user.id), household: await loadHousehold(user.id) };
});

/** Undoes your own completion from the current cycle and takes its coins back. */
export const DELETE = withUser(async (user, _request, params) => {
  if (!isUuid(params.id)) throw new HttpError(400, "Invalid chore.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const today = await userToday(sql, user.id);
  const chore = (await choreRows(sql, householdId, today)).find((c) => c.id === params.id);
  if (!chore) throw new HttpError(404, "Chore not found.");
  let undone = false;
  if (chore.assignees.length > 0) {
    if (!chore.done_users.includes(user.id)) return { household: await loadHousehold(user.id) };
    const removed = await sql`
      DELETE FROM household_chore_done WHERE chore_id = ${params.id} AND user_id = ${user.id} AND on_day >= ${cycleStart(chore, today)}::date
      RETURNING 1`;
    undone = removed.length > 0;
    if (undone) await sql`UPDATE household_chores SET completed_at = NULL, last_completed_on = NULL, completed_by = NULL WHERE id = ${params.id}`;
  } else {
    if (!choreDone(chore, today)) return { household: await loadHousehold(user.id) };
    if (chore.completed_by !== user.id) throw new HttpError(403, "Only the person who did this chore can undo it.");
    const rows = await sql`
      UPDATE household_chores SET completed_at = NULL, last_completed_on = NULL, completed_by = NULL
      WHERE id = ${params.id} AND household_id = ${householdId} AND completed_by = ${user.id} RETURNING 1`;
    undone = rows.length > 0;
  }
  if (undone) {
    const points = Number(chore.points);
    await sql`UPDATE profiles SET coins = GREATEST(0, coins - ${points}), xp = GREATEST(0, xp - ${points}) WHERE user_id = ${user.id}`;
    await sql`
      DELETE FROM household_events WHERE id = (
        SELECT id FROM household_events WHERE household_id = ${householdId} AND user_id = ${user.id} AND kind = 'complete' AND chore_id = ${params.id}
        ORDER BY created_at DESC LIMIT 1)`;
  }
  return { household: await loadHousehold(user.id) };
});
