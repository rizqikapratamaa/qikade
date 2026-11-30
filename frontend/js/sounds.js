// Optional UI sounds, synthesized with WebAudio (no audio files). Off by default (ADR-0023).
// Never imported by the player page, so nothing plays while a game is running.

import * as settings from "./settings.js";

let ctx = null;

function audio() {
  if (!settings.get("sounds")) return null;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, start, dur, { type = "square", gain = 0.05, slide = 0 } = {}) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sounds = {
  tick: () => tone(1400, 0, 0.03, { gain: 0.025 }),
  insert: () => tone(140, 0, 0.09, { type: "triangle", gain: 0.12, slide: 0.6 }),
  power: () => {
    tone(523, 0, 0.08, { gain: 0.04 });
    tone(784, 0.08, 0.14, { gain: 0.04 });
  },
  login: () => {
    tone(392, 0, 0.07, { gain: 0.035 });
    tone(587, 0.07, 0.07, { gain: 0.035 });
    tone(880, 0.14, 0.12, { gain: 0.035 });
  },
};
