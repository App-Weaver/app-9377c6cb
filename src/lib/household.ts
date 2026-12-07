import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import {
  HOUSEHOLD_ALL_DONE_BONUS, catMood, type Household, type HouseholdChore, type HouseholdEvent, type Recurrence,
} from "@/lib/game";
import { HttpError } from "@/lib/state";

type Sql = Awaited<ReturnType<typeof db>>;

export const MAX_HOUSEHOLD_MEMBERS = 8;
export const MAX_HOUSEHOLD_CHORES = 100;

export type ChoreRow = {
  id: string; title: string; difficulty: number; points: number; recurrence: Recurrence; weekday: number | null;
  assignee: string | null; created_by: string; completed_at: string | null; last_completed_on: string | null; completed_by: string | null;
};

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newInviteCode() {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

function dow(day: string) {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}
function addDays(day: string, n: number) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whether a household chore counts as done for the current day/week cycle. */
export function choreDone(c: ChoreRow, today: string) {
  if (c.recurrence === "daily") return c.last_completed_on === today;
  if (c.recurrence === "weekly") {
    if (!c.last_completed_on || c.weekday === null) return false;
    return c.last_completed_on >= addDays(today, -((dow(today) - c.weekday + 7) % 7));
  }
  return c.completed_at !== null;
}

export async function userToday(sql: Sql, userId: string) {
  const [r] = (await sql`SELECT (now() AT TIME ZONE timezone)::date::text AS d FROM profiles WHERE user_id = ${userId}`) as { d: string }[];
  return r?.d ?? new Date().toISOString().slice(0, 10);
}

/** The caller's household membership, or a 404 when they haven't joined one. */
export async function requireMembership(sql: Sql, userId: string) {
  const [m] = (await sql`SELECT household_id, display_name FROM household_members WHERE user_id = ${userId}`) as { household_id: string; display_name: string }[];
  if (!m) throw new HttpError(404, "You're not in a household yet.");
  return { householdId: String(m.household_id), name: m.display_name };
}

export async function choreRows(sql: Sql, householdId: string) {
  return (await sql`
    SELECT id, title, difficulty, points, recurrence, weekday, assignee, created_by, completed_at, last_completed_on::text AS last_completed_on, completed_by
    FROM household_chores WHERE household_id = ${householdId} ORDER BY created_at ASC`) as ChoreRow[];
}

export async function addEvent(sql: Sql, householdId: string, userId: string, kind: HouseholdEvent["kind"], today: string, detail = "", coins = 0, choreId: string | null = null) {
  await sql`
    INSERT INTO household_events (household_id, user_id, kind, chore_id, detail, coins, on_day)
    VALUES (${householdId}, ${userId}, ${kind}, ${choreId}, ${detail.slice(0, 200)}, ${coins}, ${today})`;
}

/**
 * Once every household chore is done for the day, everyone who completed at least one of
 * them today gets a bonus (at most once per household per day).
 */
export async function maybeAllDoneBonus(sql: Sql, householdId: string, today: string) {
  const rows = await choreRows(sql, householdId);
  if (rows.length === 0 || !rows.every((c) => choreDone(c, today))) return [];
  const claimed = await sql`INSERT INTO household_bonuses (household_id, day) VALUES (${householdId}, ${today}) ON CONFLICT DO NOTHING RETURNING 1`;
  if (claimed.length === 0) return [];
  const helpers = (await sql`
    SELECT DISTINCT e.user_id FROM household_events e
    JOIN household_members m ON m.household_id = e.household_id AND m.user_id = e.user_id
    WHERE e.household_id = ${householdId} AND e.kind = 'complete' AND e.on_day = ${today}`) as { user_id: string }[];
  const ids = helpers.map((h) => h.user_id);
  if (ids.length === 0) return [];
  await sql`UPDATE profiles SET coins = coins + ${HOUSEHOLD_ALL_DONE_BONUS} WHERE user_id = ANY(${ids}::text[])`;
  for (const id of ids) await addEvent(sql, householdId, id, "bonus", today, "", HOUSEHOLD_ALL_DONE_BONUS);
  return ids;
}

export async function loadHousehold(userId: string): Promise<Household | null> {
  const sql = await db();
  const [h] = (await sql`
    SELECT h.id, h.name, h.invite_code FROM household_members m JOIN households h ON h.id = m.household_id
    WHERE m.user_id = ${userId}`) as { id: string; name: string; invite_code: string }[];
  if (!h) return null;
  const today = await userToday(sql, userId);
  const [members, chores, feed, bonus, played] = (await Promise.all([
    sql`
      SELECT m.user_id, m.display_name, p.cat_name, p.coat, p.accessory, p.health, p.happiness, p.fullness,
        (SELECT count(*)::int FROM household_events e WHERE e.household_id = m.household_id AND e.user_id = m.user_id AND e.kind = 'complete' AND e.on_day = ${today}) AS chores_today
      FROM household_members m LEFT JOIN profiles p ON p.user_id = m.user_id
      WHERE m.household_id = ${h.id} ORDER BY m.joined_at ASC`,
    choreRows(sql, h.id),
    sql`
      SELECT e.id, e.kind, e.user_id, e.detail, e.coins, e.created_at, m.display_name
      FROM household_events e LEFT JOIN household_members m ON m.household_id = e.household_id AND m.user_id = e.user_id
      WHERE e.household_id = ${h.id} ORDER BY e.created_at DESC LIMIT 30`,
    sql`SELECT 1 FROM household_bonuses WHERE household_id = ${h.id} AND day = ${today}`,
    sql`SELECT detail FROM household_events WHERE household_id = ${h.id} AND user_id = ${userId} AND kind = 'playdate' AND on_day = ${today}`,
  ])) as [
    { user_id: string; display_name: string; cat_name: string | null; coat: string | null; accessory: string | null; health: number; happiness: number; fullness: number; chores_today: number }[],
    ChoreRow[],
    { id: string; kind: HouseholdEvent["kind"]; user_id: string; detail: string; coins: number; created_at: string; display_name: string | null }[],
    unknown[],
    { detail: string }[],
  ];
  const memberIds = new Set(members.map((m) => m.user_id));
  return {
    id: String(h.id),
    name: h.name,
    inviteCode: h.invite_code,
    me: userId,
    members: members.map((m) => ({
      userId: m.user_id,
      name: m.display_name,
      isMe: m.user_id === userId,
      choresToday: m.chores_today,
      cat: {
        name: m.cat_name ?? "Mochi", coat: m.coat ?? "ginger", accessory: m.accessory ?? "none",
        mood: catMood({ health: Number(m.health ?? 90), happiness: Number(m.happiness ?? 80), fullness: Number(m.fullness ?? 70) }),
      },
    })),
    chores: chores.map((c): HouseholdChore => ({
      id: String(c.id), title: c.title, difficulty: c.difficulty, points: c.points, recurrence: c.recurrence, weekday: c.weekday,
      assignee: c.assignee && memberIds.has(c.assignee) ? c.assignee : null,
      done: choreDone(c, today), doneBy: choreDone(c, today) ? c.completed_by : null, createdBy: c.created_by,
    })),
    feed: feed.map((e) => ({
      id: String(e.id), kind: e.kind, userId: e.user_id, name: e.display_name ?? "A former housemate", detail: e.detail, coins: e.coins,
      at: new Date(e.created_at).toISOString(),
    })),
    bonusToday: bonus.length > 0,
    playedToday: played.map((p) => p.detail.split("|")[0]),
  };
}
