// Shared (client-safe) game catalog and rules.

export const DIFFICULTIES = [
  { level: 1, label: "Easy", points: 5 },
  { level: 2, label: "Medium", points: 10 },
  { level: 3, label: "Hard", points: 20 },
  { level: 4, label: "Epic", points: 40 },
] as const;

export const SUBTASK_POINTS = 2;

export const PRIORITIES = [
  { level: 1, label: "Low" },
  { level: 2, label: "Normal" },
  { level: 3, label: "High" },
] as const;

export type ChoreCategory = "daily" | "weekly" | "once";
export const CHORE_CATEGORIES: ChoreCategory[] = ["daily", "weekly", "once"];
/** Per list section: sorted by priority (default) or in the user's drag-and-drop order. */
export type ChoreSort = Record<ChoreCategory, "priority" | "custom">;

export function normalizeChoreSort(raw: unknown): ChoreSort {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    daily: src.daily === "custom" ? "custom" : "priority",
    weekly: src.weekly === "custom" ? "custom" : "priority",
    once: src.once === "custom" ? "custom" : "priority",
  };
}

export type Recurrence = "once" | "daily" | "weekly";

/** Indexed like JavaScript's Date#getDay() and Postgres EXTRACT(DOW): 0 = Sunday. */
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function pointsForDifficulty(level: number) {
  return DIFFICULTIES.find((d) => d.level === level)?.points ?? 10;
}

export type ConsumableEffect = { fullness?: number; happiness?: number; health?: number };

export type Consumable = {
  id: string;
  kind: "food" | "toy" | "care";
  name: string;
  emoji: string;
  price: number;
  description: string;
  effect: ConsumableEffect;
};

export const CONSUMABLES: Consumable[] = [
  { id: "kibble", kind: "food", name: "Crunchy Kibble", emoji: "🥣", price: 10, description: "A simple, filling bowl.", effect: { fullness: 20 } },
  { id: "tuna", kind: "food", name: "Tuna Can", emoji: "🐟", price: 25, description: "Fishy and delicious.", effect: { fullness: 40, happiness: 5 } },
  { id: "salmon", kind: "food", name: "Salmon Feast", emoji: "🍣", price: 50, description: "A gourmet meal fit for royalty.", effect: { fullness: 70, happiness: 10, health: 5 } },
  { id: "yarn", kind: "toy", name: "Yarn Ball", emoji: "🧶", price: 15, description: "Classic batting fun.", effect: { happiness: 12 } },
  { id: "feather", kind: "toy", name: "Feather Wand", emoji: "🪶", price: 30, description: "Pounce! Pounce! Pounce!", effect: { happiness: 25 } },
  { id: "mouse", kind: "toy", name: "Catnip Mouse", emoji: "🐭", price: 45, description: "Pure zoomies in toy form.", effect: { happiness: 40 } },
  { id: "vitamins", kind: "care", name: "Vitamin Treats", emoji: "💊", price: 40, description: "Keeps your cat healthy.", effect: { health: 25 } },
  { id: "brush", kind: "care", name: "Grooming Session", emoji: "🪮", price: 35, description: "Shiny coat, happy cat.", effect: { health: 10, happiness: 15 } },
];

export type Coat = { id: string; name: string; price: number; body: string; dark: string; belly: string; stripes: boolean };

export const COATS: Coat[] = [
  { id: "ginger", name: "Ginger Tabby", price: 0, body: "#f4a259", dark: "#d9822b", belly: "#fde6c8", stripes: true },
  { id: "gray", name: "Storm Gray", price: 60, body: "#9aa3ad", dark: "#6b7580", belly: "#e3e7eb", stripes: true },
  { id: "midnight", name: "Midnight Black", price: 80, body: "#3a3a46", dark: "#22222b", belly: "#55556a", stripes: false },
  { id: "snow", name: "Snowball White", price: 80, body: "#f7f5f0", dark: "#d9d4c7", belly: "#ffffff", stripes: false },
  { id: "siamese", name: "Siamese", price: 120, body: "#efe1c6", dark: "#6b4a35", belly: "#fbf3e3", stripes: false },
  { id: "calico", name: "Calico", price: 150, body: "#fbf3e3", dark: "#e07a3a", belly: "#ffffff", stripes: false },
];

export type Accessory = { id: string; name: string; price: number; emoji: string };

export const ACCESSORIES: Accessory[] = [
  { id: "none", name: "No accessory", price: 0, emoji: "✨" },
  { id: "bow", name: "Red Bow", price: 40, emoji: "🎀" },
  { id: "bell", name: "Bell Collar", price: 50, emoji: "🔔" },
  { id: "bandana", name: "Blue Bandana", price: 60, emoji: "🧣" },
  { id: "wizard", name: "Wizard Hat", price: 100, emoji: "🧙" },
  { id: "crown", name: "Royal Crown", price: 200, emoji: "👑" },
];

export type Decoration = { id: string; name: string; emoji: string; price: number; description: string; /** Height in px at scale 1, sized relative to the 150px-wide cat. */ px: number };

export const DECORATIONS: Decoration[] = [
  { id: "candle", name: "Cozy Candle", emoji: "🕯️", price: 20, description: "A warm little glow.", px: 40 },
  { id: "box", name: "Cardboard Box", emoji: "📦", price: 30, description: "Every cat's favorite castle.", px: 105 },
  { id: "sunflower", name: "Sunflower", emoji: "🌻", price: 35, description: "Brightens any corner.", px: 115 },
  { id: "lantern", name: "Paper Lantern", emoji: "🏮", price: 45, description: "Hang it high or low.", px: 64 },
  { id: "painting", name: "Framed Painting", emoji: "🖼️", price: 50, description: "Very sophisticated wall art.", px: 96 },
  { id: "fish", name: "Fish Friend", emoji: "🐠", price: 60, description: "Mesmerizing to watch.", px: 56 },
  { id: "tree", name: "Little Tree", emoji: "🎄", price: 80, description: "Perfect for climbing dreams.", px: 175 },
  { id: "disco", name: "Disco Ball", emoji: "🪩", price: 90, description: "Sparkly zoomie fuel.", px: 60 },
  { id: "couch", name: "Comfy Couch", emoji: "🛋️", price: 120, description: "A nap spot deluxe.", px: 200 },
];

export const MAX_PLACED_DECOR = 12;
export const DECOR_SCALE_MIN = 0.4;
export const DECOR_SCALE_MAX = 2.5;
export const clampDecorScale = (v: number) => Math.round(Math.max(DECOR_SCALE_MIN, Math.min(DECOR_SCALE_MAX, v)) * 100) / 100;

/** Built-in habitat furniture the user can rearrange. x = horizontal center, y = distance from the floor (% of the habitat). */
export const FIXTURES = ["window", "art", "plant", "rug", "cushion", "bowl"] as const;
export type FixtureId = (typeof FIXTURES)[number];
export type Pos = { x: number; y: number };
export type Layout = Record<FixtureId, Pos>;

export const DEFAULT_LAYOUT: Layout = {
  window: { x: 21, y: 58 },
  art: { x: 86, y: 72 },
  plant: { x: 92, y: 24 },
  rug: { x: 50, y: 6 },
  cushion: { x: 13, y: 8 },
  bowl: { x: 24, y: 7 },
};

/** Floor items stay on the floor so the cat can reach them. */
export const FIXTURE_MAX_Y: Record<FixtureId, number> = { window: 62, art: 82, plant: 80, rug: 22, cushion: 24, bowl: 20 };

export function clampFixture(id: FixtureId, x: number, y: number): Pos {
  return {
    x: Math.round(Math.max(3, Math.min(97, x)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(FIXTURE_MAX_Y[id], y)) * 10) / 10,
  };
}

/** Fills in defaults and clamps any stored layout (from the database or browser storage). */
export function normalizeLayout(raw: unknown): Layout {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_LAYOUT };
  for (const id of FIXTURES) {
    const v = src[id] as { x?: unknown; y?: unknown } | undefined;
    if (v && typeof v.x === "number" && typeof v.y === "number" && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      out[id] = clampFixture(id, v.x, v.y);
    }
  }
  return out;
}

export const TOY_MAX_HEALTH = 100;
export const TOY_HIT_DAMAGE = 20;
export const MAX_HABITAT_TOYS = 3;

/** Happiness gained each time the cat bats a toy; the toy's full value is spread across its lifetime. */
export function toyHitHappiness(item: Consumable) {
  return (item.effect.happiness ?? 0) / (TOY_MAX_HEALTH / TOY_HIT_DAMAGE);
}

export const FREE_COSMETICS = ["coat:ginger", "accessory:none"];

export function clamp(n: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, n));
}

export type Meters = { health: number; happiness: number; fullness: number };

/**
 * Applies time-based decay. Fullness drops steadily; happiness drops faster
 * once no chore has been completed for more than a day; health suffers when
 * the cat is starving or sad and slowly recovers otherwise.
 */
export function decayMeters(m: Meters, hoursElapsed: number, hoursSinceLastChore: number): Meters {
  const h = Math.max(0, Math.min(hoursElapsed, 24 * 14));
  const fullness = clamp(m.fullness - 2 * h);
  const idle = hoursSinceLastChore > 24;
  const happiness = clamp(m.happiness - (idle ? 0.6 : 0.15) * h);
  const struggling = fullness < 25 || happiness < 25;
  const health = clamp(m.health + (struggling ? -0.5 : 0.2) * h);
  return { health, happiness, fullness };
}

export function catMood(m: Meters): "thriving" | "content" | "hungry" | "sad" | "sick" {
  if (m.health < 30) return "sick";
  if (m.fullness < 30) return "hungry";
  if (m.happiness < 35) return "sad";
  if (m.happiness > 75 && m.fullness > 60 && m.health > 70) return "thriving";
  return "content";
}

// Types shared between server and client.
/** A chore proposed by the AI chat; validated on the server before reaching the browser. */
export type ChoreSuggestion = { title: string; difficulty: number; recurrence: Recurrence; weekday: number | null };

export type Chore = {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  difficulty: number;
  points: number;
  recurrence: Recurrence;
  /** Day of week for weekly chores (0 = Sunday). */
  weekday: number | null;
  /** Weekly chores: days until the chosen day comes around (0 = today). */
  daysUntilDue: number | null;
  /** 1 = low, 2 = normal, 3 = high. */
  priority: number;
  /** Position in the user's custom order for its section (null until they reorder). */
  sortOrder: number | null;
  /** Chores sharing a stackId must be done in stackPos order. */
  stackId: string | null;
  stackPos: number | null;
  done: boolean;
  createdAt: string;
};

export type Profile = {
  catName: string;
  coins: number;
  health: number;
  happiness: number;
  fullness: number;
  coat: string;
  accessory: string;
  timezone: string;
  streak: number;
  completedToday: number;
  lastChoreAt: string | null;
  bowl: string | null;
  layout: Layout;
  choreSort: ChoreSort;
};

export type HabitatToy = { id: string; itemId: string; health: number };

/** x is the horizontal center and y the distance from the floor, both as % of the habitat. */
export type HabitatDecor = { id: string; itemId: string; x: number; y: number; scale: number; placed: boolean };

export type AppState = {
  user: { name: string | null; email: string | null };
  profile: Profile;
  chores: Chore[];
  inventory: Record<string, number>;
  owned: string[];
  toys: HabitatToy[];
  decor: HabitatDecor[];
};
