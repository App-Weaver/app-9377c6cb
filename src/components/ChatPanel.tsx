"use client";

import { useEffect, useRef, useState } from "react";
import { DIFFICULTIES, WEEKDAYS, type ChoreSuggestion } from "@/lib/game";
import { api } from "./api";
import type { Actions } from "./PurrApp";

type Msg = { id: number; from: "me" | "cat"; text: string; suggestions?: ChoreSuggestion[] };

const STARTERS = [
  "I can't make myself start the dishes",
  "The laundry pile is overwhelming",
  "Give me a 2-minute pep talk",
  "How do I start cleaning my room?",
];

const SUGGEST_DEFAULT = "a simple weekly routine to keep my home tidy";

export default function ChatPanel({ catName, actions }: { catName: string; actions: Actions }) {
  const [messages, setMessages] = useState<Msg[]>([
    { id: 0, from: "cat", text: `Mrrp! I'm ${catName}. Tell me what's going on at home. I'll cheer you on and suggest chores you can add with a tap.` },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [temp, setTemp] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(1);
  const blocked = actions.ai.state === "disabled" || actions.ai.state === "quota" || actions.ai.state === "signin";

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(content: string, mode: "motivate" | "suggest" = "motivate") {
    const msg = content.trim() || (mode === "suggest" ? SUGGEST_DEFAULT : "");
    if (!msg || busy || blocked) return;
    setTemp(null);
    const history = messages.slice(1).slice(-8).map((m) => ({ from: m.from, text: m.text }));
    setMessages((m) => [...m, { id: idRef.current++, from: "me", text: mode === "suggest" ? `Suggest chores: ${msg}` : msg }]);
    setText("");
    setBusy(true);
    const res = await api<{ output: string; suggestions?: ChoreSuggestion[] }>("/api/ai", "POST", { mode, text: msg.slice(0, mode === "suggest" ? 300 : 1000), history });
    setBusy(false);
    if (!res.ok) {
      if (res.aiState === "disabled" || res.aiState === "quota" || res.aiState === "signin") {
        actions.setAi({ state: res.aiState, message: res.error });
      } else {
        setTemp(res.error);
      }
      return;
    }
    const suggestions = Array.isArray(res.suggestions) ? res.suggestions : [];
    const reply = res.output || (suggestions.length ? "Here are some chores I'd pounce on. Tap to add them to your list!" : "Mrrp?");
    setMessages((m) => [...m, { id: idRef.current++, from: "cat", text: reply, suggestions }]);
    actions.catEvent({ type: "purr" });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}>
            {m.from === "cat" && <span className="mr-2 mt-1 text-xl" aria-hidden>🐱</span>}
            <p
              className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${
                m.from === "me" ? "rounded-br-sm bg-accent text-white" : "rounded-bl-sm bg-white text-orange-950 shadow-sm ring-1 ring-orange-100"
              }`}
            >
              {m.text}
            </p>
          </div>
        )).flatMap((el, i) => {
          const m = messages[i];
          return m.suggestions?.length
            ? [el, <SuggestionCard key={`s${m.id}`} suggestions={m.suggestions} actions={actions} />]
            : [el];
        })}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-orange-900/60">
            <span className="text-xl" aria-hidden>🐱</span> {catName} is thinking<span className="animate-pulse">…</span>
          </div>
        )}
        {messages.length === 1 && !blocked && (
          <div className="flex flex-wrap gap-2 pt-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded-full bg-orange-50 px-3 py-1.5 text-sm font-semibold text-orange-900 ring-1 ring-orange-200 hover:bg-orange-100">
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {blocked && (
        <div role="status" className="mx-4 mb-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-bold">{actions.ai.state === "quota" ? "😴 AI quota reached" : actions.ai.state === "signin" ? "🔑 AI help needs an account" : "🔒 AI help is turned off"}</p>
          <p>{actions.ai.message} Your chores, coins and cat still work as usual.</p>
        </div>
      )}
      {temp && !blocked && (
        <div role="status" className="mx-4 mb-2 rounded-xl bg-orange-50 p-3 text-sm text-orange-900 ring-1 ring-orange-200">{temp}</div>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); void send(text); }}
        className="flex shrink-0 gap-2 border-t border-orange-100 bg-white/80 p-3"
      >
        <input
          className="input"
          value={text}
          maxLength={1000}
          disabled={blocked}
          enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          placeholder={blocked ? "AI help is unavailable right now" : `Tell ${catName} what's on your mind…`}
          aria-label={`Message ${catName}`}
        />
        <button
          type="button"
          onClick={() => void send(text, "suggest")}
          disabled={blocked || busy}
          className="btn shrink-0 bg-violet-100 px-3 text-violet-900 hover:bg-violet-200"
          title={text.trim() ? "Suggest chores for what you typed" : "Suggest a few chores"}
          aria-label="Suggest chores"
        >
          ✨<span className="hidden sm:inline"> Suggest</span>
        </button>
        <button className="btn-primary shrink-0" disabled={blocked || busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}

function scheduleLabel(s: ChoreSuggestion) {
  if (s.recurrence === "daily") return "Daily";
  if (s.recurrence === "weekly" && s.weekday !== null) return `Every ${WEEKDAYS[s.weekday]}`;
  return "One-off";
}

/** AI-suggested chores the user can add with one click. Text is rendered as plain text only. */
function SuggestionCard({ suggestions, actions }: { suggestions: ChoreSuggestion[]; actions: Actions }) {
  const [picked, setPicked] = useState<Set<number>>(() => new Set(suggestions.map((_, i) => i)));
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const remaining = [...picked].filter((i) => !added.has(i));

  async function add(indices: number[]) {
    if (busy || indices.length === 0) return;
    setBusy(true);
    const done: number[] = [];
    for (const i of indices) {
      const s = suggestions[i];
      const res = await actions.call("/api/chores", "POST", {
        title: s.title,
        difficulty: s.difficulty,
        recurrence: s.recurrence,
        ...(s.recurrence === "weekly" ? { weekday: s.weekday } : {}),
      });
      if (!res) break;
      done.push(i);
    }
    setAdded((a) => new Set([...a, ...done]));
    setBusy(false);
    if (done.length > 0) {
      actions.toast(done.length === 1 ? `Added “${suggestions[done[0]].title}”` : `Added ${done.length} chores to your list!`, "success");
      actions.catEvent({ type: "purr" });
    }
  }

  return (
    <div className="ml-8 max-w-[85%] rounded-2xl bg-violet-50 p-3 ring-1 ring-violet-200">
      <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-violet-900/70">Suggested chores</p>
      <ul className="space-y-1.5">
        {suggestions.map((s, i) => {
          const isAdded = added.has(i);
          const points = DIFFICULTIES.find((d) => d.level === s.difficulty);
          return (
            <li key={i} className="flex items-center gap-2 rounded-xl bg-white px-2.5 py-2 text-sm shadow-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-violet-600"
                checked={isAdded || picked.has(i)}
                disabled={isAdded || busy}
                onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                aria-label={`Select “${s.title}”`}
              />
              <span className="min-w-0 flex-1">
                <span className={`block font-bold ${isAdded ? "text-orange-900/50 line-through" : "text-orange-950"}`}>{s.title}</span>
                <span className="mt-0.5 flex flex-wrap gap-1 text-[11px] font-semibold">
                  <span className="rounded-full bg-amber-100 px-1.5 text-amber-800">🪙 {points?.points ?? 10}</span>
                  <span className="rounded-full bg-orange-100 px-1.5 text-orange-800">{points?.label ?? "Medium"}</span>
                  <span className="rounded-full bg-indigo-100 px-1.5 text-indigo-800">{scheduleLabel(s)}</span>
                </span>
              </span>
              {isAdded ? (
                <span className="text-xs font-bold text-emerald-700">Added ✓</span>
              ) : (
                <button type="button" onClick={() => add([i])} disabled={busy} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-900 hover:bg-violet-200">
                  + Add
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {added.size < suggestions.length && (
        <button type="button" onClick={() => add(remaining)} disabled={busy || remaining.length === 0} className="btn-primary mt-2 w-full py-2">
          {busy ? "Adding…" : `Add ${remaining.length === suggestions.length - added.size ? "all" : "selected"} (${remaining.length})`}
        </button>
      )}
    </div>
  );
}
