// Particle effects for the arcade (ADR-0029): lamp sparks, coins, a blown fuse, confetti. One canvas over
// the page, drawn only while something is in the air: when the last particle dies the loop stops. Never
// imported by the player page (ADR-0020). Nothing moves with reduced motion.

import * as settings from "./settings.js";

const MAX = 700;
const LAMP = ["#ffd27a", "#fff1cc", "#ff9d4d"];
const CONFETTI = ["#ff6a3d", "#ffd27a", "#74e0a2", "#5cc8f0", "#eaa2ee", "#b3a4ff"];

let canvas = null;
let pen = null;
let parts = [];
let frame = 0;
let before = 0;
const glows = new Map(); // colour -> a soft dot, drawn once

const quiet = () => settings.reducedMotion() || document.hidden;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** The middle of a node (or a point as given), in viewport pixels. null when it is not on screen. */
function point(at) {
  if (!at) return null;
  if (at instanceof Element) {
    const r = at.getBoundingClientRect();
    return r.width || r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }
  return at;
}

function glow(color) {
  let sprite = glows.get(color);
  if (!sprite) {
    sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const g = sprite.getContext("2d");
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, "#fff");
    fill.addColorStop(0.18, color);
    fill.addColorStop(0.45, `${color}55`);
    fill.addColorStop(1, `${color}00`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    glows.set(color, sprite);
  }
  return sprite;
}

function layer() {
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.className = "fx";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    pen = canvas.getContext("2d");
  }
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(innerWidth * ratio);
  const h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  canvas.hidden = false;
}

function add(particle) {
  if (parts.length >= MAX) parts.shift();
  parts.push({ vx: 0, vy: 0, gravity: 0, drag: 1, age: 0, life: 1, size: 6, angle: 0, spin: 0, shape: "glow", color: LAMP[0], wait: 0, ...particle });
}

function run() {
  layer();
  if (frame) return;
  before = performance.now();
  frame = requestAnimationFrame(draw);
}

function draw(now) {
  const dt = Math.min(0.05, (now - before) / 1000);
  before = now;
  pen.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.age < p.life);
  for (const p of parts) {
    if (p.wait > 0) {
      p.wait -= dt;
      continue;
    }
    p.age += dt;
    const t = Math.min(1, p.age / p.life);
    if (p.to) {
      // A flight from here to there, on an arc: coins to the bank.
      const e = t * t * (3 - 2 * t);
      p.x = p.from.x + (p.to.x - p.from.x) * e;
      p.y = p.from.y + (p.to.y - p.from.y) * e - Math.sin(Math.PI * t) * p.arc;
    } else {
      const k = p.drag ** (dt * 60);
      p.vx *= k;
      p.vy = p.vy * k + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    p.angle += p.spin * dt;
    shape(p, t);
  }
  if (parts.length) frame = requestAnimationFrame(draw);
  else {
    frame = 0;
    canvas.hidden = true;
  }
}

function shape(p, t) {
  const fade = t < 0.6 ? 1 : (1 - t) / 0.4;
  pen.save();
  pen.translate(p.x, p.y);
  pen.globalAlpha = Math.max(0, fade);
  if (p.shape === "glow") {
    pen.globalCompositeOperation = "lighter";
    const s = p.size * (1 - t * 0.4) * 2;
    pen.drawImage(glow(p.color), -s, -s, s * 2, s * 2);
  } else if (p.shape === "streak") {
    pen.globalCompositeOperation = "lighter";
    pen.strokeStyle = p.color;
    pen.lineWidth = p.size * (1 - t) + 1;
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(-p.vx * 0.05, -p.vy * 0.05);
    pen.stroke();
  } else if (p.shape === "smoke") {
    pen.globalAlpha = 0.28 * (1 - t);
    pen.fillStyle = p.color;
    pen.beginPath();
    pen.arc(0, 0, p.size * (0.6 + t * 1.8), 0, Math.PI * 2);
    pen.fill();
  } else if (p.shape === "ring") {
    pen.strokeStyle = p.color;
    pen.lineWidth = 5 * (1 - t) + 1;
    pen.beginPath();
    pen.arc(0, 0, p.size * (0.2 + t), 0, Math.PI * 2);
    pen.stroke();
  } else if (p.shape === "coin") {
    pen.scale(Math.max(0.15, Math.abs(Math.cos(p.angle))), 1);
    pen.fillStyle = "#ffd27a";
    pen.strokeStyle = "#a57f33";
    pen.lineWidth = 2;
    pen.beginPath();
    pen.arc(0, 0, p.size, 0, Math.PI * 2);
    pen.fill();
    pen.stroke();
  } else if (p.shape === "bolt") {
    pen.globalCompositeOperation = "lighter";
    pen.lineCap = pen.lineJoin = "round";
    pen.beginPath();
    p.path.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    for (const [width, color, alpha] of [[5, p.color, 0.25], [2.6, p.color, 0.7], [1, "#fff", 1]]) {
      pen.globalAlpha = alpha * (1 - t);
      pen.strokeStyle = color;
      pen.lineWidth = p.size * width * (1 - t * 0.6);
      pen.stroke();
    }
  } else {
    pen.rotate(p.angle);
    pen.fillStyle = p.color;
    if (p.shape === "shard") {
      pen.beginPath();
      pen.moveTo(0, -p.size);
      pen.lineTo(p.size * 0.5, p.size * 0.7);
      pen.lineTo(-p.size * 0.6, p.size * 0.3);
      pen.fill();
    } else pen.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.angle * 1.7)) + 1);
  }
  pen.restore();
}

function spray(o, count, options) {
  const { colors = LAMP, speed = [80, 260], life = [0.5, 1.1], size = [4, 9], gravity = 260, drag = 0.95, shape: kind = "glow", up = 0, wait = 0, spin = [-8, 8] } = options;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(...speed);
    add({ x: o.x + rand(-4, 4), y: o.y + rand(-4, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, gravity, drag, life: rand(...life), size: rand(...size), color: pick(colors), shape: kind, spin: rand(...spin), angle: rand(0, 6), wait });
  }
}

/** Do something with where `at` is, if anything may move. */
function from(at, fn) {
  if (quiet()) return;
  const o = point(at);
  if (!o) return;
  fn(o);
  run();
}

/** Empty the air at once: whoever this was for has left the room. */
export function clear() {
  parts = [];
}

/** A few warm sparks: a lamp lights, a number lands. */
export const sparks = (at, count = 16, colors = LAMP) => from(at, (o) => spray(o, count, { colors, speed: [40, 170], gravity: -40, size: [3, 7] }));

/** A lamp lights: a flare, a ring and embers that drift up. */
export const lamp = (at) =>
  from(at, (o) => {
    add({ x: o.x, y: o.y, life: 0.5, size: 26, color: "#ffd27a" });
    add({ x: o.x, y: o.y, life: 0.55, size: 34, color: "#ffd27a", shape: "ring" });
    spray(o, 22, { speed: [60, 200], gravity: -90, drag: 0.9, size: [2, 6], life: [0.6, 1.3] });
  });

/** The fuse blows: a red flash, shards and smoke. */
export const blown = (at) =>
  from(at, (o) => {
    add({ x: o.x, y: o.y, life: 0.45, size: 70, color: "#ff4d4d" });
    spray(o, 34, { colors: ["#ff4d4d", "#ff8d98", "#8b1e2b"], shape: "shard", speed: [140, 420], gravity: 700, size: [6, 13] });
    spray(o, 14, { colors: ["#ffd27a", "#ff6a3d"], shape: "streak", speed: [260, 520], gravity: 300, size: [2, 4], life: [0.25, 0.5] });
    spray(o, 9, { colors: ["#c4bbb0"], shape: "smoke", speed: [10, 50], gravity: -70, size: [12, 22], life: [1, 1.7] });
  });

/** Electricity: a spare fuse takes the hit, or a Surge lands. */
export const zap = (at, color = "#5cc8f0") =>
  from(at, (o) => {
    add({ x: o.x, y: o.y, life: 0.4, size: 44, color });
    add({ x: o.x, y: o.y, life: 0.5, size: 60, color, shape: "ring" });
    spray(o, 30, { colors: [color, "#ffffff"], shape: "streak", speed: [200, 560], gravity: 0, drag: 0.86, size: [2, 5], life: [0.25, 0.6] });
  });

/** A ring that closes the matter: Lock. */
export const ring = (at, color = "#5cc8f0") =>
  from(at, (o) => {
    for (let i = 0; i < 3; i++) add({ x: o.x, y: o.y, life: 0.6, size: 46 + i * 18, color, shape: "ring", wait: i * 0.1 });
    spray(o, 16, { colors: [color], speed: [40, 120], gravity: 0, size: [3, 6] });
  });

/** Coins fly from one place to another. */
export function coins(source, target, count = 14) {
  if (quiet()) return;
  const a = point(source);
  const b = point(target);
  if (!a || !b) return;
  for (let i = 0; i < count; i++) {
    const start = { x: a.x + rand(-24, 24), y: a.y + rand(-16, 16) };
    add({ x: start.x, y: start.y, from: start, to: b, arc: rand(40, 150), life: rand(0.6, 0.95), size: rand(6, 9), shape: "coin", spin: rand(6, 14), wait: i * 0.035 });
  }
  add({ x: b.x, y: b.y, life: 0.5, size: 36, color: "#ffd27a", wait: 0.75 });
  run();
}

/** Dust and chips: something was built. */
export const dust = (at) =>
  from(at, (o) => {
    spray(o, 10, { colors: ["#c4bbb0"], shape: "smoke", speed: [20, 80], gravity: -20, size: [6, 12], life: [0.6, 1] });
    spray(o, 18, { colors: ["#74e0a2", "#ffd27a", "#f7efd9"], shape: "rect", speed: [80, 220], up: 120, gravity: 600, size: [5, 9] });
  });

/** Paper from above, for a winner. */
export function confetti(seconds = 3) {
  if (quiet()) return;
  const count = Math.round(seconds * 90);
  for (let i = 0; i < count; i++) {
    add({ x: rand(0, innerWidth), y: -20, vx: rand(-60, 60), vy: rand(60, 200), gravity: 80, drag: 0.995, life: rand(2.6, 4.2), size: rand(7, 13), color: pick(CONFETTI), shape: "rect", spin: rand(-7, 7), angle: rand(0, 6), wait: rand(0, seconds * 0.7) });
  }
  run();
}

/** Seven lamps, or a night won: bursts one after another. */
export function fireworks(times = 5) {
  if (quiet()) return;
  for (let i = 0; i < times; i++) {
    const o = { x: rand(innerWidth * 0.15, innerWidth * 0.85), y: rand(innerHeight * 0.15, innerHeight * 0.55) };
    const color = pick(CONFETTI);
    const wait = i * 0.28;
    add({ x: o.x, y: o.y, life: 0.5, size: 50, color, wait });
    spray(o, 46, { colors: [color, "#fff1cc"], speed: [90, 330], gravity: 150, drag: 0.94, size: [3, 7], life: [0.8, 1.5], wait });
  }
  run();
}

// ---------- Seven Lamps (ADR-0033): the same air, aimed ----------

/** One widening ring. */
export const pulse = (at, color, size = 90) => from(at, (o) => add({ x: o.x, y: o.y, life: 0.55, size, color, shape: "ring" }));

/** A burst of one kind of thing: "streak" sparks, "shard" glass or "rect" paper. */
export const burst = (at, shape, count, colors, { speed = 260, up = 0, life = 0.7, size = 3, gravity = 700, wait = 0 } = {}) =>
  from(at, (o) => spray(o, count, { colors, shape, up, gravity, wait, drag: 0.98, speed: [speed * 0.35, speed * 1.2], life: [life * 0.6, life * 1.3], size: [size * 0.6, size * 1.4] }));

/** A flash of lightning between two places. `jag` is how far it strays from the straight line. */
export function bolt(source, target, color, { size = 3, jag = 34 } = {}) {
  if (quiet()) return;
  const a = point(source);
  const b = point(target);
  if (!a || !b) return;
  const n = 11;
  const path = Array.from({ length: n + 1 }, (_, i) => {
    const off = i % n ? jag / 2 : 0; // it starts and ends where it should
    return [a.x + ((b.x - a.x) * i) / n + rand(-off, off), a.y + ((b.y - a.y) * i) / n + rand(-off, off)];
  });
  add({ x: 0, y: 0, path, size, color, life: 0.28, shape: "bolt" });
  run();
}

/** Drops of light that run from one place to another: points on their way. */
export function stream(source, target, color, count = 10, { life = 0.45, wait = 0 } = {}) {
  if (quiet()) return;
  const a = point(source);
  const b = point(target);
  if (!a || !b) return;
  for (let i = 0; i < count; i++) {
    const start = { x: a.x + rand(-6, 6), y: a.y + rand(-6, 6) };
    add({ x: start.x, y: start.y, from: start, to: b, arc: rand(-10, 70), life: rand(life, life + 0.2), size: 8, color, wait: wait + i * 0.03 });
  }
  run();
}
