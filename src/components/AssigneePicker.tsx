"use client";

type Member = { userId: string; name: string; isMe: boolean };

/** Pick "anyone" (shared) or any number of housemates who each have to do the chore. */
export default function AssigneePicker({ members, value, onChange }: { members: Member[]; value: string[]; onChange: (v: string[]) => void }) {
  const chip = (on: boolean) =>
    `rounded-full px-2.5 py-1 text-xs font-bold ring-1 transition active:scale-95 ${
      on ? "bg-violet-600 text-white ring-violet-600 shadow-sm" : "bg-white text-orange-900/70 ring-orange-200 hover:bg-violet-50 hover:ring-violet-300"
    }`;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div role="group" aria-label="Assign to" className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={value.length === 0} onClick={() => onChange([])} className={chip(value.length === 0)}>
        Anyone (shared)
      </button>
      {members.map((m) => (
        <button key={m.userId} type="button" aria-pressed={value.includes(m.userId)} onClick={() => toggle(m.userId)} className={chip(value.includes(m.userId))}>
          {value.includes(m.userId) && <span aria-hidden className="check-pop mr-0.5 inline-block">✓</span>}
          {m.isMe ? "Me" : m.name}
        </button>
      ))}
      {value.length > 1 && <span className="fade-up text-[11px] text-orange-900/60">Done once all {value.length} do it</span>}
    </div>
  );
}
