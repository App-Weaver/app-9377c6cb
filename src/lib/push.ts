import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";
import { choreDone, choreRows } from "@/lib/household";
import { DEFAULT_REMINDER_SETTINGS, HUNGRY_BELOW, MAX_DAILY_REMINDERS, decayMeters, inQuietHours, type ReminderSettings } from "@/lib/game";

type Sql = Awaited<ReturnType<typeof db>>;
export type ReminderKind = "hungry" | "weekly" | "household";

// Only browser push services may be used as endpoints, so the server never posts to arbitrary URLs.
const PUSH_HOSTS = [/^jmt\d+\.google\.com$/, /(^|\.)fcm\.googleapis\.com$/, /(^|\.)android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function isPushEndpoint(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

let vapid: { publicKey: string; privateKey: string } | null = null;

/** VAPID keys from the environment if set, otherwise generated once and kept in the database. */
export async function vapidKeys(sql?: Sql) {
  if (vapid) return vapid;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return vapid;
  }
  const s = sql ?? (await db());
  const read = async () => ((await s`SELECT value FROM app_kv WHERE key = 'vapid'`) as { value: string }[])[0];
  let row = await read();
  if (!row) {
    const k = webpush.generateVAPIDKeys();
    await s`INSERT INTO app_kv (key, value) VALUES ('vapid', ${JSON.stringify({ publicKey: k.publicKey, privateKey: k.privateKey })}) ON CONFLICT DO NOTHING`;
    row = await read();
  }
  const k = JSON.parse(row.value) as { publicKey: string; privateKey: string };
  vapid = { publicKey: k.publicKey, privateKey: k.privateKey };
  return vapid;
}

function vapidSubject() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : "https://purrductive.vercel.app";
}

type SettingsRow = { enabled: boolean; hungry: boolean; weekly: boolean; household: boolean; quiet_start: number; quiet_end: number; daily_limit: number };

function toSettings(r: SettingsRow | undefined): ReminderSettings {
  if (!r) return { ...DEFAULT_REMINDER_SETTINGS };
  return { enabled: r.enabled, hungry: r.hungry, weekly: r.weekly, household: r.household, quietStart: r.quiet_start, quietEnd: r.quiet_end, dailyLimit: r.daily_limit };
}

export async function loadReminderSettings(sql: Sql, userId: string) {
  const [r] = (await sql`SELECT * FROM push_settings WHERE user_id = ${userId}`) as SettingsRow[];
  return toSettings(r);
}

export async function saveReminderSettings(sql: Sql, userId: string, patch: Partial<ReminderSettings>) {
  const s = { ...(await loadReminderSettings(sql, userId)), ...patch };
  const hour = (n: number) => Math.min(23, Math.max(0, Math.round(n)));
  const limit = Math.min(MAX_DAILY_REMINDERS, Math.max(1, Math.round(s.dailyLimit)));
  const [r] = (await sql`
    INSERT INTO push_settings (user_id, enabled, hungry, weekly, household, quiet_start, quiet_end, daily_limit)
    VALUES (${userId}, ${s.enabled}, ${s.hungry}, ${s.weekly}, ${s.household}, ${hour(s.quietStart)}, ${hour(s.quietEnd)}, ${limit})
    ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, hungry = EXCLUDED.hungry, weekly = EXCLUDED.weekly,
      household = EXCLUDED.household, quiet_start = EXCLUDED.quiet_start, quiet_end = EXCLUDED.quiet_end, daily_limit = EXCLUDED.daily_limit
    RETURNING *`) as SettingsRow[];
  return toSettings(r);
}

/** Delivers a notification to every browser the user subscribed; expired subscriptions are removed. */
export async function deliver(sql: Sql, userId: string, msg: { title: string; body: string; tag: string }) {
  const subs = (await sql`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ${userId}`) as { endpoint: string; p256dh: string; auth: string }[];
  if (subs.length === 0) return 0;
  const keys = await vapidKeys(sql);
  const payload = JSON.stringify({ title: msg.title.slice(0, 80), body: msg.body.slice(0, 220), tag: msg.tag, url: "/app" });
  let sent = 0;
  for (const s of subs) {
    if (!isPushEndpoint(s.endpoint)) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: 4 * 3600,
        timeout: 8000,
        vapidDetails: { subject: vapidSubject(), publicKey: keys.publicKey, privateKey: keys.privateKey },
      });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await sql`DELETE FROM push_subscriptions WHERE endpoint = ${s.endpoint}`;
      else console.error("Push delivery failed", status ?? "network");
    }
  }
  return sent;
}

/**
 * Sends one reminder of a kind per day, only if the user opted into it, it's outside their quiet
 * hours and they haven't reached their daily limit.
 */
export async function sendReminder(sql: Sql, userId: string, kind: ReminderKind, msg: { title: string; body: string }) {
  const [row] = (await sql`
    SELECT s.*, EXTRACT(HOUR FROM now() AT TIME ZONE p.timezone)::int AS hour, (now() AT TIME ZONE p.timezone)::date::text AS day
    FROM push_settings s JOIN profiles p ON p.user_id = s.user_id WHERE s.user_id = ${userId}`) as (SettingsRow & { hour: number; day: string })[];
  if (!row || !row.enabled || !row[kind]) return false;
  if (inQuietHours(row.hour, row.quiet_start, row.quiet_end)) return false;
  const claimed = await sql`
    INSERT INTO push_log (user_id, day, kind)
    SELECT ${userId}, ${row.day}::date, ${kind}
    WHERE (SELECT count(*) FROM push_log WHERE user_id = ${userId} AND day = ${row.day}::date) < ${row.daily_limit}
    ON CONFLICT DO NOTHING RETURNING 1`;
  if (claimed.length === 0) return false;
  return (await deliver(sql, userId, { ...msg, tag: `purr-${kind}` })) > 0;
}

/** Checks every opted-in user for a hungry-soon cat or a weekly chore due today. */
export async function sweepReminders() {
  const sql = await db();
  const rows = (await sql`
    WITH u AS (
      SELECT p.*, s.hungry AS want_hungry, s.weekly AS want_weekly,
        (now() AT TIME ZONE p.timezone)::date AS today, EXTRACT(HOUR FROM now() AT TIME ZONE p.timezone)::int AS hour
      FROM push_settings s JOIN profiles p ON p.user_id = s.user_id
      WHERE s.enabled AND EXISTS (SELECT 1 FROM push_subscriptions x WHERE x.user_id = s.user_id)
      LIMIT 1000
    )
    SELECT u.user_id, u.cat_name, u.health, u.happiness, u.fullness, u.last_decay_at, u.last_chore_at, u.created_at, u.want_hungry, u.want_weekly, u.hour,
      w.titles AS weekly_titles
    FROM u LEFT JOIN LATERAL (
      SELECT array_agg(c.title ORDER BY c.created_at) AS titles FROM chores c
      WHERE c.user_id = u.user_id AND c.parent_id IS NULL AND c.recurrence = 'weekly' AND c.weekday = EXTRACT(DOW FROM u.today)::int
        AND (c.last_completed_on IS NULL OR c.last_completed_on < u.today)
    ) w ON true`) as {
    user_id: string; cat_name: string; health: number; happiness: number; fullness: number; last_decay_at: string; last_chore_at: string | null;
    created_at: string; want_hungry: boolean; want_weekly: boolean; hour: number; weekly_titles: string[] | null;
  }[];
  const now = Date.now();
  let sent = 0;
  for (const r of rows) {
    const meters = decayMeters(r, (now - new Date(r.last_decay_at).getTime()) / 3_600_000, (now - new Date(r.last_chore_at ?? r.created_at).getTime()) / 3_600_000);
    if (r.want_hungry && meters.fullness < HUNGRY_BELOW + 10) {
      const body = meters.fullness < HUNGRY_BELOW
        ? `${r.cat_name} is hungry! Pop in and fill the bowl.`
        : `${r.cat_name}'s tummy is starting to rumble. A snack soon would make their day.`;
      if (await sendReminder(sql, r.user_id, "hungry", { title: `${r.cat_name} is getting hungry`, body })) sent++;
    }
    const titles = r.weekly_titles ?? [];
    if (r.want_weekly && titles.length > 0 && r.hour >= 9) {
      const more = titles.length > 1 ? ` and ${titles.length - 1} more weekly chore${titles.length > 2 ? "s" : ""}` : "";
      if (await sendReminder(sql, r.user_id, "weekly", { title: "A weekly chore is due today", body: `“${titles[0]}”${more} ${titles.length > 1 ? "are" : "is"} due today. ${r.cat_name} is cheering you on!` })) sent++;
    }
  }
  return { checked: rows.length, sent };
}

/** Runs a sweep at most every 10 minutes across all requests that ask for one. */
export async function maybeSweepReminders() {
  try {
    const sql = await db();
    const claimed = await sql`
      INSERT INTO app_kv (key, value, updated_at) VALUES ('reminder_sweep', '', now())
      ON CONFLICT (key) DO UPDATE SET updated_at = now() WHERE app_kv.updated_at < now() - interval '10 minutes'
      RETURNING 1`;
    if (claimed.length) await sweepReminders();
  } catch (err) {
    console.error("Reminder sweep failed", err instanceof Error ? err.message : "unknown");
  }
}

/** When only one household chore is left, nudges the housemates who could finish it. */
export async function notifyLastHouseholdChore(householdId: string, completerId: string, today: string) {
  try {
    const sql = await db();
    const open = (await choreRows(sql, householdId, today)).filter((c) => !choreDone(c, today));
    if (open.length !== 1) return;
    const last = open[0];
    const members = (await sql`SELECT user_id, display_name FROM household_members WHERE household_id = ${householdId}`) as { user_id: string; display_name: string }[];
    const who = members.find((m) => m.user_id === completerId)?.display_name ?? "A housemate";
    // Only people who still have to do it: everyone for a shared chore, or assignees who haven't yet.
    const waiting = last.assignees.filter((a) => !last.done_users.includes(a));
    const recipients = members.filter((m) => m.user_id !== completerId && (last.assignees.length === 0 || waiting.includes(m.user_id)));
    for (const m of recipients) {
      await sendReminder(sql, m.user_id, "household", {
        title: "One chore left for the bonus",
        body: `${who} just finished a chore. Only “${last.title}” is left before the all-done bonus.`,
      });
    }
  } catch (err) {
    console.error("Household reminder failed", err instanceof Error ? err.message : "unknown");
  }
}
