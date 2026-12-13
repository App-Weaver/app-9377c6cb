import { after } from "next/server";
import { db } from "@/lib/db";
import { maybeSweepReminders } from "@/lib/push";
import { DAILY_LOGIN_BONUS } from "@/lib/game";
import { readJson, str, withUser } from "@/lib/state";
import { resolveTimezone } from "@/lib/timezone";

/**
 * Grants the daily login bonus once per local day, resetting at the user's midnight. The day is the
 * device's own date when it is plausible (within a day of UTC), else today in the saved timezone.
 */
export const POST = withUser(async (user, request) => {
  // Piggyback on app traffic for more timely reminders than the daily cron alone.
  after(maybeSweepReminders);
  const body = await readJson(request).catch(() => ({}) as Record<string, unknown>);
  const sql = await db();
  if (typeof body.timezone === "string" && body.timezone) {
    const tz = await resolveTimezone(sql, str(body.timezone, 64, "Timezone"));
    // Dates saved while the zone was wrong can sit a day ahead of the local date; pull them back
    // so today's bonus and daily chores aren't blocked by a day that hasn't started yet.
    const [current] = (await sql`SELECT timezone FROM profiles WHERE user_id = ${user.id}`) as { timezone: string }[];
    if (tz && current && current.timezone !== tz) {
      await sql.transaction([
        sql`
          UPDATE profiles SET timezone = ${tz},
            last_login_bonus_on = CASE WHEN last_login_bonus_on > (now() AT TIME ZONE ${tz})::date
              THEN (now() AT TIME ZONE ${tz})::date - 1 ELSE last_login_bonus_on END
          WHERE user_id = ${user.id}`,
        sql`
          UPDATE chores SET last_completed_on = (now() AT TIME ZONE ${tz})::date - 1
          WHERE user_id = ${user.id} AND last_completed_on > (now() AT TIME ZONE ${tz})::date`,
      ]);
    }
  }
  const localDay =
    typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) && !Number.isNaN(Date.parse(`${body.today}T00:00:00Z`))
      ? new Date(`${body.today}T00:00:00Z`).toISOString().slice(0, 10) === body.today
        ? body.today
        : null
      : null;
  const granted = await sql`
    WITH today AS (
      SELECT CASE WHEN ${localDay}::date BETWEEN (now() AT TIME ZONE 'UTC')::date - 1 AND (now() AT TIME ZONE 'UTC')::date + 1
        THEN ${localDay}::date ELSE (now() AT TIME ZONE timezone)::date END AS d
      FROM profiles WHERE user_id = ${user.id})
    UPDATE profiles
    SET coins = coins + ${DAILY_LOGIN_BONUS}, last_login_bonus_on = (SELECT d FROM today)
    WHERE user_id = ${user.id} AND (last_login_bonus_on IS NULL OR last_login_bonus_on < (SELECT d FROM today))
    RETURNING 1`;
  return { bonus: granted.length > 0 ? DAILY_LOGIN_BONUS : 0 };
});
