"use client";

// Cat and game sounds, synthesized with the Web Audio API (no audio files to download).
// Browsers only allow audio after the user interacts with the page, so the first sounds
// play once the user has tapped or clicked something; until then calls are silent no-ops.

import { useSyncExternalStore } from "react";

const MUTE_KEY = "purr-sound-muted";
const listeners = new Set<() => void>();
let muted: boolean | null = null;
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function isMuted() {
  if (muted === null) {
    try {
      muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

export function useSoundOn() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => !isMuted(),
    () => true,
  );
}

export function toggleSound() {
  muted = !isMuted();
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {}
  if (muted) stopPurr();
  listeners.forEach((l) => l());
}

/** Call from a user gesture so the browser lets audio start. */
export function unlockAudio() {
  if (!isMuted()) void audio();
}

function audio(): AudioContext | null {
  if (typeof window === "undefined" || isMuted()) return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx.state === "running" ? ctx : null;
}

function noise(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** A quick percussive envelope on a new gain node feeding the output. */
function envGain(c: AudioContext, t: number, peak: number, attack: number, decay: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out!);
  return g;
}

function tone(c: AudioContext, t: number, freq: number, dur: number, vol: number, type: OscillatorType = "sine") {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.connect(envGain(c, t, vol, 0.004, dur));
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(c: AudioContext, t: number, dur: number, vol: number, filter: BiquadFilterType, freq: number, q = 1) {
  const src = noise(c);
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(envGain(c, t, vol, 0.003, dur));
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

function bell(c: AudioContext, t: number, base: number, vol: number, decay = 0.35) {
  for (const [ratio, v] of [[1, 1], [1.5, 0.5], [2.76, 0.35], [4.1, 0.18]]) tone(c, t, base * ratio, decay, vol * v);
}

export const sfx = {
  meow() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime + 0.02;
    const len = rand(0.5, 0.8);
    const f0 = rand(430, 600);
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f0 * 0.85, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.35, t + len * 0.3);
    o.frequency.linearRampToValueAtTime(f0 * 0.75, t + len);
    const vib = c.createOscillator();
    const vibAmt = c.createGain();
    vib.frequency.value = 6;
    vibAmt.gain.value = 10;
    vib.connect(vibAmt).connect(o.frequency);
    // "m-ee-ow": the formant opens up then closes again
    const formant = c.createBiquadFilter();
    formant.type = "bandpass";
    formant.Q.value = 2.5;
    formant.frequency.setValueAtTime(700, t);
    formant.frequency.linearRampToValueAtTime(2300, t + len * 0.35);
    formant.frequency.linearRampToValueAtTime(900, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.07);
    g.gain.setValueAtTime(0.45, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(formant).connect(g).connect(out!);
    o.start(t);
    vib.start(t);
    o.stop(t + len + 0.05);
    vib.stop(t + len + 0.05);
  },

  crinkle() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    for (let i = 0; i < 16; i++) burst(c, t + rand(0, 0.5), rand(0.01, 0.035), rand(0.15, 0.45), "highpass", rand(2500, 5000), 0.8);
  },

  /** A little bell: the Jingle Ball toy or (quieter) the bell collar. */
  jingle(volume = 1) {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    const strikes = volume < 1 ? 2 : 4;
    for (let i = 0; i < strikes; i++) bell(c, t + i * rand(0.05, 0.09), rand(2500, 2900), 0.09 * volume, volume < 1 ? 0.18 : 0.4);
  },

  /** Munching kibble for about as long as the eating animation. */
  crunch(seconds = 2.6) {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    for (let bite = 0; bite < Math.round(seconds / 0.45); bite++) {
      const at = t + bite * 0.45 + rand(0, 0.08);
      for (let k = 0; k < 4; k++) burst(c, at + k * rand(0.015, 0.03), rand(0.02, 0.05), rand(0.25, 0.5), "bandpass", rand(900, 2200), 1.2);
    }
  },

  /** An angry hiss: a breathy rush of filtered noise that swells then fades. */
  hiss() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime + 0.01;
    const len = rand(0.7, 0.95);
    const src = noise(c);
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2200;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(rand(3800, 4600), t);
    band.frequency.linearRampToValueAtTime(rand(5600, 6400), t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.06);
    g.gain.setValueAtTime(0.55, t + len * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(hp).connect(band).connect(g).connect(out!);
    src.start(t, Math.random() * 0.1);
    src.stop(t + len + 0.05);
  },

  coin() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    tone(c, t, 988, 0.08, 0.12, "square");
    tone(c, t + 0.08, 1319, 0.4, 0.12, "square");
  },

  /** Ka-ching: drawer clack, register bell and a rattle of coins. */
  register() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    burst(c, t, 0.05, 0.6, "bandpass", 1500, 2);
    burst(c, t + 0.07, 0.07, 0.5, "bandpass", 900, 2);
    bell(c, t + 0.14, 2093, 0.16, 0.9);
    bell(c, t + 0.14, 2637, 0.1, 0.9);
    for (let i = 0; i < 6; i++) tone(c, t + 0.3 + i * rand(0.04, 0.07), rand(3000, 4200), 0.08, 0.05, "triangle");
  },
};

let purrNodes: { stop: () => void } | null = null;

/** Starts a continuous purr (a rumble pulsing about 25 times a second). */
export function startPurr() {
  const c = audio();
  if (!c || purrNodes) return;
  const t = c.currentTime;
  const src = noise(c);
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 380;
  const pulse = c.createGain();
  pulse.gain.value = 0.5;
  const lfo = c.createOscillator();
  lfo.frequency.value = 26;
  const lfoAmt = c.createGain();
  lfoAmt.gain.value = 0.5;
  lfo.connect(lfoAmt).connect(pulse.gain);
  // slow in-and-out breathing
  const breath = c.createOscillator();
  breath.frequency.value = 0.9;
  const breathAmt = c.createGain();
  breathAmt.gain.value = 0.25;
  const level = c.createGain();
  level.gain.setValueAtTime(0.0001, t);
  level.gain.exponentialRampToValueAtTime(0.9, t + 0.25);
  breath.connect(breathAmt).connect(level.gain);
  src.connect(lp).connect(pulse).connect(level).connect(out!);
  src.start(t);
  lfo.start(t);
  breath.start(t);
  purrNodes = {
    stop: () => {
      const now = c.currentTime;
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(level.gain.value, now);
      level.gain.linearRampToValueAtTime(0, now + 0.3);
      for (const n of [src, lfo, breath]) n.stop(now + 0.35);
    },
  };
}

export function stopPurr() {
  purrNodes?.stop();
  purrNodes = null;
}
