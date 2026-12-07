"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Actions } from "./PurrApp";

type Msg = { id: number; from: "me" | "cat"; text: string };

const STARTERS = [
  "I can't make myself start the dishes",
  "The laundry pile is overwhelming",
  "Give me a 2-minute pep talk",
  "How do I start cleaning my room?",
];

export default function ChatPanel({ catName, actions }: { catName: string; actions: Actions }) {
  const [messages, setMessages] = useState<Msg[]>([
    { id: 0, from: "cat", text: `Mrrp! I'm ${catName}. Tell me what's feeling hard and I'll help you find a tiny first step.` },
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

  async function send(content: string) {
    const msg = content.trim();
    if (!msg || busy || blocked) return;
    setTemp(null);
    setMessages((m) => [...m, { id: idRef.current++, from: "me", text: msg }]);
    setText("");
    setBusy(true);
    const res = await api<{ output: string }>("/api/ai", "POST", { mode: "motivate", text: msg });
    setBusy(false);
    if (!res.ok) {
      if (res.aiState === "disabled" || res.aiState === "quota" || res.aiState === "signin") {
        actions.setAi({ state: res.aiState, message: res.error });
      } else {
        setTemp(res.error);
      }
      return;
    }
    setMessages((m) => [...m, { id: idRef.current++, from: "cat", text: res.output }]);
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
        ))}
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
        <button className="btn-primary shrink-0" disabled={blocked || busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
