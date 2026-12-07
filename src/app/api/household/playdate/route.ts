import { db } from "@/lib/db";
import { PLAYDATE_HAPPINESS, XP_PLAYDATE } from "@/lib/game";
import { addEvent, loadHousehold, requireMembership, userToday } from "@/lib/household";
import { HttpError, readJson, str, withUser } from "@/lib/state";

/** Invites a housemate's cat over to play. Both cats get happier, once per friend per day. */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const friendId = str(body.friendId, 128, "Friend");
  if (friendId === user.id) throw new HttpError(400, "Pick a housemate's cat.");
  const sql = await db();
  const { householdId } = await requireMembership(sql, user.id);
  const [friend] = (await sql`
    SELECT m.display_name, p.cat_name, p.coat, p.accessory FROM household_members m LEFT JOIN profiles p ON p.user_id = m.user_id
    WHERE m.household_id = ${householdId} AND m.user_id = ${friendId}`) as { display_name: string; cat_name: string | null; coat: string | null; accessory: string | null }[];
  if (!friend) throw new HttpError(404, "That housemate isn't in your household.");
  const today = await userToday(sql, user.id);
  const [already] = await sql`
    SELECT 1 FROM household_events WHERE household_id = ${householdId} AND user_id = ${user.id} AND kind = 'playdate'
      AND on_day = ${today} AND split_part(detail, '|', 1) = ${friendId}`;
  const catName = friend.cat_name ?? "Mochi";
  if (!already) {
    await sql`UPDATE profiles SET happiness = LEAST(100, happiness + ${PLAYDATE_HAPPINESS}), xp = xp + ${XP_PLAYDATE} WHERE user_id IN (${user.id}, ${friendId})`;
    await addEvent(sql, householdId, user.id, "playdate", today, `${friendId}|${catName}`);
  }
  return {
    rewarded: !already,
    friendCat: { name: catName, coat: friend.coat ?? "ginger", accessory: friend.accessory ?? "none", owner: friend.display_name },
    household: await loadHousehold(user.id),
  };
});
