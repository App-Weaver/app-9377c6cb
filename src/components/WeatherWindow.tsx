"use client";

import { useEffect, useState } from "react";

export type Weather = "sunny" | "partly" | "cloudy" | "rainy" | "stormy" | "snowy" | "foggy" | "windy" | "rainbow";

const WEATHER_WEIGHTS: [Weather, number][] = [
  ["sunny", 4], ["partly", 3], ["cloudy", 2], ["rainy", 2], ["windy", 1], ["stormy", 1], ["snowy", 1], ["foggy", 1], ["rainbow", 1],
];
const LABEL: Record<Weather, string> = {
  sunny: "Sunny", partly: "Partly cloudy", cloudy: "Cloudy", rainy: "Rainy", stormy: "Thunderstorm",
  snowy: "Snowy", foggy: "Foggy", windy: "Windy", rainbow: "Rainbow",
};
const PERIOD_MS = 3 * 60 * 60 * 1000;

/** Pseudo-random but stable weather for each 3-hour window. */
export function weatherAt(time: number): Weather {
  let h = Math.floor(time / PERIOD_MS) * 2654435761;
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  const total = WEATHER_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let roll = ((h ^ (h >>> 16)) >>> 0) % total;
  for (const [w, weight] of WEATHER_WEIGHTS) {
    if (roll < weight) return w;
    roll -= weight;
  }
  return "sunny";
}

const SKY: Record<Weather, string> = {
  sunny: "from-sky-400 to-sky-100",
  partly: "from-sky-300 to-sky-100",
  cloudy: "from-slate-300 to-slate-100",
  rainy: "from-slate-500 to-slate-300",
  stormy: "from-slate-700 to-slate-500",
  snowy: "from-slate-200 to-white",
  foggy: "from-slate-200 to-slate-100",
  windy: "from-sky-300 to-cyan-100",
  rainbow: "from-sky-300 to-amber-50",
};

const drops = Array.from({ length: 14 }, (_, i) => ({ left: (i * 37) % 100, delay: -((i * 0.23) % 1) }));

export default function WeatherWindow() {
  const [now, setNow] = useState<{ weather: Weather; night: boolean } | null>(null);
  useEffect(() => {
    const read = () => {
      const t = Date.now();
      const hour = new Date(t).getHours();
      setNow({ weather: weatherAt(t), night: hour < 6 || hour >= 20 });
    };
    read();
    const id = setInterval(read, 60_000);
    return () => clearInterval(id);
  }, []);

  const weather = now?.weather ?? "partly";
  const night = now?.night ?? false;
  const rain = weather === "rainy" || weather === "stormy";
  const clouds = weather === "partly" ? 1 : weather === "cloudy" || rain || weather === "windy" ? 3 : weather === "snowy" ? 2 : 0;
  const label = `${night ? "Night, " : ""}${LABEL[weather].toLowerCase()}`;

  return (
    <div
      className={`relative h-full w-full overflow-hidden rounded-xl border-[6px] border-white bg-gradient-to-b shadow ${night ? "from-indigo-950 to-indigo-700" : SKY[weather]}`}
      title={`Weather: ${label}`}
      role="img"
      aria-label={`Window. Weather outside: ${label}`}
    >
      {night && weather !== "stormy" && weather !== "foggy" && (
        <>
          <span className="absolute right-[12%] top-[10%] text-xl" aria-hidden>🌙</span>
          {[12, 30, 55, 70].map((l, i) => (
            <span key={l} className="twinkle absolute h-1 w-1 rounded-full bg-white" style={{ left: `${l}%`, top: `${15 + (i % 2) * 20}%`, animationDelay: `${i * 0.7}s` }} />
          ))}
        </>
      )}
      {!night && (weather === "sunny" || weather === "partly" || weather === "windy" || weather === "rainbow") && (
        <span className="sun-glow absolute right-[10%] top-[8%] text-2xl" aria-hidden>☀️</span>
      )}
      {weather === "rainbow" && <span className="absolute bottom-[-10%] left-[8%] text-6xl opacity-90" aria-hidden>🌈</span>}
      {Array.from({ length: clouds }, (_, i) => (
        <span
          key={i}
          className={`cloud absolute text-2xl ${rain ? "opacity-100 grayscale" : "opacity-90"}`}
          style={{ top: `${8 + i * 22}%`, animationDelay: `${-i * 21}s`, animationDuration: weather === "windy" ? "14s" : undefined }}
          aria-hidden
        >
          {weather === "stormy" && i === 0 ? "🌩️" : "☁️"}
        </span>
      ))}
      {rain && drops.map((d, i) => (
        <span key={i} className="raindrop absolute top-0 h-3 w-[2px] rounded-full bg-sky-100/80" style={{ left: `${d.left}%`, animationDelay: `${d.delay}s` }} />
      ))}
      {weather === "snowy" && drops.map((d, i) => (
        <span key={i} className="snowflake absolute top-0 h-1.5 w-1.5 rounded-full bg-white" style={{ left: `${d.left}%`, animationDelay: `${d.delay * 4}s` }} />
      ))}
      {weather === "stormy" && <span className="lightning absolute inset-0 bg-white" />}
      {weather === "windy" && [20, 55].map((t, i) => (
        <span key={t} className="leaf absolute text-sm" style={{ top: `${t}%`, animationDelay: `${-i * 1.7}s` }} aria-hidden>🍃</span>
      ))}
      {weather === "foggy" && <span className="fog absolute inset-0 bg-gradient-to-r from-white/70 via-white/30 to-white/70" />}
      <span className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 bg-white" />
      <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 bg-white" />
    </div>
  );
}
