"use client";

import { useEffect, useMemo, useState } from "react";
import { ACHIEVEMENTS, WEEKDAYS, type AppState, type HistoryData, type WeeklyRecap } from "@/lib/game";
import { api } from "./api";
import RewardPreview from "./RewardPreview";
import type { Actions } from "./PurrApp";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const shortDate = (s: string) => parse(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function ProgressPanel({ state, actions, guest }: { state: AppState; actions: Actions; guest: boolean }) {
  const [history, setHistory] = useState<HistoryData | null>(null);
  const completedCount = state.stats.totalChores;

  // Reload history whenever the number of completed chores changes.
  useEffect(() => {
    let live = true;
    void api<{ history: HistoryData }>("/api/history", "GET").then((res) => {
      if (live && res.ok) setHistory(res.history);
    });
    return () => {
      live = false;
    };
  }, [completedCount]);

  return (
    <div className="@container min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      <RecapCard catName={state.profile.catName} actions={actions} guest={guest} />
      <Achievements state={state} />
      {history ? <Calendar history={history} /> : <div className="card h-64 animate-pulse bg-orange-50/60" aria-label="Loading history" />}
      {history && <Insights history={history} state={state} />}
    </div>
  );
}

function RecapCard({ catName, actions, guest }: { catName: string; actions: Actions; guest: boolean }) {
  const [recap, setRecap] = useState<WeeklyRecap | null>(null);
  const [loaded, setLoaded] = useState(guest);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ state: string; message: string } | null>(
    guest ? { state: "signin", message: "Create a free account or sign in to get a weekly recap from your cat." } : null,
  );

  useEffect(() => {
    if (guest) return;
    void api<{ recap: WeeklyRecap | null }>("/api/recap", "GET").then((res) => {
      if (res.ok) setRecap(res.recap);
      setLoaded(true);
    });
  }, [guest]);

  async function write() {
    setBusy(true);
    setProblem(null);
    const res = await api<{ recap: WeeklyRecap }>("/api/recap", "POST");
    setBusy(false);
    if (res.ok) {
      setRecap(res.recap);
      return;
    }
    setProblem({ state: res.aiState ?? "error", message: res.error });
    if (res.aiState === "disabled" || res.aiState === "quota") actions.setAi({ state: res.aiState, message: res.error });
  }

  const blocked = problem && ["disabled", "quota", "signin"].includes(problem.state);
  const aiBlocked = actions.ai.state === "disabled" || actions.ai.state === "quota";
  return (
    <section className="card fade-up overflow-hidden p-4" aria-labelledby="recap-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="recap-title" className="text-base font-black text-orange-950">💌 Weekly recap from {catName}</h2>
        {recap && <span className="text-xs font-semibold text-orange-900/50">Week of {shortDate(recap.weekStart)}</span>}
      </div>
      {recap ? (
        <>
          <p className="fade-up mt-2 whitespace-pre-line rounded-2xl bg-orange-50 p-3 text-sm leading-relaxed text-orange-950">{recap.text}</p>
          <p className="mt-2 text-xs text-orange-900/50">A new recap is ready every Monday.</p>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-orange-900/70">
            {catName} looks back at your last 7 days: what you got done, your best day, what kept slipping, and one gentle goal for next week.
          </p>
          {blocked || aiBlocked ? (
            <div role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <p className="font-bold">
                {(problem?.state ?? actions.ai.state) === "quota" ? "😴 AI quota reached" : (problem?.state ?? actions.ai.state) === "signin" ? "🔑 Recaps need an account" : "🔒 AI help is turned off"}
              </p>
              <p>{problem?.message ?? actions.ai.message} Your calendar and badges below still work.</p>
            </div>
          ) : (
            <>
              {problem && <p role="status" className="mt-2 rounded-xl bg-orange-50 p-2 text-sm text-orange-900 ring-1 ring-orange-200">{problem.message}</p>}
              <button className="btn-primary mt-3" onClick={write} disabled={busy || !loaded}>
                {busy ? <span className="animate-pulse">✍️ {catName} is writing…</span> : `✍️ Get this week's recap`}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Achievements({ state }: { state: AppState }) {
  const unlocked = new Map(state.achievements.map((a) => [a.id, a.unlockedAt]));
  return (
    <section className="card fade-up p-4" aria-labelledby="ach-title">
      <h2 id="ach-title" className="text-base font-black text-orange-950">🏆 Achievements</h2>
      <p className="mb-3 text-xs text-orange-900/60">Each badge unlocks a cosmetic you can&apos;t buy. Earned badges sit on the trophy shelf in your habitat.</p>
      <ul className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
        {ACHIEVEMENTS.map((a) => {
          const at = unlocked.get(a.id);
          const value = Math.min(a.goal, a.progress(state.stats));
          return (
            <li key={a.id} className={`flex items-center gap-3 rounded-2xl p-3 ring-1 transition ${at ? "bg-amber-50 ring-amber-300" : "bg-white ring-orange-100"}`}>
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl ${at ? "badge-shine bg-gradient-to-br from-amber-200 to-amber-400 shadow" : "bg-stone-100 grayscale"}`} aria-hidden>
                {a.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold leading-tight">{a.name}</p>
                <p className="text-xs text-orange-900/60">{a.description}</p>
                {at ? (
                  <p className="text-xs font-bold text-amber-700">Unlocked: {a.rewardName}</p>
                ) : (
                  <>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-orange-100" role="progressbar" aria-valuemin={0} aria-valuemax={a.goal} aria-valuenow={value} aria-label={`${a.name} progress`}>
                      <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${(value / a.goal) * 100}%` }} />
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-orange-900/50">{value}/{a.goal} · Reward: {a.rewardName}</p>
                  </>
                )}
              </div>
              <RewardPreview reward={a.reward} coat={state.profile.coat} locked={!at} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Calendar({ history }: { history: HistoryData }) {
  const [month, setMonth] = useState(() => history.today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(history.today);
  const byDay = useMemo(() => {
    const m = new Map<string, HistoryData["completions"]>();
    for (const c of history.completions) m.set(c.on, [...(m.get(c.on) ?? []), c]);
    return m;
  }, [history]);
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(y, mo - 1, 1, 12);
  const daysIn = new Date(y, mo, 0).getDate();
  const cells: (string | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${pad(i + 1)}`)];
  const earliest = history.completions[0]?.on.slice(0, 7) ?? history.today.slice(0, 7);
  const shift = (n: number) => {
    const d = new Date(y, mo - 1 + n, 1, 12);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const shade = (n: number) =>
    n === 0 ? "bg-orange-50 text-orange-900/40" : n < 2 ? "bg-emerald-100 text-emerald-900" : n < 4 ? "bg-emerald-300 text-emerald-950" : n < 7 ? "bg-emerald-500 text-white" : "bg-emerald-700 text-white";
  const dayList = selected ? byDay.get(selected) ?? [] : [];

  return (
    <section className="card fade-up p-4" aria-labelledby="cal-title">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="cal-title" className="text-base font-black text-orange-950">📅 Chore calendar</h2>
        <div className="flex items-center gap-1">
          <button className="rounded-lg px-2 py-1 font-bold hover:bg-orange-50 disabled:opacity-30" onClick={() => shift(-1)} disabled={month <= earliest} aria-label="Previous month">‹</button>
          <span className="min-w-28 text-center text-sm font-bold">{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
          <button className="rounded-lg px-2 py-1 font-bold hover:bg-orange-50 disabled:opacity-30" onClick={() => shift(1)} disabled={month >= history.today.slice(0, 7)} aria-label="Next month">›</button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-orange-900/40" aria-hidden>
        {WEEKDAYS.map((d) => <span key={d}>{d.slice(0, 2)}</span>)}
      </div>
      <div key={month} className="fade-up mt-1 grid grid-cols-7 gap-1" role="grid" aria-label="Chores completed per day">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const n = byDay.get(d)?.length ?? 0;
          const future = d > history.today;
          return (
            <button
              key={d}
              onClick={() => setSelected(d)}
              disabled={future}
              aria-pressed={selected === d}
              aria-label={`${shortDate(d)}: ${n} completed`}
              className={`aspect-square rounded-lg text-xs font-bold transition hover:scale-105 active:scale-95 disabled:opacity-30 ${shade(n)} ${selected === d ? "ring-2 ring-plum ring-offset-1" : ""} ${d === history.today ? "underline" : ""}`}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-orange-900/50" aria-hidden>
        Less {[0, 1, 2, 4, 7].map((n) => <span key={n} className={`h-3 w-3 rounded ${shade(n).split(" ")[0]}`} />)} More
      </div>
      {selected && (
        <div key={selected} className="fade-up mt-3 rounded-2xl bg-orange-50 p-3">
          <p className="text-sm font-extrabold">{parse(selected).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          {dayList.length === 0 ? (
            <p className="text-sm text-orange-900/60">Nothing completed this day.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {dayList.map((c, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">✅ {c.title}{c.parentTitle && <span className="text-orange-900/50"> · step of {c.parentTitle}</span>}</span>
                  <span className="shrink-0 font-bold text-amber-700">+{c.coins}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

type Rate = { id: string; title: string; done: number; expected: number; rate: number; label: string };

function Insights({ history, state }: { history: HistoryData; state: AppState }) {
  const today = history.today;
  const rates = useMemo(() => {
    const doneDays = new Map<string, Set<string>>();
    for (const c of history.completions) if (c.choreId) doneDays.set(c.choreId, new Set([...(doneDays.get(c.choreId) ?? []), c.on]));
    const out: Rate[] = [];
    for (const c of state.chores) {
      if (c.parentId || c.recurrence === "once") continue;
      const created = c.createdAt.slice(0, 10);
      const days = doneDays.get(c.id) ?? new Set<string>();
      if (c.recurrence === "daily") {
        // Last 14 days, not counting today until it's done.
        let expected = 0;
        let done = 0;
        for (let i = 0; i < 14; i++) {
          const d = addDays(today, -i);
          if (d < ymd(new Date(c.createdAt))) break;
          if (i === 0 && !days.has(d)) continue;
          expected++;
          if (days.has(d)) done++;
        }
        if (expected >= 2) out.push({ id: c.id, title: c.title, done, expected, rate: done / expected, label: `${done} of last ${expected} days` });
      } else if (c.weekday !== null) {
        let expected = 0;
        let done = 0;
        for (let w = 0; w < 8; w++) {
          const start = addDays(today, -(((parse(today).getDay() - c.weekday + 7) % 7) + 7 * w));
          if (addDays(start, 6) < created) break;
          const doneThis = [...days].some((d) => d >= start && d <= addDays(start, 6));
          if (w === 0 && !doneThis) continue;
          expected++;
          if (doneThis) done++;
        }
        if (expected >= 1) out.push({ id: c.id, title: c.title, done, expected, rate: done / expected, label: `${done} of last ${expected} weeks` });
      }
    }
    return out;
  }, [history, state.chores, today]);
  const consistent = [...rates].filter((r) => r.rate >= 0.6).sort((a, b) => b.rate - a.rate || b.done - a.done).slice(0, 3);
  const skipped = [...rates].filter((r) => r.rate < 0.6).sort((a, b) => a.rate - b.rate).slice(0, 3);

  const weeks = useMemo(() => {
    const start = addDays(today, -((parse(today).getDay() + 6) % 7));
    return Array.from({ length: 8 }, (_, i) => {
      const from = addDays(start, -7 * (7 - i));
      const to = addDays(from, 6);
      const coins = history.completions.filter((c) => c.on >= from && c.on <= to).reduce((s, c) => s + c.coins, 0);
      return { from, coins };
    });
  }, [history, today]);
  const maxCoins = Math.max(10, ...weeks.map((w) => w.coins));

  const fullness = history.meters.filter((m) => m.day > addDays(today, -14));

  return (
    <section className="card fade-up space-y-4 p-4" aria-labelledby="ins-title">
      <h2 id="ins-title" className="text-base font-black text-orange-950">📈 Insights</h2>
      <div className="grid gap-3 @lg:grid-cols-2">
        <RateList title="⭐ Most consistent" empty="Keep up a daily or weekly chore to see it here." items={consistent} tone="good" />
        <RateList title="💤 Often skipped" empty="Nothing is slipping. Nice work!" items={skipped} tone="warn" />
      </div>
      {skipped.length > 0 && (
        <p className="rounded-xl bg-violet-50 p-2 text-xs text-violet-900">
          Tip: if a chore keeps slipping, try a weekly schedule, an easier difficulty or splitting it into steps.
        </p>
      )}

      <div>
        <h3 className="mb-2 text-sm font-extrabold text-orange-900/70">🪙 Coins earned from chores per week</h3>
        <div className="flex h-32 items-end gap-1.5" role="img" aria-label={`Coins per week: ${weeks.map((w) => `${shortDate(w.from)} ${w.coins}`).join(", ")}`}>
          {weeks.map((w, i) => (
            <div key={w.from} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] font-bold text-amber-700">{w.coins || ""}</span>
              <div
                className={`bar-grow w-full rounded-t-md ${i === weeks.length - 1 ? "bg-accent" : "bg-amber-300"}`}
                style={{ height: `${Math.max(3, (w.coins / maxCoins) * 100)}%`, animationDelay: `${i * 40}ms` }}
              />
              <span className="text-[9px] text-orange-900/50">{shortDate(w.from)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-extrabold text-orange-900/70">🍽️ Fullness over the last 2 weeks</h3>
        {fullness.length < 2 ? (
          <p className="text-sm text-orange-900/60">Check in on {state.profile.catName} for a few days to see the chart.</p>
        ) : (
          <FullnessChart points={fullness} />
        )}
      </div>
    </section>
  );
}

function RateList({ title, empty, items, tone }: { title: string; empty: string; items: Rate[]; tone: "good" | "warn" }) {
  return (
    <div className="rounded-2xl bg-orange-50/70 p-3">
      <h3 className="mb-1 text-sm font-extrabold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-orange-900/60">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((r) => (
            <li key={r.id}>
              <div className="flex justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{r.title}</span>
                <span className="shrink-0 text-xs font-bold text-orange-900/60">{Math.round(r.rate * 100)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white">
                <div className={`h-full rounded-full transition-all duration-700 ${tone === "good" ? "bg-emerald-500" : "bg-rose-400"}`} style={{ width: `${r.rate * 100}%` }} />
              </div>
              <p className="text-[11px] text-orange-900/50">{r.label}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FullnessChart({ points }: { points: HistoryData["meters"] }) {
  const W = 300;
  const H = 110;
  const x = (i: number) => 8 + (i * (W - 16)) / Math.max(1, points.length - 1);
  const y = (v: number) => 8 + ((100 - v) * (H - 24)) / 100;
  const line = (key: "min" | "last") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Daily lowest fullness: ${points.map((p) => `${shortDate(p.day)} ${p.min}`).join(", ")}`}>
        <rect x="8" y={y(30)} width={W - 16} height={y(0) - y(30)} fill="#fee2e2" opacity="0.7" />
        <text x={W - 10} y={y(30) + 10} textAnchor="end" fontSize="8" fill="#be123c">hungry</text>
        <path d={line("last")} fill="none" stroke="#fdba74" strokeWidth="2" strokeDasharray="4 3" className="chart-draw" />
        <path d={line("min")} fill="none" stroke="#f28c38" strokeWidth="2.5" strokeLinejoin="round" className="chart-draw" />
        {points.map((p, i) => <circle key={p.day} cx={x(i)} cy={y(p.min)} r="2.5" fill={p.min < 30 ? "#e11d48" : "#d96f1c"} />)}
        <text x="8" y={H - 2} fontSize="8" fill="#9a3412">{shortDate(points[0].day)}</text>
        <text x={W - 8} y={H - 2} fontSize="8" fill="#9a3412" textAnchor="end">{shortDate(points[points.length - 1].day)}</text>
      </svg>
      <figcaption className="flex gap-3 text-[11px] text-orange-900/60">
        <span><span className="mr-1 inline-block h-0.5 w-4 bg-accent align-middle" />Lowest each day</span>
        <span><span className="mr-1 inline-block h-0.5 w-4 bg-orange-300 align-middle" />Latest each day</span>
      </figcaption>
    </figure>
  );
}
