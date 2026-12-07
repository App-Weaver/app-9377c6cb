"use client";

import { useRef, useState } from "react";
import { DIFFICULTIES, WEEKDAYS, type AppState, type Chore, type Recurrence } from "@/lib/game";
import { api } from "./api";
import type { Actions } from "./PurrApp";

type Props = { state: AppState; actions: Actions };

export default function ChoreList({ state, actions }: Props) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Chore | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const top = state.chores.filter((c) => !c.parentId);
  const subsOf = (id: string) => state.chores.filter((c) => c.parentId === id);
  const daily = top.filter((c) => c.recurrence === "daily");
  const once = top.filter((c) => c.recurrence === "once" && !c.done);
  const doneOnce = top.filter((c) => c.recurrence === "once" && c.done);
  const dailyDone = daily.filter((c) => c.done).length;
  const weekly = top
    .filter((c) => c.recurrence === "weekly")
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.daysUntilDue ?? 7) - (b.daysUntilDue ?? 7));
  const weeklyDueToday = weekly.filter((c) => c.daysUntilDue === 0 && !c.done).length;

  async function toggle(chore: Chore) {
    if (chore.done) {
      const res = await actions.call(`/api/chores/${chore.id}/complete`, "DELETE");
      if (res) actions.toast(`Unchecked “${chore.title}”. Coins returned.`);
      return;
    }
    const res = await actions.call(`/api/chores/${chore.id}/complete`, "POST");
    if (res) {
      const earned = Number(res.earned ?? 0);
      if (earned > 0) {
        actions.toast(`+${earned} coins! ${state.profile.catName} is proud of you.`, "success");
        actions.catEvent({ type: "celebrate" });
      }
    }
  }

  const rowProps = {
    actions,
    onToggle: toggle,
    onEdit: setEditing,
    subsOf,
    expanded,
    setExpanded,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-3 p-4 pb-2">
        <div className="card flex items-center gap-3 p-3">
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-orange-900/50">Today</p>
            <p className="font-extrabold text-orange-950">
              {state.profile.completedToday} chore{state.profile.completedToday === 1 ? "" : "s"} done · {dailyDone}/{daily.length} dailies
              {weeklyDueToday > 0 && ` · ${weeklyDueToday} weekly due`}
            </p>
          </div>
          <button className="btn-primary" onClick={() => { setAdding((a) => !a); setEditing(null); }}>
            {adding ? "Close" : "+ Add chore"}
          </button>
        </div>
        {adding && <ChoreForm actions={actions} onDone={() => setAdding(false)} />}
        {editing && <ChoreForm actions={actions} chore={editing} onDone={() => setEditing(null)} />}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6">
        {top.length === 0 && !adding && (
          <div className="card p-6 text-center">
            <p className="text-4xl">🧺</p>
            <p className="mt-2 font-extrabold">No chores yet</p>
            <p className="text-sm text-orange-900/70">Add one small thing — even “put away 5 items” counts. Your cat gets coins for food either way.</p>
            <button className="btn-primary mt-4" onClick={() => setAdding(true)}>Add your first chore</button>
          </div>
        )}
        {daily.length > 0 && (
          <Section title="Daily routine" hint="Resets every midnight">
            {daily.map((c) => <ChoreRow key={c.id} chore={c} {...rowProps} />)}
          </Section>
        )}
        {weekly.length > 0 && (
          <Section title="Weekly" hint="Resets on its day each week">
            {weekly.map((c) => <ChoreRow key={c.id} chore={c} {...rowProps} />)}
          </Section>
        )}
        {once.length > 0 && (
          <Section title="One-off chores">
            {once.map((c) => <ChoreRow key={c.id} chore={c} {...rowProps} />)}
          </Section>
        )}
        {doneOnce.length > 0 && (
          <Section title="Completed">
            {doneOnce.map((c) => <ChoreRow key={c.id} chore={c} {...rowProps} />)}
          </Section>
        )}
        {top.length > 0 && (
          <p className="text-center text-xs text-orange-900/50">Tip: swipe a chore right to complete it, or left to edit.</p>
        )}
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-orange-900/60">{title}</h2>
        {hint && <span className="text-xs text-orange-900/40">{hint}</span>}
      </div>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

type RowProps = {
  chore: Chore;
  actions: Actions;
  onToggle: (c: Chore) => void;
  onEdit: (c: Chore) => void;
  subsOf: (id: string) => Chore[];
  expanded: string | null;
  setExpanded: (id: string | null) => void;
};

function ChoreRow({ chore, actions, onToggle, onEdit, subsOf, expanded, setExpanded }: RowProps) {
  const subs = subsOf(chore.id);
  const subsDone = subs.filter((s) => s.done).length;
  const isOpen = expanded === chore.id;
  const diff = DIFFICULTIES.find((d) => d.level === chore.difficulty);
  const swipe = useSwipe({ onRight: () => onToggle(chore), onLeft: () => onEdit(chore) });

  return (
    <li className="relative overflow-hidden rounded-2xl">
      <div className="absolute inset-0 flex items-center justify-between px-5 text-sm font-extrabold text-white">
        <span className={`${swipe.dx > 0 ? "opacity-100" : "opacity-0"}`}>{chore.done ? "↩ Undo" : "✓ Done"}</span>
        <span className={`${swipe.dx < 0 ? "opacity-100" : "opacity-0"}`}>✎ Edit</span>
      </div>
      <div className={`absolute inset-0 -z-0 ${swipe.dx > 0 ? (chore.done ? "bg-orange-400" : "bg-emerald-500") : swipe.dx < 0 ? "bg-plum" : ""}`} style={{ zIndex: 0 }} />
      <div
        {...swipe.handlers}
        style={{ transform: `translateX(${swipe.dx}px)`, touchAction: "pan-y", zIndex: 1 }}
        className={`relative ${swipe.dragging ? "" : "transition-transform"} card select-none p-3 ${chore.done ? "bg-orange-50/90" : ""}`}
      >
        <div className="flex items-start gap-3">
          <button
            onClick={() => onToggle(chore)}
            aria-label={chore.done ? `Mark “${chore.title}” not done` : `Complete “${chore.title}”`}
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-black transition ${
              chore.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-orange-300 text-transparent hover:border-emerald-500 hover:text-emerald-500"
            }`}
          >
            ✓
          </button>
          <button className="min-w-0 flex-1 text-left" onClick={() => setExpanded(isOpen ? null : chore.id)} aria-expanded={isOpen}>
            <p className={`font-bold leading-snug ${chore.done ? "text-orange-900/50 line-through" : "text-orange-950"}`}>{chore.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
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
              {subs.length > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-800">{subsDone}/{subs.length} steps</span>}
            </div>
          </button>
          <span className={`mt-1 text-orange-900/40 transition ${isOpen ? "rotate-180" : ""}`} aria-hidden>▾</span>
        </div>
        {isOpen && <ChoreDetails chore={chore} subs={subs} actions={actions} onEdit={onEdit} onToggle={onToggle} />}
      </div>
    </li>
  );
}

function ChoreDetails({ chore, subs, actions, onEdit, onToggle }: { chore: Chore; subs: Chore[]; actions: Actions; onEdit: (c: Chore) => void; onToggle: (c: Chore) => void }) {
  const [newSub, setNewSub] = useState("");
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [loadingAi, setLoadingAi] = useState(false);
  const aiBlocked = actions.ai.state === "disabled" || actions.ai.state === "quota" || actions.ai.state === "signin";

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
            <li key={s.id} className="flex items-center gap-2">
              <button
                onClick={() => onToggle(s)}
                aria-label={s.done ? `Mark “${s.title}” not done` : `Complete “${s.title}”`}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[10px] font-black ${s.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-orange-300 text-transparent"}`}
              >
                ✓
              </button>
              <span className={`flex-1 text-sm ${s.done ? "text-orange-900/50 line-through" : ""}`}>{s.title}</span>
              <span className="text-xs text-amber-700">+{s.points}</span>
              <button onClick={() => actions.call(`/api/chores/${s.id}`, "DELETE")} className="px-1 text-xs text-orange-900/40 hover:text-rose-600" aria-label={`Delete step “${s.title}”`}>✕</button>
            </li>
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
        <button className="btn text-rose-600 hover:bg-rose-50" onClick={remove}>Delete</button>
      </div>
    </div>
  );
}

function ChoreForm({ actions, chore, onDone }: { actions: Actions; chore?: Chore; onDone: () => void }) {
  const [title, setTitle] = useState(chore?.title ?? "");
  const [notes, setNotes] = useState(chore?.notes ?? "");
  const [difficulty, setDifficulty] = useState(chore?.difficulty ?? 2);
  const [recurrence, setRecurrence] = useState<Recurrence>(chore?.recurrence ?? "once");
  const [weekday, setWeekday] = useState<number>(chore?.weekday ?? new Date().getDay());
  const [busy, setBusy] = useState(false);
  const isSub = Boolean(chore?.parentId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { title, notes, difficulty, recurrence, ...(recurrence === "weekly" ? { weekday } : {}) };
    const res = chore ? await actions.call(`/api/chores/${chore.id}`, "PATCH", body) : await actions.call("/api/chores", "POST", body);
    setBusy(false);
    if (res) {
      actions.toast(chore ? "Chore updated." : "Chore added. You've got this!", "success");
      onDone();
    }
  }

  return (
    <form onSubmit={submit} className="card pop-in space-y-3 p-4">
      <p className="font-extrabold">{chore ? "Edit chore" : "New chore"}</p>
      <input className="input" placeholder="e.g. Fold the laundry pile on the couch" value={title} maxLength={120} required autoFocus onChange={(e) => setTitle(e.target.value)} />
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
          {recurrence === "weekly" && (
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
