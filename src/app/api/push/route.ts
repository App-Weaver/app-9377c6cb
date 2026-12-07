import { db } from "@/lib/db";
import { MAX_DAILY_REMINDERS, type ReminderSettings } from "@/lib/game";
import { isPushEndpoint, loadReminderSettings, saveReminderSettings, vapidKeys } from "@/lib/push";
import { HttpError, jsonError, readJson, requireUser } from "@/lib/state";

function settingsPatch(v: unknown): Partial<ReminderSettings> {
  if (!v || typeof v !== "object") return {};
  const s = v as Record<string, unknown>;
  const out: Partial<ReminderSettings> = {};
  for (const k of ["hungry", "weekly", "household"] as const) if (typeof s[k] === "boolean") out[k] = s[k];
  for (const k of ["quietStart", "quietEnd"] as const) {
    if (s[k] === undefined) continue;
    const n = Number(s[k]);
    if (!Number.isInteger(n) || n < 0 || n > 23) throw new HttpError(400, "Quiet hours must be between 0 and 23.");
    out[k] = n;
  }
  if (s.dailyLimit !== undefined) {
    const n = Number(s.dailyLimit);
    if (!Number.isInteger(n) || n < 1 || n > MAX_DAILY_REMINDERS) throw new HttpError(400, `The daily limit must be 1 to ${MAX_DAILY_REMINDERS}.`);
    out.dailyLimit = n;
  }
  return out;
}

function key(v: unknown, field: string) {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{8,200}={0,2}$/.test(v)) throw new HttpError(400, `Invalid subscription ${field}.`);
  return v;
}

/** The public VAPID key the browser needs to subscribe, plus the user's reminder settings. */
export async function GET() {
  try {
    const user = await requireUser();
    const sql = await db();
    const [{ publicKey }, settings, subs] = await Promise.all([
      vapidKeys(sql),
      loadReminderSettings(sql, user.id),
      sql`SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = ${user.id}`,
    ]);
    return Response.json({ publicKey, settings, devices: Number(subs[0]?.n ?? 0) });
  } catch (err) {
    return jsonError(err);
  }
}

/** Saves this browser's push subscription and turns reminders on. */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const sub = (body.subscription ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    const endpoint = typeof sub.endpoint === "string" && sub.endpoint.length <= 1000 ? sub.endpoint : "";
    if (!isPushEndpoint(endpoint)) throw new HttpError(400, "This browser's push service isn't supported.");
    const p256dh = key(sub.keys?.p256dh, "key");
    const auth = key(sub.keys?.auth, "secret");
    const sql = await db();
    const [{ n }] = (await sql`SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = ${user.id} AND endpoint <> ${endpoint}`) as { n: number }[];
    if (n >= 10) await sql`DELETE FROM push_subscriptions WHERE endpoint = (SELECT endpoint FROM push_subscriptions WHERE user_id = ${user.id} ORDER BY created_at ASC LIMIT 1)`;
    await sql`
      INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (${endpoint}, ${user.id}, ${p256dh}, ${auth})
      ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`;
    const settings = await saveReminderSettings(sql, user.id, { ...settingsPatch(body.settings), enabled: true });
    return Response.json({ settings });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const settings = await saveReminderSettings(await db(), user.id, settingsPatch(body.settings));
    return Response.json({ settings });
  } catch (err) {
    return jsonError(err);
  }
}

/** Removes this browser's subscription; reminders turn off when no browsers are left. */
export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request).catch(() => ({}) as Record<string, unknown>);
    const sql = await db();
    if (typeof body.endpoint === "string") await sql`DELETE FROM push_subscriptions WHERE endpoint = ${body.endpoint} AND user_id = ${user.id}`;
    else await sql`DELETE FROM push_subscriptions WHERE user_id = ${user.id}`;
    const [{ n }] = (await sql`SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = ${user.id}`) as { n: number }[];
    const settings = n === 0 ? await saveReminderSettings(sql, user.id, { enabled: false }) : await loadReminderSettings(sql, user.id);
    return Response.json({ settings, devices: n });
  } catch (err) {
    return jsonError(err);
  }
}
