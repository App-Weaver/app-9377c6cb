"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DIFFICULTIES, PRIORITIES, WEEKDAYS, type AppState, type Chore, type ChoreCategory, type Recurrence, type ChoreSuggestion, type HouseholdSummary } from "@/lib/game";
import { api } from "./api";
import AssigneePicker from "./AssigneePicker";
import type { Actions } from "./PurrApp";

/** The user's household (signed-in only) and their chores, for moving a chore or stack into it. */
const HouseholdCtx = createContext<{ household: HouseholdSummary | null; chores: Chore[] }>({ household: null, chores: [] });

type Props = { state: AppState; actions: Actions };

/** Hold this long (without moving) to pick a chore up and drag it. */
const LONG_PRESS_MS = 400;
/** True while a chore is being dragged, so swipes and clicks stand down. */
let reorderActive = false;
/** Pointer-down events already claimed by a nested list, so the outer list ignores them. */
const claimedPresses = new WeakSet<Event>();

/** A list entry: a single chore, or a stack of chores that must be done in order. */
type Unit = { key: string; stackId: string | null; chores: Chore[]; priority: number; order: number | null; done: boolean; due: number; created: string };

function toUnits(top: Chore[]): Unit[] {
  const units: Unit[] = [];
  const stacks = new Map<string, Unit>();
  for (const c of top) {
    if (c.stackId && stacks.has(c.stackId)) {
      stacks.get(c.stackId)!.chores.push(c);
      continue;
    }
    const u: Unit = { key: c.stackId ? `stack:${c.stackId}` : c.id, stackId: c.stackId, chores: [c], priority: 0, order: null, done: true, due: 7, created: c.createdAt };
    units.push(u);
    if (c.stackId) stacks.set(c.stackId, u);
  }
  for (const u of units) {
    u.chores.sort((a, b) => (a.stackPos ?? 0) - (b.stackPos ?? 0));
    u.priority = Math.max(...u.chores.map((c) => c.priority));
    const orders = u.chores.map((c) => c.sortOrder).filter((o): o is number => o !== null);
    u.order = orders.length ? Math.min(...orders) : null;
    u.done = u.chores.every((c) => c.done);
    u.due = Math.min(7, ...u.chores.filter((c) => !c.done).map((c) => c.daysUntilDue ?? 7));
  }
  return units;
}

function sortUnits(units: Unit[], mode: "priority" | "custom", weekly: boolean) {
  const byPriority = (a: Unit, b: Unit) =>
    b.priority - a.priority || (weekly ? Number(a.done) - Number(b.done) || a.due - b.due : 0) || a.created.localeCompare(b.created);
  return [...units].sort((a, b) => (mode === "custom" ? (a.order ?? Infinity) - (b.order ?? Infinity) || byPriority(a, b) : byPriority(a, b)));
}

export default function ChoreList({ state, actions }: Props) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Chore | null>(null);
  const [quick, setQuick] = useState<{ draft: ChoreSuggestion; notice: DraftNotice; n: number } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const top = state.chores.filter((c) => !c.parentId);
  const subsOf = (id: string) => state.chores.filter((c) => c.parentId === id);
  const units = toUnits(top);
  const sortMode = state.profile.choreSort;
  const daily = sortUnits(units.filter((u) => u.chores[0].recurrence === "daily"), sortMode.daily, false);
  const weekly = sortUnits(units.filter((u) => u.chores[0].recurrence === "weekly"), sortMode.weekly, true);
  const once = sortUnits(units.filter((u) => u.chores[0].recurrence === "once" && !u.done), sortMode.once, false);
  const doneOnce = units.filter((u) => u.chores[0].recurrence === "once" && u.done);
  const dailyChores = top.filter((c) => c.recurrence === "daily");
  const dailyDone = dailyChores.filter((c) => c.done).length;
  const weeklyDueToday = top.filter((c) => c.recurrence === "weekly" && c.daysUntilDue === 0 && !c.done).length;

  async function toggle(chore: Chore) {
    if (chore.done) {
      const res = await actions.call(`/api/chores/${chore.id}/complete`, "DELETE", undefined, { coins: -chore.points });
      if (res) actions.toast(`Unchecked “${chore.title}”. Coins returned.`);
      return;
    }
    // Pay out on the tap; the server confirms (or corrects) the coins when it answers.
    actions.toast(`+${chore.points} coins! ${state.profile.catName} is proud of you.`, "success");
    actions.catEvent({ type: "celebrate" });
    await actions.call(`/api/chores/${chore.id}/complete`, "POST", undefined, { coins: chore.points });
  }

  const rowProps = {
    actions,
    onToggle: toggle,
    onEdit: setEditing,
    subsOf,
    expanded,
    setExpanded,
  };

  async function reorder(category: ChoreCategory, keys: string[], list: Unit[]) {
    const byKey = new Map(list.map((u) => [u.key, u]));
    const ids = keys.flatMap((k) => byKey.get(k)?.chores.map((c) => c.id) ?? []);
    await actions.call("/api/chores/reorder", "POST", { category, ids });
  }

  function section(category: ChoreCategory, title: string, hint: string | undefined, list: Unit[]) {
    if (list.length === 0) return null;
    return (
      <Section
        title={title}
        hint={hint}
        sort={{
          mode: sortMode[category],
          reset: () => actions.call("/api/profile", "PATCH", { choreSort: { category, mode: "priority" } }),
        }}
      >
        <SortableList
          items={list}
          label={(u) => (u.stackId ? `stack starting with ${u.chores[0].title}` : u.chores[0].title)}
          onReorder={(keys) => reorder(category, keys, list)}
          render={(u, handle) =>
            u.stackId ? <StackCard unit={u} handle={handle} rowProps={rowProps} /> : <ChoreRow chore={u.chores[0]} handle={handle} {...rowProps} />
          }
        />
      </Section>
    );
  }

  return (
    <HouseholdCtx.Provider value={{ household: state.household ?? null, chores: state.chores }}>
    <div className="flex min-h-0 flex-1 flex-col">
      {/* An open form can be taller than a phone screen, so it scrolls here instead of running under the tab bar. */}
      <div className={`space-y-3 p-4 pb-2 ${adding || editing || quick ? "min-h-0 shrink overflow-y-auto overscroll-contain" : "shrink-0"}`} data-chore-form-area>
        <div className="card flex items-center gap-3 p-3">
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-orange-900/50">Today</p>
            <p className="font-extrabold text-orange-950">
              {state.profile.completedToday} chore{state.profile.completedToday === 1 ? "" : "s"} done · {dailyDone}/{dailyChores.length} dailies
              {weeklyDueToday > 0 && ` · ${weeklyDueToday} weekly due`}
            </p>
          </div>
          <button className="btn-primary" onClick={() => { setAdding((a) => !a); setEditing(null); setQuick(null); }}>
            {adding ? "Close" : "+ Add chore"}
          </button>
        </div>
        {!adding && !editing && !quick && (
          <QuickAdd actions={actions} onDraft={(d, notice) => setQuick((q) => ({ draft: d, notice, n: (q?.n ?? 0) + 1 }))} />
        )}
        {quick && <ChoreForm key={`quick-${quick.n}`} actions={actions} all={top} draft={quick.draft} notice={quick.notice} onDone={() => setQuick(null)} />}
        {adding && <ChoreForm actions={actions} all={top} onDone={() => setAdding(false)} />}
        {editing && <ChoreForm key={editing.id} actions={actions} all={top} chore={editing} onDone={() => setEditing(null)} />}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6" data-scroll-list>
        {top.length === 0 && !adding && (
          <div className="card p-6 text-center">
            <p className="text-4xl">🧺</p>
            <p className="mt-2 font-extrabold">No chores yet</p>
            <p className="text-sm text-orange-900/70">Add one small thing — even “put away 5 items” counts. Your cat gets coins for food either way.</p>
            <button className="btn-primary mt-4" onClick={() => setAdding(true)}>Add your first chore</button>
          </div>
        )}
        {section("daily", "Daily routine", "Resets every midnight", daily)}
        {section("weekly", "Weekly", "Resets on its day each week", weekly)}
        {section("once", "One-off chores", undefined, once)}
        {doneOnce.length > 0 && (
          <Section title="Completed">
            {doneOnce.map((u) => (
              <li key={u.key}>
                {u.stackId ? <StackCard unit={u} rowProps={rowProps} /> : <ChoreRow chore={u.chores[0]} {...rowProps} />}
              </li>
            ))}
          </Section>
        )}
        {top.length > 0 && (
          <p className="text-center text-xs text-orange-900/50">Tip: swipe a chore right to complete it, or left to edit. Long-press a chore, then drag it to reorder.</p>
        )}
      </div>
    </div>
    </HouseholdCtx.Provider>
  );
}

/** Moves a chore (or its whole stack) into the household, assigned to anyone or to chosen housemates. */
function MoveToHousehold({ chore, actions, onClose }: { chore: Chore; actions: Actions; onClose: () => void }) {
  const { household, chores } = useContext(HouseholdCtx);
  const [assignees, setAssignees] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!household) return null;
  const group = chore.stackId ? chores.filter((c) => !c.parentId && c.stackId === chore.stackId) : [chore];
  const steps = chores.filter((c) => c.parentId && group.some((g) => g.id === c.parentId)).length;
  async function move() {
    setBusy(true);
    const res = await actions.call("/api/household/chores/import", "POST", { choreId: chore.id, assignees });
    setBusy(false);
    if (!res || !household) return;
    const n = Number(res.moved ?? 1);
    actions.toast(`Moved ${n === 1 ? `“${chore.title}”` : `a stack of ${n} chores`} to ${household.name}. Find ${n === 1 ? "it" : "them"} in the Home tab.`, "success");
    onClose();
  }
  return (
    <div className="fade-up space-y-2 rounded-xl bg-violet-50 p-3 ring-1 ring-violet-200" onPointerDown={(e) => e.stopPropagation()}>
      <p className="text-sm font-bold text-violet-900">
        🏡 Move {group.length > 1 ? `this whole stack (${group.length} chores)` : "this chore"} to {household.name}
      </p>
      <p className="text-xs text-violet-900/70">
        Who should do it? Pick several people and it only counts as done once each of them checks it off.
        {steps > 0 && " Steps inside a chore aren't shared and will be removed."}
      </p>
      <AssigneePicker members={household.members} value={assignees} onChange={setAssignees} />
      <div className="flex gap-2">
        <button className="btn bg-violet-600 text-white hover:bg-violet-700" disabled={busy} onClick={() => void move()}>{busy ? "Moving…" : "Move"}</button>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Section({ title, hint, sort, children }: { title: string; hint?: string; sort?: { mode: "priority" | "custom"; reset: () => void }; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-orange-900/60">{title}</h2>
        <span className="flex items-baseline gap-2 text-xs text-orange-900/40">
          {hint}
          {sort?.mode === "custom" && (
            <button className="font-bold text-accent underline-offset-2 hover:underline" onClick={sort.reset}>
              Sort by priority
            </button>
          )}
        </span>
      </div>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

type RowBase = {
  actions: Actions;
  onToggle: (c: Chore) => unknown;
  onEdit: (c: Chore) => void;
  subsOf: (id: string) => Chore[];
  expanded: string | null;
  setExpanded: (id: string | null) => void;
};

type RowProps = RowBase & {
  chore: Chore;
  handle?: HandleProps;
  /** Title of the earlier stack chore that must be finished first. */
  lockedBy?: string;
  step?: number;
};

function StackCard({ unit, handle, rowProps }: { unit: Unit; handle?: HandleProps; rowProps: RowBase }) {
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const { household } = useContext(HouseholdCtx);
  const doneCount = unit.chores.filter((c) => c.done).length;
  const currentIdx = Math.max(0, unit.chores.findIndex((c) => !c.done));
  const hidden = unit.chores.length - 1;
  return (
    <div onPointerDown={handle?.onPointerDown} className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/60 p-2">
      <div className="mb-2 flex items-center gap-2 px-1">
        {handle && <DragHandle {...handle} />}
        <p className="flex-1 text-xs font-extrabold uppercase tracking-wide text-violet-900/70">📚 Stack · do in order</p>
        <span className="text-xs font-bold text-violet-900/60">{doneCount}/{unit.chores.length} done</span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="rounded-full px-2 py-0.5 text-xs font-bold text-violet-800 hover:bg-violet-100"
        >
          {open ? "Collapse ▴" : `Show all ${unit.chores.length} ▾`}
        </button>
        {household && (
          <button
            type="button"
            onClick={() => setMoving((m) => !m)}
            aria-expanded={moving}
            aria-label="Move this stack to the household"
            title="Move this stack to the household"
            className={`rounded-full px-1.5 py-0.5 text-xs transition hover:bg-violet-100 active:scale-90 ${moving ? "bg-violet-100" : ""}`}
          >
            🏡
          </button>
        )}
      </div>
      {moving && (
        <div className="mb-2">
          <MoveToHousehold chore={unit.chores[0]} actions={rowProps.actions} onClose={() => setMoving(false)} />
        </div>
      )}
      {open ? (
        <ul className="space-y-2">
          <SortableList
            items={unit.chores.map((c) => ({ ...c, key: c.id }))}
            label={(c) => c.title}
            onReorder={(ids) => rowProps.actions.call("/api/chores/reorder", "POST", { stackId: unit.stackId, ids })}
            render={(c, h) => {
              const i = unit.chores.findIndex((x) => x.id === c.id);
              const blocker = unit.chores.slice(0, i).find((x) => !x.done);
              return <ChoreRow chore={c} handle={h} lockedBy={c.done ? undefined : blocker?.title} step={i + 1} {...rowProps} />;
            }}
          />
        </ul>
      ) : (
        <div>
          <div className="relative">
            {/* the rest of the stack, tucked behind the current chore */}
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={`Show all ${unit.chores.length} chores in this stack`}
              className="absolute inset-0 z-0"
            >
              {hidden > 1 && <span aria-hidden className="absolute inset-x-6 -bottom-4 top-6 rounded-2xl bg-violet-100 shadow-sm ring-1 ring-violet-200" />}
              <span aria-hidden className="absolute inset-x-3 -bottom-2 top-3 rounded-2xl bg-white shadow ring-1 ring-violet-200" />
            </button>
            <div className="relative z-[1]">
              <ChoreRow chore={unit.chores[currentIdx]} step={currentIdx + 1} {...rowProps} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-5 block w-full text-center text-[11px] font-bold text-violet-900/60 hover:text-violet-900"
          >
            +{hidden} more in this stack · tap to expand
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Shows a chore as checked (or unchecked) the instant it's tapped, with a little celebration,
 * while the save happens in the background. A failed save falls back to the real state.
 */
function useInstantToggle(chore: Chore, toggle: (c: Chore) => unknown) {
  const [pending, setPending] = useState<boolean | null>(null);
  const [burst, setBurst] = useState(0);
  async function run() {
    if (pending !== null) return;
    const next = !chore.done;
    setPending(next);
    if (next) setBurst((b) => b + 1);
    try {
      await toggle(chore);
    } finally {
      setPending(null);
    }
  }
  return { done: pending ?? chore.done, burst: pending === true || chore.done ? burst : 0, run };
}

function ChoreRow({ chore: saved, actions, onToggle: toggleChore, onEdit, subsOf, expanded, setExpanded, handle, lockedBy, step }: RowProps) {
  const instant = useInstantToggle(saved, toggleChore);
  const chore = { ...saved, done: instant.done };
  const subs = subsOf(chore.id);
  const subsDone = subs.filter((s) => s.done).length;
  const isOpen = expanded === chore.id;
  const diff = DIFFICULTIES.find((d) => d.level === chore.difficulty);
  const onToggle = (c: Chore) => {
    if (c.id === chore.id && lockedBy) actions.toast(`Finish “${lockedBy}” first. It comes earlier in this stack.`, "error");
    else if (c.id === chore.id) void instant.run();
    else toggleChore(c);
  };
  const swipe = useSwipe({ onRight: () => onToggle(chore), onLeft: () => onEdit(chore) });

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div className="absolute inset-0 flex items-center justify-between px-5 text-sm font-extrabold text-white">
        <span className={`${swipe.dx > 0 ? "opacity-100" : "opacity-0"}`}>{chore.done ? "↩ Undo" : "✓ Done"}</span>
        <span className={`${swipe.dx < 0 ? "opacity-100" : "opacity-0"}`}>✎ Edit</span>
      </div>
      <div className={`absolute inset-0 -z-0 ${swipe.dx > 0 ? (chore.done ? "bg-orange-400" : "bg-emerald-500") : swipe.dx < 0 ? "bg-plum" : ""}`} style={{ zIndex: 0 }} />
      <div
        {...swipe.handlers}
        onPointerDown={(e) => {
          swipe.handlers.onPointerDown(e);
          handle?.onPointerDown(e);
        }}
        style={{ transform: `translateX(${swipe.dx}px)`, touchAction: "pan-y", zIndex: 1 }}
        className={`relative ${swipe.dragging ? "" : "transition-transform"} card select-none p-3 ${chore.done ? "bg-orange-50/90" : ""}`}
      >
        {instant.burst > 0 && <span key={`flash${instant.burst}`} aria-hidden className="done-flash pointer-events-none absolute inset-0 rounded-2xl" />}
        <div className="relative flex items-start gap-3">
          {handle && <DragHandle {...handle} />}
          <span className="relative mt-0.5 shrink-0">
          {instant.burst > 0 && (
            <span key={instant.burst} aria-hidden className="pointer-events-none absolute inset-0">
              <span className="check-burst absolute inset-0 rounded-full border-2 border-emerald-400" />
              <span className="coin-pop absolute left-full top-0 ml-1 whitespace-nowrap rounded-full bg-amber-100 px-1.5 text-xs font-black text-amber-700 shadow-sm">+{chore.points}</span>
            </span>
          )}
          <button
            onClick={() => onToggle(chore)}
            aria-label={lockedBy ? `“${chore.title}” is locked until “${lockedBy}” is done` : chore.done ? `Mark “${chore.title}” not done` : `Complete “${chore.title}”`}
            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-sm font-black transition ${instant.burst > 0 && chore.done ? "check-pop" : ""} ${
              lockedBy
                ? "border-orange-200 bg-orange-100 text-xs"
                : chore.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-orange-300 text-transparent hover:border-emerald-500 hover:text-emerald-500"
            }`}
          >
            {lockedBy ? "🔒" : "✓"}
          </button>
          </span>
          <button className="min-w-0 flex-1 text-left" onClick={() => setExpanded(isOpen ? null : chore.id)} aria-expanded={isOpen}>
            <p className={`font-bold leading-snug ${chore.done ? "text-orange-900/50 line-through" : lockedBy ? "text-orange-950/50" : "text-orange-950"}`}>
              {step !== undefined && <span className="mr-1.5 rounded-md bg-violet-200 px-1.5 text-xs font-black text-violet-900">{step}</span>}
              {chore.title}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              {!chore.parentId && chore.priority === 3 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-white">↑ High</span>}
              {!chore.parentId && chore.priority === 1 && <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">↓ Low</span>}
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">🪙 {chore.points}</span>
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-orange-800">{diff?.label}</span>
              {chore.recurrence === "daily" && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-800">Daily</span>}
              {chore.recurrence === "weekly" && chore.weekday !== null && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-indigo-800">Every {WEEKDAYS[chore.weekday]}</span>
              )}
              {chore.recurrence === "weekly" && !chore.parentId && (
                chore.done ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">Done this week</span>
                ) : chore.daysUntilDue === 0 ? (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-700">Due today</span>
                ) : chore.daysUntilDue !== null ? (
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-orange-800/70">Due in {chore.daysUntilDue} day{chore.daysUntilDue === 1 ? "" : "s"}</span>
                ) : null
              )}
              {lockedBy && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-orange-800/70">After “{lockedBy}”</span>}
              {subs.length > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-800">{subsDone}/{subs.length} steps</span>}
            </div>
          </button>
          <span className={`mt-1 text-orange-900/40 transition ${isOpen ? "rotate-180" : ""}`} aria-hidden>▾</span>
        </div>
        {isOpen && <ChoreDetails chore={chore} subs={subs} actions={actions} onEdit={onEdit} onToggle={onToggle} />}
      </div>
    </div>
  );
}

function SubtaskItem({ sub, actions, onToggle }: { sub: Chore; actions: Actions; onToggle: (c: Chore) => unknown }) {
  const instant = useInstantToggle(sub, onToggle);
  const s = { ...sub, done: instant.done };
  return (
    <li className="flex items-center gap-2">
      <span className="relative shrink-0">
        {instant.burst > 0 && <span key={instant.burst} aria-hidden className="check-burst pointer-events-none absolute inset-0 rounded-md border-2 border-emerald-400" />}
        <button
          onClick={() => void instant.run()}
          aria-label={s.done ? `Mark “${s.title}” not done` : `Complete “${s.title}”`}
          className={`flex h-5 w-5 items-center justify-center rounded-md border-2 text-[10px] font-black transition ${instant.burst > 0 && s.done ? "check-pop" : ""} ${s.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-orange-300 text-transparent"}`}
        >
          ✓
        </button>
      </span>
      <span className={`flex-1 text-sm transition-colors ${s.done ? "text-orange-900/50 line-through" : ""}`}>{s.title}</span>
      <span className="text-xs text-amber-700">+{s.points}</span>
      <button onClick={() => actions.call(`/api/chores/${s.id}`, "DELETE")} className="px-1 text-xs text-orange-900/40 hover:text-rose-600" aria-label={`Delete step “${s.title}”`}>✕</button>
    </li>
  );
}

function ChoreDetails({ chore, subs, actions, onEdit, onToggle }: { chore: Chore; subs: Chore[]; actions: Actions; onEdit: (c: Chore) => void; onToggle: (c: Chore) => void }) {
  const [newSub, setNewSub] = useState("");
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [loadingAi, setLoadingAi] = useState(false);
  const aiBlocked = actions.ai.state === "disabled" || actions.ai.state === "quota" || actions.ai.state === "signin";
  const { household } = useContext(HouseholdCtx);
  const [moving, setMoving] = useState(false);

  async function addSub(e: React.FormEvent) {
    e.preventDefault();
    if (!newSub.trim()) return;
    const res = await actions.call("/api/chores", "POST", { title: newSub, parentId: chore.id, difficulty: 1 });
    if (res) setNewSub("");
  }

  async function breakdown() {
    setLoadingAi(true);
    const res = await api<{ subtasks: string[] }>("/api/ai", "POST", { mode: "breakdown", text: chore.title + (chore.notes ? ` (${chore.notes})` : "") });
    setLoadingAi(false);
    if (!res.ok) {
      if (res.aiState === "disabled" || res.aiState === "quota" || res.aiState === "signin") actions.setAi({ state: res.aiState, message: res.error });
      actions.toast(res.error, "error");
      return;
    }
    setSuggestions(res.subtasks);
    setPicked(new Set(res.subtasks.map((_, i) => i)));
  }

  async function acceptSuggestions() {
    if (!suggestions) return;
    const chosen = suggestions.filter((_, i) => picked.has(i));
    if (chosen.length === 0) return setSuggestions(null);
    const res = await actions.call("/api/chores", "POST", { parentId: chore.id, subtasks: chosen });
    if (res) {
      actions.toast(`Added ${chosen.length} bite-sized steps. Each one earns 2 coins!`, "success");
      setSuggestions(null);
    }
  }

  async function remove() {
    if (!confirm(`Delete “${chore.title}”${subs.length ? " and its steps" : ""}?`)) return;
    await actions.call(`/api/chores/${chore.id}`, "DELETE");
  }

  return (
    <div className="mt-3 space-y-3 border-t border-orange-100 pt-3" onPointerDown={(e) => e.stopPropagation()}>
      {chore.notes && <p className="whitespace-pre-wrap text-sm text-orange-900/80">{chore.notes}</p>}

      {subs.length > 0 && (
        <ul className="space-y-1.5">
          {subs.map((s) => (
            <SubtaskItem key={s.id} sub={s} actions={actions} onToggle={onToggle} />
          ))}
        </ul>
      )}

      {suggestions && (
        <div className="rounded-xl bg-violet-50 p-3">
          <p className="mb-2 text-sm font-bold text-violet-900">🐱 Here&apos;s how I&apos;d tackle it, one paw at a time:</p>
          <ul className="space-y-1">
            {suggestions.map((s, i) => (
              <li key={i}>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 accent-violet-600"
                    checked={picked.has(i)}
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                  />
                  <span>{s}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button className="btn bg-violet-600 text-white hover:bg-violet-700" onClick={acceptSuggestions}>Add {picked.size} steps</button>
            <button className="btn-ghost" onClick={() => setSuggestions(null)}>Dismiss</button>
          </div>
        </div>
      )}

      <form onSubmit={addSub} className="flex gap-2">
        <input className="input py-1.5 text-sm" placeholder="Add a small step…" value={newSub} maxLength={120} onChange={(e) => setNewSub(e.target.value)} />
        <button className="btn-ghost shrink-0" disabled={!newSub.trim()}>Add</button>
      </form>

      <div className="flex flex-wrap gap-2">
        <button className="btn bg-violet-100 text-violet-900 hover:bg-violet-200" onClick={breakdown} disabled={loadingAi || aiBlocked} title={aiBlocked ? actions.ai.message : undefined}>
          {loadingAi ? "Thinking…" : aiBlocked ? "AI help unavailable" : "✨ Break it down with AI"}
        </button>
        <button className="btn-ghost" onClick={() => onEdit(chore)}>Edit</button>
        {household && (
          <button className="btn-ghost" aria-expanded={moving} onClick={() => setMoving((m) => !m)}>
            🏡 {chore.stackId ? "Move stack to household" : "Move to household"}
          </button>
        )}
        <button className="btn text-rose-600 hover:bg-rose-50" onClick={remove}>Delete</button>
      </div>
      {moving && <MoveToHousehold chore={chore} actions={actions} onClose={() => setMoving(false)} />}
    </div>
  );
}

type DraftNotice = { tone: "ai" | "fallback"; title: string; text: string };

/** Type a sentence; the server-side AI fills in a chore draft for you to review. */
function QuickAdd({ actions, onDraft }: { actions: Actions; onDraft: (draft: ChoreSuggestion, notice: DraftNotice) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const blocked = actions.ai.state === "disabled" || actions.ai.state === "quota" || actions.ai.state === "signin";

  function fallback(title: string, message: string) {
    onDraft({ title: text.trim().slice(0, 120), difficulty: 2, recurrence: "once", weekday: null }, { tone: "fallback", title, text: message });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sentence = text.trim();
    if (!sentence || busy) return;
    if (blocked) {
      fallback(blockedTitle(actions.ai.state), `${actions.ai.message ?? ""} Fill in the details below.`.trim());
      setText("");
      return;
    }
    setBusy(true);
    const res = await api<{ suggestion: ChoreSuggestion }>("/api/chores/parse", "POST", { text: sentence });
    setBusy(false);
    if (res.ok) {
      onDraft(res.suggestion, { tone: "ai", title: "Filled in from your sentence", text: "Check the details and change anything that's off, then save." });
    } else {
      const state = res.aiState;
      if (state === "disabled" || state === "quota" || state === "signin") actions.setAi({ state, message: res.error });
      fallback(blockedTitle(state), state === "error" || !state ? `${res.error}` : `${res.error} Fill in the details below.`);
    }
    setText("");
  }

  return (
    <form onSubmit={submit} className={`quick-add card flex items-center gap-2 p-2 ${busy ? "quick-add-busy" : ""}`} aria-busy={busy}>
      <span aria-hidden className="pl-1 text-lg">✨</span>
      <label className="sr-only" htmlFor="quick-add">Quick add a chore by typing a sentence</label>
      <input
        id="quick-add"
        className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm font-semibold text-orange-950 outline-none placeholder:text-orange-900/40"
        placeholder={blocked ? "Quick add: type a chore to start the form" : "Quick add: “vacuum the stairs every Tuesday, it's hard”"}
        value={text}
        maxLength={300}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn-primary shrink-0 px-3 py-1.5 text-sm transition active:scale-95" disabled={busy || !text.trim()}>
        {busy ? "Reading…" : "Fill in"}
      </button>
    </form>
  );
}

function blockedTitle(state?: string) {
  if (state === "quota") return "AI quota reached";
  if (state === "rate_limited") return "AI is busy right now";
  if (state === "unavailable") return "AI is unavailable right now";
  if (state === "signin") return "Quick add needs an account";
  if (state === "disabled") return "AI help is turned off";
  return "Couldn't fill this in";
}

function ChoreForm({ actions, all, chore, draft, notice, onDone }: { actions: Actions; all: Chore[]; chore?: Chore; draft?: ChoreSuggestion; notice?: DraftNotice; onDone: () => void }) {
  const prevInStack = chore?.stackId
    ? all.filter((c) => c.stackId === chore.stackId && (c.stackPos ?? 0) < (chore.stackPos ?? 0)).sort((a, b) => (b.stackPos ?? 0) - (a.stackPos ?? 0))[0]
    : undefined;
  const initialAfter = prevInStack?.id ?? "";
  const [priority, setPriority] = useState(chore?.priority ?? 2);
  const [after, setAfter] = useState(initialAfter);
  const afterOptions = all.filter((c) => c.id !== chore?.id && !(c.recurrence === "once" && c.done && c.stackId !== chore?.stackId));
  const inStack = Boolean(after) || Boolean(chore?.stackId);
  const [title, setTitle] = useState(chore?.title ?? draft?.title ?? "");
  const [notes, setNotes] = useState(chore?.notes ?? "");
  const [difficulty, setDifficulty] = useState(chore?.difficulty ?? draft?.difficulty ?? 2);
  const [recurrence, setRecurrence] = useState<Recurrence>(chore?.recurrence ?? draft?.recurrence ?? "once");
  const [weekday, setWeekday] = useState<number>(chore?.weekday ?? draft?.weekday ?? new Date().getDay());
  const [busy, setBusy] = useState(false);
  const isSub = Boolean(chore?.parentId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const stack = after === initialAfter ? {} : after ? { stackAfter: after } : chore?.stackId ? { leaveStack: true } : {};
    const body = { title, notes, difficulty, recurrence, ...(recurrence === "weekly" ? { weekday } : {}), ...(isSub ? {} : { priority, ...stack }) };
    const res = chore ? await actions.call(`/api/chores/${chore.id}`, "PATCH", body) : await actions.call("/api/chores", "POST", body);
    setBusy(false);
    if (res) {
      actions.toast(chore ? "Chore updated." : "Chore added. You've got this!", "success");
      onDone();
    }
  }

  return (
    <form onSubmit={submit} className="card pop-in space-y-3 p-4">
      <p className="font-extrabold">{chore ? "Edit chore" : draft ? "Review your chore" : "New chore"}</p>
      {notice && (
        <div role="status" className={`fade-up rounded-xl px-3 py-2 text-sm ${notice.tone === "ai" ? "bg-violet-50 text-violet-900" : "bg-amber-50 text-amber-900"}`}>
          <p className="font-bold">{notice.tone === "ai" ? "✨ " : notice.title === "AI quota reached" ? "😴 " : "🔒 "}{notice.title}</p>
          <p>{notice.text}</p>
        </div>
      )}
      <input className={`input ${notice?.tone === "ai" ? "draft-filled" : ""}`} placeholder="e.g. Fold the laundry pile on the couch" value={title} maxLength={120} required autoFocus onChange={(e) => setTitle(e.target.value)} />
      {!isSub && (
        <>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-orange-900/50">Difficulty</p>
            <div className="grid grid-cols-4 gap-1.5">
              {DIFFICULTIES.map((d) => (
                <button
                  type="button"
                  key={d.level}
                  onClick={() => setDifficulty(d.level)}
                  className={`rounded-xl px-2 py-1.5 text-xs font-bold ${difficulty === d.level ? "bg-accent text-white" : "bg-orange-50 text-orange-900"}`}
                >
                  {d.label}
                  <span className="block font-semibold opacity-80">🪙 {d.points}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-orange-900/50">Priority</p>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Priority">
              {[...PRIORITIES].reverse().map((p) => (
                <button
                  type="button"
                  key={p.level}
                  role="radio"
                  aria-checked={priority === p.level}
                  onClick={() => setPriority(p.level)}
                  className={`rounded-xl px-2 py-1.5 text-xs font-bold ${priority === p.level ? "bg-rose-500 text-white" : "bg-rose-50 text-rose-900"}`}
                >
                  {p.level === 3 ? "↑ " : p.level === 1 ? "↓ " : ""}{p.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-orange-900/50">Stack · do after</span>
            <select className="input py-1.5 text-sm" value={after} onChange={(e) => setAfter(e.target.value)}>
              <option value="">Not in a stack (do anytime)</option>
              {afterOptions.map((c) => (
                <option key={c.id} value={c.id}>After “{c.title}”</option>
              ))}
            </select>
            {inStack && (
              <span className="mt-1 block text-xs text-orange-900/60">
                {after && after !== initialAfter ? "Joins that chore's stack and uses its schedule." : "Stacked chores unlock one by one and share one schedule."}
              </span>
            )}
          </label>
          {!(after && after !== initialAfter) && (
          <div className="grid grid-cols-3 gap-1.5">
            {(["once", "daily", "weekly"] as const).map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setRecurrence(r)}
                className={`rounded-xl px-3 py-1.5 text-sm font-bold ${recurrence === r ? "bg-sky-500 text-white" : "bg-sky-50 text-sky-900"}`}
              >
                {r === "once" ? "One-off" : r === "daily" ? "Every day" : "Weekly"}
              </button>
            ))}
          </div>
          )}
          {recurrence === "weekly" && !(after && after !== initialAfter) && (
            <div role="radiogroup" aria-label="Day of the week">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-orange-900/50">Repeat every</p>
              <div className="grid grid-cols-7 gap-1">
                {WEEKDAYS.map((d, i) => (
                  <button
                    type="button"
                    key={d}
                    role="radio"
                    aria-checked={weekday === i}
                    aria-label={d}
                    onClick={() => setWeekday(i)}
                    className={`rounded-lg py-1.5 text-xs font-bold ${weekday === i ? "bg-indigo-500 text-white" : "bg-indigo-50 text-indigo-900"}`}
                  >
                    {d.slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      <textarea className="input min-h-16 text-sm" placeholder="Notes (optional)" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy || !title.trim()}>{busy ? "Saving…" : chore ? "Save" : "Add chore"}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function useSwipe({ onRight, onLeft }: { onRight: () => void; onLeft: () => void }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; locked: "x" | "y" | null } | null>(null);
  const swipedAt = useRef(0);
  const THRESHOLD = 90;

  return {
    dx,
    dragging,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: null };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        if (reorderActive) {
          start.current = null;
          setDragging(false);
          setDx(0);
          return;
        }
        const mx = e.clientX - s.x;
        const my = e.clientY - s.y;
        if (!s.locked) {
          if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
            s.locked = "x";
            setDragging(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } else if (Math.abs(my) > 10) s.locked = "y";
        }
        if (s.locked === "x") setDx(Math.max(-140, Math.min(140, mx)));
      },
      onPointerUp: () => {
        const s = start.current;
        start.current = null;
        if (s?.locked === "x") {
          swipedAt.current = Date.now();
          if (dx > THRESHOLD) onRight();
          else if (dx < -THRESHOLD) onLeft();
        }
        setDragging(false);
        setDx(0);
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (Date.now() - swipedAt.current < 300) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      onPointerCancel: () => {
        start.current = null;
        setDragging(false);
        setDx(0);
      },
    },
  };
}

type HandleProps = {
  label: string;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
};

function DragHandle({ label, dragging, ...h }: HandleProps) {
  return (
    <button
      type="button"
      {...h}
      onPointerDown={(e) => {
        e.stopPropagation();
        h.onPointerDown(e);
      }}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Reorder ${label}. Long-press and drag, or use arrow keys.`}
      title="Long-press and drag to reorder"
      style={{ touchAction: "none" }}
      className={`-ml-1 mt-0.5 flex h-7 w-5 shrink-0 select-none items-center justify-center rounded-md text-base leading-none text-orange-900/35 hover:bg-orange-100 hover:text-orange-900/70 ${
        dragging ? "cursor-grabbing bg-orange-100" : "cursor-grab"
      }`}
    >
      ⠿
    </button>
  );
}

/** Pointer-event drag-and-drop list (mouse, touch and pen) with arrow-key fallback. */
/** Where an element sits on screen, ignoring any slide or drag offset applied to it. */
function naturalTop(el: HTMLElement) {
  const t = getComputedStyle(el).transform;
  return el.getBoundingClientRect().top - (t && t !== "none" ? new DOMMatrix(t).m42 : 0);
}

function SortableList<T extends { key: string }>({
  items,
  label,
  render,
  onReorder,
}: {
  items: T[];
  label: (item: T) => string;
  render: (item: T, handle: HandleProps) => React.ReactNode;
  onReorder: (keys: string[]) => Promise<unknown> | void;
}) {
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [els] = useState(() => new Map<string, HTMLLIElement>());
  const byKey = new Map(items.map((i) => [i.key, i]));
  const keys = order ? [...order.filter((k) => byKey.has(k)), ...items.map((i) => i.key).filter((k) => !order.includes(k))] : items.map((i) => i.key);

  async function commit(next: string[]) {
    const before = items.map((i) => i.key).join();
    if (next.join() === before) return setOrder(null);
    setOrder(next);
    await onReorder(next);
    setOrder(null);
  }

  function moveTo(key: string, index: number, base: string[]) {
    const next = base.filter((k) => k !== key);
    next.splice(Math.max(0, Math.min(next.length, index)), 0, key);
    return next;
  }

  const [drag] = useState(() => ({ keys: null as string[] | null, cancelPress: null as (() => void) | null, grabY: 0, lastY: 0, startTop: 0 }));
  const layoutRef = useRef({ order: "", tops: new Map<string, number>() });

  /** Pins the lifted chore under the finger, wherever its slot in the list currently is. */
  function follow(key: string) {
    const el = els.get(key);
    if (!el) return;
    el.style.transform = `translateY(${drag.startTop + drag.lastY - drag.grabY - naturalTop(el)}px)`;
  }

  // Slide chores to their new places whenever the order changes.
  useLayoutEffect(() => {
    const layout = layoutRef.current;
    const order = keys.join();
    const changed = order !== layout.order;
    layout.order = order;
    for (const k of keys) {
      const el = els.get(k);
      if (!el) continue;
      const prev = layout.tops.get(k);
      layout.tops.set(k, el.offsetTop);
      if (k === dragKey) follow(k);
      else if (changed && prev !== undefined && prev !== el.offsetTop) {
        el.animate([{ transform: `translateY(${prev - el.offsetTop}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    }
  });

  useEffect(() => {
    if (!dragKey) return;
    const move = (e: PointerEvent) => {
      const current = drag.keys;
      if (!current) return;
      e.preventDefault();
      const scroller = els.get(dragKey)?.closest("[data-scroll-list]");
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (e.clientY < r.top + 40) scroller.scrollBy(0, -8);
        else if (e.clientY > r.bottom - 40) scroller.scrollBy(0, 8);
      }
      drag.lastY = e.clientY;
      follow(dragKey);
      // Compare against where neighbours are settling, not where their slide animation has them right now.
      const slot = (k: string) => {
        const el = els.get(k);
        return el ? { top: naturalTop(el), height: el.offsetHeight } : null;
      };
      const target = current.findIndex((k) => {
        const r = slot(k);
        return k !== dragKey && r && e.clientY >= r.top && e.clientY <= r.top + r.height;
      });
      if (target < 0) return;
      const r = slot(current[target])!;
      const from = current.indexOf(dragKey);
      // Only swap once the pointer passes the middle of the neighbour, to avoid jitter.
      if ((target > from && e.clientY < r.top + r.height / 2) || (target < from && e.clientY > r.top + r.height / 2)) return;
      drag.keys = moveTo(dragKey, target, current);
      setOrder(drag.keys);
    };
    // Keep the page from scrolling under a finger that is dragging a chore.
    const noScroll = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    const up = () => {
      const next = drag.keys;
      drag.keys = null;
      reorderActive = false;
      // Settle the lifted chore into its slot.
      const el = els.get(dragKey);
      if (el) {
        const offset = el.style.transform;
        el.style.transform = "";
        if (offset) el.animate([{ transform: offset }, { transform: "none" }], { duration: 180, easing: "ease-out" });
      }
      setDragKey(null);
      // The release shouldn't also tick or open the chore it lands on.
      const swallow = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 100);
      if (next) void commit(next);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("touchmove", noScroll, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("touchmove", noScroll);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  });

  const handleFor = (key: string): HandleProps => ({
    label: label(byKey.get(key)!),
    dragging: dragKey === key,
    // A long press picks the chore up; moving or lifting the finger first leaves it for swipes, taps and scrolling.
    onPointerDown: (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (claimedPresses.has(e.nativeEvent)) return;
      claimedPresses.add(e.nativeEvent);
      drag.cancelPress?.();
      const { pointerId, clientX: x0, clientY: y0 } = e;
      const pending = keys;
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cancel();
      };
      const onEnd = (ev: PointerEvent) => { if (ev.pointerId === pointerId) cancel(); };
      const timer = setTimeout(() => {
        cancel();
        reorderActive = true;
        const el = els.get(key);
        drag.grabY = drag.lastY = y0;
        drag.startTop = el ? naturalTop(el) : 0;
        drag.keys = pending;
        setOrder(pending);
        setDragKey(key);
        navigator.vibrate?.(20);
      }, LONG_PRESS_MS);
      function cancel() {
        clearTimeout(timer);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
        if (drag.cancelPress === cancel) drag.cancelPress = null;
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
      drag.cancelPress = cancel;
    },
    onKeyDown: (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      e.stopPropagation();
      const i = keys.indexOf(key);
      void commit(moveTo(key, i + (e.key === "ArrowUp" ? -1 : 1), keys));
    },
  });

  return (
    <>
      {keys.map((k) => (
        <li
          key={k}
          ref={(el) => {
            if (el) els.set(k, el);
            else els.delete(k);
          }}
          onContextMenu={(e) => { if (dragKey || drag.cancelPress) e.preventDefault(); }}
          style={{ WebkitTouchCallout: "none" }}
          className={`rounded-2xl transition-[scale,box-shadow] duration-150 ease-out ${dragKey === k ? "relative z-10 scale-[1.04] shadow-2xl ring-2 ring-accent/40" : ""}`}
        >
          {render(byKey.get(k)!, handleFor(k))}
        </li>
      ))}
    </>
  );
}
