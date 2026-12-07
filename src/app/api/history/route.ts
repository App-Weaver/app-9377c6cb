import { db } from "@/lib/db";
import type { HistoryData } from "@/lib/game";
import { jsonError, requireUser, syncProfile } from "@/lib/state";

/** Completed chores (about the last 13 months) and the daily fullness log, for the history calendar and insights. */
export async function GET() {
  try {
    const user = await requireUser();
    const p = await syncProfile(user.id);
    const sql = await db();
    const [comps, meters, [t]] = (await Promise.all([
      sql`
        SELECT c.chore_id, COALESCE(ch.title, 'Deleted chore') AS title, parent.title AS parent_title, c.coins, c.completed_on::text AS on_day
        FROM completions c
        LEFT JOIN chores ch ON ch.id = c.chore_id AND ch.user_id = c.user_id
        LEFT JOIN chores parent ON parent.id = ch.parent_id AND parent.user_id = c.user_id
        WHERE c.user_id = ${user.id} AND c.completed_on > (now() AT TIME ZONE ${p.timezone})::date - 400
        ORDER BY c.created_at ASC LIMIT 5000`,
      sql`
        SELECT day::text AS day, min_fullness, last_fullness FROM meter_days
        WHERE user_id = ${user.id} AND day > (now() AT TIME ZONE ${p.timezone})::date - 60 ORDER BY day ASC`,
      sql`SELECT (now() AT TIME ZONE ${p.timezone})::date::text AS today`,
    ])) as [
      { chore_id: string | null; title: string; parent_title: string | null; coins: number; on_day: string }[],
      { day: string; min_fullness: number; last_fullness: number }[],
      { today: string }[],
    ];
    const history: HistoryData = {
      completions: comps.map((c) => ({ choreId: c.chore_id ? String(c.chore_id) : null, title: c.title, parentTitle: c.parent_title, coins: Number(c.coins), on: c.on_day })),
      meters: meters.map((m) => ({ day: m.day, min: Math.round(Number(m.min_fullness)), last: Math.round(Number(m.last_fullness)) })),
      today: t.today,
    };
    return Response.json({ history });
  } catch (err) {
    return jsonError(err);
  }
}
