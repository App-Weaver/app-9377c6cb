import { db } from "@/lib/db";
import {
  ALL_COSMETIC_IDS, CONSUMABLES, DECORATIONS, DECOR_SCALE_MAX, DECOR_SCALE_MIN, clampDecorScale, FREE_COSMETICS, MAX_HABITAT_TOYS, MAX_PLACED_DECOR,
  GOLDEN_BOWL, SUBTASK_POINTS, TOY_MAX_HEALTH, clamp, findCosmetic, normalizeChoreSort, normalizeLayout, pointsForDifficulty,
} from "@/lib/game";
import { HttpError, withUser, readJson } from "@/lib/state";

const MAX_CHORES = 300;
const MAX_COMPLETIONS = 2000;
const MAX_DECOR = 100;
const EARLIEST = Date.UTC(2024, 0, 1);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown, max: number): Obj[] => (Array.isArray(v) ? v.slice(0, max).map(obj) : []);
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ts = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= EARLIEST && v <= Date.now() + 60_000 ? new Date(v).toISOString() : null);
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

/** Validates browser-saved guest progress; never trusts ids, prices or catalog entries from the client. */
function parseGuest(raw: unknown) {
  const data = obj(raw);
  if (data.v !== 1) throw new HttpError(400, "Unrecognized guest data.");
  const p = obj(data.profile);

  const ids = new Map<string, string>();
  const parents: Obj[] = [];
  const children: Obj[] = [];
  for (const c of list(data.chores, MAX_CHORES)) {
    const title = text(c.title, 120);
    if (!title || typeof c.id !== "string" || ids.has(c.id)) continue;
    ids.set(c.id, crypto.randomUUID());
    (c.parentId ? children : parents).push(c);
  }
  const stacks = new Map<string, string>();
  const stackOf = (v: unknown) => {
    if (typeof v !== "string" || !v || v.length > 64) return null;
    if (!stacks.has(v)) stacks.set(v, crypto.randomUUID());
    return stacks.get(v)!;
  };
  const chore = (c: Obj, parent: { recurrence: string; weekday: number | null } | null) => {
    const difficulty = parent ? 1 : [1, 2, 3, 4].includes(c.difficulty as number) ? (c.difficulty as number) : 2;
    let recurrence = c.recurrence === "daily" || c.recurrence === "weekly" ? (c.recurrence as string) : "once";
    let weekday = recurrence === "weekly" && Number.isInteger(c.weekday) && (c.weekday as number) >= 0 && (c.weekday as number) <= 6 ? (c.weekday as number) : null;
    if (recurrence === "weekly" && weekday === null) recurrence = "once";
    if (parent) ({ recurrence, weekday } = parent);
    return {
      id: ids.get(c.id as string)!,
      parentId: parent ? ids.get(c.parentId as string)! : null,
      title: text(c.title, 120),
      notes: text(c.notes, 500),
      difficulty,
      points: parent ? SUBTASK_POINTS : pointsForDifficulty(difficulty),
      recurrence,
      weekday,
      completedAt: ts(c.completedAt),
      lastCompletedOn: day(c.lastCompletedOn),
      createdAt: ts(c.createdAt) ?? new Date().toISOString(),
      priority: !parent && [1, 2, 3].includes(c.priority as number) ? (c.priority as number) : 2,
      sortOrder: !parent && Number.isFinite(c.sortOrder) ? Math.max(-1e6, Math.min(1e6, c.sortOrder as number)) : null,
      stackId: parent ? null : stackOf(c.stackId),
      stackPos: !parent && Number.isInteger(c.stackPos) ? Math.max(0, Math.min(1000, c.stackPos as number)) : null,
    };
  };
  const parentRows = parents.map((c) => chore(c, null));
  const byId = new Map(parentRows.map((r) => [r.id, r]));
  const childRows = children
    .filter((c) => byId.has(ids.get(c.parentId as string) ?? ""))
    .map((c) => chore(c, byId.get(ids.get(c.parentId as string)!)!));

  const completions = list(data.completions, MAX_COMPLETIONS)
    .map((c) => ({
      choreId: typeof c.choreId === "string" ? ids.get(c.choreId) ?? null : null,
      coins: Math.round(num(c.coins, 1, 100, 1)),
      on: day(c.on),
      at: ts(c.at) ?? new Date().toISOString(),
    }))
    .filter((c) => c.on !== null);

  const inv = obj(data.inventory);
  const inventory = CONSUMABLES.map((c) => ({ itemId: c.id, quantity: Math.round(num(inv[c.id], 0, 999, 0)) })).filter((i) => i.quantity > 0);

  const ownedIn = new Set(Array.isArray(data.owned) ? data.owned.filter((x): x is string => typeof x === "string") : []);
  // Exclusive rewards are never imported; they are re-earned from the imported progress.
  const owned = ALL_COSMETIC_IDS.filter(
    (id) => ownedIn.has(id) && !FREE_COSMETICS.includes(id) && !findCosmetic(id)?.exclusive && id !== GOLDEN_BOWL,
  );
  const toyIds = new Set(CONSUMABLES.filter((c) => c.kind === "toy").map((c) => c.id));
  const toysTried = Array.isArray(data.toysTried) ? [...new Set(data.toysTried.filter((x): x is string => typeof x === "string" && toyIds.has(x)))] : [];
  const wearable = (kind: string, id: unknown, fallback: string) =>
    typeof id === "string" && (FREE_COSMETICS.includes(`${kind}:${id}`) || owned.includes(`${kind}:${id}`)) ? id : fallback;

  const toys = list(data.toys, MAX_HABITAT_TOYS)
    .filter((t) => CONSUMABLES.some((c) => c.id === t.itemId && c.kind === "toy"))
    .map((t) => ({ itemId: t.itemId as string, health: Math.round(num(t.health, 0, TOY_MAX_HEALTH, TOY_MAX_HEALTH)) }))
    .filter((t) => t.health > 0);

  let placedCount = 0;
  const decor = list(data.decor, MAX_DECOR)
    .filter((d) => DECORATIONS.some((x) => x.id === d.itemId))
    .map((d) => {
      const placed = d.placed === true && placedCount < MAX_PLACED_DECOR;
      if (placed) placedCount += 1;
      return { itemId: d.itemId as string, x: num(d.x, 3, 97, 50), y: num(d.y, 0, 85, 20), scale: clampDecorScale(num(d.scale, DECOR_SCALE_MIN, DECOR_SCALE_MAX, 1)), placed, createdAt: ts(d.createdAt) ?? new Date().toISOString() };
    });

  const bowl = CONSUMABLES.some((c) => c.id === p.bowl && c.kind === "food") ? (p.bowl as string) : null;
  const profile = {
    catName: text(p.catName, 24) || "Mochi",
    coins: Math.round(num(p.coins, 0, 1_000_000, 25)),
    health: clamp(num(p.health, 0, 100, 90)),
    happiness: clamp(num(p.happiness, 0, 100, 80)),
    fullness: clamp(num(p.fullness, 0, 100, 70)),
    coat: wearable("coat", p.coat, "ginger"),
    accessory: wearable("accessory", p.accessory, "none"),
    wallpaper: wearable("wallpaper", p.wallpaper, "peach"),
    floor: wearable("floor", p.floor, "oak"),
    bowl,
    layout: normalizeLayout(p.layout),
    choreSort: normalizeChoreSort(p.choreSort),
    lastDecayAt: ts(p.lastDecayAt) ?? new Date().toISOString(),
    lastChoreAt: ts(p.lastChoreAt),
    lastBonusOn: day(p.lastBonusOn),
    lastHungryAt: ts(p.lastHungryAt),
    stacksFinished: Math.round(num(p.stacksFinished, 0, 10_000, 0)),
    xp: Math.round(num(p.xp, 0, 1_000_000, 0)),
  };
  return { profile, parentRows, childRows, completions, inventory, owned, toys, decor, toysTried };
}

/**
 * Moves browser-saved guest progress into the signed-in account, but only when the account
 * is brand new and still empty. Existing accounts keep their own data.
 */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  const [fresh] = await sql`
    SELECT 1 FROM profiles
    WHERE user_id = ${user.id} AND created_at > now() - interval '30 minutes'
      AND NOT EXISTS (SELECT 1 FROM chores WHERE user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM completions WHERE user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM inventory WHERE user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM owned_cosmetics WHERE user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM habitat_toys WHERE user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM habitat_decor WHERE user_id = ${user.id})`;
  if (!fresh) return { imported: false };

  const g = parseGuest(body.data);
  const p = g.profile;
  const choreInsert = (rows: typeof g.parentRows) => sql`
    INSERT INTO chores (id, user_id, parent_id, title, notes, difficulty, points, recurrence, weekday, completed_at, last_completed_on, created_at, priority, sort_order, stack_id, stack_pos)
    SELECT t.id, ${user.id}, t.parent_id, t.title, t.notes, t.difficulty, t.points, t.recurrence, t.weekday, t.completed_at, t.last_completed_on, t.created_at, t.priority, t.sort_order, t.stack_id, t.stack_pos
    FROM unnest(
      ${rows.map((r) => r.id)}::uuid[], ${rows.map((r) => r.parentId)}::uuid[], ${rows.map((r) => r.title)}::text[],
      ${rows.map((r) => r.notes)}::text[], ${rows.map((r) => r.difficulty)}::smallint[], ${rows.map((r) => r.points)}::int[],
      ${rows.map((r) => r.recurrence)}::text[], ${rows.map((r) => r.weekday)}::smallint[], ${rows.map((r) => r.completedAt)}::timestamptz[],
      ${rows.map((r) => r.lastCompletedOn)}::date[], ${rows.map((r) => r.createdAt)}::timestamptz[],
      ${rows.map((r) => r.priority)}::smallint[], ${rows.map((r) => r.sortOrder)}::float8[], ${rows.map((r) => (r.stackId && r.stackPos !== null ? r.stackId : null))}::uuid[],
      ${rows.map((r) => (r.stackId && r.stackPos !== null ? r.stackPos : null))}::int[]
    ) AS t(id, parent_id, title, notes, difficulty, points, recurrence, weekday, completed_at, last_completed_on, created_at, priority, sort_order, stack_id, stack_pos)`;

  await sql.transaction([
    sql`
      UPDATE profiles SET cat_name = ${p.catName}, coins = ${p.coins}, health = ${p.health}, happiness = ${p.happiness},
        fullness = ${p.fullness}, coat = ${p.coat}, accessory = ${p.accessory}, wallpaper = ${p.wallpaper}, floor = ${p.floor}, bowl_item = ${p.bowl}, layout = ${JSON.stringify(p.layout)}::jsonb, chore_sort = ${JSON.stringify(p.choreSort)}::jsonb,
        last_decay_at = ${p.lastDecayAt}, last_chore_at = ${p.lastChoreAt}, last_hungry_at = ${p.lastHungryAt}, stacks_finished = ${p.stacksFinished}, xp = ${p.xp},
        last_login_bonus_on = GREATEST(last_login_bonus_on, ${p.lastBonusOn}::date)
      WHERE user_id = ${user.id}`,
    choreInsert(g.parentRows),
    choreInsert(g.childRows),
    sql`
      INSERT INTO completions (user_id, chore_id, coins, completed_on, created_at)
      SELECT ${user.id}, t.chore_id, t.coins, t.completed_on, t.created_at
      FROM unnest(${g.completions.map((c) => c.choreId)}::uuid[], ${g.completions.map((c) => c.coins)}::int[],
        ${g.completions.map((c) => c.on)}::date[], ${g.completions.map((c) => c.at)}::timestamptz[])
        AS t(chore_id, coins, completed_on, created_at)`,
    sql`
      INSERT INTO inventory (user_id, item_id, quantity)
      SELECT ${user.id}, t.item_id, t.quantity
      FROM unnest(${g.inventory.map((i) => i.itemId)}::text[], ${g.inventory.map((i) => i.quantity)}::int[]) AS t(item_id, quantity)
      ON CONFLICT (user_id, item_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
    sql`
      INSERT INTO owned_cosmetics (user_id, item_id)
      SELECT ${user.id}, t FROM unnest(${g.owned}::text[]) AS t
      ON CONFLICT DO NOTHING`,
    sql`INSERT INTO toy_tries (user_id, item_id) SELECT ${user.id}, t FROM unnest(${g.toysTried}::text[]) AS t ON CONFLICT DO NOTHING`,
    sql`
      INSERT INTO habitat_toys (user_id, item_id, health)
      SELECT ${user.id}, t.item_id, t.health
      FROM unnest(${g.toys.map((t) => t.itemId)}::text[], ${g.toys.map((t) => t.health)}::int[]) AS t(item_id, health)`,
    sql`
      INSERT INTO habitat_decor (user_id, item_id, x, y, scale, placed, created_at)
      SELECT ${user.id}, t.item_id, t.x, t.y, t.scale, t.placed, t.created_at
      FROM unnest(${g.decor.map((d) => d.itemId)}::text[], ${g.decor.map((d) => d.x)}::real[], ${g.decor.map((d) => d.y)}::real[], ${g.decor.map((d) => d.scale)}::real[],
        ${g.decor.map((d) => d.placed)}::boolean[], ${g.decor.map((d) => d.createdAt)}::timestamptz[])
        AS t(item_id, x, y, scale, placed, created_at)`,
  ]);
  return { imported: true };
});
