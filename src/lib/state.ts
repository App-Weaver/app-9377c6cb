import "server-only";
import { db } from "@/lib/db";
import { getSessionUser, type SessionUser } from "@/lib/auth/server";
import { decayMeters, normalizeChoreSort, normalizeLayout, type AppState, type Chore, type HabitatToy, type Profile, type Recurrence } from "@/lib/game";

type ProfileRow = {
  user_id: string;
  cat_name: string;
  coins: number;
  health: number;
  happiness: number;
  fullness: number;
  timezone: string;
  coat: string;
  accessory: string;
  wallpaper: string;
  floor: string;
  last_decay_at: string;
  last_chore_at: string | null;
  last_pet_at: string | null;
  bowl_item: string | null;
  layout: unknown;
  chore_sort: unknown;
  created_at: string;
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Please sign in to continue.");
  return user;
}

export function jsonError(err: unknown) {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  console.error("Unhandled API error", err instanceof Error ? err.message : "unknown");
  return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {}
  throw new HttpError(400, "Invalid request body.");
}

/** Ensures the profile exists and applies time-based meter decay. */
export async function syncProfile(userId: string): Promise<ProfileRow> {
  const sql = await db();
  await sql`INSERT INTO profiles (user_id) VALUES (${userId}) ON CONFLICT (user_id) DO NOTHING`;
  const [row] = (await sql`SELECT * FROM profiles WHERE user_id = ${userId}`) as ProfileRow[];
  const now = Date.now();
  const hoursElapsed = (now - new Date(row.last_decay_at).getTime()) / 3_600_000;
  if (hoursElapsed < 0.1) return row;
  const lastActive = new Date(row.last_chore_at ?? row.created_at).getTime();
  const hoursSinceChore = (now - lastActive) / 3_600_000;
  const next = decayMeters(row, hoursElapsed, hoursSinceChore);
  const [updated] = (await sql`
    UPDATE profiles
    SET health = ${next.health}, happiness = ${next.happiness}, fullness = ${next.fullness}, last_decay_at = now()
    WHERE user_id = ${userId} AND last_decay_at = ${row.last_decay_at}
    RETURNING *`) as ProfileRow[];
  return updated ?? row;
}

export async function loadState(user: SessionUser): Promise<AppState> {
  const sql = await db();
  const p = await syncProfile(user.id);
  const [choreRows, invRows, ownedRows, statRows, toyRows, decorRows] = (await Promise.all([
    sql`
      WITH today AS (SELECT (now() AT TIME ZONE ${p.timezone})::date AS d)
      SELECT id, parent_id, title, notes, difficulty, points, recurrence, weekday, created_at, priority, sort_order, stack_id, stack_pos,
        CASE WHEN recurrence = 'weekly' AND weekday IS NOT NULL
          THEN (weekday - EXTRACT(DOW FROM (SELECT d FROM today))::int + 7) % 7 END AS days_until_due,
        CASE recurrence
          WHEN 'daily' THEN last_completed_on IS NOT NULL AND last_completed_on = (SELECT d FROM today)
          WHEN 'weekly' THEN last_completed_on IS NOT NULL AND last_completed_on >= (SELECT d FROM today) - ((EXTRACT(DOW FROM (SELECT d FROM today))::int - weekday + 7) % 7)
          ELSE completed_at IS NOT NULL END AS done
      FROM chores WHERE user_id = ${user.id}
      ORDER BY created_at ASC`,
    sql`SELECT item_id, quantity FROM inventory WHERE user_id = ${user.id} AND quantity > 0`,
    sql`SELECT item_id FROM owned_cosmetics WHERE user_id = ${user.id}`,
    sql`
      WITH today AS (SELECT (now() AT TIME ZONE ${p.timezone})::date AS d),
      days AS (SELECT DISTINCT completed_on FROM completions WHERE user_id = ${user.id} AND completed_on > (SELECT d FROM today) - 400),
      ranked AS (SELECT completed_on, completed_on + (row_number() OVER (ORDER BY completed_on DESC))::int AS grp FROM days),
      latest AS (SELECT grp FROM ranked ORDER BY completed_on DESC LIMIT 1)
      SELECT
        (SELECT count(*)::int FROM completions WHERE user_id = ${user.id} AND completed_on = (SELECT d FROM today)) AS completed_today,
        COALESCE((
          SELECT count(*)::int FROM ranked
          WHERE grp = (SELECT grp FROM latest)
            AND (SELECT max(completed_on) FROM days) >= (SELECT d FROM today) - 1
        ), 0) AS streak`,
    sql`SELECT id, item_id, health FROM habitat_toys WHERE user_id = ${user.id} AND health > 0 ORDER BY created_at ASC`,
    sql`SELECT id, item_id, x, y, scale, placed FROM habitat_decor WHERE user_id = ${user.id} ORDER BY created_at ASC`,
  ])) as [
    Record<string, unknown>[],
    { item_id: string; quantity: number }[],
    { item_id: string }[],
    { completed_today: number; streak: number }[],
    { id: string; item_id: string; health: number }[],
    { id: string; item_id: string; x: number; y: number; scale: number; placed: boolean }[],
  ];

  const chores: Chore[] = choreRows.map((r) => ({
    id: String(r.id),
    parentId: r.parent_id ? String(r.parent_id) : null,
    title: String(r.title),
    notes: String(r.notes ?? ""),
    difficulty: Number(r.difficulty),
    points: Number(r.points),
    recurrence: r.recurrence === "daily" || r.recurrence === "weekly" ? r.recurrence : "once",
    weekday: r.weekday === null || r.weekday === undefined ? null : Number(r.weekday),
    daysUntilDue: r.days_until_due === null || r.days_until_due === undefined ? null : Number(r.days_until_due),
    done: Boolean(r.done),
    priority: Number(r.priority ?? 2),
    sortOrder: r.sort_order === null || r.sort_order === undefined ? null : Number(r.sort_order),
    stackId: r.stack_id ? String(r.stack_id) : null,
    stackPos: r.stack_pos === null || r.stack_pos === undefined ? null : Number(r.stack_pos),
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));

  const profile: Profile = {
    catName: p.cat_name,
    coins: p.coins,
    health: Math.round(p.health),
    happiness: Math.round(p.happiness),
    fullness: Math.round(p.fullness),
    coat: p.coat,
    accessory: p.accessory,
    wallpaper: p.wallpaper ?? "peach",
    floor: p.floor ?? "oak",
    timezone: p.timezone,
    streak: statRows[0]?.streak ?? 0,
    completedToday: statRows[0]?.completed_today ?? 0,
    lastChoreAt: p.last_chore_at ? new Date(p.last_chore_at).toISOString() : null,
    bowl: p.bowl_item ?? null,
    layout: normalizeLayout(p.layout),
    choreSort: normalizeChoreSort(p.chore_sort),
  };
  const toys: HabitatToy[] = toyRows.map((r) => ({ id: String(r.id), itemId: r.item_id, health: Number(r.health) }));

  return {
    user: { name: user.name, email: user.email },
    profile,
    chores,
    inventory: Object.fromEntries(invRows.map((r) => [r.item_id, r.quantity])),
    owned: ownedRows.map((r) => r.item_id),
    toys,
    decor: decorRows.map((r) => ({ id: String(r.id), itemId: r.item_id, x: Number(r.x), y: Number(r.y), scale: Number(r.scale ?? 1), placed: Boolean(r.placed) })),
  };
}

/** Runs a mutation for the signed-in user and responds with fresh state. */
export function withUser(fn: (user: SessionUser, request: Request, params: Record<string, string>) => Promise<unknown>) {
  return async (request: Request, ctx?: { params?: Promise<Record<string, string>> }) => {
    try {
      const user = await requireUser();
      const params = (await ctx?.params) ?? {};
      await syncProfile(user.id);
      const extra = await fn(user, request, params);
      const state = await loadState(user);
      return Response.json({ state, ...(extra && typeof extra === "object" ? extra : {}) });
    } catch (err) {
      return jsonError(err);
    }
  };
}

export function str(v: unknown, max: number, field: string, { required = true } = {}): string {
  if (v === undefined || v === null || v === "") {
    if (required) throw new HttpError(400, `${field} is required.`);
    return "";
  }
  if (typeof v !== "string") throw new HttpError(400, `${field} must be text.`);
  const t = v.trim();
  if (required && !t) throw new HttpError(400, `${field} is required.`);
  if (t.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return t;
}

/** Validates a chore schedule: one-off, daily, or weekly on a chosen day (0 = Sunday). */
export function parseSchedule(body: Record<string, unknown>): { recurrence: Recurrence; weekday: number | null } {
  if (body.recurrence === "daily") return { recurrence: "daily", weekday: null };
  if (body.recurrence === "weekly") {
    const weekday = Number(body.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new HttpError(400, "Pick a day of the week.");
    return { recurrence: "weekly", weekday };
  }
  return { recurrence: "once", weekday: null };
}

export function parsePriority(v: unknown): number {
  const n = Number(v);
  if (![1, 2, 3].includes(n)) throw new HttpError(400, "Pick a priority.");
  return n;
}

export function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
