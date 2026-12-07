"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ACHIEVEMENTS, CONSUMABLES, DECORATIONS, GOLDEN_BOWL, FIXTURE_MAX_Y, FLOORS, WALLPAPERS, MAX_HABITAT_TOYS, MAX_PLACED_DECOR, TOY_MAX_HEALTH, TRICKS, levelInfo, type AppState, type TrickId, type FixtureId, type Pos } from "@/lib/game";
import CatBed from "./CatBed";
import CatSprite, { type CatPose } from "./CatSprite";
import DecorIcon from "./DecorIcon";
import DecorLayer from "./DecorLayer";
import Draggable from "./Draggable";
import WeatherWindow from "./WeatherWindow";
import { GoldenBowlIcon } from "./RewardPreview";
import { sfx, startPurr as startPurrSound, stopPurr } from "./sound";
import type { Actions } from "./PurrApp";

export type FriendCat = { name: string; coat: string; accessory: string; owner: string };
export type HabitatEvent =
  | { type: "celebrate" | "purr" | "eat" | "play"; emoji?: string }
  | { type: "playdate"; friend: FriendCat }
  | { type: "levelup"; level: number; text: string };

const PLAYDATE_MS = 45_000;

type Props = {
  state: AppState;
  mood: "thriving" | "content" | "hungry" | "sad" | "sick";
  actions: Actions;
  handle: Ref<HabitatHandle>;
};

export type HabitatHandle = { trigger: (e: HabitatEvent) => void };

type Floater = { id: number; emoji: string; x: number };
type Poof = { id: string; emoji: string; x: number };

const TOY_MIN_X = 6;
const TOY_MAX_X = 94;
const BOWL_MIN_X = 10;
const BOWL_MAX_X = 90;
const BOWL_DEFAULT_X = 28;

function defaultToyX(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 35 + (h % 50);
}

const HOP_MS = 650;
const minutes = (lo: number, hi: number) => (lo + Math.random() * (hi - lo)) * 60_000;
const awakeSpan = (sleepy: boolean) => (sleepy ? minutes(1.5, 3) : minutes(3, 7));
const sleepSpan = (sleepy: boolean) => (sleepy ? minutes(4, 8) : minutes(2.5, 5));

function toySound(itemId: string | undefined) {
  const sound = CONSUMABLES.find((c) => c.id === itemId)?.sound;
  if (sound === "crinkle") sfx.crinkle();
  else if (sound === "jingle") sfx.jingle();
}

function clampX(x: number, min = 8, max = 92) {
  return Math.max(min, Math.min(max, x));
}

const MOOD_TEXT: Record<Props["mood"], string> = {
  thriving: "is thriving and full of zoomies!",
  content: "is content and curious.",
  hungry: "is hungry. Some food would help!",
  sad: "feels a bit lonely. Finish a chore or play together.",
  sick: "isn't feeling well. Food, rest and vitamins will help.",
};

export default function Habitat({ state, mood, actions, handle }: Props) {
  const p = state.profile;
  const sceneRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(45);
  const [facing, setFacing] = useState<"left" | "right">("right");
  const [pose, setPose] = useState<CatPose>("idle");
  const [duration, setDuration] = useState(0);
  const [prop, setProp] = useState<string | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [toyPos, setToyPos] = useState<Record<string, number>>({});
  const [toySpin, setToySpin] = useState<Record<string, { n: number; dir: 1 | -1 }>>({});
  const [poofs, setPoofs] = useState<Poof[]>([]);
  /** Kicker toy the cat is hugging and bunny-kicking. */
  const [hug, setHug] = useState<{ toyId: string; emoji: string } | null>(null);
  /** Wand toy the user is holding up in the air. */
  const [bowlAt, setBowlAt] = useState<number | null>(null);
  const [wand, setWand] = useState<{ toyId: string; x: number; y: number } | null>(null);
  const [editingName, setEditingName] = useState(false);
  /** A housemate's cat visiting for a playdate. */
  const [friend, setFriend] = useState<{ cat: FriendCat; x: number; facing: "left" | "right"; until: number; hop: boolean } | null>(null);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [levelUp, setLevelUp] = useState<{ n: number; text: string } | null>(null);
  const lvl = levelInfo(p.xp ?? 0);
  const [name, setName] = useState(p.catName);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyUntil = useRef(0);
  const xRef = useRef(x);
  const floaterId = useRef(0);
  const moodRef = useRef(mood);
  const toysRef = useRef(state.toys);
  const toyPosRef = useRef(toyPos);
  const bowlRef = useRef(p.bowl);
  const bowlXRef = useRef(bowlAt ?? BOWL_DEFAULT_X);
  const cushionXRef = useRef(p.layout.cushion.x);
  const poseRef = useRef<CatPose>("idle");
  const phase = useRef<{ kind: "awake" | "asleep"; until: number }>({ kind: "awake", until: 0 });
  const eatingRef = useRef(false);
  useEffect(() => {
    moodRef.current = mood;
    xRef.current = x;
    toysRef.current = state.toys;
    toyPosRef.current = toyPos;
    bowlRef.current = p.bowl;
    bowlXRef.current = bowlAt ?? BOWL_DEFAULT_X;
    cushionXRef.current = p.layout.cushion.x;
    poseRef.current = pose;
  }, [mood, x, state.toys, toyPos, p.bowl, bowlAt, p.layout.cushion.x, pose]);

  /** Poking, rubbing, feeding or playing wakes a sleeping cat for a fresh awake stretch. */
  const wakeUp = useCallback(() => {
    if (phase.current.kind !== "asleep") return;
    const sleepy = moodRef.current === "sick" || moodRef.current === "sad";
    phase.current = { kind: "awake", until: Date.now() + awakeSpan(sleepy) };
  }, []);

  const pxToPct = useCallback((px: number) => {
    const w = sceneRef.current?.getBoundingClientRect().width || 600;
    return (px / w) * 100;
  }, []);
  const toyX = useCallback((id: string) => toyPosRef.current[id] ?? defaultToyX(id), []);

  const currentX = useCallback(() => {
    const scene = sceneRef.current;
    const cat = catRef.current;
    if (!scene || !cat) return xRef.current;
    const sceneRect = scene.getBoundingClientRect();
    const catRect = cat.getBoundingClientRect();
    return ((catRect.left + catRect.width / 2 - sceneRect.left) / sceneRect.width) * 100;
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  }, []);

  const float = useCallback((emoji: string, count = 3) => {
    const base = currentX();
    const items = Array.from({ length: count }, (_, i) => ({ id: ++floaterId.current, emoji, x: base + (i - (count - 1) / 2) * 5 }));
    setFloaters((f) => [...f, ...items]);
    setTimeout(() => setFloaters((f) => f.filter((x) => !items.some((i) => i.id === x.id))), 1700);
  }, [currentX]);

  const walkTo = useCallback(
    (target: number, then: () => void, speed = 85, movePose: CatPose = "walk") => {
      const from = xRef.current;
      const to = clampX(target);
      const ms = Math.max(150, Math.abs(to - from) * speed);
      if (Math.abs(to - from) > 0.5) setFacing(to > from ? "right" : "left");
      setPose(movePose);
      setDuration(ms);
      setX(to);
      xRef.current = to;
      schedule(then, ms);
    },
    [schedule],
  );

  const hitToy = useCallback(
    async (toyId: string) => {
      const toy = toysRef.current.find((t) => t.id === toyId);
      toySound(toy?.itemId);
      const res = await actions.call(`/api/toys/${toyId}/hit`, "POST");
      if (res?.destroyed && toy) {
        const emoji = CONSUMABLES.find((c) => c.id === toy.itemId)?.emoji ?? "🧸";
        const poof = { id: toyId, emoji, x: toyPosRef.current[toyId] ?? defaultToyX(toyId) };
        setPoofs((list) => [...list, poof]);
        setTimeout(() => setPoofs((list) => list.filter((q) => q.id !== toyId)), 900);
        actions.toast(`${p.catName} played the ${CONSUMABLES.find((c) => c.id === toy.itemId)?.name ?? "toy"} to pieces!`);
      }
    },
    [actions, p.catName],
  );

  // The cat touches a toy and knocks it across the floor.
  const kickToy = useCallback(
    (toyId: string, dir: 1 | -1, after: () => void) => {
      const from = toyX(toyId);
      let to = from + dir * (12 + Math.random() * 16);
      if (to > TOY_MAX_X) to = TOY_MAX_X - (to - TOY_MAX_X);
      if (to < TOY_MIN_X) to = TOY_MIN_X + (TOY_MIN_X - to);
      to = Math.max(TOY_MIN_X, Math.min(TOY_MAX_X, to));
      setToyPos((pos) => ({ ...pos, [toyId]: to }));
      toyPosRef.current = { ...toyPosRef.current, [toyId]: to };
      setToySpin((sp) => ({ ...sp, [toyId]: { n: (sp[toyId]?.n ?? 0) + 1, dir } }));
      setDuration(0);
      setPose("play");
      void hitToy(toyId);
      schedule(after, 900);
    },
    [toyX, hitToy, schedule],
  );

  // Kicker toys: the cat flops on its side, hugs the toy and bunny-kicks it, then lets it roll away.
  const bunnyKick = useCallback(
    (toyId: string, emoji: string, dir: 1 | -1) => {
      setDuration(0);
      setHug({ toyId, emoji });
      setPose("kick");
      busyUntil.current = Date.now() + 2800;
      void hitToy(toyId);
      schedule(() => {
        setHug(null);
        const to = Math.max(TOY_MIN_X, Math.min(TOY_MAX_X, xRef.current + dir * (9 + Math.random() * 8)));
        setToyPos((pos) => ({ ...pos, [toyId]: to }));
        toyPosRef.current = { ...toyPosRef.current, [toyId]: to };
        setToySpin((sp) => ({ ...sp, [toyId]: { n: (sp[toyId]?.n ?? 0) + 1, dir } }));
        setPose("sit");
        schedule(wanderRef.current, 1200);
      }, 2600);
    },
    [hitToy, schedule],
  );

  const wanderRef = useRef<() => void>(() => {});

  // Walk up to a toy (stopping with a paw touching it) and bat it.
  const chaseToy = useCallback(
    (toyId: string) => {
      const tx = toyX(toyId);
      const dir: 1 | -1 = tx >= xRef.current ? 1 : -1;
      const contact = tx - dir * pxToPct(48);
      walkTo(contact, () => {
        const toy = toysRef.current.find((t) => t.id === toyId);
        if (!toy) return wanderRef.current();
        setFacing(dir === 1 ? "right" : "left");
        const item = CONSUMABLES.find((c) => c.id === toy.itemId);
        if (item?.toyStyle === "kicker") return bunnyKick(toyId, item.emoji, dir);
        kickToy(toyId, dir, () => { setPose("idle"); schedule(wanderRef.current, 700 + Math.random() * 900); });
      });
    },
    [toyX, pxToPct, walkTo, kickToy, bunnyKick, schedule],
  );

  const goEat = useCallback(() => {
    eatingRef.current = true;
    const bowlX = bowlXRef.current;
    const fromRight = xRef.current >= bowlX || bowlX < 15;
    const spot = bowlX + (fromRight ? pxToPct(42) : -pxToPct(42));
    walkTo(spot, () => {
      setFacing(fromRight ? "left" : "right");
      setDuration(0);
      setPose("eat");
      sfx.crunch(2.6);
      busyUntil.current = Date.now() + 2800;
      schedule(async () => {
        const res = await actions.call("/api/cat/eat", "POST");
        eatingRef.current = false;
        setPose("idle");
        if (res?.ate) {
          const food = CONSUMABLES.find((c) => c.id === res.ate);
          float("😋", 3);
          actions.toast(`${p.catName} finished the ${food?.name ?? "food"}.`, "success");
        }
        schedule(wanderRef.current, 900);
      }, 2800);
    });
  }, [actions, p.catName, pxToPct, walkTo, schedule, float]);

  const wander = useCallback(() => {
    if (Date.now() < busyUntil.current) {
      schedule(wander, busyUntil.current - Date.now() + 50);
      return;
    }
    setProp(null);
    setHug(null);
    const now = Date.now();
    const sleepy = moodRef.current === "sick" || moodRef.current === "sad";

    // Long sleep / awake phases.
    if (now >= phase.current.until) {
      const nextKind = phase.current.kind === "awake" ? "asleep" : "awake";
      phase.current = { kind: nextKind, until: now + (nextKind === "awake" ? awakeSpan(sleepy) : sleepSpan(sleepy)) };
      if (nextKind === "awake") {
        setPose("groom");
        schedule(wander, 2500);
        return;
      }
    }
    if (phase.current.kind === "asleep") {
      const keepSleeping = () => {
        setPose("sleep");
        schedule(wander, Math.min(30_000, Math.max(1000, phase.current.until - Date.now())));
      };
      if (poseRef.current === "sleep") return keepSleeping();
      const bed = clampX(cushionXRef.current + pxToPct(20));
      return Math.abs(xRef.current - bed) > 3 ? walkTo(bed, keepSleeping, 120) : keepSleeping();
    }

    if (bowlRef.current && !eatingRef.current) return goEat();
    const toys = toysRef.current;
    if (toys.length > 0 && Math.random() < (sleepy ? 0.1 : 0.25)) {
      return chaseToy(toys[Math.floor(Math.random() * toys.length)].id);
    }

    // Move somewhere, bumping any toy in the way.
    const travel = (minDist: number, speed: number, movePose: CatPose, then: () => void) => {
      const from = xRef.current;
      let to = 10 + Math.random() * 78;
      if (Math.abs(to - from) < minDist) to = from > 50 ? Math.max(8, from - minDist - 10) : Math.min(92, from + minDist + 10);
      const dir: 1 | -1 = to > from ? 1 : -1;
      const reach = pxToPct(48);
      const blocker = toys
        .map((t) => ({ id: t.id, x: toyX(t.id) }))
        .filter((t) => (t.x - from) * dir > reach * 0.6 && (t.x - to) * dir < reach)
        .sort((a, b) => (a.x - b.x) * dir)[0];
      if (blocker) return chaseToy(blocker.id);
      walkTo(to, then, speed, movePose);
    };
    const rest = (ms: number) => () => {
      setPose("idle");
      schedule(wander, ms);
    };

    const r = Math.random();
    const [run, walk, jump] = sleepy ? [0.06, 0.3, 0.06] : [0.22, 0.24, 0.18];
    if (r < run) {
      travel(30, 22, "run", rest(400 + Math.random() * 900));
    } else if (r < run + walk) {
      travel(12, sleepy ? 140 : 85, "walk", rest(800 + Math.random() * 1500));
    } else if (r < run + walk + jump) {
      const hops = 1 + Math.floor(Math.random() * 3);
      const dir = Math.random() < 0.5 ? -1 : 1;
      const dist = Math.random() < 0.4 ? 0 : 6 + Math.random() * 6;
      const to = clampX(xRef.current + dir * dist * hops);
      if (Math.abs(to - xRef.current) > 0.5) setFacing(to > xRef.current ? "right" : "left");
      setPose("jump");
      setDuration(HOP_MS * hops);
      setX(to);
      xRef.current = to;
      schedule(rest(600 + Math.random() * 1200), HOP_MS * hops);
    } else {
      // Stay still for a while: sit, groom, or look around.
      const s = Math.random();
      if (s < 0.45) {
        setPose("sit");
        schedule(wander, 6000 + Math.random() * 10_000);
      } else if (s < 0.7) {
        setPose("groom");
        schedule(wander, 4000 + Math.random() * 4000);
      } else {
        setPose("idle");
        setFacing((f) => (f === "left" ? "right" : "left"));
        schedule(wander, 3000 + Math.random() * 5000);
      }
    }
  }, [schedule, goEat, chaseToy, pxToPct, toyX, walkTo]);

  useEffect(() => {
    wanderRef.current = wander;
  }, [wander]);

  useEffect(() => {
    if (phase.current.until === 0) phase.current.until = Date.now() + minutes(3, 6);
    // Start once; re-running on every parent render would cancel whatever the cat is in the middle of.
    schedule(() => wanderRef.current(), 800);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [schedule]);


  const react = useCallback(
    (nextPose: CatPose, ms: number, opts?: { emoji?: string; prop?: string | null }) => {
      const here = currentX();
      eatingRef.current = false;
      setDuration(0);
      setX(here);
      setPose(nextPose);
      setHug(null);
      setProp(opts?.prop ?? null);
      if (opts?.emoji) float(opts.emoji);
      busyUntil.current = Date.now() + ms;
      schedule(() => { setPose("idle"); setProp(null); schedule(wander, 800); }, ms);
    },
    [currentX, float, schedule, wander],
  );

  useEffect(() => {
    if (!levelUp) return;
    const t = setTimeout(() => setLevelUp(null), 2400);
    return () => clearTimeout(t);
  }, [levelUp]);

  const TRICK_MS: Record<TrickId, number> = { highfive: 1800, loaf: 4000, backflip: 1250, twirl: 1300 };
  function doTrick(id: TrickId) {
    const t = TRICKS.find((x) => x.id === id);
    if (!t || lvl.level < t.level) return;
    wakeUp();
    react(id, TRICK_MS[id], { emoji: id === "loaf" ? "💤" : t.emoji });
    if (id !== "loaf") sfx.meow();
  }

  // Sounds: purring while purring, the bell collar jingling while moving, and the odd meow.
  useEffect(() => {
    if (pose !== "purr") return;
    startPurrSound();
    return stopPurr;
  }, [pose]);
  const wearsBell = p.accessory === "bell";
  useEffect(() => {
    if (!wearsBell || (pose !== "walk" && pose !== "run" && pose !== "jump")) return;
    sfx.jingle(0.4);
    const every = pose === "run" ? 260 : pose === "jump" ? HOP_MS : 430;
    const id = setInterval(() => sfx.jingle(0.4), every);
    return () => clearInterval(id);
  }, [wearsBell, pose]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden || phase.current.kind === "asleep" || poseRef.current === "sleep" || poseRef.current === "eat") return;
      if (Math.random() < 0.22) sfx.meow();
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  // External events (chore completed, chat reply, etc.)
  useImperativeHandle(
    handle,
    () => ({
      trigger: (e: HabitatEvent) => {
        wakeUp();
        if (e.type === "playdate") {
          setFriend({ cat: e.friend, x: 85, facing: "left", until: Date.now() + PLAYDATE_MS, hop: false });
          react("play", 2400, { emoji: "💞" });
        } else if (e.type === "celebrate") {
          react("play", 2200, { emoji: "🪙" });
          setTimeout(() => float("💖", 2), 500);
        } else if (e.type === "purr") react("purr", 1800, { emoji: "💬" });
        else if (e.type === "levelup") {
          react("jump", 1400, { emoji: "⭐" });
          setTimeout(() => float("✨", 3), 300);
          setLevelUp({ n: Date.now(), text: e.text });
        }
      },
    }),
    [react, float, wakeUp],
  );

  // The visiting cat chases yours around and pounces now and then until the playdate ends.
  const visiting = friend !== null;
  useEffect(() => {
    if (!visiting) return;
    const t = setInterval(() => {
      setFriend((f) => {
        if (!f) return f;
        if (Date.now() > f.until) return null;
        const target = clampX(xRef.current + (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 18), 8, 92);
        if (Math.random() < 0.3) float(Math.random() < 0.5 ? "💞" : "✨", 1);
        return { ...f, x: target, facing: target > f.x ? "right" : "left", hop: Math.random() < 0.35 };
      });
    }, 2200);
    return () => clearInterval(t);
  }, [visiting, float]);

  // Rub back and forth = purr, quick poke = angry hiss, one long swipe = roll over.
  const gesture = useRef<{
    id: number; x0: number; t0: number; lastX: number; dir: number; seg: number;
    path: number; reversals: number; purring: boolean; nextHeart: number;
  } | null>(null);

  function holdStill() {
    const here = currentX();
    if (timer.current) clearTimeout(timer.current);
    eatingRef.current = false;
    setDuration(0);
    setX(here);
    xRef.current = here;
    setProp(null);
    setHug(null);
    setPose("sit");
    busyUntil.current = Date.now() + 60_000;
  }

  function startPurr() {
    setPose("purr");
    float("💕");
    void pet();
  }

  function hiss(pokeX: number) {
    const scene = sceneRef.current?.getBoundingClientRect();
    const here = currentX();
    const pokePct = scene ? ((pokeX - scene.left) / scene.width) * 100 : here;
    const away = pokePct <= here ? here + 18 : here - 18;
    setFacing(away > here ? "left" : "right");
    setPose("angry");
    float("💢", 2);
    busyUntil.current = Date.now() + 2600;
    schedule(() => walkTo(away, () => { setPose("sit"); schedule(wander, 1400); }, 30), 1100);
  }

  function onCatPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    wakeUp();
    gesture.current = {
      id: e.pointerId, x0: e.clientX, t0: Date.now(), lastX: e.clientX, dir: 0, seg: 0,
      path: 0, reversals: 0, purring: false, nextHeart: 0,
    };
    holdStill();
  }

  function onCatPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const step = e.clientX - g.lastX;
    g.lastX = e.clientX;
    if (step === 0) return;
    const dir = Math.sign(step);
    g.path += Math.abs(step);
    if (dir === g.dir) {
      g.seg += Math.abs(step);
    } else {
      if (g.dir !== 0 && g.seg >= 8) g.reversals += 1;
      g.dir = dir;
      g.seg = Math.abs(step);
    }
    if (!g.purring && g.reversals >= 2 && g.path >= 90) {
      g.purring = true;
      g.nextHeart = g.path + 160;
      startPurr();
    } else if (g.purring && g.path >= g.nextHeart) {
      g.nextHeart = g.path + 160;
      float("💕", 1);
    }
  }

  function onCatPointerUp(e: React.PointerEvent) {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const elapsed = Date.now() - g.t0;
    if (g.purring) {
      react("purr", 1800);
    } else if (Math.abs(dx) > 35 && g.reversals === 0) {
      react("roll", 1700, { emoji: "✨" });
    } else if (g.path < 12 && elapsed < 350) {
      hiss(e.clientX);
    } else {
      react("sit", 900, { emoji: "❔" });
    }
  }

  function onCatPointerCancel() {
    if (!gesture.current) return;
    const purring = gesture.current.purring;
    gesture.current = null;
    react(purring ? "purr" : "sit", purring ? 1200 : 600);
  }

  async function pet() {
    const res = await actions.call("/api/cat/pet", "POST");
    if (res?.rewarded) actions.toast(`${p.catName} purrs happily. +1 happiness`);
  }

  async function giveItem(itemId: string) {
    const item = CONSUMABLES.find((c) => c.id === itemId);
    if (!item) return;
    if (item.kind === "food" && p.bowl) {
      actions.toast(`${p.catName} already has food. Let it finish eating first!`);
      return;
    }
    const res = await actions.call("/api/items/use", "POST", { itemId });
    if (!res) return;
    wakeUp();
    if (item.kind === "food") {
      // Set the bowl down just in front of the cat.
      const ahead = (facing === "right" ? 1 : -1) * pxToPct(70);
      let spot = xRef.current + ahead;
      if (spot < BOWL_MIN_X || spot > BOWL_MAX_X) spot = xRef.current - ahead;
      spot = Math.max(BOWL_MIN_X, Math.min(BOWL_MAX_X, spot));
      setBowlAt(spot);
      bowlXRef.current = spot;
      bowlRef.current = itemId;
      actions.toast(`You set down a bowl of ${item.name}.`, "success");
      if (!eatingRef.current) {
        busyUntil.current = 0;
        schedule(wander, 500);
      }
    } else if (item.kind === "toy") {
      const toyId = typeof res.toyId === "string" ? res.toyId : null;
      actions.toast(`You tossed a ${item.name} into the habitat!`, "success");
      if (toyId && !eatingRef.current) {
        busyUntil.current = 0;
        schedule(() => chaseToy(toyId), 600);
      }
    } else {
      react("purr", 2200, { emoji: "✨" });
      actions.toast(`${p.catName} enjoyed the ${item.name}!`, "success");
    }
  }

  function fixture(id: FixtureId) {
    return {
      pos: p.layout[id],
      maxY: FIXTURE_MAX_Y[id],
      sceneRef,
      onDrop: async (pos: Pos) => (await actions.call("/api/layout", "PATCH", { item: id, ...pos })) !== null,
    };
  }


  // Tapping a toy flicks it across the room; the cat chases it.
  function onToyTap(toyId: string) {
    if (eatingRef.current) return;
    wakeUp();
    const from = toyX(toyId);
    const to = from > 50 ? 8 + Math.random() * 30 : 62 + Math.random() * 30;
    setToyPos((pos) => ({ ...pos, [toyId]: to }));
    toyPosRef.current = { ...toyPosRef.current, [toyId]: to };
    setToySpin((sp) => ({ ...sp, [toyId]: { n: (sp[toyId]?.n ?? 0) + 1, dir: to > from ? 1 : -1 } }));
    toySound(state.toys.find((t) => t.id === toyId)?.itemId);
    busyUntil.current = 0;
    schedule(() => chaseToy(toyId), 650);
  }

  // Wand toys: hold and drag the lure around the room; the cat runs after it and pounces or leaps.
  const wandDrag = useRef<{
    id: number; toyId: string; x0: number; y0: number; moved: boolean; lure: Pos; tick: ReturnType<typeof setInterval> | null; lastHit: number;
  } | null>(null);
  const suppressToyClick = useRef(false);

  function chaseLure() {
    const d = wandDrag.current;
    if (!d?.moved) return;
    busyUntil.current = Date.now() + 60_000;
    if (timer.current) clearTimeout(timer.current);
    eatingRef.current = false;
    const here = currentX();
    const reach = pxToPct(46);
    const dist = d.lure.x - here;
    const dir: 1 | -1 = dist >= 0 ? 1 : -1;
    setFacing(dir === 1 ? "right" : "left");
    if (Math.abs(dist) > reach * 1.25) {
      const to = clampX(d.lure.x - dir * reach);
      setPose("run");
      setDuration(Math.max(120, Math.abs(to - here) * 20));
      setX(to);
      xRef.current = to;
      return;
    }
    setDuration(0);
    setX(here);
    xRef.current = here;
    setPose(d.lure.y < 28 ? "play" : "jump");
    if (d.lure.y < 55 && Date.now() - d.lastHit > 2500) {
      d.lastHit = Date.now();
      void hitToy(d.toyId);
    }
  }

  function lureAt(e: React.PointerEvent): Pos {
    const r = sceneRef.current?.getBoundingClientRect();
    if (!r) return { x: 50, y: 9 };
    return {
      x: Math.max(TOY_MIN_X, Math.min(TOY_MAX_X, ((e.clientX - r.left) / r.width) * 100)),
      y: Math.max(9, Math.min(80, ((r.bottom - e.clientY) / r.height) * 100 - 6)),
    };
  }

  function onWandDown(e: React.PointerEvent, toyId: string) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    wandDrag.current = { id: e.pointerId, toyId, x0: e.clientX, y0: e.clientY, moved: false, lure: { x: toyX(toyId), y: 9 }, tick: null, lastHit: 0 };
  }

  function onWandMove(e: React.PointerEvent) {
    const d = wandDrag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (e.pointerType === "mouse" ? 4 : 10)) return;
      d.moved = true;
      wakeUp();
      setProp(null);
      setHug(null);
      d.tick = setInterval(chaseLure, 250);
    }
    d.lure = lureAt(e);
    setWand({ toyId: d.toyId, ...d.lure });
    if (d.lastHit === 0) chaseLure();
  }

  function onWandUp(e: React.PointerEvent) {
    const d = wandDrag.current;
    if (!d || d.id !== e.pointerId) return;
    wandDrag.current = null;
    if (d.tick) clearInterval(d.tick);
    if (!d.moved) return;
    suppressToyClick.current = true;
    setTimeout(() => { suppressToyClick.current = false; }, 60);
    // Let go: the lure drops to the floor and the cat goes after it once more.
    setToyPos((pos) => ({ ...pos, [d.toyId]: d.lure.x }));
    toyPosRef.current = { ...toyPosRef.current, [d.toyId]: d.lure.x };
    setWand(null);
    busyUntil.current = 0;
    schedule(() => chaseToy(d.toyId), 500);
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === p.catName) { setEditingName(false); setName(p.catName); return; }
    const res = await actions.call("/api/profile", "PATCH", { catName: trimmed });
    if (res) setEditingName(false);
  }

  const owned = CONSUMABLES.filter((c) => (state.inventory[c.id] ?? 0) > 0);
  const bowlItem = CONSUMABLES.find((c) => c.id === p.bowl) ?? null;
  const toysFull = state.toys.length >= MAX_HABITAT_TOYS;
  const storedDecor = state.decor.filter((d) => !d.placed);
  const decorFull = state.decor.filter((d) => d.placed).length >= MAX_PLACED_DECOR;
  const goldenBowl = state.owned.includes(GOLDEN_BOWL);
  const trophies = state.achievements.map((a) => ACHIEVEMENTS.find((x) => x.id === a.id)).filter((a) => a !== undefined);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editingName ? (
          <form onSubmit={saveName} className="flex gap-2">
            <input className="input py-1 text-lg font-extrabold" value={name} maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} aria-label="Cat name" />
            <button className="btn-primary">Save</button>
          </form>
        ) : (
          <button onClick={() => setEditingName(true)} className="group text-left" title="Rename your cat">
            <h2 className="text-2xl font-black text-orange-950">{p.catName} <span className="text-sm text-orange-900/30 group-hover:text-orange-900/70">✎</span></h2>
          </button>
        )}
        <p className="text-sm text-orange-900/70">{p.catName} {MOOD_TEXT[mood]}</p>
      </div>

      <div
        ref={sceneRef}
        className="relative min-h-[260px] flex-1 select-none overflow-hidden rounded-3xl shadow-inner ring-1 ring-orange-200 lg:min-h-[360px]"
        style={{ background: (WALLPAPERS.find((w) => w.id === p.wallpaper) ?? WALLPAPERS[0]).background }}
      >
        {/* floor */}
        <div className="absolute inset-x-0 bottom-0 h-[32%] shadow-[0_-1px_0_rgba(0,0,0,0.08)]" style={{ background: (FLOORS.find((f) => f.id === p.floor) ?? FLOORS[0]).background }} />

        {/* built-in furniture: drag to rearrange */}
        <Draggable {...fixture("window")} label="Window" className="z-[1] h-[34%] w-[26%] max-w-48">
          <WeatherWindow />
        </Draggable>
        <Draggable {...fixture("art")} label="Fish picture" className="z-[1] rounded-lg border-4 border-amber-700/60 bg-amber-50 px-3 py-2 text-2xl shadow">
          <span aria-hidden>🐟</span>
        </Draggable>
        <Draggable {...fixture("rug")} label="Rug" className="z-[1] h-[14%] w-[55%] rounded-[50%] bg-rose-300/60">
          <span className="sr-only">Rug</span>
        </Draggable>
        <Draggable {...fixture("cushion")} label="Cushion" className="z-[2] h-8 w-24 rounded-[50%] bg-violet-400 shadow-md ring-4 ring-violet-300">
          <span className="sr-only">Cushion</span>
        </Draggable>
        <Draggable {...fixture("plant")} label="Plant" className="z-[2] text-5xl leading-none">
          <span aria-hidden>🪴</span>
        </Draggable>

        <DecorLayer decor={state.decor} sceneRef={sceneRef} actions={actions} />

        {levelUp && (
          <div key={levelUp.n} role="status" className="level-up-burst pointer-events-none absolute left-1/2 top-[28%] z-30 whitespace-nowrap rounded-full bg-violet-600 px-4 py-1.5 text-sm font-extrabold text-white shadow-lg">
            ⭐ {levelUp.text}
          </div>
        )}

        {/* trophy shelf: one trophy per earned badge */}
        <div className="absolute left-1/2 top-[7%] z-[3] -translate-x-1/2">
          <button
            type="button"
            onClick={() => setShelfOpen((o) => !o)}
            aria-expanded={shelfOpen}
            aria-label={`Trophy shelf: ${trophies.length} of ${ACHIEVEMENTS.length} badges earned`}
            className="group flex flex-col items-center transition hover:-translate-y-0.5 active:scale-95"
          >
            <span className="flex h-8 min-w-24 items-end justify-center gap-1 px-2">
              {trophies.length === 0 ? (
                <span className="text-xl opacity-30 grayscale" aria-hidden>🏆</span>
              ) : (
                trophies.map((a, i) => (
                  <span key={a.id} className="trophy-pop text-2xl leading-none drop-shadow" style={{ animationDelay: `${i * 80}ms` }} aria-hidden>{a.emoji}</span>
                ))
              )}
            </span>
            <span className="block h-2 w-full min-w-28 rounded-sm bg-gradient-to-b from-amber-700 to-amber-900 shadow-md" />
            <span className="flex w-full justify-between px-3" aria-hidden>
              <span className="h-2 w-1 bg-amber-900/70" />
              <span className="h-2 w-1 bg-amber-900/70" />
            </span>
          </button>
          {shelfOpen && (
            <div role="dialog" aria-label="Your trophies" className="pop-in absolute left-1/2 top-full z-30 mt-1 w-56 -translate-x-1/2 rounded-2xl bg-white p-3 text-left text-sm shadow-xl ring-1 ring-amber-200">
              <p className="mb-1 font-extrabold text-amber-800">🏆 Trophy shelf · {trophies.length}/{ACHIEVEMENTS.length}</p>
              {trophies.length === 0 ? (
                <p className="text-xs text-orange-900/70">No badges yet. Check Progress under the To-Do tab to see how to earn them.</p>
              ) : (
                <ul className="space-y-1">
                  {trophies.map((a) => <li key={a.id} className="text-xs"><span aria-hidden>{a.emoji}</span> <b>{a.name}</b> · {a.rewardName}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* food bowl: set down when you feed the cat, gone once it has eaten */}
        {bowlItem && (
          <span
            key={bowlItem.id}
            className="bowl-pop pointer-events-none absolute bottom-[7%] z-[5] -translate-x-1/2"
            style={{ left: `${bowlAt ?? BOWL_DEFAULT_X}%` }}
            role="img"
            aria-label={`Food bowl with ${bowlItem.name}`}
          >
            {goldenBowl ? (
              <span className="relative block">
                <span className="absolute -top-4 left-1/2 z-[1] -translate-x-1/2 text-2xl leading-none">{bowlItem.emoji}</span>
                <GoldenBowlIcon />
              </span>
            ) : (
            <span className="relative block h-7 w-16">
              <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xl leading-none">{bowlItem.emoji}</span>
              <span className="absolute inset-x-0 top-0 h-2.5 rounded-[50%] bg-amber-700 ring-2 ring-sky-600" />
              <span className="absolute inset-x-1 bottom-0 top-1 rounded-b-[2rem] bg-gradient-to-b from-sky-400 to-sky-600 shadow-md" />
              <span className="absolute inset-x-3 top-3.5 text-center text-[9px] font-black tracking-wider text-white/90">MEOW</span>
            </span>
            )}
          </span>
        )}

        {/* toys the cat can bat around */}
        {state.toys.map((t) => {
          const item = CONSUMABLES.find((c) => c.id === t.itemId);
          const spin = toySpin[t.id];
          const pct = Math.max(0, Math.min(100, (t.health / TOY_MAX_HEALTH) * 100));
          const isWand = item?.toyStyle === "wand";
          const held = wand?.toyId === t.id ? wand : null;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { if (!suppressToyClick.current) onToyTap(t.id); }}
              onPointerDown={isWand ? (e) => onWandDown(e, t.id) : undefined}
              onPointerMove={isWand ? onWandMove : undefined}
              onPointerUp={isWand ? onWandUp : undefined}
              onPointerCancel={isWand ? onWandUp : undefined}
              className={`${isWand ? `toy-wand ${held ? "toy-held" : ""}` : "toy"} absolute bottom-[9%] z-[6] -translate-x-1/2 ${hug?.toyId === t.id ? "pointer-events-none opacity-0" : ""}`}
              style={{ left: `${held ? held.x : toyPos[t.id] ?? defaultToyX(t.id)}%`, bottom: held ? `${held.y}%` : undefined }}
              aria-label={`${item?.name ?? "Toy"}, ${t.health}% left. ${isWand ? "Drag it around for your cat to chase, or tap to toss it." : "Tap to toss it."}`}
            >
              {isWand && (held ? (
                <span aria-hidden className="pointer-events-none absolute bottom-[60%] left-1/2 h-[900px] w-px -translate-x-1/2 bg-stone-700/60" />
              ) : (
                <span aria-hidden className="pointer-events-none absolute bottom-2 left-[60%] h-1 w-10 origin-left -rotate-[20deg] rounded-full bg-amber-800" />
              ))}
              <span className="mx-auto mb-1 block h-1.5 w-10 overflow-hidden rounded-full bg-black/15" role="meter" aria-label="Toy health" aria-valuemin={0} aria-valuemax={TOY_MAX_HEALTH} aria-valuenow={t.health}>
                <span className={`block h-full rounded-full transition-all duration-500 ${pct > 50 ? "bg-emerald-500" : pct > 25 ? "bg-amber-400" : "bg-rose-500"}`} style={{ width: `${pct}%` }} />
              </span>
              <span
                key={spin?.n ?? 0}
                className={`block text-3xl leading-none ${spin ? (spin.dir === 1 ? "toy-roll-right" : "toy-roll-left") : ""}`}
              >
                {item?.emoji ?? "🧸"}
              </span>
            </button>
          );
        })}
        {poofs.map((q) => (
          <span key={q.id} className="toy-poof pointer-events-none absolute bottom-[9%] z-[6] -translate-x-1/2 text-3xl" style={{ left: `${q.x}%` }} aria-hidden>
            {q.emoji}
          </span>
        ))}

        {/* the cat */}
        <div
          ref={catRef}
          className="cat-root absolute bottom-[10%] z-10 -translate-x-1/2 cursor-pointer"
          style={{ left: `${x}%`, transitionDuration: `${duration}ms`, touchAction: "none" }}
          onPointerDown={onCatPointerDown}
          onPointerMove={onCatPointerMove}
          onPointerUp={onCatPointerUp}
          onPointerCancel={onCatPointerCancel}
          role="button"
          tabIndex={0}
          aria-label={`Rub ${p.catName}`}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); wakeUp(); react("purr", 2000, { emoji: "💕" }); void pet(); } }}
        >
          <div className="cat-flip relative" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>
            {pose === "sleep" && <CatBed part="back" />}
            <span className="relative z-[1] block">
              <span className="cat-grow block" style={{ transform: `scale(${lvl.stage.scale})` }}>
                <CatSprite coat={p.coat} accessory={p.accessory} pose={pose} mood={mood} size={150} stage={lvl.stage.id} />
              </span>
            </span>
            {pose === "sleep" && <CatBed part="front" />}
            {hug && pose === "kick" && <span aria-hidden className="toy-hugged absolute z-[2] text-3xl leading-none" style={{ left: "58%", bottom: 4 }}>{hug.emoji}</span>}
            {prop && <span className="absolute bottom-0 left-[-6px] text-3xl" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>{prop}</span>}
          </div>
          {pose === "sleep" && <span className="zzz absolute -top-2 right-6 text-lg font-black text-violet-500">z</span>}
          {pose === "angry" && <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-rose-500 px-2 py-0.5 text-xs font-black text-white shadow">Hsss!</span>}
          {pose === "purr" && <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-orange-900 shadow">purrr…</span>}
        </div>

        {friend && (
          <div
            className="friend-cat pointer-events-none absolute bottom-[11%] z-[9] -translate-x-1/2"
            style={{ left: `${friend.x}%`, transitionDuration: "1800ms" }}
            role="img"
            aria-label={`${friend.cat.name}, ${friend.cat.owner}'s cat, is visiting for a playdate`}
          >
            <div className={friend.hop ? "friend-hop" : ""} style={{ transform: friend.facing === "right" ? "scaleX(-1)" : undefined }}>
              <CatSprite coat={friend.cat.coat} accessory={friend.cat.accessory} pose={friend.hop ? "jump" : "run"} mood="thriving" size={120} />
            </div>
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-violet-900 shadow">{friend.cat.name}</span>
          </div>
        )}

        {floaters.map((f) => (
          <span key={f.id} className="float-up pointer-events-none absolute bottom-[45%] z-20 text-2xl" style={{ left: `${f.x}%` }}>
            {f.emoji}
          </span>
        ))}
      </div>

      <div className="card p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-extrabold">
            ⭐ Level {lvl.level} <span className="font-semibold text-orange-900/60">· {lvl.stage.name}</span>
          </p>
          <span className="text-xs text-orange-900/60">{lvl.toNext > 0 ? `${lvl.toNext} XP to level ${lvl.level + 1}` : "Max level!"}</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-violet-100" role="progressbar" aria-label="Experience" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvl.progress * 100)}>
          <div className="xp-fill h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-500" style={{ width: `${lvl.progress * 100}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Tricks">
          {TRICKS.map((t) => {
            const unlocked = lvl.level >= t.level;
            return (
              <button
                key={`${t.id}-${unlocked}`}
                onClick={() => doTrick(t.id)}
                disabled={!unlocked}
                title={unlocked ? `Ask ${p.catName} to do a ${t.name.toLowerCase()}` : `Unlocks at level ${t.level}`}
                className={`trick-btn flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold ring-1 ${unlocked ? "trick-unlocked bg-violet-50 text-violet-800 ring-violet-200 hover:bg-violet-100" : "cursor-not-allowed bg-gray-50 text-gray-400 ring-gray-200"}`}
              >
                <span aria-hidden className={unlocked ? "" : "grayscale"}>{unlocked ? t.emoji : "🔒"}</span> {t.name}
                {!unlocked && <span className="font-semibold">· Lv {t.level}</span>}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-orange-900/50">Chores, meals and play earn XP. {p.catName} grows up at levels 3 and 6.</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Meter label="Health" icon="❤️" value={p.health} color="bg-rose-500" />
        <Meter label="Happiness" icon="😺" value={p.happiness} color="bg-amber-400" />
        <Meter label="Hunger" icon="🍗" value={p.fullness} color="bg-emerald-500" hint={p.fullness < 30 ? "Starving" : p.fullness < 60 ? "Peckish" : "Full"} />
      </div>

      <div className="card p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-extrabold">Inventory</p>
          <span className="text-xs text-orange-900/50">Tap an item to give it to {p.catName}</span>
        </div>
        {owned.length === 0 ? (
          <p className="text-sm text-orange-900/60">Empty! Earn coins from chores and visit the store for food and toys.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {owned.map((c) => (
              <button
                key={c.id}
                onClick={() => giveItem(c.id)}
                disabled={(c.kind === "food" && !!p.bowl) || (c.kind === "toy" && toysFull)}
                title={c.kind === "food" && p.bowl ? `${p.catName} is still eating` : c.kind === "toy" && toysFull ? `Up to ${MAX_HABITAT_TOYS} toys at a time` : undefined}
                className="flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-2 text-sm font-bold ring-1 ring-orange-200 hover:bg-orange-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-xl">{c.emoji}</span> {c.name} <span className="rounded-full bg-white px-1.5 text-xs">×{state.inventory[c.id]}</span>
                {c.kind === "food" && <span className="text-[10px] font-semibold text-orange-900/50">{p.bowl ? "eating" : "feed"}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {storedDecor.length > 0 && (
        <div className="card p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-extrabold">Stored decorations</p>
            <span className="text-xs text-orange-900/50">{decorFull ? `Up to ${MAX_PLACED_DECOR} in the habitat` : "Tap to place in the habitat"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {storedDecor.map((d) => {
              const item = DECORATIONS.find((x) => x.id === d.itemId);
              if (!item) return null;
              return (
                <button
                  key={d.id}
                  disabled={decorFull}
                  onClick={() => actions.call(`/api/decor/${d.id}`, "PATCH", { placed: true })}
                  className="flex items-center gap-1.5 rounded-xl bg-violet-50 px-3 py-2 text-sm font-bold ring-1 ring-violet-200 hover:bg-violet-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <DecorIcon item={item} size="1.25rem" /> {item.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Meter({ label, icon, value, color, hint }: { label: string; icon: string; value: number; color: string; hint?: string }) {
  const low = value < 30;
  const [prev, setPrev] = useState(value);
  const [dips, setDips] = useState(0);
  if (value !== prev) {
    if (value < prev - 0.5) setDips(dips + 1);
    setPrev(value);
  }
  return (
    <div className={`card p-2.5 ${low ? "ring-2 ring-rose-300" : ""}`}>
      <p className="truncate whitespace-nowrap text-xs font-bold">{icon} {label}</p>
      <div className="mt-1.5 flex items-center gap-1.5">
        <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-orange-100" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
          <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${value}%` }} />
        </div>
        <span key={dips} className={`shrink-0 whitespace-nowrap text-[11px] font-bold ${dips ? "meter-dip" : ""} ${low ? "text-rose-600" : "text-orange-900/60"}`}>{hint ?? `${value}%`}</span>
      </div>
    </div>
  );
}
