import { db } from "@/lib/db";
import { pointsForDifficulty } from "@/lib/game";
import { MAX_HOUSEHOLD_CHORES, loadHousehold, requireMembership } from "@/lib/household";
import { HttpError, parseSchedule, readJson, str, withUser } from "@/lib/state";

/** Adds a household chore, either shared (anyone can do it) or assigned to one member. */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const title = str(body.title, 120, "Title");
  const difficulty = Number(body.difficulty);
  if (![1, 2, 3, 4].includes(difficulty)) throw new HttpError(400, "Pick a difficulty.");
  const { recurrence, weekday } = parseSchedule(body);
  let assignee: string | null = null;
  if (typeof body.assignee === "string" && body.assignee) {
    const [m] = await sql`SELECT 1 FROM household_members WHERE household_id = ${householdId} AND user_id = ${body.assignee}`;
    if (!m) throw new HttpError(400, "That person isn't in your household.");
    assignee = body.assignee;
  }
  const rows = await sql`
    INSERT INTO household_chores (household_id, title, difficulty, points, recurrence, weekday, assignee, created_by)
    SELECT ${householdId}, ${title}, ${difficulty}, ${pointsForDifficulty(difficulty)}, ${recurrence}, ${weekday}, ${assignee}, ${user.id}
    WHERE (SELECT count(*) FROM household_chores WHERE household_id = ${householdId}) < ${MAX_HOUSEHOLD_CHORES}
    RETURNING 1`;
  if (rows.length === 0) throw new HttpError(400, "Your household has reached the chore limit.");
  return { household: await loadHousehold(user.id) };
});
