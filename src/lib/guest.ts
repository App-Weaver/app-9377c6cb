// Guest mode: the whole game runs in the browser and is saved in localStorage.
// It mirrors the server Route Handlers so the UI can stay the same.
import {
  ACCESSORIES, COATS, CONSUMABLES, DAILY_LOGIN_BONUS, DECORATIONS, FREE_COSMETICS, MAX_HABITAT_TOYS, MAX_PLACED_DECOR, clampDecorScale, canBuyNow,
  FIXTURES, SUBTASK_POINTS, TOY_HIT_DAMAGE, TOY_MAX_HEALTH, clamp, clampFixture, decayMeters, normalizeLayout,
  pointsForDifficulty, toyHitHappiness, normalizeChoreSort, CHORE_CATEGORIES, type ChoreCategory, type FixtureId, type Pos,
  type AppState, type Chore, type Recurrence,
} from "./game";

export const GUEST_STORAGE_KEY = "purr-guest-v1";
/** Set right before signing in so a signed-in page knows whether to import or discard guest data. */
export const GUEST_INTENT_KEY = "purr-guest-intent";
export type GuestIntent = "signup" | "signin" | "social";

export type GuestChore = {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  difficulty: number;
  points: number;
  recurrence: Recurrence;
  weekday: number | null;
  completedAt: number | null;
  lastCompletedOn: string | null;
  createdAt: number;
  priority?: number;
  sortOrder?: number | null;
  stackId?: string | null;
  stackPos?: number | null;
};

export type GuestData = {
  v: 1;
  profile: {
    catName: string;
    coins: number;
    health: number;
    happiness: number;
    fullness: number;
    coat: string;
    accessory: string;
    bowl: string | null;
    layout?: Partial<Record<FixtureId, Pos>>;
    choreSort?: Partial<Record<ChoreCategory, "priority" | "custom">>;
    lastDecayAt: number;
    lastChoreAt: number | null;
    lastPetAt: number | null;
    lastBonusOn?: string | null;
    createdAt: number;
  };
  chores: GuestChore[];
  completions: { choreId: string | null; coins: number; on: string; at: number }[];
  inventory: Record<string, number>;
  owned: string[];
  toys: { id: string; itemId: string; health: number; lastHitAt: number | null }[];
  decor: { id: string; itemId: string; x: number; y: number; scale?: number; placed: boolean; createdAt: number }[];
};

class GuestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MAX_CHORES = 300;

function newData(): GuestData {
  const now = Date.now();
  return {
    v: 1,
    profile: {
      catName: "Mochi", coins: 25, health: 90, happiness: 80, fullness: 70, coat: "ginger", accessory: "none",
      bowl: null, lastDecayAt: now, lastChoreAt: null, lastPetAt: null, createdAt: now,
    },
    chores: [], completions: [], inventory: {}, owned: [], toys: [], decor: [],
  };
}

export function hasGuestData() {
  try {
    return localStorage.getItem(GUEST_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function readGuestData(): GuestData | null {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as GuestData;
    return data && data.v === 1 && data.profile ? data : null;
  } catch {
    return null;
  }
}

export function clearGuestData() {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
    localStorage.removeItem(GUEST_INTENT_KEY);
  } catch {}
}

function load(): GuestData {
  return readGuestData() ?? newData();
}

function save(data: GuestData) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(data));
  } catch {
    throw new GuestError(507, "Your browser storage is full, so progress can't be saved. Create a free account to keep it.");
  }
}

const pad = (n: number) => String(n).padStart(2, "0");
function dateStr(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function today() {
  return dateStr(new Date());
}
function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return dateStr(new Date(y, m - 1, d + days, 12));
}
function dow(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, 12).getDay();
}
/** First day of the current weekly cycle for a chore due on `weekday`. */
function weekStart(weekday: number, on = today()) {
  return addDays(on, -((dow(on) - weekday + 7) % 7));
}

function isDone(c: GuestChore, on = today()) {
  if (c.recurrence === "daily") return c.lastCompletedOn === on;
  if (c.recurrence === "weekly") return c.lastCompletedOn !== null && c.weekday !== null && c.lastCompletedOn >= weekStart(c.weekday, on);
  return c.completedAt !== null;
}

function applyDecay(data: GuestData) {
  const now = Date.now();
  const p = data.profile;
  const hoursElapsed = (now - p.lastDecayAt) / 3_600_000;
  if (hoursElapsed < 0.1) return;
  const hoursSinceChore = (now - (p.lastChoreAt ?? p.createdAt)) / 3_600_000;
  Object.assign(p, decayMeters(p, hoursElapsed, hoursSinceChore), { lastDecayAt: now });
}

function streak(data: GuestData, on: string) {
  const days = new Set(data.completions.map((c) => c.on));
  let cursor = days.has(on) ? on : addDays(on, -1);
  let n = 0;
  while (days.has(cursor)) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export function toAppState(data: GuestData): AppState {
  const on = today();
  const p = data.profile;
  const chores: Chore[] = data.chores.map((c) => ({
    id: c.id,
    parentId: c.parentId,
    title: c.title,
    notes: c.notes,
    difficulty: c.difficulty,
    points: c.points,
    recurrence: c.recurrence,
    weekday: c.weekday,
    daysUntilDue: c.recurrence === "weekly" && c.weekday !== null ? (c.weekday - dow(on) + 7) % 7 : null,
    done: isDone(c, on),
    priority: c.priority ?? 2,
    sortOrder: c.sortOrder ?? null,
    stackId: c.stackId ?? null,
    stackPos: c.stackPos ?? null,
    createdAt: new Date(c.createdAt).toISOString(),
  }));
  return {
    user: { name: null, email: null },
    profile: {
      catName: p.catName,
      coins: p.coins,
      health: Math.round(p.health),
      happiness: Math.round(p.happiness),
      fullness: Math.round(p.fullness),
      coat: p.coat,
      accessory: p.accessory,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      streak: streak(data, on),
      completedToday: data.completions.filter((c) => c.on === on).length,
      lastChoreAt: p.lastChoreAt ? new Date(p.lastChoreAt).toISOString() : null,
      bowl: p.bowl,
      layout: normalizeLayout(p.layout),
      choreSort: normalizeChoreSort(p.choreSort),
    },
    chores,
    inventory: Object.fromEntries(Object.entries(data.inventory).filter(([, q]) => q > 0)),
    owned: [...data.owned],
    toys: data.toys.filter((t) => t.health > 0).map((t) => ({ id: t.id, itemId: t.itemId, health: t.health })),
    decor: data.decor.map((d) => ({ id: d.id, itemId: d.itemId, x: d.x, y: d.y, scale: clampDecorScale(Number.isFinite(d.scale) ? (d.scale as number) : 1), placed: d.placed })),
  };
}

/** Loads (or creates) the guest game, applying time-based decay. */
export function loadGuestState(): AppState {
  const data = load();
  applyDecay(data);
  save(data);
  return toAppState(data);
}

function str(v: unknown, max: number, field: string, required = true): string {
  if (v === undefined || v === null || v === "") {
    if (required) throw new GuestError(400, `${field} is required.`);
    return "";
  }
  if (typeof v !== "string") throw new GuestError(400, `${field} must be text.`);
  const t = v.trim();
  if (required && !t) throw new GuestError(400, `${field} is required.`);
  if (t.length > max) throw new GuestError(400, `${field} must be at most ${max} characters.`);
  return t;
}

function schedule(body: Record<string, unknown>): { recurrence: Recurrence; weekday: number | null } {
  if (body.recurrence === "daily") return { recurrence: "daily", weekday: null };
  if (body.recurrence === "weekly") {
    const weekday = Number(body.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new GuestError(400, "Pick a day of the week.");
    return { recurrence: "weekly", weekday };
  }
  return { recurrence: "once", weekday: null };
}

function priorityOf(v: unknown) {
  if (v === undefined) return 2;
  const n = Number(v);
  if (![1, 2, 3].includes(n)) throw new GuestError(400, "Pick a priority.");
  return n;
}

function stackMembers(data: GuestData, stackId: string) {
  return data.chores.filter((c) => c.stackId === stackId).sort((a, b) => (a.stackPos ?? 0) - (b.stackPos ?? 0));
}

function dissolveIfSingle(data: GuestData, stackId: string) {
  const left = stackMembers(data, stackId);
  if (left.length < 2) for (const c of left) Object.assign(c, { stackId: null, stackPos: null });
}

function leaveStack(data: GuestData, c: GuestChore) {
  const old = c.stackId;
  if (!old) return;
  Object.assign(c, { stackId: null, stackPos: null });
  dissolveIfSingle(data, old);
}

function joinStack(data: GuestData, c: GuestChore, afterId: unknown) {
  const after = topLevel(data, afterId);
  if (after.id === c.id) throw new GuestError(400, "A chore can't follow itself.");
  if (c.stackId && c.stackId !== after.stackId) leaveStack(data, c);
  if (!after.stackId) Object.assign(after, { stackId: crypto.randomUUID(), stackPos: 0 });
  const pos = (after.stackPos ?? 0) + 1;
  for (const m of stackMembers(data, after.stackId!)) if (m.id !== c.id && (m.stackPos ?? 0) >= pos) m.stackPos = (m.stackPos ?? 0) + 1;
  Object.assign(c, { stackId: after.stackId, stackPos: pos, recurrence: after.recurrence, weekday: after.weekday, sortOrder: after.sortOrder ?? null });
  for (const s of data.chores) if (s.parentId === c.id) Object.assign(s, { recurrence: after.recurrence, weekday: after.weekday });
}

function difficultyOf(v: unknown) {
  const d = Number(v);
  if (![1, 2, 3, 4].includes(d)) throw new GuestError(400, "Pick a difficulty.");
  return d;
}

function findChore(data: GuestData, id: string) {
  const c = data.chores.find((x) => x.id === id);
  if (!c) throw new GuestError(404, "Chore not found.");
  return c;
}

function topLevel(data: GuestData, id: unknown) {
  const c = data.chores.find((x) => x.id === id && x.parentId === null);
  if (!c) throw new GuestError(404, "Parent chore not found.");
  return c;
}

function newChore(parent: GuestChore | null, title: string, notes: string, difficulty: number, sched: { recurrence: Recurrence; weekday: number | null }): GuestChore {
  return {
    id: crypto.randomUUID(),
    parentId: parent?.id ?? null,
    title,
    notes,
    difficulty: parent ? 1 : difficulty,
    points: parent ? SUBTASK_POINTS : pointsForDifficulty(difficulty),
    recurrence: parent ? parent.recurrence : sched.recurrence,
    weekday: parent ? parent.weekday : sched.weekday,
    completedAt: null,
    lastCompletedOn: null,
    createdAt: Date.now(),
  };
}

type Body = Record<string, unknown>;
type Handler = (data: GuestData, body: Body, id: string) => Record<string, unknown> | null | void;

const routes: { method: string; pattern: RegExp; run: Handler }[] = [
  { method: "GET", pattern: /^\/api\/state$/, run: () => null },
  {
    method: "POST",
    pattern: /^\/api\/daily-bonus$/,
    run: (data) => {
      const on = today();
      const last = data.profile.lastBonusOn;
      if (last && last >= on) return { bonus: 0 };
      data.profile.lastBonusOn = on;
      data.profile.coins += DAILY_LOGIN_BONUS;
      return { bonus: DAILY_LOGIN_BONUS };
    },
  },
  {
    method: "PATCH",
    pattern: /^\/api\/profile$/,
    run: (data, body) => {
      if (body.catName !== undefined) data.profile.catName = str(body.catName, 24, "Cat name");
      if (body.choreSort !== undefined) {
        const { category, mode } = (body.choreSort ?? {}) as { category?: ChoreCategory; mode?: string };
        if (!category || !CHORE_CATEGORIES.includes(category) || (mode !== "priority" && mode !== "custom")) throw new GuestError(400, "Invalid sort.");
        data.profile.choreSort = { ...data.profile.choreSort, [category]: mode };
      }
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/chores$/,
    run: (data, body) => {
      if (Array.isArray(body.subtasks)) {
        const parent = topLevel(data, body.parentId);
        const titles = body.subtasks.slice(0, 12).map((t, i) => str(t, 120, `Sub-task ${i + 1}`));
        if (titles.length === 0) throw new GuestError(400, "Add at least one sub-task.");
        if (data.chores.length + titles.length > MAX_CHORES) throw new GuestError(400, "You have reached the chore limit.");
        data.chores.push(...titles.map((t) => newChore(parent, t, "", 1, parent)));
        return null;
      }
      const title = str(body.title, 120, "Title");
      const notes = str(body.notes, 500, "Notes", false);
      const sched = schedule(body);
      const difficulty = difficultyOf(body.difficulty);
      if (data.chores.length >= MAX_CHORES) throw new GuestError(400, "You have reached the chore limit.");
      const parent = body.parentId ? topLevel(data, body.parentId) : null;
      const chore = newChore(parent, title, notes, difficulty, sched);
      chore.priority = priorityOf(body.priority);
      data.chores.push(chore);
      if (!parent && body.stackAfter) joinStack(data, chore, body.stackAfter);
      return { createdId: chore.id };
    },
  },
  {
    method: "PATCH",
    pattern: /^\/api\/chores\/([^/]+)$/,
    run: (data, body, id) => {
      const c = findChore(data, id);
      if (body.title !== undefined) c.title = str(body.title, 120, "Title");
      if (body.notes !== undefined) c.notes = str(body.notes, 500, "Notes", false);
      if (c.parentId) return null;
      if (body.difficulty !== undefined) {
        c.difficulty = difficultyOf(body.difficulty);
        c.points = pointsForDifficulty(c.difficulty);
      }
      if (body.priority !== undefined) c.priority = priorityOf(body.priority);
      if (body.recurrence !== undefined) {
        const sched = schedule(body);
        const group = c.stackId ? stackMembers(data, c.stackId) : [c];
        const ids = new Set(group.map((g) => g.id));
        for (const s of data.chores) if (ids.has(s.id) || (s.parentId && ids.has(s.parentId))) Object.assign(s, sched);
      }
      if (body.leaveStack === true) leaveStack(data, c);
      else if (body.stackAfter) joinStack(data, c, body.stackAfter);
      return null;
    },
  },
  {
    method: "DELETE",
    pattern: /^\/api\/chores\/([^/]+)$/,
    run: (data, _body, id) => {
      findChore(data, id);
      const gone = new Set([id, ...data.chores.filter((c) => c.parentId === id).map((c) => c.id)]);
      const stackId = data.chores.find((c) => c.id === id)?.stackId;
      data.chores = data.chores.filter((c) => !gone.has(c.id));
      if (stackId) dissolveIfSingle(data, stackId);
      for (const comp of data.completions) if (comp.choreId && gone.has(comp.choreId)) comp.choreId = null;
      return null;
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/chores\/([^/]+)\/complete$/,
    run: (data, _body, id) => {
      const c = findChore(data, id);
      const on = today();
      if (isDone(c, on)) return { earned: 0 };
      const blocker = c.stackId ? stackMembers(data, c.stackId).find((m) => (m.stackPos ?? 0) < (c.stackPos ?? 0) && !isDone(m, on)) : null;
      if (blocker) throw new GuestError(409, `Finish “${blocker.title}” first. It comes earlier in this stack.`);
      const now = Date.now();
      c.completedAt = now;
      c.lastCompletedOn = on;
      data.completions.push({ choreId: c.id, coins: c.points, on, at: now });
      data.profile.coins += c.points;
      data.profile.happiness = Math.min(100, data.profile.happiness + 2 + c.points / 10);
      data.profile.lastChoreAt = now;
      return { earned: c.points };
    },
  },
  {
    method: "DELETE",
    pattern: /^\/api\/chores\/([^/]+)\/complete$/,
    run: (data, _body, id) => {
      const c = findChore(data, id);
      if (!isDone(c)) return null;
      if (c.stackId && stackMembers(data, c.stackId).some((m) => (m.stackPos ?? 0) > (c.stackPos ?? 0) && isDone(m))) {
        throw new GuestError(409, "Undo the later chores in this stack first.");
      }
      c.completedAt = null;
      c.lastCompletedOn = null;
      for (let i = data.completions.length - 1; i >= 0; i--) {
        if (data.completions[i].choreId === c.id) {
          data.completions.splice(i, 1);
          break;
        }
      }
      data.profile.coins = Math.max(0, data.profile.coins - c.points);
      return null;
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/chores\/reorder$/,
    run: (data, body) => {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 300) : [];
      if (ids.length === 0) throw new GuestError(400, "Invalid order.");
      if (body.stackId !== undefined) {
        ids.forEach((id, i) => {
          const c = data.chores.find((x) => x.id === id && x.stackId === body.stackId);
          if (c) c.stackPos = i;
        });
        return null;
      }
      const category = body.category as ChoreCategory;
      if (!CHORE_CATEGORIES.includes(category)) throw new GuestError(400, "Invalid list.");
      ids.forEach((id, i) => {
        const c = data.chores.find((x) => x.id === id && x.parentId === null);
        if (c) c.sortOrder = i + 1;
      });
      data.profile.choreSort = { ...data.profile.choreSort, [category]: "custom" };
      return null;
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/store\/buy$/,
    run: (data, body) => {
      const itemId = str(body.itemId, 64, "Item");
      const p = data.profile;
      const pay = (price: number) => {
        if (p.coins < price) throw new GuestError(400, "Not enough coins. Finish a chore to earn more!");
        p.coins -= price;
      };
      const consumable = CONSUMABLES.find((c) => c.id === itemId);
      const SEASON_OVER = "Christmas items were only available until December 31.";
      if (consumable) {
        if (!canBuyNow(consumable)) throw new GuestError(400, SEASON_OVER);
        pay(consumable.price);
        data.inventory[itemId] = (data.inventory[itemId] ?? 0) + 1;
        return { purchased: itemId };
      }
      const [kind, id] = itemId.split(":");
      if (kind === "decor") {
        const deco = DECORATIONS.find((d) => d.id === id);
        if (!deco) throw new GuestError(404, "Item not found.");
        if (!canBuyNow(deco)) throw new GuestError(400, SEASON_OVER);
        pay(deco.price);
        const placed = data.decor.filter((d) => d.placed).length < MAX_PLACED_DECOR;
        data.decor.push({ id: crypto.randomUUID(), itemId: id, x: Math.round(15 + Math.random() * 70), y: Math.round(12 + Math.random() * 14), scale: 1, placed, createdAt: Date.now() });
        return { purchased: itemId, placed };
      }
      const cosmetic = kind === "coat" ? COATS.find((c) => c.id === id) : kind === "accessory" ? ACCESSORIES.find((a) => a.id === id) : undefined;
      if (!cosmetic) throw new GuestError(404, "Item not found.");
      if (cosmetic.price === 0) throw new GuestError(400, "That item is already free.");
      if (!canBuyNow(cosmetic)) throw new GuestError(400, SEASON_OVER);
      if (data.owned.includes(itemId)) throw new GuestError(400, "You already own this.");
      pay(cosmetic.price);
      data.owned.push(itemId);
      if (kind === "coat") p.coat = id;
      else p.accessory = id;
      return { purchased: itemId };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/cosmetics\/equip$/,
    run: (data, body) => {
      const itemId = str(body.itemId, 64, "Item");
      const [kind, id] = itemId.split(":");
      const exists = kind === "coat" ? COATS.some((c) => c.id === id) : kind === "accessory" ? ACCESSORIES.some((a) => a.id === id) : false;
      if (!exists) throw new GuestError(404, "Item not found.");
      if (!FREE_COSMETICS.includes(itemId) && !data.owned.includes(itemId)) throw new GuestError(403, "Buy this item in the store first.");
      if (kind === "coat") data.profile.coat = id;
      else data.profile.accessory = id;
      return null;
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/items\/use$/,
    run: (data, body) => {
      const itemId = str(body.itemId, 64, "Item");
      const item = CONSUMABLES.find((c) => c.id === itemId);
      if (!item) throw new GuestError(404, "Item not found.");
      const p = data.profile;
      if (item.kind === "food" && p.bowl) throw new GuestError(409, "The bowl is already full. Let your cat finish eating first!");
      const liveToys = data.toys.filter((t) => t.health > 0).length;
      if (item.kind === "toy" && liveToys >= MAX_HABITAT_TOYS) {
        throw new GuestError(409, `The habitat already has ${MAX_HABITAT_TOYS} toys. Let your cat wear one out first!`);
      }
      if ((data.inventory[itemId] ?? 0) <= 0) throw new GuestError(400, `You don't have any ${item.name} left. Visit the store!`);
      data.inventory[itemId] -= 1;
      if (item.kind === "food") {
        p.bowl = itemId;
        return { used: itemId, kind: item.kind };
      }
      if (item.kind === "toy") {
        const toy = { id: crypto.randomUUID(), itemId, health: TOY_MAX_HEALTH, lastHitAt: null };
        data.toys.push(toy);
        return { used: itemId, kind: item.kind, toyId: toy.id };
      }
      p.fullness = clamp(p.fullness + (item.effect.fullness ?? 0));
      p.happiness = clamp(p.happiness + (item.effect.happiness ?? 0));
      p.health = clamp(p.health + (item.effect.health ?? 0));
      return { used: itemId, kind: item.kind };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/cat\/eat$/,
    run: (data) => {
      const p = data.profile;
      const item = CONSUMABLES.find((c) => c.id === p.bowl && c.kind === "food");
      p.bowl = null;
      if (!item) return { ate: null };
      p.fullness = clamp(p.fullness + (item.effect.fullness ?? 0));
      p.happiness = clamp(p.happiness + (item.effect.happiness ?? 0));
      p.health = clamp(p.health + (item.effect.health ?? 0));
      return { ate: item.id };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/cat\/pet$/,
    run: (data) => {
      const p = data.profile;
      const now = Date.now();
      if (p.lastPetAt !== null && now - p.lastPetAt < 20_000) return { rewarded: false };
      p.happiness = Math.min(100, p.happiness + 1);
      p.lastPetAt = now;
      return { rewarded: true };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/toys\/([^/]+)\/hit$/,
    run: (data, _body, id) => {
      const toy = data.toys.find((t) => t.id === id && t.health > 0);
      const now = Date.now();
      if (!toy || (toy.lastHitAt !== null && now - toy.lastHitAt < 1000)) return { hit: false };
      toy.health = Math.max(0, toy.health - TOY_HIT_DAMAGE);
      toy.lastHitAt = now;
      const item = CONSUMABLES.find((c) => c.id === toy.itemId);
      if (item) data.profile.happiness = Math.min(100, data.profile.happiness + toyHitHappiness(item));
      if (toy.health <= 0) data.toys = data.toys.filter((t) => t.id !== id);
      return { hit: true, health: toy.health, destroyed: toy.health <= 0 };
    },
  },
  {
    method: "PATCH",
    pattern: /^\/api\/decor\/([^/]+)$/,
    run: (data, body, id) => {
      const d = data.decor.find((x) => x.id === id);
      if (!d) throw new GuestError(404, "Decoration not found.");
      const coord = (v: unknown, min: number, max: number) => {
        if (typeof v !== "number" || !Number.isFinite(v)) throw new GuestError(400, "Invalid position.");
        return Math.round(Math.max(min, Math.min(max, v)) * 10) / 10;
      };
      if (body.placed === true && !d.placed && data.decor.filter((x) => x.placed).length >= MAX_PLACED_DECOR) {
        throw new GuestError(400, `Your habitat can show up to ${MAX_PLACED_DECOR} decorations. Put one away first.`);
      }
      if (body.x !== undefined) d.x = coord(body.x, 3, 97);
      if (body.y !== undefined) d.y = coord(body.y, 0, 85);
      if (body.scale !== undefined) {
        if (typeof body.scale !== "number" || !Number.isFinite(body.scale)) throw new GuestError(400, "Invalid size.");
        d.scale = clampDecorScale(body.scale);
      }
      if (body.placed !== undefined) d.placed = body.placed === true;
      return {};
    },
  },
  {
    method: "PATCH",
    pattern: /^\/api\/layout$/,
    run: (data, body) => {
      const item = body.item as FixtureId;
      if (!FIXTURES.includes(item)) throw new GuestError(404, "Unknown item.");
      if (typeof body.x !== "number" || typeof body.y !== "number" || !Number.isFinite(body.x) || !Number.isFinite(body.y)) {
        throw new GuestError(400, "Invalid position.");
      }
      data.profile.layout = { ...data.profile.layout, [item]: clampFixture(item, body.x, body.y) };
      return {};
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/ai$/,
    run: () => {
      throw Object.assign(new GuestError(401, "Create a free account or sign in to get AI help from your cat."), { aiState: "signin" });
    },
  },
];

export type GuestResult =
  | ({ ok: true; state: AppState } & Record<string, unknown>)
  | { ok: false; error: string; status: number; aiState?: string };

/** Handles an app API request entirely in the browser for guests. */
export function guestApi(path: string, method: string, body: unknown): GuestResult {
  const route = routes.find((r) => r.method === method && r.pattern.test(path));
  if (!route) return { ok: false, status: 404, error: "Not found." };
  try {
    const data = load();
    applyDecay(data);
    const id = decodeURIComponent(path.match(route.pattern)?.[1] ?? "");
    const extra = route.run(data, body && typeof body === "object" && !Array.isArray(body) ? (body as Body) : {}, id);
    save(data);
    return { ok: true, state: toAppState(data), ...(extra ?? {}) };
  } catch (err) {
    if (err instanceof GuestError) {
      return { ok: false, status: err.status, error: err.message, aiState: (err as GuestError & { aiState?: string }).aiState };
    }
    return { ok: false, status: 500, error: "Something went wrong. Please try again." };
  }
}

