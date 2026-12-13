// Shared (client-safe) game catalog and rules.

export const DIFFICULTIES = [
  { level: 1, label: "Easy", points: 5 },
  { level: 2, label: "Medium", points: 10 },
  { level: 3, label: "Hard", points: 20 },
  { level: 4, label: "Epic", points: 40 },
] as const;

export const SUBTASK_POINTS = 2;
/** Coins for opening the app once per (local) day. */
export const DAILY_LOGIN_BONUS = 5;

/** A date as YYYY-MM-DD in the device's local time. */
export function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Milliseconds until the next local midnight, when the daily bonus resets. */
export function msUntilLocalMidnight(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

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

/** Seasonal store items can only be bought while their season is open; owned ones stay forever. */
export type Season = "christmas";

/** The Christmas shop is open through December 31 in every time zone (UTC+14 to UTC-12). */
export function isSeasonOpen(season: Season, now: Date = new Date()) {
  if (season !== "christmas") return false;
  const y = now.getUTCFullYear();
  const t = now.getTime();
  return t >= Date.UTC(y, 10, 30, 10) || t < Date.UTC(y, 0, 1, 12);
}

export const canBuyNow = (item: { season?: Season }, now?: Date) => !item.season || isSeasonOpen(item.season, now);

/** Free food can be claimed from the store once per this window. */
export const FREE_FOOD_USED = "You've already claimed today's free food. Check back once the timer runs out!";
export const FREE_FOOD_COOLDOWN_MS = 24 * 3_600_000;

/** Milliseconds until the free food can be claimed again (0 = available now). */
export function freeFoodWait(freeFoodAt: string | null, now = Date.now()) {
  return freeFoodAt ? Math.min(FREE_FOOD_COOLDOWN_MS, Math.max(0, new Date(freeFoodAt).getTime() + FREE_FOOD_COOLDOWN_MS - now)) : 0;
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
  season?: Season;
  /** Kickers get hugged and bunny-kicked; wands are dragged around by the user for the cat to chase. */
  toyStyle?: "kicker" | "wand";
  sound?: "crinkle" | "jingle";
};

export const CONSUMABLES: Consumable[] = [
  { id: "scraps", kind: "food", name: "Kitchen Scraps", emoji: "🍗", price: 0, description: "A free little snack, once a day.", effect: { fullness: 10 } },
  { id: "kibble", kind: "food", name: "Crunchy Kibble", emoji: "🥣", price: 10, description: "A simple, filling bowl.", effect: { fullness: 20 } },
  { id: "tuna", kind: "food", name: "Tuna Can", emoji: "🐟", price: 18, description: "Fishy and delicious.", effect: { fullness: 40, happiness: 5 } },
  { id: "salmon", kind: "food", name: "Salmon Feast", emoji: "🍣", price: 35, description: "A gourmet meal fit for royalty.", effect: { fullness: 70, happiness: 10, health: 5 } },
  { id: "yarn", kind: "toy", name: "Yarn Ball", emoji: "🧶", price: 15, description: "Classic batting fun.", effect: { happiness: 12 } },
  { id: "crinkle", kind: "toy", name: "Crinkle Ball", emoji: "🎊", price: 20, description: "Crinkles loudly with every swat.", effect: { happiness: 16 }, sound: "crinkle" },
  { id: "feather", kind: "toy", name: "Feather Wand", emoji: "🪶", price: 30, description: "Drag it around and watch the pounces!", effect: { happiness: 25 }, toyStyle: "wand" },
  { id: "mouse", kind: "toy", name: "Catnip Mouse", emoji: "🐭", price: 45, description: "Pure zoomies in toy form.", effect: { happiness: 40 } },
  { id: "kicker", kind: "toy", name: "Banana Kicker", emoji: "🍌", price: 55, description: "A big catnip banana to hug and bunny-kick.", effect: { happiness: 48 }, toyStyle: "kicker" },
  { id: "butterfly", kind: "toy", name: "Butterfly Wand", emoji: "🦋", price: 75, description: "Flutters on a long string. Drag it high and low!", effect: { happiness: 60 }, toyStyle: "wand" },
  { id: "jinglebell", kind: "toy", name: "Jingle Ball", emoji: "🔔", price: 25, description: "Jingles with every bat.", effect: { happiness: 20 }, season: "christmas", sound: "jingle" },
  { id: "gingerbread", kind: "toy", name: "Gingerbread Chew", emoji: "🍪", price: 35, description: "A crunchy, festive chew toy.", effect: { happiness: 30 }, season: "christmas" },
  { id: "reindeer", kind: "toy", name: "Reindeer Plush", emoji: "🦌", price: 50, description: "Soft antlers, perfect for kicking.", effect: { happiness: 45 }, season: "christmas", toyStyle: "kicker" },
  { id: "giftbox", kind: "toy", name: "Surprise Gift Box", emoji: "🎁", price: 60, description: "Crinkly paper and a catnip surprise.", effect: { happiness: 55 }, season: "christmas", sound: "crinkle" },
  { id: "vitamins", kind: "care", name: "Vitamin Treats", emoji: "💊", price: 25, description: "Keeps your cat healthy.", effect: { health: 25 } },
  { id: "brush", kind: "care", name: "Grooming Session", emoji: "🪮", price: 20, description: "Shiny coat, happy cat.", effect: { health: 10, happiness: 15 } },
  { id: "dental", kind: "care", name: "Dental Chews", emoji: "🦷", price: 10, description: "Crunchy chews for clean teeth and fresh breath.", effect: { health: 8 } },
  { id: "hairball", kind: "care", name: "Hairball Remedy", emoji: "🌿", price: 15, description: "A gentle malt paste that settles the tummy.", effect: { health: 12, happiness: 3 } },
  { id: "massage", kind: "care", name: "Cozy Massage", emoji: "💆", price: 18, description: "Slow chin scratches and a back rub.", effect: { happiness: 15, health: 5 } },
  { id: "heatpad", kind: "care", name: "Warm Nap Pad", emoji: "🛏️", price: 22, description: "A heated pad for a deep, restful snooze.", effect: { health: 10, happiness: 12 } },
  { id: "spa", kind: "care", name: "Spa Day", emoji: "🛁", price: 45, description: "Bubbles, a blow-dry and a bow. Total pampering.", effect: { health: 30, happiness: 25 } },
];

export type Coat = { id: string; name: string; price: number; body: string; dark: string; belly: string; stripes: boolean; season?: Season; exclusive?: boolean };

export const COATS: Coat[] = [
  { id: "ginger", name: "Ginger Tabby", price: 0, body: "#f4a259", dark: "#d9822b", belly: "#fde6c8", stripes: true },
  { id: "gray", name: "Storm Gray", price: 60, body: "#9aa3ad", dark: "#6b7580", belly: "#e3e7eb", stripes: true },
  { id: "midnight", name: "Midnight Black", price: 80, body: "#3a3a46", dark: "#22222b", belly: "#55556a", stripes: false },
  { id: "snow", name: "Snowball White", price: 80, body: "#f7f5f0", dark: "#d9d4c7", belly: "#ffffff", stripes: false },
  { id: "siamese", name: "Siamese", price: 120, body: "#efe1c6", dark: "#6b4a35", belly: "#fbf3e3", stripes: false },
  { id: "calico", name: "Calico", price: 150, body: "#fbf3e3", dark: "#e07a3a", belly: "#ffffff", stripes: false },
  { id: "golden", name: "Golden Tabby", price: 0, body: "#f8cd4f", dark: "#c99312", belly: "#fff4c2", stripes: true, exclusive: true },
];

export type Accessory = { id: string; name: string; price: number; emoji: string; season?: Season; exclusive?: boolean };

export const ACCESSORIES: Accessory[] = [
  { id: "none", name: "No accessory", price: 0, emoji: "✨" },
  { id: "bow", name: "Red Bow", price: 40, emoji: "🎀" },
  { id: "bell", name: "Bell Collar", price: 50, emoji: "🔔" },
  { id: "bandana", name: "Blue Bandana", price: 60, emoji: "🧣" },
  { id: "wizard", name: "Wizard Hat", price: 100, emoji: "🧙" },
  { id: "crown", name: "Royal Crown", price: 200, emoji: "👑" },
  { id: "santa", name: "Santa Hat", price: 70, emoji: "🎅", season: "christmas" },
  { id: "antlers", name: "Reindeer Antlers", price: 80, emoji: "🦌", season: "christmas" },
  { id: "elf", name: "Elf Hat", price: 90, emoji: "🧝", season: "christmas" },
  { id: "xmasscarf", name: "Holiday Scarf", price: 60, emoji: "🧣", season: "christmas" },
  { id: "medal", name: "Gold Medal", price: 0, emoji: "🏅", exclusive: true },
  { id: "goldcrown", name: "Jeweled Crown", price: 0, emoji: "💎", exclusive: true },
  { id: "chefhat", name: "Chef's Hat", price: 0, emoji: "👨‍🍳", exclusive: true },
];

export type Decoration = {
  id: string; name: string; emoji: string; price: number; description: string;
  /** Height in px at scale 1, sized relative to the 150px-wide cat. */
  px: number;
  /** Drawn growing out of a flower pot. */
  pot?: boolean;
  /** Drawn artwork instead of the emoji (see DecorIcon). */
  art?: "palm" | "fireplace" | "rug-braided" | "rug-runner" | "rug-shag" | "rug-persian" | "rug-cat";
  /** Lies flat on the floor (rugs): drawn under the cat, toys and other decorations. */
  flat?: boolean;
  season?: Season;
};

export const DECORATIONS: Decoration[] = [
  { id: "candle", name: "Cozy Candle", emoji: "🕯️", price: 20, description: "A warm little glow.", px: 40 },
  { id: "box", name: "Cardboard Box", emoji: "📦", price: 30, description: "Every cat's favorite castle.", px: 105 },
  { id: "sunflower", name: "Sunflower", emoji: "🌻", price: 35, description: "Brightens any corner.", px: 115 },
  { id: "lantern", name: "Paper Lantern", emoji: "🏮", price: 45, description: "Hang it high or low.", px: 64 },
  { id: "painting", name: "Framed Painting", emoji: "🖼️", price: 50, description: "Very sophisticated wall art.", px: 96 },
  { id: "fish", name: "Fish Friend", emoji: "🐠", price: 60, description: "Mesmerizing to watch.", px: 56 },
  { id: "disco", name: "Disco Ball", emoji: "🪩", price: 90, description: "Sparkly zoomie fuel.", px: 60 },
  { id: "ficus", name: "Potted Ficus", emoji: "🌳", price: 70, description: "A leafy indoor tree in a clay pot.", px: 165, pot: true },
  { id: "palm", name: "Potted Palm", emoji: "🌴", price: 95, description: "A tall, breezy palm in a clay pot.", px: 200, pot: true, art: "palm" },
  { id: "fireplace", name: "Cozy Fireplace", emoji: "🔥", price: 150, description: "Crackling flames for toasty naps.", px: 150, art: "fireplace" },
  { id: "couch", name: "Comfy Couch", emoji: "🛋️", price: 120, description: "A nap spot deluxe.", px: 200 },
  { id: "rugbraided", name: "Braided Round Rug", emoji: "🟠", price: 35, description: "A cozy rug of woven rings.", px: 46, art: "rug-braided", flat: true },
  { id: "rugrunner", name: "Striped Runner", emoji: "🟦", price: 45, description: "A long rug with cheerful stripes.", px: 34, art: "rug-runner", flat: true },
  { id: "rugshag", name: "Fluffy Pink Rug", emoji: "🩷", price: 50, description: "So soft your cat may never leave.", px: 48, art: "rug-shag", flat: true },
  { id: "rugcat", name: "Cat Face Rug", emoji: "🐱", price: 70, description: "A rug shaped like a happy cat.", px: 56, art: "rug-cat", flat: true },
  { id: "rugpersian", name: "Persian Rug", emoji: "🟥", price: 90, description: "An elegant patterned rug.", px: 52, art: "rug-persian", flat: true },
  { id: "tree", name: "Little Tree", emoji: "🎄", price: 80, description: "Perfect for climbing dreams.", px: 175, season: "christmas" },
  { id: "snowman", name: "Snowman", emoji: "⛄", price: 55, description: "A frosty friend who never melts.", px: 120, season: "christmas" },
  { id: "stocking", name: "Christmas Stocking", emoji: "🧦", price: 30, description: "Hang it up for treats.", px: 70, season: "christmas" },
  { id: "santafig", name: "Santa Figure", emoji: "🎅", price: 75, description: "Ho ho ho! A jolly visitor.", px: 110, season: "christmas" },
  { id: "snowflake", name: "Giant Snowflake", emoji: "❄️", price: 40, description: "Sparkly wall decoration.", px: 70, season: "christmas" },
  { id: "sled", name: "Wooden Sled", emoji: "🛷", price: 65, description: "Ready for a snowy ride.", px: 120, season: "christmas" },
];

export const MAX_PLACED_DECOR = 12;
export const DECOR_SCALE_MIN = 0.4;
export const DECOR_SCALE_MAX = 2.5;
export const clampDecorScale = (v: number) => Math.round(Math.max(DECOR_SCALE_MIN, Math.min(DECOR_SCALE_MAX, v)) * 100) / 100;

/** Built-in habitat furniture the user can rearrange. x = horizontal center, y = distance from the floor (% of the habitat). */
export const FIXTURES = ["window", "art", "plant", "rug", "cushion"] as const;
export type FixtureId = (typeof FIXTURES)[number];
export type Pos = { x: number; y: number };
export type Layout = Record<FixtureId, Pos>;

export const DEFAULT_LAYOUT: Layout = {
  window: { x: 21, y: 58 },
  art: { x: 86, y: 72 },
  plant: { x: 92, y: 24 },
  rug: { x: 50, y: 6 },
  cushion: { x: 13, y: 8 },
};

/** Floor items stay on the floor so the cat can reach them. */
export const FIXTURE_MAX_Y: Record<FixtureId, number> = { window: 62, art: 82, plant: 80, rug: 22, cushion: 24 };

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
export const MAX_HABITAT_TOYS = 3;

/** Health a toy loses per bat. Pricier toys are sturdier: roughly one play per 5 coins, at least 3. */
export function toyHitDamage(item: Consumable) {
  return Math.ceil(TOY_MAX_HEALTH / Math.max(3, Math.round(item.price / 5)));
}

/** How many bats, kicks or pounces a fresh toy survives. */
export function toyLifetime(item: Consumable) {
  return Math.ceil(TOY_MAX_HEALTH / toyHitDamage(item));
}

/** Happiness gained each time the cat bats a toy; the toy's full value is spread across its lifetime. */
export function toyHitHappiness(item: Consumable) {
  return (item.effect.happiness ?? 0) / toyLifetime(item);
}

/** Wallpaper and flooring: CSS backgrounds for the habitat's wall and floor. */
export type Surface = { id: string; name: string; price: number; background: string; season?: Season; exclusive?: boolean };

export const WALLPAPERS: Surface[] = [
  { id: "peach", name: "Warm Peach", price: 0, background: "linear-gradient(to bottom, #ffe9d1, #ffd9b3)" },
  { id: "mint", name: "Fresh Mint", price: 40, background: "linear-gradient(to bottom, #e6f8ee, #c6ecd7)" },
  { id: "lavender", name: "Lavender", price: 40, background: "linear-gradient(to bottom, #f3ebff, #dccffa)" },
  { id: "sky", name: "Sky Blue", price: 40, background: "linear-gradient(to bottom, #e3f3fd, #bae2fb)" },
  { id: "stripes", name: "Butter Stripes", price: 60, background: "repeating-linear-gradient(90deg, #fff4cf 0 18px, #fde59a 18px 36px)" },
  { id: "polka", name: "Pink Polka Dots", price: 60, background: "radial-gradient(circle, #f9c4dd 22%, transparent 24%) 0 0 / 30px 30px, radial-gradient(circle, #f9c4dd 22%, transparent 24%) 15px 15px / 30px 30px, #fff1f6" },
  { id: "plaid", name: "Cozy Plaid", price: 80, background: "repeating-linear-gradient(0deg, rgba(220,38,38,.16) 0 10px, transparent 10px 32px), repeating-linear-gradient(90deg, rgba(30,64,175,.14) 0 10px, transparent 10px 32px), #fdf6ea" },
  { id: "paws", name: "Paw Prints", price: 70, background: "radial-gradient(ellipse 7px 6px at 50% 60%, #e7b98f 98%, transparent) 0 0 / 46px 46px, radial-gradient(circle 3px at 38% 38%, #e7b98f 98%, transparent) 0 0 / 46px 46px, radial-gradient(circle 3px at 62% 38%, #e7b98f 98%, transparent) 0 0 / 46px 46px, radial-gradient(circle 3px at 30% 50%, #e7b98f 98%, transparent) 0 0 / 46px 46px, radial-gradient(circle 3px at 70% 50%, #e7b98f 98%, transparent) 0 0 / 46px 46px, #fff3e4" },
  { id: "starry", name: "Starry Night", price: 90, background: "radial-gradient(circle, #fde68a 1.6px, transparent 2.6px) 0 0 / 36px 36px, radial-gradient(circle, #ffffff 1px, transparent 2px) 18px 12px / 36px 36px, linear-gradient(to bottom, #1e1b4b, #3b3486)" },
  { id: "candycane", name: "Candy Cane", price: 50, background: "repeating-linear-gradient(45deg, #ffffff 0 14px, #fecaca 14px 28px)", season: "christmas" },
  { id: "goldstars", name: "Gold Stars", price: 0, exclusive: true, background: "radial-gradient(circle, #fbbf24 2.2px, transparent 3.2px) 0 0 / 34px 34px, radial-gradient(circle, #fde68a 1.4px, transparent 2.4px) 17px 17px / 34px 34px, linear-gradient(to bottom, #fffbeb, #fef3c7)" },
];

export const FLOORS: Surface[] = [
  { id: "oak", name: "Honey Oak", price: 0, background: "linear-gradient(to bottom, #d9a273, #c48a5c)" },
  { id: "walnut", name: "Dark Walnut", price: 50, background: "repeating-linear-gradient(90deg, rgba(0,0,0,.14) 0 2px, transparent 2px 70px), linear-gradient(to bottom, #8b5a3c, #6b4226)" },
  { id: "planks", name: "Pale Planks", price: 60, background: "repeating-linear-gradient(90deg, rgba(120,80,40,.28) 0 2px, transparent 2px 90px), repeating-linear-gradient(0deg, rgba(120,80,40,.2) 0 2px, transparent 2px 24px), linear-gradient(#f1d9b5, #e2c294)" },
  { id: "carpet", name: "Blue Carpet", price: 60, background: "radial-gradient(circle, rgba(255,255,255,.16) 1px, transparent 1.6px) 0 0 / 6px 6px, linear-gradient(to bottom, #6aa8f5, #3b7fe0)" },
  { id: "turf", name: "Indoor Turf", price: 60, background: "repeating-linear-gradient(100deg, rgba(255,255,255,.1) 0 3px, transparent 3px 8px), linear-gradient(#86e3a0, #2fb45a)" },
  { id: "checker", name: "Checkerboard Tiles", price: 70, background: "conic-gradient(#f5f5f4 25%, #57534e 0 50%, #f5f5f4 0 75%, #57534e 0) 0 0 / 44px 44px" },
  { id: "marble", name: "White Marble", price: 100, background: "linear-gradient(115deg, transparent 40%, rgba(148,163,184,.35) 42%, transparent 44%), linear-gradient(60deg, transparent 65%, rgba(148,163,184,.3) 66%, transparent 68%), linear-gradient(#f8fafc, #e2e8f0)" },
  { id: "starlight", name: "Starlight Tiles", price: 0, exclusive: true, background: "radial-gradient(circle, rgba(255,255,255,.9) 1.4px, transparent 2.4px) 0 0 / 26px 26px, conic-gradient(#312e81 25%, #4338ca 0 50%, #312e81 0 75%, #4338ca 0) 0 0 / 52px 52px" },
];

export const FREE_COSMETICS = ["coat:ginger", "accessory:none", "wallpaper:peach", "floor:oak"];

export type CosmeticKind = "coat" | "accessory" | "wallpaper" | "floor";

/** Looks up a "kind:id" cosmetic (coat, accessory, wallpaper or floor). */
export function findCosmetic(itemId: string): { kind: CosmeticKind; id: string; name: string; price: number; season?: Season; exclusive?: boolean } | null {
  const [kind, id] = itemId.split(":");
  const list: { id: string; name: string; price: number; season?: Season; exclusive?: boolean }[] | null =
    kind === "coat" ? COATS : kind === "accessory" ? ACCESSORIES : kind === "wallpaper" ? WALLPAPERS : kind === "floor" ? FLOORS : null;
  const item = list?.find((x) => x.id === id);
  return item ? { kind: kind as CosmeticKind, id, name: item.name, price: item.price, season: item.season, exclusive: item.exclusive } : null;
}

/** Exclusive achievement reward that replaces the feeding bowl; it is owned, never equipped. */
export const GOLDEN_BOWL = "bowl:golden";

export const ALL_COSMETIC_IDS = [
  ...COATS.map((c) => `coat:${c.id}`), ...ACCESSORIES.map((a) => `accessory:${a.id}`),
  ...WALLPAPERS.map((w) => `wallpaper:${w.id}`), ...FLOORS.map((f) => `floor:${f.id}`), GOLDEN_BOWL,
];

export type AchievementStats = {
  streak: number;
  totalChores: number;
  stacksFinished: number;
  /** Whole days since the cat was last hungry (or since the account started). */
  wellFedDays: number;
  toysTried: string[];
};

export type Achievement = {
  id: string; name: string; emoji: string; description: string; goal: number;
  reward: string; rewardName: string;
  progress: (s: AchievementStats) => number;
};

/** Toys that count toward "try every toy": the year-round store toys. */
export const CORE_TOY_IDS = () => CONSUMABLES.filter((c) => c.kind === "toy" && !c.season).map((c) => c.id);

export const ACHIEVEMENTS: Achievement[] = [
  { id: "streak7", name: "Week Warrior", emoji: "🔥", description: "Complete chores 7 days in a row.", goal: 7, reward: "accessory:medal", rewardName: "Gold Medal", progress: (s) => s.streak },
  { id: "streak30", name: "Monthly Master", emoji: "🗓️", description: "Complete chores 30 days in a row.", goal: 30, reward: "accessory:goldcrown", rewardName: "Jeweled Crown", progress: (s) => s.streak },
  { id: "chores100", name: "Century Club", emoji: "💯", description: "Complete 100 chores.", goal: 100, reward: "coat:golden", rewardName: "Golden Tabby coat", progress: (s) => s.totalChores },
  { id: "stack", name: "Stack Smasher", emoji: "🥞", description: "Finish every chore in a stack.", goal: 1, reward: "wallpaper:goldstars", rewardName: "Gold Stars wallpaper", progress: (s) => s.stacksFinished },
  { id: "wellfed", name: "Well Fed", emoji: "🍽️", description: "Don't let your cat go hungry for 7 days.", goal: 7, reward: "accessory:chefhat", rewardName: "Chef's Hat", progress: (s) => s.wellFedDays },
  { id: "alltoys", name: "Toy Tester", emoji: "🧸", description: "Play with every toy in the store.", goal: CORE_TOY_IDS().length, reward: "floor:starlight", rewardName: "Starlight Tiles floor", progress: (s) => { const core = CORE_TOY_IDS(); return s.toysTried.filter((t) => core.includes(t)).length; } },
];

/** Achievements whose goal is met by these stats. */
export function earnedAchievements(s: AchievementStats) {
  return ACHIEVEMENTS.filter((a) => a.progress(s) >= a.goal);
}

export const achievementForReward = (itemId: string) => ACHIEVEMENTS.find((a) => a.reward === itemId) ?? null;

export const HUNGRY_BELOW = 30;

/** Whole days since the cat was last hungry, counting from the start if it never was. */
export function wellFedDays(lastHungryAt: number | null, createdAt: number, now = Date.now()) {
  return Math.max(0, Math.floor((now - Math.max(lastHungryAt ?? 0, createdAt)) / 86_400_000));
}

export function clamp(n: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, n));
}

export type Meters = { health: number; happiness: number; fullness: number };

/**
 * Applies time-based decay. Fullness drops a steady 1 point per hour; happiness drops faster once no chore has been completed for
 * more than a day; health slowly wears down and drops quickly while the cat is
 * starving or sad, so care items are needed to keep it up.
 */
export const FULLNESS_DECAY_PER_HOUR = 1;
export function decayMeters(m: Meters, hoursElapsed: number, hoursSinceLastChore: number): Meters {
  const h = Math.max(0, Math.min(hoursElapsed, 24 * 14));
  const fullRate = FULLNESS_DECAY_PER_HOUR;
  const happyRate = hoursSinceLastChore > 24 ? 2.5 : 1;
  const fullness = clamp(m.fullness - fullRate * h);
  const happiness = clamp(m.happiness - happyRate * h);
  // Health drops faster for the part of the interval spent starving or sad.
  const fine = Math.min(h, Math.max(0, (m.fullness - 25) / fullRate), Math.max(0, (m.happiness - 25) / happyRate));
  const health = clamp(m.health - 0.3 * fine - 2 * (h - fine));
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
  wallpaper: string;
  floor: string;
  timezone: string;
  streak: number;
  completedToday: number;
  lastChoreAt: string | null;
  bowl: string | null;
  layout: Layout;
  choreSort: ChoreSort;
  /** Experience points; the cat's level and growth stage come from this. */
  xp: number;
  /** When the free daily food was last claimed (ISO), if ever. */
  freeFoodAt: string | null;
  /** Local date (YYYY-MM-DD) of the last daily login bonus, if ever. */
  lastBonusOn: string | null;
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
  achievements: { id: string; unlockedAt: string }[];
  stats: AchievementStats;
  /** Signed-in users only. */
  household?: HouseholdSummary | null;
};

export type HistoryData = {
  completions: { choreId: string | null; title: string; parentTitle: string | null; coins: number; on: string }[];
  /** Lowest and latest fullness per local day. */
  meters: { day: string; min: number; last: number }[];
  today: string;
};

export type WeeklyRecap = { weekStart: string; text: string; createdAt: string };

export const HOUSEHOLD_ALL_DONE_BONUS = 15;
export const PLAYDATE_HAPPINESS = 8;

export type HouseholdCat = { name: string; coat: string; accessory: string; mood: "thriving" | "content" | "hungry" | "sad" | "sick" };

export type HouseholdMember = { userId: string; name: string; isMe: boolean; cat: HouseholdCat; choresToday: number };

export type HouseholdChore = {
  id: string; title: string; difficulty: number; points: number; recurrence: Recurrence; weekday: number | null;
  /** Empty = shared (anyone can do it once); otherwise everyone listed has to do it. */
  assignees: string[]; doneUsers: string[];
  /** Household chores sharing a stackId are done in order; lockedBy names the one to finish first. */
  stackId: string | null; lockedBy: string | null;
  done: boolean; doneBy: string | null; createdBy: string;
};

/** The signed-in user's household, for moving personal chores into it. */
export type HouseholdSummary = { name: string; members: { userId: string; name: string; isMe: boolean }[] };

export type HouseholdEvent = { id: string; kind: "complete" | "join" | "leave" | "bonus" | "playdate" | "create"; userId: string; name: string; detail: string; coins: number; at: string };

export type Household = {
  id: string; name: string; inviteCode: string; me: string;
  members: HouseholdMember[]; chores: HouseholdChore[]; feed: HouseholdEvent[];
  bonusToday: boolean; playedToday: string[];
};

// Cat levels: chores (their coin value), feeding and play all earn XP.
export const XP_FEED = 5;
export const XP_PLAY = 3;
export const XP_PLAYDATE = 5;
export const MAX_LEVEL = 10;

/** Total XP needed to reach a level: 0, 50, 150, 300, 500, 750, ... */
export const xpForLevel = (level: number) => 25 * level * (level - 1);

export type CatStage = "kitten" | "young" | "adult";
export const CAT_STAGES: { id: CatStage; name: string; from: number; scale: number }[] = [
  { id: "kitten", name: "Kitten", from: 1, scale: 0.74 },
  { id: "young", name: "Young cat", from: 3, scale: 0.88 },
  { id: "adult", name: "Adult cat", from: 6, scale: 1 },
];

export type TrickId = "highfive" | "loaf" | "backflip" | "twirl";
export const TRICKS: { id: TrickId; name: string; level: number; emoji: string }[] = [
  { id: "highfive", name: "High-five", level: 2, emoji: "🖐️" },
  { id: "loaf", name: "Sleepy loaf", level: 4, emoji: "🍞" },
  { id: "backflip", name: "Backflip", level: 6, emoji: "🤸" },
  { id: "twirl", name: "Twirl", level: 8, emoji: "💫" },
];

export function levelInfo(xp: number) {
  const total = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level++;
  const stage = [...CAT_STAGES].reverse().find((s) => level >= s.from) ?? CAT_STAGES[0];
  const floor = xpForLevel(level);
  const next = level < MAX_LEVEL ? xpForLevel(level + 1) : null;
  return {
    level,
    xp: total,
    stage,
    progress: next === null ? 1 : (total - floor) / (next - floor),
    toNext: next === null ? 0 : next - total,
    tricks: TRICKS.filter((t) => level >= t.level),
  };
}

// Push reminders (sent while the app is closed).
export type ReminderSettings = {
  enabled: boolean;
  hungry: boolean;
  weekly: boolean;
  household: boolean;
  quietStart: number;
  quietEnd: number;
  dailyLimit: number;
};
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: false, hungry: true, weekly: true, household: true, quietStart: 22, quietEnd: 8, dailyLimit: 2 };
export const MAX_DAILY_REMINDERS = 5;

/** True when the hour (0-23) falls inside quiet hours, which may wrap past midnight. */
export function inQuietHours(hour: number, start: number, end: number) {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}
