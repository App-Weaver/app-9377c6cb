import { after } from "next/server";
import { db } from "@/lib/db";
import { maybeSweepReminders } from "@/lib/push";
import { DAILY_LOGIN_BONUS } from "@/lib/game";
import { readJson, str, withUser } from "@/lib/state";

/**
 * Grants the daily login bonus once per day in the user's timezone. The browser's timezone is
 * saved first so the day boundary matches the user's local midnight.
 */
export const POST = withUser(async (user, request) => {
  // Piggyback on app traffic for more timely reminders than the daily cron alone.
  after(maybeSweepReminders);
  const body = await readJson(request).catch(() => ({}) as Record<string, unknown>);
  const sql = await db();
  if (typeof body.timezone === "string" && body.timezone) {
    const tz = str(body.timezone, 64, "Timezone");
    await sql`
      UPDATE profiles SET timezone = ${tz}
      WHERE user_id = ${user.id} AND timezone IS DISTINCT FROM ${tz}
        AND EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = ${tz})`;
  }
  const granted = await sql`
    WITH today AS (SELECT (now() AT TIME ZONE timezone)::date AS d FROM profiles WHERE user_id = ${user.id})
    UPDATE profiles
    SET coins = coins + ${DAILY_LOGIN_BONUS}, last_login_bonus_on = (SELECT d FROM today)
    WHERE user_id = ${user.id} AND (last_login_bonus_on IS NULL OR last_login_bonus_on < (SELECT d FROM today))
    RETURNING 1`;
  return { bonus: granted.length > 0 ? DAILY_LOGIN_BONUS : 0 };
});
