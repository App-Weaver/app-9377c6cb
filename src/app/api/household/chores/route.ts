import { db } from "@/lib/db";
import { pointsForDifficulty } from "@/lib/game";
import { MAX_HOUSEHOLD_CHORES, loadHousehold, parseAssignees, requireMembership } from "@/lib/household";
import { HttpError, parseSchedule, readJson, str, withUser } from "@/lib/state";

/** Adds a household chore, either shared (anyone can do it) or assigned to one or more members. */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const title = str(body.title, 120, "Title");
  const difficulty = Number(body.difficulty);
  if (![1, 2, 3, 4].includes(difficulty)) throw new HttpError(400, "Pick a difficulty.");
  const { recurrence, weekday } = parseSchedule(body);
  const assignees = await parseAssignees(sql, householdId, body);
  const rows = await sql`
    INSERT INTO household_chores (household_id, title, difficulty, points, recurrence, weekday, assignees, created_by)
    SELECT ${householdId}, ${title}, ${difficulty}, ${pointsForDifficulty(difficulty)}, ${recurrence}, ${weekday}, ${assignees}::text[], ${user.id}
    WHERE (SELECT count(*) FROM household_chores WHERE household_id = ${householdId}) < ${MAX_HOUSEHOLD_CHORES}
    RETURNING 1`;
  if (rows.length === 0) throw new HttpError(400, "Your household has reached the chore limit.");
  return { household: await loadHousehold(user.id) };
});
