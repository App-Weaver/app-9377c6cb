import { callAi } from "@/lib/ai";
import { db } from "@/lib/db";
import { WEEKDAYS, type WeeklyRecap } from "@/lib/game";
import { jsonError, requireUser, syncProfile } from "@/lib/state";

const RECAP_INSTRUCTIONS =
  "Write a weekly recap as the pet cat named in the input, speaking to its human. 4-6 short, warm, playful plain-text sentences: what got done, the best day, chores that kept getting skipped (kindly), and one gentle goal for next week. No lists, headings or markdown.";

type Sql = Awaited<ReturnType<typeof db>>;

/** The current recap week starts on Monday in the user's timezone. */
async function currentWeek(sql: Sql, userId: string) {
  const [row] = (await sql`
    WITH t AS (SELECT (now() AT TIME ZONE timezone)::date AS d FROM profiles WHERE user_id = ${userId})
    SELECT (d - ((EXTRACT(ISODOW FROM d)::int - 1)))::text AS week_start, d::text AS today FROM t`) as { week_start: string; today: string }[];
  return row;
}

async function storedRecap(sql: Sql, userId: string, weekStart: string): Promise<WeeklyRecap | null> {
  const [r] = (await sql`SELECT body, created_at FROM weekly_recaps WHERE user_id = ${userId} AND week_start = ${weekStart}`) as { body: string; created_at: string }[];
  return r ? { weekStart, text: r.body, createdAt: new Date(r.created_at).toISOString() } : null;
}

export async function GET() {
  try {
    const user = await requireUser();
    await syncProfile(user.id);
    const sql = await db();
    const week = await currentWeek(sql, user.id);
    return Response.json({ recap: await storedRecap(sql, user.id, week.week_start), weekStart: week.week_start });
  } catch (err) {
    return jsonError(err);
  }
}

const plain = (s: string) => s.replace(/[*_`#>|]/g, "").replace(/\s+\n/g, "\n").trim();

/** Builds plain facts about the last 7 days for the summarize call. Titles are user text and stay in the input only. */
async function weekFacts(sql: Sql, userId: string, today: string) {
  const [p] = (await sql`SELECT cat_name FROM profiles WHERE user_id = ${userId}`) as { cat_name: string }[];
  const comps = (await sql`
    SELECT c.completed_on::text AS on_day, COALESCE(ch.title, 'a deleted chore') AS title, ch.parent_id IS NOT NULL AS sub
    FROM completions c LEFT JOIN chores ch ON ch.id = c.chore_id
    WHERE c.user_id = ${userId} AND c.completed_on > ${today}::date - 7`) as { on_day: string; title: string; sub: boolean }[];
  const chores = (await sql`
    SELECT id, title, recurrence, weekday, created_at::date::text AS created_on, last_completed_on::text AS last_on
    FROM chores WHERE user_id = ${userId} AND parent_id IS NULL AND recurrence IN ('daily', 'weekly')`) as {
    id: string; title: string; recurrence: string; weekday: number | null; created_on: string; last_on: string | null;
  }[];
  const daily = (await sql`
    SELECT chore_id, count(DISTINCT completed_on)::int AS n FROM completions
    WHERE user_id = ${userId} AND completed_on > ${today}::date - 7 GROUP BY chore_id`) as { chore_id: string; n: number }[];

  const byDay = new Map<string, number>();
  const byTitle = new Map<string, number>();
  for (const c of comps) {
    byDay.set(c.on_day, (byDay.get(c.on_day) ?? 0) + 1);
    if (!c.sub) byTitle.set(c.title, (byTitle.get(c.title) ?? 0) + 1);
  }
  const dayName = (d: string) => WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()];
  const best = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const doneCount = new Map(daily.map((d) => [String(d.chore_id), d.n]));
  const skipped: string[] = [];
  const todayMs = Date.parse(`${today}T12:00:00Z`);
  for (const c of chores) {
    const ageDays = Math.min(7, Math.floor((todayMs - Date.parse(`${c.created_on}T12:00:00Z`)) / 86_400_000) + 1);
    if (c.recurrence === "daily") {
      const missed = ageDays - (doneCount.get(String(c.id)) ?? 0);
      if (ageDays >= 3 && missed >= 3) skipped.push(`${c.title} (missed ${missed} of ${ageDays} days)`);
    } else if (ageDays >= 7 && (doneCount.get(String(c.id)) ?? 0) === 0) skipped.push(`${c.title} (weekly, not done this week)`);
  }
  const lines = [
    `Cat name: ${p?.cat_name ?? "Mochi"}`,
    `Chores and steps completed in the last 7 days: ${comps.length}`,
    `Per day: ${[...byDay.entries()].sort().map(([d, n]) => `${dayName(d)} ${n}`).join(", ") || "none"}`,
    `Best day: ${best ? `${dayName(best[0])} with ${best[1]}` : "none yet"}`,
    `Done: ${[...byTitle.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([t, n]) => (n > 1 ? `${t} x${n}` : t)).join("; ") || "nothing yet"}`,
    `Often skipped: ${skipped.slice(0, 8).join("; ") || "nothing"}`,
  ];
  return { input: lines.join("\n").slice(0, 8000), total: comps.length };
}

export async function POST() {
  try {
    // Verify the Neon Auth session on the server before calling the AI endpoint.
    const user = await requireUser();
    await syncProfile(user.id);
    const sql = await db();
    const week = await currentWeek(sql, user.id);
    const existing = await storedRecap(sql, user.id, week.week_start);
    if (existing) return Response.json({ ok: true, recap: existing });

    const facts = await weekFacts(sql, user.id, week.today);
    const result = await callAi({
      operation: "summarize",
      input: facts.input,
      instructions: RECAP_INSTRUCTIONS,
      maxOutputTokens: 320,
      idempotencyKey: `recap:${user.id.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64)}:${week.week_start}`,
    });
    if (!result.ok) {
      return Response.json({ ok: false, state: result.state, message: result.message }, { status: result.httpStatus });
    }
    const text = plain(result.output).slice(0, 1500);
    if (!text) return Response.json({ ok: false, state: "error", message: "Your cat lost its train of thought. Try again." }, { status: 502 });
    const [row] = (await sql`
      INSERT INTO weekly_recaps (user_id, week_start, body) VALUES (${user.id}, ${week.week_start}, ${text})
      ON CONFLICT (user_id, week_start) DO UPDATE SET body = weekly_recaps.body
      RETURNING body, created_at`) as { body: string; created_at: string }[];
    return Response.json({ ok: true, recap: { weekStart: week.week_start, text: row.body, createdAt: new Date(row.created_at).toISOString() } });
  } catch (err) {
    return jsonError(err);
  }
}
