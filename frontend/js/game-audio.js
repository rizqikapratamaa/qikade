// The arcade's sound effects and background music (ADR-0029), all synthesized with WebAudio: no audio
// files and nothing to download. Heard only in a room, each switched off on its own and remembered on
// this device (ADR-0023). Never imported by the player page.

import * as settings from "./settings.js";

let ctx = null;
let out = null; // { sfx, music } gain nodes
let theme = null;
let timer = 0;
let step = 0;
let next = 0;
let ducked = false;

const MUSIC = 0.55;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function audio() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const limiter = ctx.createDynamicsCompressor();
      limiter.connect(ctx.destination);
      out = { sfx: ctx.createGain(), music: ctx.createGain() };
      out.sfx.gain.value = 0.9;
      out.music.gain.value = ducked ? MUSIC / 4 : MUSIC;
      out.sfx.connect(limiter);
      out.music.connect(limiter);
    }
    if (ctx.state === "suspended" && !document.hidden) ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null; // no WebAudio: the game is silent
  }
}

// A browser starts sound only after a tap or a key: try again on each until it runs.
for (const type of ["pointerdown", "keydown"]) {
  document.addEventListener(
    type,
    () => {
      if (ctx?.state === "suspended") ctx.resume().catch(() => {});
    },
    { capture: true, passive: true },
  );
}
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else ctx.resume().catch(() => {});
});

function tone(bus, freq, t, dur, { type = "sine", gain = 0.1, slide = 0, attack = 0.006 } = {}) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(bus);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let hiss = null;
function noise(bus, t, dur, { gain = 0.1, from = 2000, to = from, q = 1, type = "bandpass" } = {}) {
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(bus);
  src.start(t, Math.random() * 0.4);
  src.stop(t + dur + 0.02);
}

// ---------- effects ----------

/** Run `fn(t, bus)` if effects are on and sound can start. */
function play(fn) {
  if (!settings.get("arcade.sfx")) return;
  const a = audio();
  if (a?.state === "running") fn(a.currentTime + 0.01, out.sfx);
}
const notes = (bus, t, list, gap, dur, options) => list.forEach((m, i) => tone(bus, hz(m), t + i * gap, dur, options));

export const sfx = {
  deal: () => play((t, b) => noise(b, t, 0.11, { gain: 0.16, from: 900, to: 3800, q: 0.8 })),
  /** A lamp lights; each one rings higher than the last. */
  lamp: (n = 1) =>
    play((t, b) => {
      const m = [72, 74, 76, 79, 81, 84, 86][Math.max(0, Math.min(6, n - 1))];
      tone(b, hz(m), t, 0.5, { gain: 0.11 });
      tone(b, hz(m + 19), t, 0.22, { gain: 0.035 });
    }),
  boost: () => play((t, b) => notes(b, t, [76, 83, 88], 0.05, 0.18, { type: "triangle", gain: 0.09 })),
  bank: () => play((t, b) => notes(b, t, [79, 84, 88, 91, 96], 0.055, 0.2, { type: "square", gain: 0.035 })),
  coins: () => play((t, b) => notes(b, t, [91, 96, 93, 98], 0.05, 0.14, { type: "square", gain: 0.03 })),
  blown: () =>
    play((t, b) => {
      noise(b, t, 0.5, { gain: 0.3, from: 2600, to: 120, type: "lowpass" });
      tone(b, 190, t, 0.55, { type: "sawtooth", gain: 0.12, slide: 0.25 });
      tone(b, 60, t, 0.4, { gain: 0.3, slide: 0.5 });
    }),
  zap: () =>
    play((t, b) => {
      noise(b, t, 0.22, { gain: 0.18, from: 1200, to: 7000, q: 6 });
      tone(b, 220, t, 0.3, { type: "sawtooth", gain: 0.06, slide: 6 });
    }),
  lock: () =>
    play((t, b) => {
      tone(b, 320, t, 0.09, { type: "square", gain: 0.08, slide: 0.6 });
      tone(b, 180, t + 0.09, 0.16, { type: "square", gain: 0.09, slide: 0.7 });
      noise(b, t + 0.09, 0.07, { gain: 0.14, from: 3000 });
    }),
  // Seven Lamps (ADR-0033): one short sound for each thing a card can do.
  /** A lamp flickers on. */
  flick: () =>
    play((t, b) => {
      for (const at of [0, 0.05, 0.11]) noise(b, t + at, 0.03, { gain: 0.07, from: 5200, q: 3 });
      tone(b, 1250, t + 0.11, 0.12, { gain: 0.03 });
    }),
  /** A card that turns over slowly, because it may well be a repeat. */
  slow: () =>
    play((t, b) => {
      for (const [at, gain] of [[0.1, 0.14], [0.52, 0.17], [0.86, 0.2], [1.12, 0.22], [1.3, 0.24]]) tone(b, 74, t + at, 0.16, { gain, slide: 0.7 });
      tone(b, 150, t, 1.45, { type: "triangle", gain: 0.05, slide: 2.4, attack: 0.5 });
    }),
  double: () => play((t, b) => notes(b, t, [76, 83, 88, 88, 95, 100], 0.07, 0.24, { type: "triangle", gain: 0.09 })),
  drain: () =>
    play((t, b) => {
      notes(b, t, [79, 74, 70, 65], 0.08, 0.2, { type: "triangle", gain: 0.1 });
      tone(b, 330, t, 0.5, { type: "sawtooth", gain: 0.035, slide: 0.3 });
    }),
  half: () =>
    play((t, b) => {
      noise(b, t, 0.09, { gain: 0.22, from: 6500, to: 1800, q: 2 });
      notes(b, t + 0.1, [84, 72], 0.13, 0.24, { type: "triangle", gain: 0.1 });
    }),
  overload: () =>
    play((t, b) => {
      for (const at of [0, 0.09, 0.18, 0.27, 0.36]) noise(b, t + at, 0.14, { gain: 0.17, from: 1400, to: 7500, q: 6 });
      tone(b, 110, t, 0.65, { type: "sawtooth", gain: 0.09, slide: 5 });
      tone(b, 58, t, 0.5, { gain: 0.24, slide: 0.6 });
    }),
  more: () => play((t, b) => (notes(b, t, [79, 79, 86], 0.09, 0.16, { type: "triangle", gain: 0.09 }), noise(b, t + 0.18, 0.12, { gain: 0.08, from: 1200, to: 4200 }))),
  swap: () =>
    play((t, b) => {
      noise(b, t, 0.42, { gain: 0.1, from: 700, to: 3600, q: 1.4 });
      notes(b, t, [72, 79, 74, 81], 0.1, 0.2, { type: "triangle", gain: 0.08 });
    }),
  steal: () =>
    play((t, b) => {
      for (const at of [0, 0.07, 0.14]) tone(b, 210, t + at, 0.05, { type: "square", gain: 0.05 });
      noise(b, t + 0.2, 0.3, { gain: 0.14, from: 900, to: 5200, q: 1.2 });
      notes(b, t + 0.42, [81, 77], 0.08, 0.2, { gain: 0.09 });
    }),
  toss: () => play((t, b) => (noise(b, t, 0.4, { gain: 0.14, from: 3800, to: 420, q: 1 }), tone(b, 95, t + 0.42, 0.14, { gain: 0.2, slide: 0.6 }))),
  unlucky: () =>
    play((t, b) => {
      noise(b, t, 0.3, { gain: 0.2, from: 5200, to: 700, q: 1.5 });
      notes(b, t + 0.04, [71, 65, 59], 0.13, 0.32, { type: "square", gain: 0.05 });
    }),
  lucky: () => play((t, b) => notes(b, t, [76, 80, 83, 88, 92], 0.06, 0.3, { type: "triangle", gain: 0.1 })),
  /** The lights go down: Blackout. */
  dark: () =>
    play((t, b) => {
      tone(b, 260, t, 0.75, { type: "sawtooth", gain: 0.06, slide: 0.2 });
      tone(b, 65, t + 0.1, 0.8, { gain: 0.24, slide: 0.7 });
    }),
  shuffle: () =>
    play((t, b) => {
      for (let i = 0; i < 9; i++) noise(b, t + i * 0.045, 0.05, { gain: 0.1, from: 2200 + i * 260, q: 1.2 });
    }),
  seven: () =>
    play((t, b) => {
      notes(b, t, [72, 76, 79, 84, 88, 91, 96], 0.08, 0.35, { type: "triangle", gain: 0.11 });
      for (const m of [72, 76, 79, 84]) tone(b, hz(m), t + 0.62, 0.9, { type: "triangle", gain: 0.07 });
      noise(b, t + 0.62, 0.9, { gain: 0.08, from: 7000, type: "highpass" });
    }),
  win: () =>
    play((t, b) => {
      [[67, 0], [72, 0.14], [76, 0.28], [79, 0.42], [76, 0.62], [79, 0.76]].forEach(([m, at]) => tone(b, hz(m), t + at, 0.24, { type: "square", gain: 0.05 }));
      for (const m of [60, 64, 67, 72, 84]) tone(b, hz(m), t + 0.92, 1.1, { type: "triangle", gain: 0.07 });
    }),
  turn: () => play((t, b) => notes(b, t, [81, 88], 0.11, 0.3, { gain: 0.09 })),
  chat: () => play((t, b) => tone(b, 760, t, 0.09, { gain: 0.06, slide: 1.5 })),
  dice: () =>
    play((t, b) => {
      for (let i = 0; i < 9; i++) noise(b, t + i * 0.055 + Math.random() * 0.02, 0.035, { gain: 0.2 - i * 0.012, from: 1800 + Math.random() * 2400, q: 3 });
    }),
  step: () => play((t, b) => tone(b, 420 + Math.random() * 60, t, 0.05, { type: "triangle", gain: 0.09, slide: 0.6 })),
  buy: () =>
    play((t, b) => {
      noise(b, t, 0.06, { gain: 0.18, from: 2500 });
      notes(b, t + 0.07, [84, 91], 0.09, 0.3, { type: "triangle", gain: 0.11 });
    }),
  jail: () =>
    play((t, b) => {
      for (const at of [0, 0.16, 0.32]) {
        noise(b, t + at, 0.1, { gain: 0.2, from: 500, q: 4 });
        tone(b, 110, t + at, 0.14, { type: "square", gain: 0.07 });
      }
    }),
  card: () =>
    play((t, b) => {
      noise(b, t, 0.18, { gain: 0.12, from: 5000, to: 900 });
      notes(b, t + 0.16, [76, 81, 85], 0.07, 0.22, { gain: 0.08 });
    }),
  build: () =>
    play((t, b) => {
      for (const at of [0, 0.13, 0.26]) {
        noise(b, t + at, 0.05, { gain: 0.24, from: 1500, q: 2 });
        tone(b, 150, t + at, 0.07, { type: "triangle", gain: 0.14, slide: 0.5 });
      }
    }),
  bid: () => play((t, b) => tone(b, hz(84), t, 0.12, { type: "square", gain: 0.05, slide: 1.3 })),
  sold: () =>
    play((t, b) => {
      tone(b, 130, t, 0.18, { type: "triangle", gain: 0.25, slide: 0.5 });
      noise(b, t, 0.09, { gain: 0.2, from: 900 });
      notes(b, t + 0.14, [79, 86], 0.08, 0.26, { gain: 0.09 });
    }),
  sad: () => play((t, b) => notes(b, t, [67, 66, 65, 60], 0.18, 0.34, { type: "sawtooth", gain: 0.045 })),

  // Ludo: Shadow Village (ADR-0038): wood, paper and steel.
  /** One square; the pitch climbs with every square of the walk. */
  hop: (n = 1) =>
    play((t, b) => {
      tone(b, hz(67 + n * 2), t, 0.09, { type: "triangle", gain: 0.12, slide: 0.8 });
      noise(b, t, 0.03, { gain: 0.07, from: 2200, q: 3 });
    }),
  /** A six: a drum and a shout of bells. */
  six: () => play((t, b) => (tone(b, 95, t, 0.3, { type: "triangle", gain: 0.3, slide: 0.5 }), notes(b, t + 0.04, [79, 84, 91], 0.07, 0.35, { type: "square", gain: 0.045 }))),
  /** Gone in smoke, and down on the first square. */
  vanish: () =>
    play((t, b) => {
      noise(b, t + 0.06, 0.4, { gain: 0.16, from: 600, to: 4200, q: 0.8 });
      tone(b, 130, t + 0.68, 0.22, { type: "triangle", gain: 0.28, slide: 0.5 });
      noise(b, t + 0.68, 0.1, { gain: 0.16, from: 900 });
    }),
  barrier: () => play((t, b) => (notes(b, t, [74, 81, 86], 0.06, 0.8, { gain: 0.07 }), noise(b, t, 0.4, { gain: 0.05, from: 5200, to: 1600, q: 2 }))),
  again: () => play((t, b) => (notes(b, t, [76, 76, 83], 0.09, 0.2, { type: "square", gain: 0.045 }), tone(b, 110, t, 0.18, { type: "triangle", gain: 0.24, slide: 0.6 }))),
  gong: () =>
    play((t, b) => {
      for (const [m, gain] of [[45, 0.2], [57, 0.1], [64.3, 0.06], [71.4, 0.04]]) tone(b, hz(m), t, 1.9, { gain });
      notes(b, t + 0.3, [72, 79, 84, 88], 0.08, 0.35, { type: "triangle", gain: 0.08 });
    }),
  /** The picture stops: a capture. */
  freeze: () => play((t, b) => (tone(b, 70, t, 0.5, { type: "sawtooth", gain: 0.16, slide: 0.6 }), noise(b, t, 0.28, { gain: 0.2, from: 5200, to: 500, q: 0.8 }), noise(b, t + 0.3, 0.2, { gain: 0.14, from: 600, to: 3400, q: 1 }))),
  /** One stroke through everything. */
  slash: () =>
    play((t, b) => {
      noise(b, t, 0.13, { gain: 0.34, from: 1800, to: 9000, q: 1.6 });
      tone(b, 2100, t + 0.04, 0.5, { gain: 0.05, slide: 1.2 });
      tone(b, 62, t + 0.09, 0.5, { gain: 0.34, slide: 0.5 });
    }),
  /** Paper folds, twice, and flutters off. */
  fold: () =>
    play((t, b) => {
      for (const at of [0, 0.13]) noise(b, t + at, 0.09, { gain: 0.2, from: 3200, to: 6400, q: 1.4 });
      for (let k = 0; k < 6; k++) noise(b, t + 0.3 + k * 0.12, 0.07, { gain: 0.09, from: 1500 + k * 180, q: 1.2 });
    }),
  /** Seven strokes of a wide brush, for the winner's sky. */
  paint: () =>
    play((t, b) => {
      tone(b, 55, t, 1.2, { gain: 0.2, slide: 1.5, attack: 0.3 });
      for (let k = 0; k < 7; k++) noise(b, t + 0.7 + k * 0.35, 0.3, { gain: 0.12, from: 700 + (k % 3) * 350, to: 2600, q: 0.9 });
    }),
  firework: () => play((t, b) => (noise(b, t, 0.5, { gain: 0.16, from: 2600, to: 160, type: "lowpass" }), noise(b, t + 0.12, 0.45, { gain: 0.05, from: 6800, type: "highpass" }))),
  arrive: () => play((t, b) => notes(b, t, [72, 79, 84, 88, 91], 0.07, 0.3, { type: "triangle", gain: 0.11 })),
  miss: () => play((t, b) => notes(b, t, [64, 60], 0.13, 0.2, { type: "triangle", gain: 0.07 })),

  // Wolf Moon.
  /** Night falls: a wolf, far off. */
  howl: () =>
    play((t, b) => {
      tone(b, 300, t, 0.55, { gain: 0.09, slide: 1.75, attack: 0.15 });
      tone(b, 525, t + 0.45, 1.3, { gain: 0.11, slide: 0.72, attack: 0.08 });
      tone(b, 532, t + 0.5, 1.2, { type: "triangle", gain: 0.03, slide: 0.72, attack: 0.1 });
      noise(b, t, 1.8, { gain: 0.03, from: 400, to: 900, q: 1 });
    }),
  /** A quiet morning: birds. */
  dawn: () =>
    play((t, b) => {
      for (const [at, m] of [[0, 96], [0.09, 100], [0.3, 98], [0.39, 103], [0.66, 100]]) tone(b, hz(m), t + at, 0.08, { gain: 0.05, slide: 1.25 });
      notes(b, t + 0.2, [72, 76, 79], 0.14, 0.6, { gain: 0.05 });
    }),
  /** Somebody did not wake up. */
  taken: () =>
    play((t, b) => {
      tone(b, 58, t, 1.1, { gain: 0.32, slide: 0.6 });
      notes(b, t + 0.1, [63, 62, 58], 0.26, 0.7, { type: "sawtooth", gain: 0.04 });
      noise(b, t, 0.7, { gain: 0.14, from: 1200, to: 90, type: "lowpass" });
    }),
  vote: () => play((t, b) => (tone(b, 520, t, 0.07, { type: "triangle", gain: 0.1, slide: 0.7 }), noise(b, t, 0.04, { gain: 0.08, from: 2600 }))),
  gavel: () =>
    play((t, b) => {
      for (const at of [0, 0.22]) {
        tone(b, 170, t + at, 0.14, { type: "triangle", gain: 0.3, slide: 0.45 });
        noise(b, t + at, 0.06, { gain: 0.24, from: 1400, q: 2 });
      }
    }),
  shot: () =>
    play((t, b) => {
      noise(b, t, 0.4, { gain: 0.36, from: 4200, to: 200, type: "lowpass" });
      tone(b, 120, t, 0.25, { type: "square", gain: 0.1, slide: 0.35 });
    }),
  /** The last seconds of a night or a vote. */
  heart: () => play((t, b) => (tone(b, 62, t, 0.12, { gain: 0.28, slide: 0.7 }), tone(b, 56, t + 0.18, 0.14, { gain: 0.2, slide: 0.7 }))),
  tap: () => play((t, b) => tone(b, 640, t, 0.05, { type: "triangle", gain: 0.07 })),
  flip: () => play((t, b) => (noise(b, t, 0.2, { gain: 0.14, from: 700, to: 4200, q: 0.7 }), tone(b, hz(76), t + 0.17, 0.35, { gain: 0.06 }))),

  // Candlewick Poker (ADR-0035): cards slammed on wood, and bells and glass for the magic.
  /** n cards hit the table. */
  slam: (n = 1) =>
    play((t, b) => {
      tone(b, 105, t, 0.2, { type: "triangle", gain: 0.2 + n * 0.03, slide: 0.5 });
      noise(b, t, 0.07, { gain: 0.16 + n * 0.02, from: 1700, q: 1.4 });
    }),
  /** What the throw was, from a single (0) to a royal flush (8). */
  thrown: (kind, highest = false) =>
    play((t, b) => {
      const bells = (list, gap, dur, gain = 0.07) => notes(b, t, list, gap, dur, { type: "triangle", gain });
      if (highest) return void (bells([64, 71, 76, 83, 88], 0.09, 0.9), tone(b, 82, t, 1.2, { gain: 0.16, slide: 0.8 }));
      [
        () => {},
        () => bells([79, 83], 0.09, 0.3),
        () => bells([76, 79, 84], 0.12, 0.5),
        () => bells([72, 74, 76, 79, 84], 0.325, 0.5, 0.09),
        () => (bells([69, 76, 81, 85, 88, 93], 0.16, 0.7), noise(b, t, 1.9, { gain: 0.05, from: 5200, to: 1500, q: 0.8 })),
        () => (bells([60, 64, 67, 72, 76, 79], 0.15, 0.5, 0.09), tone(b, 98, t + 1.85, 0.4, { type: "triangle", gain: 0.24, slide: 0.6 })),
        () => {
          bells([57, 60, 64, 69], 0.28, 1, 0.09);
          noise(b, t + 0.9, 1.2, { gain: 0.07, from: 300, to: 3800, q: 1 });
          tone(b, 70, t + 2.13, 0.9, { gain: 0.34, slide: 0.45 });
          noise(b, t + 2.13, 0.8, { gain: 0.26, from: 2600, to: 120, type: "lowpass" });
        },
        () => {
          for (let k = 0; k < 11; k++) tone(b, 1900 - k * 60, t + k * 0.15, 0.5, { gain: 0.04, slide: 0.35 });
          bells([69, 73, 76, 81, 85, 88, 93], 0.3, 0.9, 0.08);
          tone(b, 74, t + 2.2, 0.8, { gain: 0.3, slide: 0.5 });
        },
        () => {
          // The stars light up, the dragon steps out, and the table stands up for it.
          bells([64, 68, 71, 76, 80, 83], 0.27, 1.1, 0.07);
          tone(b, 62, t + 2.1, 1.6, { type: "sawtooth", gain: 0.1, slide: 1.7, attack: 0.3 });
          noise(b, t + 2.1, 1.8, { gain: 0.14, from: 240, to: 1100, q: 1.2 });
          for (const at of [3.7, 4.95, 6.2]) noise(b, t + at, 0.8, { gain: 0.18, from: 900, to: 2600, q: 0.8 });
          for (const [i, m] of [64, 68, 71, 76, 80, 83, 88].entries()) tone(b, hz(m), t + 6.55 + i * 0.07, 1.4, { type: "triangle", gain: 0.07 });
        },
      ][kind]?.();
    }),
  /** Passed: a wand on the rim, twice. */
  tapped: () =>
    play((t, b) => {
      for (const at of [0.3, 0.42]) tone(b, 640, t + at, 0.06, { type: "triangle", gain: 0.12, slide: 0.7 });
    }),
  /** The trick goes up in smoke. */
  swept: () => play((t, b) => (noise(b, t, 0.75, { gain: 0.12, from: 500, to: 3600, q: 1 }), noise(b, t + 0.6, 0.5, { gain: 0.14, from: 2400, to: 300, type: "lowpass" }))),
  /** Snuff hops to whoever leads. */
  hops: () =>
    play((t, b) => {
      for (const at of [0, 0.3, 0.6]) tone(b, 430, t + at, 0.13, { type: "triangle", gain: 0.1, slide: 1.8 });
    }),
  /** One card left. */
  lastCard: () =>
    play((t, b) => {
      notes(b, t, [76, 75, 76, 83], 0.16, 0.5, { type: "square", gain: 0.045 });
      tone(b, 62, t, 1, { gain: 0.2, slide: 0.8 });
    }),
};

// ---------- background music ----------

// Four bars of eighth notes each. `lamps` is a late lounge with a swung brush; `tycoon` is brighter;
// `ludo` skips along on wooden bars; `poker` is a slow night in the library; Wolf Moon has a night (no drums, a low drone, crickets) and a day.
const THEMES = {
  lamps: {
    bpm: 84,
    swing: 0.62,
    bars: [
      { bass: [38, 41, 45, 44], chord: [65, 69, 72, 76] },
      { bass: [43, 47, 50, 49], chord: [65, 69, 71, 76] },
      { bass: [36, 40, 43, 46], chord: [64, 67, 71, 74] },
      { bass: [45, 49, 52, 39], chord: [61, 65, 67, 73] },
    ],
    stabs: [0, 3],
    tune: [74, 76, 77, 81, 84, 81, 79, 76],
  },
  tycoon: {
    bpm: 104,
    swing: 0.52,
    bars: [
      { bass: [36, 43, 36, 43], chord: [64, 67, 72] },
      { bass: [33, 40, 33, 40], chord: [64, 69, 72] },
      { bass: [41, 48, 41, 48], chord: [65, 69, 72] },
      { bass: [43, 50, 43, 47], chord: [62, 67, 71] },
    ],
    stabs: [1, 3, 5, 7],
    tune: [72, 76, 79, 81, 79, 76, 74, 84],
  },
  ludo: {
    bpm: 118,
    swing: 0.58,
    bars: [
      { bass: [41, 48, 45, 48], chord: [69, 72, 77] },
      { bass: [46, 53, 50, 53], chord: [70, 74, 77] },
      { bass: [48, 55, 52, 55], chord: [67, 72, 76] },
      { bass: [41, 48, 45, 43], chord: [69, 72, 77] },
    ],
    stabs: [1, 5],
    tune: [77, 81, 84, 86, 84, 81, 79, 89],
    voice: "sine",
  },
  poker: {
    bpm: 72,
    swing: 0.5,
    bars: [
      { bass: [40, 47, 52, 47], chord: [64, 67, 71] },
      { bass: [36, 43, 48, 43], chord: [64, 67, 72] },
      { bass: [45, 52, 57, 52], chord: [64, 69, 72] },
      { bass: [35, 42, 47, 42], chord: [63, 66, 71] },
    ],
    stabs: [2, 5],
    tune: [76, 79, 83, 81, 78, 88, 86, 83],
    voice: "sine",
    drums: false,
    drone: true,
  },
  wolfNight: {
    bpm: 58,
    swing: 0.5,
    bars: [
      { bass: [33, 33, 40, 33], chord: [57, 60, 64] },
      { bass: [29, 29, 36, 29], chord: [57, 60, 65] },
      { bass: [31, 31, 38, 31], chord: [55, 58, 62] },
      { bass: [28, 28, 35, 34], chord: [56, 59, 64] },
    ],
    stabs: [],
    tune: [69, 72, 76, 75, 71, 68],
    drums: false,
    drone: true,
    crickets: true,
  },
  wolfDay: {
    bpm: 92,
    swing: 0.56,
    bars: [
      { bass: [38, 45, 38, 45], chord: [62, 65, 69] },
      { bass: [36, 43, 36, 43], chord: [64, 67, 72] },
      { bass: [34, 41, 34, 41], chord: [62, 65, 70] },
      { bass: [33, 40, 33, 37], chord: [61, 64, 69] },
    ],
    stabs: [2, 3, 6],
    tune: [74, 77, 81, 79, 76, 73, 69],
    voice: "triangle",
    drums: false,
  },
};

function schedule() {
  const music = THEMES[theme];
  if (!music || !ctx || ctx.state !== "running") return;
  const beat = 60 / music.bpm;
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05; // after a pause, start from now
  while (next < ctx.currentTime + 0.3) {
    const eighth = step % 8;
    const bar = music.bars[Math.floor(step / 8) % music.bars.length];
    const t = next;
    const b = out.music;
    if (eighth % 2 === 0) tone(b, hz(bar.bass[eighth / 2]), t, beat * 0.9, { type: "triangle", gain: 0.075, attack: 0.012 });
    const long = theme === "lamps";
    if (music.stabs.includes(eighth)) for (const m of bar.chord) tone(b, hz(m), t, long ? beat * 1.6 : beat * 0.35, { type: long ? "sine" : (music.voice ?? "triangle"), gain: 0.018, attack: long ? 0.02 : 0.006 });
    if (music.drums !== false) noise(b, t, eighth % 4 === 2 ? 0.14 : 0.04, { gain: eighth % 4 === 2 ? 0.03 : 0.012, from: 6500, type: "highpass" });
    // A held chord under the night, and now and then a cricket.
    if (music.drone && eighth === 0) for (const m of bar.chord) tone(b, hz(m - 12), t, beat * 4.2, { gain: 0.022, attack: beat });
    if (music.crickets && eighth === 5 && Math.random() < 0.7) for (let i = 0; i < 4; i++) tone(b, 4300, t + i * 0.055, 0.035, { gain: 0.006 });
    // A few notes of tune, only in some bars, so that the loop does not wear out.
    if (Math.floor(step / 32) % 2 === 1 && eighth % 2 === 0 && Math.random() < 0.55) {
      const m = music.tune[Math.floor(Math.random() * music.tune.length)];
      tone(b, hz(m), t, music.drone ? beat * 2 : beat * 0.8, { gain: 0.028, attack: 0.01 });
      tone(b, hz(m + 12), t, beat * 0.25, { gain: 0.008 });
    }
    next += beat * (eighth % 2 === 0 ? music.swing : 1 - music.swing);
    step++;
  }
}

/** Turns the music down while somebody is talking, or the microphone is open. */
export function duck(on) {
  if (on === ducked) return;
  ducked = on;
  if (out) out.music.gain.setTargetAtTime(on ? MUSIC / 4 : MUSIC, ctx.currentTime, 0.15);
}

/** Play a game's music, or nothing (null). Safe to call again with the same theme. */
export function music(name) {
  const wanted = settings.get("arcade.music") && THEMES[name] ? name : null;
  if (wanted === theme) return;
  theme = wanted;
  clearInterval(timer);
  timer = 0;
  if (!theme || !audio()) return;
  step = 0;
  next = 0;
  timer = setInterval(schedule, 80);
}
