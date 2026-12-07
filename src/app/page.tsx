import Link from "next/link";
import { Suspense } from "react";
import CatSprite from "@/components/CatSprite";
import { getSessionUser } from "@/lib/auth/server";

async function HeroActions() {
  const user = await getSessionUser();
  if (user) {
    return (
      <Link href="/app" className="btn-primary px-6 py-3 text-base">
        Open my cat&apos;s home →
      </Link>
    );
  }
  return <GuestActions />;
}

function GuestActions() {
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <Link href="/app" className="btn-primary px-6 py-3 text-base">Start playing, no account needed</Link>
      <Link href="/auth/sign-up" className="btn-ghost px-6 py-3 text-base">Create an account</Link>
      <Link href="/auth/sign-in" className="btn-ghost px-6 py-3 text-base">Sign in</Link>
    </div>
  );
}

const features = [
  { icon: "✅", title: "Chores → coins", body: "Add daily, weekly, or one-off chores, set the difficulty, and swipe to complete. Bigger tasks earn bigger rewards." },
  { icon: "🐱", title: "A cat that feels alive", body: "Your cat wanders, naps, grooms and purrs when you rub it (but hisses if you poke it). Keep its health, happiness and hunger topped up." },
  { icon: "🧠", title: "AI that gets you started", body: "Overwhelmed? Ask your cat to break a big chore into tiny steps, or for a quick pep talk." },
  { icon: "🛍️", title: "Treats, toys & style", body: "Spend coins on food, toys, coats and accessories. Skip chores for days and your cat gets sad." },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4">
        <span className="text-xl font-extrabold text-accent-dark">🐾 Purrductive</span>
        <Link href="/auth/sign-in" className="text-sm font-bold text-orange-900 hover:underline">Sign in</Link>
      </header>
      <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-6 px-5 pb-10 pt-6 text-center">
        <div className="relative">
          <div className="absolute inset-x-0 bottom-2 mx-auto h-10 w-56 rounded-full bg-orange-200/60 blur-xl" />
          <CatSprite coat="ginger" accessory="bow" pose="walk" mood="thriving" size={220} />
        </div>
        <h1 className="max-w-2xl text-4xl font-black leading-tight text-orange-950 sm:text-5xl">
          Beat procrastination. <span className="text-accent">Spoil your cat.</span>
        </h1>
        <p className="max-w-xl text-lg text-orange-900/75">
          Purrductive turns laundry piles and dirty dishes into coins, treats and toys for an animated virtual cat that
          depends on you.
        </p>
        <Suspense fallback={<GuestActions />}>
          <HeroActions />
        </Suspense>
      </section>
      <section className="mx-auto grid w-full max-w-5xl gap-4 px-5 pb-16 sm:grid-cols-2">
        {features.map((f) => (
          <div key={f.title} className="card p-5">
            <div className="text-2xl">{f.icon}</div>
            <h2 className="mt-2 text-lg font-extrabold text-orange-950">{f.title}</h2>
            <p className="mt-1 text-orange-900/75">{f.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
