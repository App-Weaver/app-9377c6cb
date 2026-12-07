import { db } from "@/lib/db";
import { MAX_HOUSEHOLD_MEMBERS, addEvent, loadHousehold, newInviteCode, userToday } from "@/lib/household";
import { HttpError, jsonError, readJson, requireUser, str, syncProfile, withUser } from "@/lib/state";

export async function GET() {
  try {
    const user = await requireUser();
    await syncProfile(user.id);
    return Response.json({ household: await loadHousehold(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

/** Create, join (with an invite code) or leave a household. */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  const today = await userToday(sql, user.id);
  const [current] = (await sql`SELECT household_id FROM household_members WHERE user_id = ${user.id}`) as { household_id: string }[];
  const displayName = () => str(body.displayName, 24, "Your name", { required: false }) || (user.name ?? "").trim().slice(0, 24) || "Housemate";

  if (body.action === "create") {
    if (current) throw new HttpError(409, "Leave your current household first.");
    const name = str(body.name, 40, "Household name");
    const me = displayName();
    const [h] = (await sql`INSERT INTO households (name, invite_code) VALUES (${name}, ${newInviteCode()}) RETURNING id`) as { id: string }[];
    await sql`INSERT INTO household_members (household_id, user_id, display_name) VALUES (${h.id}, ${user.id}, ${me})`;
    await addEvent(sql, h.id, user.id, "create", today, name);
  } else if (body.action === "join") {
    if (current) throw new HttpError(409, "Leave your current household first.");
    const code = str(body.code, 16, "Invite code").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const me = displayName();
    const [h] = (await sql`SELECT id FROM households WHERE invite_code = ${code}`) as { id: string }[];
    if (!h) throw new HttpError(404, "No household has that invite code. Check it and try again.");
    const joined = await sql`
      INSERT INTO household_members (household_id, user_id, display_name)
      SELECT ${h.id}, ${user.id}, ${me}
      WHERE (SELECT count(*) FROM household_members WHERE household_id = ${h.id}) < ${MAX_HOUSEHOLD_MEMBERS}
      ON CONFLICT DO NOTHING RETURNING 1`;
    if (joined.length === 0) throw new HttpError(409, `That household is full (up to ${MAX_HOUSEHOLD_MEMBERS} people).`);
    await addEvent(sql, h.id, user.id, "join", today);
  } else if (body.action === "leave") {
    if (!current) return { household: null };
    const hid = current.household_id;
    await addEvent(sql, hid, user.id, "leave", today);
    await sql`UPDATE household_chores SET assignee = NULL, assignees = array_remove(assignees, ${user.id}) WHERE household_id = ${hid} AND ${user.id} = ANY(assignees)`;
    await sql`DELETE FROM household_members WHERE household_id = ${hid} AND user_id = ${user.id}`;
    await sql`DELETE FROM households WHERE id = ${hid} AND NOT EXISTS (SELECT 1 FROM household_members WHERE household_id = ${hid})`;
  } else {
    throw new HttpError(400, "Unknown household action.");
  }
  return { household: await loadHousehold(user.id) };
});
