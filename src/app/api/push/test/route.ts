import { db } from "@/lib/db";
import { deliver } from "@/lib/push";
import { HttpError, jsonError, requireUser } from "@/lib/state";

/** Sends a sample reminder right away (ignores quiet hours and the daily limit), at most once a minute. */
export async function POST() {
  try {
    const user = await requireUser();
    const sql = await db();
    const claimed = await sql`
      INSERT INTO app_kv (key, value, updated_at) VALUES (${`push_test:${user.id}`}, '', now())
      ON CONFLICT (key) DO UPDATE SET updated_at = now() WHERE app_kv.updated_at < now() - interval '1 minute'
      RETURNING 1`;
    if (claimed.length === 0) throw new HttpError(429, "Give it a minute before sending another test.");
    const [p] = (await sql`SELECT cat_name FROM profiles WHERE user_id = ${user.id}`) as { cat_name: string }[];
    const name = p?.cat_name ?? "Your cat";
    const sent = await deliver(sql, user.id, { title: `${name} says hi`, body: `This is how ${name} will nudge you when the app is closed.`, tag: "purr-test" });
    if (sent === 0) throw new HttpError(409, "Couldn't reach this browser. Try turning reminders off and on again.");
    return Response.json({ sent });
  } catch (err) {
    return jsonError(err);
  }
}
