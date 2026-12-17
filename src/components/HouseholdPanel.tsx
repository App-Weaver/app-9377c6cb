"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DIFFICULTIES, HOUSEHOLD_ALL_DONE_BONUS, PLAYDATE_HAPPINESS, WEEKDAYS, type Household, type HouseholdChore, type HouseholdEvent, type Recurrence } from "@/lib/game";
import { api } from "./api";
import AssigneePicker from "./AssigneePicker";
import CatSprite from "./CatSprite";
import type { Actions } from "./PurrApp";

export default function HouseholdPanel({ actions, guest, onPlaydate }: { actions: Actions; guest: boolean; onPlaydate: () => void }) {
  const [household, setHousehold] = useState<Household | null>(null);
  const [loaded, setLoaded] = useState(guest);

  useEffect(() => {
    if (guest) return;
    let live = true;
    const load = () =>
      api<{ household: Household | null }>("/api/household", "GET").then((res) => {
        if (!live) return;
        if (res.ok) setHousehold(res.household);
        setLoaded(true);
      });
    void load();
    // Pick up housemates' completions while the tab is open.
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [guest]);

  async function run(path: string, method: string, body?: unknown, opts?: { coins?: number }) {
    const res = await actions.call(path, method, body, opts);
    if (res && "household" in res) setHousehold((res.household as Household | null) ?? null);
    return res;
  }

  if (guest) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="card fade-up p-5 text-center">
          <p className="text-4xl" aria-hidden>🏡</p>
          <h2 className="mt-2 text-lg font-extrabold">Share a household</h2>
          <p className="mt-1 text-sm text-orange-900/70">
            Invite family or roommates, split chores, see who did what and let your cats play together. Households need an account so everyone can sync.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/auth/sign-up" className="btn bg-accent px-4 py-2 text-white">Create a free account</Link>
            <Link href="/auth/sign-in" className="btn bg-orange-50 px-4 py-2 text-orange-900 ring-1 ring-orange-200">Sign in</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!loaded) return <div className="m-4 card h-64 animate-pulse bg-orange-50/60" aria-label="Loading household" />;

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      {household ? <HouseholdView h={household} run={run} actions={actions} onPlaydate={onPlaydate} /> : <Setup run={run} />}
    </div>
  );
}

type Run = (path: string, method: string, body?: unknown, opts?: { coins?: number }) => Promise<Record<string, unknown> | null>;

function Setup({ run }: { run: Run }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (body: Record<string, unknown>) => {
    setBusy(true);
    await run("/api/household", "POST", { ...body, displayName });
    setBusy(false);
  };
  return (
    <>
      <div className="card fade-up p-4">
        <h2 className="text-lg font-extrabold">🏡 Shared household</h2>
        <p className="mt-1 text-sm text-orange-900/70">
          Everyone keeps their own cat and coins. Share chores or assign them to one or more people, see who did what, and when every household chore is done, each person who helped gets +{HOUSEHOLD_ALL_DONE_BONUS} coins.
        </p>
        <label className="mt-3 block text-xs font-bold text-orange-900/70">
          Your name in the household
          <input className="input mt-1" value={displayName} maxLength={24} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Sam" />
        </label>
      </div>
      <form
        className="card fade-up p-4"
        style={{ animationDelay: "60ms" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void go({ action: "create", name });
        }}
      >
        <p className="font-extrabold">Start a new household</p>
        <div className="mt-2 flex gap-2">
          <input className="input flex-1" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. The Maple St crew" aria-label="Household name" />
          <button className="btn bg-plum px-4 text-white" disabled={busy || !name.trim()}>Create</button>
        </div>
      </form>
      <form
        className="card fade-up p-4"
        style={{ animationDelay: "120ms" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) void go({ action: "join", code });
        }}
      >
        <p className="font-extrabold">Join with an invite code</p>
        <div className="mt-2 flex gap-2">
          <input className="input flex-1 font-mono uppercase tracking-widest" value={code} maxLength={16} onChange={(e) => setCode(e.target.value)} placeholder="ABCD2345" aria-label="Invite code" />
          <button className="btn bg-accent px-4 text-white" disabled={busy || !code.trim()}>Join</button>
        </div>
      </form>
    </>
  );
}

function HouseholdView({ h, run, actions, onPlaydate }: { h: Household; run: Run; actions: Actions; onPlaydate: () => void }) {
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const nameOf = (id: string | null) => h.members.find((m) => m.userId === id)?.name ?? "Someone";
  const done = h.chores.filter((c) => c.done).length;
  const allDone = h.chores.length > 0 && done === h.chores.length;

  async function playdate(friendId: string) {
    const res = await run("/api/household/playdate", "POST", { friendId });
    if (!res) return;
    const friend = res.friendCat as { name: string; coat: string; accessory: string; owner: string };
    onPlaydate();
    actions.catEvent({ type: "playdate", friend });
    actions.toast(res.rewarded ? `${friend.name} came over to play! Both cats got +${PLAYDATE_HAPPINESS} happiness.` : `${friend.name} came over to play again!`, "success");
  }

  return (
    <>
      <div className="card fade-up p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold">🏡 {h.name}</h2>
            <p className="text-xs text-orange-900/60">{h.members.length} member{h.members.length === 1 ? "" : "s"}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(h.inviteCode).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="rounded-xl bg-violet-50 px-3 py-1.5 text-right ring-1 ring-violet-200 transition hover:bg-violet-100 active:scale-95"
            title="Copy invite code"
          >
            <span className="block text-[10px] font-bold uppercase text-violet-900/60">{copied ? "Copied!" : "Invite code"}</span>
            <span className="font-mono text-sm font-black tracking-widest text-violet-900">{h.inviteCode}</span>
          </button>
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {h.members.map((m, i) => {
            const played = h.playedToday.includes(m.userId);
            return (
              <li key={m.userId} className="fade-up flex flex-col items-center rounded-2xl bg-orange-50/70 p-2 text-center ring-1 ring-orange-100" style={{ animationDelay: `${i * 50}ms` }}>
                <CatSprite coat={m.cat.coat} accessory={m.cat.accessory} pose="sit" mood={m.cat.mood} size={64} />
                <p className="text-sm font-extrabold leading-tight">{m.cat.name}</p>
                <p className="text-[11px] text-orange-900/60">{m.isMe ? "Your cat" : `${m.name}'s cat`} · {m.choresToday} today</p>
                {!m.isMe && (
                  <button onClick={() => void playdate(m.userId)} className="btn mt-1 bg-plum px-2.5 py-1 text-xs text-white">
                    {played ? "Play again" : "🧶 Playdate"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {h.members.length === 1 && <p className="mt-2 text-xs text-orange-900/60">Share the invite code so housemates can join from their own Household tab.</p>}
      </div>

      <div className="card fade-up p-4" style={{ animationDelay: "60ms" }}>
        <div className="flex items-center justify-between">
          <p className="font-extrabold">Household chores</p>
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold transition-colors ${allDone ? "bg-emerald-100 text-emerald-800" : "bg-orange-50 text-orange-900/70"}`}>
            {done}/{h.chores.length} done
          </span>
        </div>
        {h.chores.length > 0 && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100" aria-hidden>
            <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(done / h.chores.length) * 100}%` }} />
          </div>
        )}
        <p className="mt-2 text-xs text-orange-900/60">
          {h.bonusToday
            ? `🎉 Everything was done today! Everyone who helped got +${HOUSEHOLD_ALL_DONE_BONUS} coins.`
            : `Finish every chore for today and each person who did one gets +${HOUSEHOLD_ALL_DONE_BONUS} coins.`}
        </p>
        <ul className="mt-3 space-y-2">
          {stackUnits(h.chores).map((u) =>
            u.length === 1 && !u[0].stackId ? (
              <ChoreRow key={u[0].id} c={u[0]} h={h} nameOf={nameOf} run={run} actions={actions} />
            ) : (
              <li key={u[0].id} className="fade-up rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/60 p-2">
                <p className="mb-2 flex items-center justify-between px-1 text-xs font-extrabold uppercase tracking-wide text-violet-900/70">
                  <span>📚 Stack · do in order</span>
                  <span className="font-bold normal-case tracking-normal text-violet-900/60">{u.filter((c) => c.done).length}/{u.length} done</span>
                </p>
                <ul className="space-y-2">
                  {u.map((c, i) => <ChoreRow key={c.id} c={c} h={h} nameOf={nameOf} run={run} actions={actions} step={i + 1} />)}
                </ul>
              </li>
            ),
          )}
        </ul>
        <AddChore members={h.members} run={run} />
      </div>

      <div className="card fade-up p-4" style={{ animationDelay: "120ms" }}>
        <p className="font-extrabold">Activity</p>
        {h.feed.length === 0 ? (
          <p className="mt-1 text-sm text-orange-900/60">Nothing yet. Completed chores show up here.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {h.feed.map((e) => <FeedItem key={e.id} e={e} />)}
          </ul>
        )}
      </div>

      <div className="text-center">
        {confirmLeave ? (
          <span className="inline-flex items-center gap-2 text-sm">
            Leave {h.name}?
            <button className="btn bg-rose-500 px-3 py-1 text-white" onClick={() => void run("/api/household", "POST", { action: "leave" })}>Leave</button>
            <button className="btn bg-orange-50 px-3 py-1" onClick={() => setConfirmLeave(false)}>Cancel</button>
          </span>
        ) : (
          <button className="text-xs font-bold text-orange-900/50 hover:text-rose-600" onClick={() => setConfirmLeave(true)}>Leave household</button>
        )}
      </div>
    </>
  );
}

/** Groups chores that share a stack (they arrive in stack order) so they show together. */
function stackUnits(chores: HouseholdChore[]) {
  const units: HouseholdChore[][] = [];
  for (const c of chores) {
    const last = units[units.length - 1];
    if (c.stackId && last?.[0].stackId === c.stackId) last.push(c);
    else units.push([c]);
  }
  return units;
}

function ChoreRow({ c, h, nameOf, run, actions, step }: { c: HouseholdChore; h: Household; nameOf: (id: string | null) => string; run: Run; actions: Actions; step?: number }) {
  const me = h.me;
  const [pending, setPending] = useState<boolean | null>(null);
  const [burst, setBurst] = useState(0);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>(c.assignees);
  const assigned = c.assignees.length > 0;
  const mineDone = assigned ? c.doneUsers.includes(me) : c.done;
  const checked = pending ?? mineDone;
  // Optimistically finished when I'm the last assignee left (or it's shared and I just did it).
  const done = c.done || (pending === true && (!assigned || c.assignees.every((a) => a === me || c.doneUsers.includes(a))));
  const canToggle = assigned
    ? c.assignees.includes(me) && (mineDone || !c.lockedBy)
    : c.done ? c.doneBy === me : !c.lockedBy;
  const blockedTitle = canToggle
    ? undefined
    : c.lockedBy && !checked ? `Finish “${c.lockedBy}” first`
    : assigned && !c.assignees.includes(me) ? `Assigned to ${c.assignees.map(nameOf).join(", ")}`
    : `Done by ${nameOf(c.doneBy)}`;
  async function toggle() {
    const next = !checked;
    setPending(next);
    if (next) setBurst((b) => b + 1);
    const res = await run(`/api/household/chores/${c.id}/complete`, next ? "POST" : "DELETE", undefined, { coins: next ? c.points : -c.points });
    setPending(null);
    if (!res || !next) return;
    actions.catEvent({ type: "celebrate" });
    const waiting = Number(res.waitingOn ?? 0);
    actions.toast(
      res.allDoneBonus ? `+${res.earned} coins, and +${HOUSEHOLD_ALL_DONE_BONUS} household bonus! Everything's done 🎉`
      : waiting > 0 ? `+${res.earned} coins! Waiting on ${waiting} more ${waiting === 1 ? "person" : "people"} to finish it.`
      : `+${res.earned} coins!`,
      "success",
    );
  }
  async function saveAssignees() {
    const res = await run(`/api/household/chores/${c.id}`, "PATCH", { assignees: picked });
    if (res) setEditing(false);
  }
  const label = (id: string) => (id === me ? "You" : nameOf(id));
  return (
    <li className={`fade-up rounded-xl px-2 py-2 ring-1 transition-colors ${done ? "bg-emerald-50/60 ring-emerald-100" : "bg-white ring-orange-100"} ${c.lockedBy && !done ? "opacity-70" : ""}`}>
      <div className="flex items-center gap-3">
        <button
          onClick={() => void toggle()}
          disabled={!canToggle || pending !== null}
          aria-pressed={checked}
          aria-label={checked ? `Mark “${c.title}” not done` : `Complete “${c.title}”`}
          title={blockedTitle}
          className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 disabled:cursor-not-allowed ${checked ? "border-emerald-500 bg-emerald-500 text-white" : done ? "border-emerald-300 bg-emerald-100 text-emerald-600" : "border-orange-300 bg-white hover:border-emerald-400"} ${!canToggle && !checked && !done ? "opacity-40" : ""}`}
        >
          {(checked || done) && <span key={burst} className="check-pop text-sm font-black">✓</span>}
          {checked && burst > 0 && <span key={`b${burst}`} className="check-burst pointer-events-none absolute inset-0 rounded-full ring-2 ring-emerald-400" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-bold ${done ? "text-orange-900/50 line-through" : ""}`}>
            {step !== undefined && <span className="mr-1 text-violet-700/70">{step}.</span>}
            {c.title}
          </p>
          <p className="flex flex-wrap items-center gap-1 text-[11px] text-orange-900/60">
            {assigned ? (
              c.assignees.map((a) => {
                const did = c.doneUsers.includes(a) || (a === me && pending === true);
                return (
                  <span key={a} className={`rounded-full px-1.5 transition-colors duration-300 ${did ? "bg-emerald-100 text-emerald-800" : "bg-violet-100 text-violet-800"}`}>
                    {did && <span key={`${a}${burst}`} aria-hidden className="check-pop mr-0.5 inline-block">✓</span>}
                    {label(a)}
                    <span className="sr-only">{did ? " (done)" : " (not yet)"}</span>
                  </span>
                );
              })
            ) : (
              <span className="rounded-full bg-sky-100 px-1.5 text-sky-800">Shared</span>
            )}
            {c.assignees.length > 1 && <span>{c.doneUsers.length}/{c.assignees.length} done</span>}
            {c.recurrence === "daily" && <span>Daily</span>}
            {c.recurrence === "weekly" && c.weekday !== null && <span>Every {WEEKDAYS[c.weekday]}</span>}
            <span>🪙 {c.points}</span>
            {done && c.doneBy && <span>· done by {c.doneBy === me ? "you" : nameOf(c.doneBy)}</span>}
            {c.lockedBy && !done && <span>· after “{c.lockedBy}”</span>}
          </p>
        </div>
        <button
          onClick={() => { setPicked(c.assignees); setEditing((e) => !e); }}
          aria-expanded={editing}
          className={`rounded-lg px-1.5 py-0.5 text-sm transition hover:bg-violet-50 active:scale-90 ${editing ? "bg-violet-100" : "text-orange-900/40"}`}
          aria-label={`Change who does “${c.title}”`}
          title="Change who does this"
        >
          👥
        </button>
        {c.createdBy === me && !done && (
          <button onClick={() => void run(`/api/household/chores/${c.id}`, "DELETE")} className="rounded-lg px-1.5 text-orange-900/30 transition hover:bg-rose-50 hover:text-rose-500" aria-label={`Delete “${c.title}”`}>✕</button>
        )}
      </div>
      {editing && (
        <div className="fade-up mt-2 space-y-2 border-t border-orange-100 pt-2">
          <AssigneePicker members={h.members} value={picked} onChange={setPicked} />
          <div className="flex gap-2">
            <button className="btn bg-plum px-3 py-1 text-xs text-white" onClick={() => void saveAssignees()}>Save</button>
            <button className="btn bg-orange-50 px-3 py-1 text-xs" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddChore({ members, run }: { members: Household["members"]; run: Run }) {
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState(2);
  const [recurrence, setRecurrence] = useState<Recurrence>("daily");
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [assignees, setAssignees] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-3 space-y-2 border-t border-orange-100 pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        setBusy(true);
        const res = await run("/api/household/chores", "POST", { title, difficulty, recurrence, weekday, assignees });
        setBusy(false);
        if (res) setTitle("");
      }}
    >
      <div className="flex gap-2">
        <input className="input flex-1" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Add a household chore…" aria-label="Household chore title" />
        <button className="btn bg-accent px-4 text-white" disabled={busy || !title.trim()}>Add</button>
      </div>
      <AssigneePicker members={members} value={assignees} onChange={setAssignees} />
      <div className="flex flex-wrap gap-2 text-xs">
        <select className="input w-auto py-1 text-xs" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} aria-label="Difficulty">
          {DIFFICULTIES.map((d) => <option key={d.level} value={d.level}>{d.label} · {d.points} coins</option>)}
        </select>
        <select className="input w-auto py-1 text-xs" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)} aria-label="Repeat">
          <option value="once">One-time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </select>
        {recurrence === "weekly" && (
          <select className="input w-auto py-1 text-xs" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} aria-label="Day of the week">
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        )}
      </div>
    </form>
  );
}

function FeedItem({ e }: { e: HouseholdEvent }) {
  const when = new Date(e.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const text =
    e.kind === "complete" ? <>completed <b>{e.detail}</b></>
    : e.kind === "bonus" ? <>got the all-done bonus</>
    : e.kind === "playdate" ? <>brought their cat over to play with <b>{e.detail.split("|").slice(1).join("|")}</b></>
    : e.kind === "join" ? <>joined the household</>
    : e.kind === "leave" ? <>left the household</>
    : <>created the household</>;
  const icon = { complete: "✅", bonus: "🎉", playdate: "🧶", join: "👋", leave: "🚪", create: "🏡" }[e.kind];
  return (
    <li className="fade-up flex items-start gap-2 text-sm">
      <span aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1"><b>{e.name}</b> {text}{e.coins > 0 && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800">+{e.coins}</span>}</span>
      <time className="shrink-0 text-[11px] text-orange-900/50" dateTime={e.at}>{when}</time>
    </li>
  );
}
