// Everything drawn: icons, generated cartridge labels, and a tiny original game used as the
// emulator stand-in, so save states in the prototype hold a real position and a real picture.

export function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
const rnd = (seed, i) => (hash(`${seed}:${i}`) % 1000) / 1000;

const P = (d, x = "") => `<path d="${d}" ${x}/>`;
const ICONS = {
  search: `<circle cx="11" cy="11" r="6.5"/>${P("M16 16l4.5 4.5")}`,
  pause: P("M8 5v14M16 5v14", 'stroke-width="3.4"'),
  play: P("M7 4.5l12 7.5-12 7.5z", 'fill="currentColor"'),
  ff: P("M3.5 6l8 6-8 6zM12.5 6l8 6-8 6z", 'fill="currentColor"'),
  save: P("M12 3.5v10M8 9.8l4 4 4-4M4.5 15.5v5h15v-5"),
  load: P("M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"),
  full: P("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"),
  dots: `<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>`,
  star: P("M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"),
  shelf: P("M4 5h4v9H4zM10 3h4v11h-4zM16 6h4v8h-4zM2.5 18.5h19"),
  stack: P("M4 5h16v3.6H4zM4 10.2h16v3.6H4zM4 15.4h16V19H4z"),
  sort: P("M7 5v14l-3-3m3 3l3-3M13 6h8M13 12h6M13 18h4"),
  user: `<circle cx="12" cy="8" r="3.8"/>${P("M4.5 20c1-4 4-5.6 7.5-5.6s6.5 1.6 7.5 5.6")}`,
  back: P("M15 5l-7 7 7 7"),
  next: P("M9 5l7 7-7 7"),
  close: P("M6 6l12 12M18 6L6 18"),
  check: P("M5 12.5l4.5 4.5L19 7.5", 'stroke-width="2.8"'),
  power: P("M12 3v8M7.2 6.3a7.5 7.5 0 1 0 9.6 0"),
  swap: P("M7 4v14l-3-3m3 3l3-3M17 20V6l-3 3m3-3l3 3"),
  sound: `${P("M4 9h4l5-4v14l-5-4H4z", 'fill="currentColor"')}${P("M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12")}`,
  book: P("M4 5.5c3-1.2 5.5-1 8 .7 2.5-1.7 5-1.9 8-.7v13c-3-1.2-5.5-1-8 .7-2.5-1.7-5-1.9-8-.7zM12 6.2v13"),
  share: P("M12 15V3.5M8 7l4-4 4 4M6 11H5v9.5h14V11h-1"),
  alert: P("M12 4v10M12 18.5v.5", 'stroke-width="3"'),
  cloud: P("M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.5a4 4 0 0 1-.5 8z"),
  trash: P("M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"),
  scan: P("M4 12a8 8 0 0 1 14-5.3M20 4v4.5h-4.5M20 12a8 8 0 0 1-14 5.3M4 20v-4.5h4.5"),
  gear: `${P("M4 7h10M18 7h2M4 17h4M12 17h8")}<circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>`,
  exit: P("M14 4H5v16h9M10 12h11M17 8l4 4-4 4"),
};
export const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;

export const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path class="mark-body" d="M7 4h13l5 5v17a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4z"/><rect class="mark-label" x="10" y="8" width="11" height="8.5" rx="1.2"/><path class="mark-grip" d="M11.5 21.5v3M14.5 21.5v3M17.5 21.5v3M20.5 21.5v3" stroke-width="1.6" stroke-linecap="round"/></svg>`;

/** Printed label art. The ROM id seeds it, so a game always gets the same picture on every device. */
export function labelArt(seed) {
  const r = (i) => rnd(seed, i), k = Math.floor(r(1) * 7), ink = "#231c16", ac = "var(--accent)", hi = ["#e8b04a", "#e0573d", "#3f8f86", "#6a5acd", "#f3ecdf"][Math.floor(r(2) * 5)], bg = ["var(--accent)", "#f0cf8e", "#9fc9c2", "#e9a58c", "#2f3550"][Math.floor(r(4) * 5)];
  const x = 25 + r(3) * 50, art = [
    () => `<circle cx="${x}" cy="34" r="19" fill="${hi}"/>${[36, 42, 48, 54].map((y, i) => `<rect y="${y}" width="100" height="${2 + i}" fill="${ac}"/>`).join("")}`,
    () => `<path d="M${x - 60} 62l40-${26 + r(6) * 18} 16 14 24-${22 + r(7) * 18} 46 ${40 + r(8) * 14}v12z" fill="${ink}"/><path d="M0 60V50l30-14 26 16 24-12 20 10v10z" fill="${hi}"/>`,
    () => Array.from({ length: 9 }, (_, i) => `<rect x="${i * 12 - 2}" y="${12 + r(i + 9) * 30}" width="10" height="60" fill="${i % 3 === 1 ? hi : ink}"/>`).join(""),
    () => [18, 30, 42, 54].map((y, i) => `<path d="M-10 ${y}q10-9 20 0t20 0 20 0 20 0 20 0 20 0" fill="none" stroke="${i % 2 ? hi : ink}" stroke-width="5"/>`).join(""),
    () => Array.from({ length: 12 }, (_, i) => `<path d="M${x} 62L${x + Math.cos((i * Math.PI) / 11) * 110} ${62 - Math.sin((i * Math.PI) / 11) * 110}L${x + Math.cos(((i + 0.5) * Math.PI) / 11) * 110} ${62 - Math.sin(((i + 0.5) * Math.PI) / 11) * 110}z" fill="${i % 2 ? hi : ink}"/>`).join(""),
    () => `<circle cx="${x}" cy="30" r="13" fill="${ink}"/>${[20, 28].map((q, i) => `<ellipse cx="${x}" cy="30" rx="${q * 1.5}" ry="${q * 0.5}" fill="none" stroke="${i ? ink : hi}" stroke-width="3" transform="rotate(${-20 + r(5) * 40} ${x} 30)"/>`).join("")}`,
    () => Array.from({ length: 8 }, (_, i) => `<rect x="${i * 13}" y="${54 - i * 6}" width="13" height="60" fill="${i % 2 ? ink : hi}"/>`).join(""),
  ][k]();
  return `<svg class="art" viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="60" fill="${bg}"/>${art}</svg>`;
}

// ---------- the stand-in game ----------
const PALS = [
  { sky: ["#1b1540", "#3a2563", "#7a3b74", "#d8685c"], far: "#2b1d4e", mid: "#1a1233", ground: "#0f0a20", edge: "#e58a4f", light: "#ffd77a", type: "town", star: 1 },
  { sky: ["#0d3b57", "#1c6680", "#59a6a2", "#f0c987"], far: "#17536b", mid: "#0c3247", ground: "#e0b36c", edge: "#fff0c4", light: "#fff2b0", type: "sea" },
  { sky: ["#101a1f", "#1d3230", "#345344", "#7b8f55"], far: "#1b302d", mid: "#0f1f1d", ground: "#0a1413", edge: "#a7c26a", light: "#ffe58a", type: "wood", star: 1 },
  { sky: ["#6cc4e8", "#94d8ec", "#c4ecee", "#fdf3d0"], far: "#7bb6a6", mid: "#3d8a72", ground: "#7a4b2e", edge: "#8fd05b", light: "#fff", type: "wood" },
  { sky: ["#2a2f4a", "#4c5678", "#8a92ac", "#e2e4ea"], far: "#66708f", mid: "#39415f", ground: "#f2f4f8", edge: "#b9c6dc", light: "#ffd77a", type: "town" },
];
const GBPAL = { sky: ["#c4cf5a", "#c4cf5a", "#b4c04c", "#a3b03f"], far: "#8b9a35", mid: "#4f6227", ground: "#26351a", edge: "#8b9a35", light: "#dfe88a", type: "town", hero: ["#26351a", "#dfe88a", "#4f6227", "#26351a"] };
// The hero walks through a new region every 420 steps, so save pictures are easy to tell apart.
export const pal = (g, x = 0) => (g.sys === "gb" ? GBPAL : PALS[((g.id === "gba-0" ? 3 : g.seed % 5) + Math.floor(x / 420)) % PALS.length]);

const HERO = ["..1111...", ".111111..", ".1122221.", "..22222..", "...22....", ".333333..", "33333333.", "3.3333.44", "2.3333.44", "..3333...", "..4..4...", ".44..44.."];
export const LAMPS = Array.from({ length: 8 }, (_, i) => 190 + i * 210);

export function draw(ctx, w, h, s, g) {
  const p = pal(g, s.x), R = (c, x, y, a, b) => ((ctx.fillStyle = c), ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(a), Math.ceil(b)));
  const gy = Math.round(h * 0.8), cam = Math.max(0, s.x - w * 0.4), seed = g.seed % 97;
  const disc = (c, cx, cy, r) => { for (let y = -r; y <= r; y++) { const q = Math.floor(Math.sqrt(r * r - y * y)); R(c, cx - q, cy + y, q * 2, 1); } };
  p.sky.forEach((c, i) => R(c, 0, (gy * i) / 4, w, gy / 4 + 1));
  for (let i = 1; i < 4; i++) for (let x = 0; x < w; x += 4) { R(p.sky[i], x, (gy * i) / 4 - 2, 2, 1); R(p.sky[i], x + 2, (gy * i) / 4 - 4, 1, 1); }
  if (p.star) for (let i = 0; i < 34; i++) R(p.light, (((rnd(seed, i) * w - cam * 0.05) % w) + w) % w, rnd(seed, i + 50) * gy * 0.5, 1, 1);
  disc(p.light, Math.round(w * 0.74 - cam * 0.03), Math.round(h * 0.24), Math.round(h * 0.09));
  for (let x = 0; x < w; x += 2) { const q = (x + cam * 0.2) / 30 + seed; R(p.far, x, gy - h * 0.24 - Math.sin(q) * h * 0.07 - Math.sin(q * 2.7) * h * 0.03, 2, h); }
  const bw = 26, c2 = cam * 0.5;
  for (let i = Math.floor(c2 / bw) - 1; i < (c2 + w) / bw + 1; i++) {
    const v = rnd(seed, i + 100), x = i * bw - c2, bh = h * (0.12 + v * 0.26);
    if (p.type === "town") {
      R(p.mid, x, gy - bh, bw - 3, bh);
      if (v > 0.6) R(p.mid, x + 6, gy - bh - 6, 5, 6);
      for (let a = 0; a < 3; a++) for (let b = 0; b < bh / 9 - 1; b++) if (rnd(seed, i * 31 + a * 7 + b) > 0.62) R(p.light, x + 4 + a * 6, gy - bh + 5 + b * 9, 3, 4);
    } else if (p.type === "wood") {
      for (let k = 0; k < 3; k++) for (let y = 0; y < bh / 2.4; y++) R(p.mid, x + 11 - y * 0.42, gy - bh + k * (bh / 4) + y, y * 0.84 + 1, 1);
      R(p.mid, x + 10, gy - 9, 3, 9);
    } else {
      R(p.mid, 0, gy - h * 0.12, w, h * 0.12);
      if (v > 0.72) { R(p.ground, x, gy - h * 0.12 - 3, 20, 5); R(p.ground, x + 9, gy - h * 0.12 - 22, 2, 20); for (let y = 0; y < 14; y++) R(p.light, x + 12, gy - h * 0.12 - 20 + y, y * 0.7, 1); }
      R(p.sky[2], x + v * 20, gy - h * 0.05 - v * 6, 9, 1);
    }
  }
  R(p.ground, 0, gy, w, h);
  R(p.edge, 0, gy, w, 3);
  for (let i = Math.floor(cam / 16); i < (cam + w) / 16; i++) { const v = rnd(seed, i + 900); R(p.edge, i * 16 - cam + v * 10, gy + 8 + v * 14, 5, 2); if (v > 0.6) R(p.edge, i * 16 - cam, gy - 3, 2, 3); }
  LAMPS.forEach((lx) => {
    const x = lx - cam, on = s.x >= lx;
    if (x < -20 || x > w + 20) return;
    if (on) { ctx.globalAlpha = 0.22; disc(p.light, x + 1, gy - 32, 15); ctx.globalAlpha = 1; }
    R(p.hero ? p.ground : "#0b0812", x, gy - 28, 3, 28); R(p.hero ? p.ground : "#0b0812", x - 4, gy - 38, 11, 11); R(on ? p.light : p.far, x - 2, gy - 36, 7, 7);
  });
  for (let i = 1; i < 30; i++) { const cx = i * 62 + 20; if (cx > s.x + 4 && LAMPS.every((l) => Math.abs(l - cx) > 24)) { R(p.light, cx - cam, gy - 22, 6, 8); R(p.edge, cx - cam + 2, gy - 20, 2, 4); } }
  const c = p.hero || ["#ff6a3d", "#f0c8a0", "#f3ecdf", "#7a4b2e"], hx = s.x - cam, hy = gy - 24 - (s.y || 0), step = Math.floor(s.x / 6) % 2;
  HERO.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && R(c[ch - 1], hx + (s.left ? 8 - x : x) * 2 + (y > 9 && step ? (x < 4 ? 2 : -2) : 0), hy + y * 2, 2, 2)));
  const got = Math.floor(s.x / 62);
  for (let i = 0; i < 3; i++) { R("#ff6a3d", 7 + i * 11, 7, 8, 5); R("#ff6a3d", 9 + i * 11, 12, 4, 3); }
  for (let i = 0; i < Math.min(got, 12); i++) R(p.light, 7 + i * 5, 19, 3, 5);
}
/** The lower DS screen: a map you can draw a route on. */
export function drawMap(ctx, w, h, s, g) {
  const p = pal(g, s.x), R = (c, x, y, a, b) => ((ctx.fillStyle = c), ctx.fillRect(x, y, a, b));
  R("#e8dcc0", 0, 0, w, h);
  for (let x = 0; x < w; x += 16) R("#d9caa8", x, 0, 1, h);
  for (let y = 0; y < h; y += 16) R("#d9caa8", 0, y, w, 1);
  for (let i = 0; i < 26; i++) R(i % 3 ? "#8fae7a" : "#7fb0c0", rnd(g.seed, i) * w, rnd(g.seed, i + 40) * h, 14 + rnd(g.seed, i + 80) * 30, 8 + rnd(g.seed, i + 60) * 18);
  for (let i = 0; i < 60; i++) R("#6b4a33", 14 + i * 4, h / 2 + Math.sin(i / 6) * 34, 3, 3);
  (s.ink || [[60, 60], [66, 66], [74, 70], [84, 71], [95, 67], [106, 60]]).forEach(([x, y]) => R("#c4401a", x - 2, y - 2, 5, 5));
  const q = Math.min(59, s.x / 26); R(p.ground, 10 + q * 4, h / 2 + Math.sin(q / 6) * 34 - 12, 9, 12); R("#ff6a3d", 11 + q * 4, h / 2 + Math.sin(q / 6) * 34 - 11, 7, 4);
}

const cache = new Map();
/** A picture of a game at a position, as a PNG data URL (the prototype's stand-in for a thumbnail). */
export function shot(g, x, w = 240, h = 160) {
  const k = `${g.id}|${x}|${w}x${h}`;
  if (!cache.has(k)) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    draw(c.getContext("2d"), w, h, { x }, g);
    cache.set(k, c.toDataURL());
  }
  return cache.get(k);
}
