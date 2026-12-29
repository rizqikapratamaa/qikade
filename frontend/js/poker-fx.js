// Candlewick Poker's effects (ADR-0035): one for each kind of throw, larger as the throw gets better, and
// the moments between them. They only ever move a fixed set of nodes with transform and opacity, through the
// Web Animations API. Everything can be skipped, and with reduced motion none of it plays: the table then
// simply shows what is true. bots.ts knows how long each effect takes (THROW_MS); keep the two together.

import { el } from "./api.js";
import { SUIT, cardBack, cardFace, chip } from "./poker-art.js";
import { DRACO, flamePicture, lantern, piece } from "./poker-scene.js";
import { suitOf } from "./poker-cards.js";

const OUT = "cubic-bezier(.2,.75,.3,1)";
const SPARK = ["#ffe08a", "#ffc861", "#ff8a2b", "#fff4d6"];
const TONE = ["#ff6a4d", "#6fb1ff", "#6fcf8a", "#cbbdf0"];
const CARD = 88; // the flying cards are this wide, before their scale
const SIZES = { spark: 170, card: 20, coin: 30, ring: 16, art: 36, scale: 17 };

/** Centre something on (x, y). */
const pose = (x, y, turn = 0, size = 1, high = size) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${turn.toFixed(1)}deg) scale(${(+size).toFixed(3)},${(+high).toFixed(3)})`;
const some = () => Math.random() - 0.5;

/** Thrown into a sequence that is no longer wanted. */
export const STOP = Symbol("stop");

/**
 * @param {{view: any, still: () => boolean, set: (patch: object) => void}} o
 *   view: the table (poker-view.js), whose layer the pieces fly in; set: change what the table shows
 */
export function createFx({ view, still, set }) {
  const pools = {};
  const next = {};
  const live = new Set(); // animations on the way
  const waits = new Set();
  let ticket = 0;
  let fast = false;
  let L = null;

  // ---------- the pieces ----------

  const node = (cls, tag = "img") => el(tag, tag === "img" ? { class: `po-fly ${cls}`, alt: "", draggable: "false" } : { class: `po-fly ${cls}` });

  function build() {
    L = view.L;
    const { layer } = view;
    layer.replaceChildren();
    const make = (kind, create) => {
      pools[kind] = Array.from({ length: Math.ceil(SIZES[kind] * (kind === "spark" ? L.few : 1)) }, create);
      next[kind] = 0;
      layer.append(...pools[kind]);
    };
    make("ring", () => node("po-ring", "span"));
    make("card", () => node("po-card"));
    make("art", () => node(""));
    make("coin", () => {
      const coin = node("");
      coin.src = chip();
      coin.style.width = `${L.kind === "desk" ? 28 : 22}px`;
      return coin;
    });
    pools.wing = [0, 1].map(() => {
      const wing = el("img", { alt: "", src: piece("wing") });
      const holder = el("span", { class: "po-fly po-wing" }, wing);
      Object.assign(wing.style, { width: `${190 * L.dragon}px`, left: `${-176 * L.dragon}px`, top: `${-146 * L.dragon}px`, transformOrigin: `${176 * L.dragon}px ${146 * L.dragon}px` });
      return holder;
    });
    next.wing = 0;
    layer.append(...pools.wing);
    make("scale", () => node(""));
    make("spark", () => node("po-spark", "i"));
    pools.flash = [node("po-flash", "span")];
    next.flash = 0;
    layer.append(...pools.flash);
  }

  /** The next n pieces of a kind, round and round. */
  function take(kind, n) {
    const all = pools[kind] ?? [];
    const out = Array.from({ length: Math.min(n, all.length) }, (_, k) => all[(next[kind] + k) % all.length]);
    next[kind] = (next[kind] + out.length) % (all.length || 1);
    return out;
  }

  const off = () => fast || still();

  // ---------- time ----------

  /** Resolves later, at once when the sequence is being skipped, and throws STOP when it was dropped. */
  function wait(ms) {
    const mine = ticket;
    if (fast) return Promise.resolve();
    return new Promise((ok, no) => {
      const w = {
        go: () => {
          waits.delete(w);
          clearTimeout(w.id);
          if (mine === ticket) ok();
          else no(STOP);
        },
      };
      w.id = setTimeout(w.go, still() ? Math.min(ms, 350) : ms);
      waits.add(w);
    });
  }

  function skip() {
    fast = true;
    for (const a of [...live]) a.finish();
    for (const w of [...waits]) w.go();
  }

  /** Drop everything: the table is gone, or something newer matters more. */
  function stop() {
    ticket++;
    for (const a of [...live]) a.cancel();
    for (const w of [...waits]) w.go();
  }

  function anim(target, frames, options) {
    if (!target?.animate) return null;
    const a = target.animate(frames, { duration: 600, easing: "linear", fill: "none", ...options });
    live.add(a);
    a.onfinish = a.oncancel = () => live.delete(a);
    return a;
  }

  // ---------- small effects ----------

  function burst(x, y, { n = 14, dist = 70, dur = 700, size = 1, colors = SPARK, delay = 0, fall = 30 } = {}) {
    if (off()) return;
    const count = Math.round(n * L.few);
    take("spark", count).forEach((spark, k) => {
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.5;
      const d = dist * (0.45 + Math.random() * 0.7);
      const s = size * (0.5 + Math.random() * 0.8);
      const at = (share, down = 0) => [x + Math.cos(a) * d * share, y + Math.sin(a) * d * share + down];
      spark.style.background = colors[k % colors.length];
      anim(
        spark,
        [
          { opacity: 1, transform: pose(x, y, 0, s) },
          { opacity: 1, transform: pose(...at(0.8), 120, s * 0.8), offset: 0.55, easing: "ease-in" },
          { opacity: 0, transform: pose(...at(1, fall), 220, s * 0.2) },
        ],
        { duration: dur * (0.7 + Math.random() * 0.5), delay: delay + Math.random() * 60, easing: OUT },
      );
    });
  }

  /** Sparks left behind along a path: f(0) is its start and f(1) its end. */
  function trail(f, dur, delay, n, colors = SPARK) {
    if (off()) return;
    const count = Math.round(n * L.few);
    take("spark", count).forEach((spark, k) => {
      const t = (k + 0.5) / count;
      const [x, y] = f(t);
      const s = 0.4 + Math.random() * 0.7;
      spark.style.background = colors[k % colors.length];
      anim(
        spark,
        [
          { opacity: 0, transform: pose(x, y, 0, s) },
          { opacity: 1, transform: pose(x, y, 30, s * 1.3), offset: 0.15 },
          { opacity: 0, transform: pose(x + some() * 26, y + 22 + Math.random() * 18, 160, 0.1) },
        ],
        { duration: 520, delay: delay + t * dur },
      );
    });
  }

  function ring(x, y, { from = 0.1, to = 1, dur = 700, delay = 0, color = "#ffe08a", flat = 1 } = {}) {
    if (off()) return;
    const [circle] = take("ring", 1);
    circle.style.borderColor = color;
    anim(
      circle,
      [
        { opacity: 0.95, transform: pose(x, y, 0, from, from * flat) },
        { opacity: 0, transform: pose(x, y, 0, to, to * flat) },
      ],
      { duration: dur, delay, easing: OUT },
    );
  }

  function show(src, width, frames, options) {
    if (off()) return;
    const [art] = take("art", 1);
    art.src = src;
    art.style.width = `${width}px`;
    anim(art, frames, options);
  }

  function coins(a, b, n, { gap = 45, dur = 520, high = 70 } = {}) {
    if (off()) return;
    take("coin", Math.max(1, Math.round(n * L.few))).forEach((coin, k) => {
      const [x0, y0] = [a[0] + some() * 26, a[1] + some() * 16];
      const [x1, y1] = [b[0] + some() * 26, b[1] + some() * 13];
      const turn = k % 2 ? 360 : -360;
      const way = (t, up) => pose(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - up, turn * t);
      anim(
        coin,
        [
          { opacity: 0, transform: pose(x0, y0, 0, 0.3) },
          { opacity: 1, transform: way(0.2, high * 0.6), offset: 0.2 },
          { opacity: 1, transform: way(0.55, high), offset: 0.55 },
          { opacity: 1, transform: pose(x1, y1, turn, 0.8), offset: 0.94 },
          { opacity: 0, transform: pose(x1, y1, turn, 0.6) },
        ],
        { duration: dur, delay: k * gap },
      );
    });
  }

  /** The whole table trembles. */
  function shake(k) {
    if (off()) return;
    anim(view.shaken, [0, -1, 0.9, -0.7, 0.5, -0.3, 0.1, 0].map((q, i) => ({ transform: `translate(${q * k}px,${i % 2 ? q * k * 0.6 : 0}px)` })), { duration: 460 });
  }

  function flash(color, strength, dur = 600) {
    if (off()) return;
    const [sheet] = take("flash", 1);
    sheet.style.background = color;
    anim(sheet, [{ opacity: 0 }, { opacity: strength, offset: 0.18 }, { opacity: 0 }], { duration: dur });
  }

  function sway() {
    if (off()) return;
    view.shaken.querySelectorAll(".po-lamp-body").forEach((lamp, k) => anim(lamp, [0, 5, -4, 2, 0].map((r) => ({ transform: `rotate(${k % 2 ? r : -r}deg)` })), { duration: 1900 + k * 160, easing: "ease-in-out" }));
  }

  /** Pips of one suit drift down through the room. */
  function rain(suit, n, dur) {
    for (let k = 0; k < n * L.few; k++) {
      const x = Math.random() * L.W;
      const s = 0.5 + Math.random() * 0.9;
      show(
        piece("pip")[suit],
        40,
        [
          { opacity: 0, transform: pose(x, -40, 0, s) },
          { opacity: 1, transform: pose(x + 14, L.floor * 0.2, 90, s), offset: 0.15 },
          { opacity: 1, transform: pose(x - 14, L.floor * 0.75, 240, s), offset: 0.75 },
          { opacity: 0, transform: pose(x, L.floor, 330, s * 0.6) },
        ],
        { duration: dur * (0.6 + Math.random() * 0.35), delay: Math.random() * dur * 0.4 },
      );
    }
  }

  // ---------- the moves of a round ----------

  /** The deck whirls up as a vortex and comes to rest. */
  async function shuffle() {
    sway();
    if (!off()) {
      const [cx, cy] = L.eye;
      const dur = 2300;
      const cards = take("card", L.few < 1 ? 12 : 18);
      cards.forEach((card, k) => {
        card.src = cardBack();
        const frames = [];
        for (let q = 0; q <= 22; q++) {
          const t = q / 22;
          const grow = Math.max(0, Math.sin(Math.min(1, t * 1.08) * Math.PI)) ** 0.7;
          const a = (k / cards.length) * Math.PI * 2 + t * t * 11 + t * 4;
          const far = grow * L.vortex * (0.55 + (0.45 * ((k * 7) % cards.length)) / cards.length);
          const up = grow * 70 * (((k * 5) % cards.length) / cards.length - 0.35);
          const home = t > 0.86 ? (t - 0.86) / 0.14 : 0;
          const x = cx + Math.cos(a) * far * (1 - home);
          const y = cy + (Math.sin(a) * far * 0.46 - up) * (1 - home);
          frames.push({ opacity: t === 0 ? 0 : 1, transform: pose(x, y, a * 57 * (1 - home), (0.42 + 0.5 * grow + 0.18 * Math.sin(a)) * L.k) });
        }
        anim(card, frames, { duration: dur, delay: k * 12 });
      });
      for (let q = 0; q < 5; q++) {
        ring(cx, cy, { from: 0.3 + q * 0.12, to: 1.15 + q * 0.16, dur: 900, delay: 200 + q * 330, flat: 0.46 });
        const round = (t) => [cx + Math.cos(t * Math.PI * 2 + q * 1.7) * L.vortex * 0.9, cy + Math.sin(t * Math.PI * 2 + q * 1.7) * L.vortex * 0.42];
        trail(round, 420, 200 + q * 340, 12);
      }
      await wait(dur + 120);
      ring(cx, cy, { to: 0.5, dur: 420 });
      burst(cx, cy, { n: 12, dist: 46 });
    }
    await wait(180);
  }

  /** One card from the deck to a hand. `size`: how large it lands. */
  async function dealCard(to, size, n) {
    const dur = 340;
    if (!off()) {
      const from = L.eye;
      const top = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - 40];
      const at = (t) => [0, 1].map((i) => (1 - t) * (1 - t) * from[i] + 2 * t * (1 - t) * top[i] + t * t * to[i]);
      const [card] = take("card", 1);
      card.src = cardBack();
      const start = 0.5 * L.k;
      anim(card, Array.from({ length: 9 }, (_, q) => ({ opacity: 1, transform: pose(...at(q / 8), q * 90, start + ((size - start) * q) / 8) })), { duration: dur, easing: "ease-out" });
      trail(at, dur, 0, n % 2 ? 5 : 8);
    }
    await wait(dur - 30);
  }

  /** Your hand slides into order: a line of sparks runs over it. */
  function sorted() {
    const [a, b] = [L.place(0, 13), L.place(12, 13)];
    trail((t) => [a[0] + (b[0] - a[0]) * t, a[1] - L.mine.h * 0.6 + (b[1] - a[1]) * t], 460, 0, 26);
  }

  /** Cards fly to the middle. `from`: where each one starts; `mine`: they are open already. */
  async function hurl(cards, from, mine) {
    if (off()) return;
    const n = cards.length;
    const size = L.card.w / CARD;
    const flying = take("card", n).map((card, k) => {
      const [x, y] = L.slot(k, n);
      const [a, b] = from[k];
      card.src = cardFace(cards[k]);
      return anim(
        card,
        [
          { opacity: 1, transform: pose(a, b, mine ? 0 : -160, mine ? L.mine.w / CARD : 0.4 * L.k), easing: OUT },
          { opacity: 1, transform: pose((a + x) / 2, Math.min(b, y) - 60 * L.k, mine ? -14 : -40, size * 1.42), offset: 0.58, easing: "cubic-bezier(.6,0,1,.6)" },
          { opacity: 1, transform: pose(x, y, 0, size) },
        ],
        { duration: 430, delay: k * 45, fill: "backwards" },
      );
    });
    await wait(430 + (n - 1) * 45 - 12);
    for (const a of flying) a?.finish(); // on a busy device the pictures start later than the clock
  }

  /** They hit the table. */
  function slam(cards, kind) {
    const n = cards.length;
    const hard = Math.min(1, 0.35 + n * 0.12 + (kind > 5 ? 0.3 : 0));
    shake(2 + hard * 6);
    ring(...L.mid, { to: 0.9 + n * 0.28, dur: 520, flat: 0.6 });
    cards.forEach((c, k) => {
      const [x, y] = L.slot(k, n);
      burst(x, y + L.card.h * 0.4, { n: 7, dist: 54 + hard * 40, dur: 560, colors: [SUIT[suitOf(c)].soft, "#ffe08a", "#fff4d6"] });
    });
  }

  /** A pass: a wand taps the rim twice. */
  async function tap([x, y]) {
    show(
      piece("wand"),
      84 * L.k,
      [
        { opacity: 0, transform: pose(x - 34, y - 40, -8) },
        { opacity: 1, transform: pose(x - 30, y - 46, -24), offset: 0.25 },
        { opacity: 1, transform: pose(x - 36, y - 14, 20), offset: 0.5, easing: "ease-out" },
        { opacity: 1, transform: pose(x - 32, y - 40, -14), offset: 0.75 },
        { opacity: 0, transform: pose(x - 30, y - 52, -18) },
      ],
      { duration: 640 },
    );
    ring(x, y, { to: 0.5, dur: 560, delay: 300, flat: 0.55, color: "#a6f0dc" });
    ring(x, y, { to: 0.85, dur: 680, delay: 380, flat: 0.55, color: "#5fc9b2" });
    await wait(320);
    burst(x, y, { n: 6, dist: 30, colors: ["#a6f0dc", "#fff4d6"] });
    await wait(180);
  }

  /** The trick is won: the pile whirls together and goes up in smoke. */
  async function sweep(cards) {
    if (off()) return;
    const [cx, cy] = L.mid;
    take("card", cards.length).forEach((card, k) => {
      const { card: c, at: [x, y] } = cards[k];
      card.src = cardFace(c);
      const frames = Array.from({ length: 11 }, (_, q) => {
        const t = q / 10;
        const a = Math.atan2(y - cy, x - cx) + t * t * 5.5;
        const d = Math.hypot(x - cx, y - cy) * (1 - t) + Math.sin(t * Math.PI) * 74 * L.k;
        return { opacity: t < 0.82 ? 1 : (1 - t) * 5, transform: pose(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.6, t * t * 420, (L.card.w / CARD) * (1 - t * 0.72)) };
      });
      anim(card, frames, { duration: 760, delay: k * 14, easing: "ease-in" });
    });
    for (let k = 0; k < 8; k++)
      show(
        piece("puff"),
        92 * (0.7 + Math.random() * 0.5) * L.k,
        [
          { opacity: 0, transform: pose(cx + (k - 4) * 10, cy + 8, 0, 0.3) },
          { opacity: 0.95, transform: pose(cx + (k - 4) * 16, cy - 8, k * 14), offset: 0.3 },
          { opacity: 0, transform: pose(cx + (k - 4) * 30, cy - 90 - k * 5, 60 - k * 18, 1.6) },
        ],
        { duration: 950 + k * 40, delay: 560 + k * 25, easing: OUT },
      );
    ring(cx, cy, { to: 1.3, delay: 640, dur: 620, flat: 0.6 });
    await wait(980);
  }

  /** Snuff hops from one place to another. The node already stands at `to`. */
  async function hop(jerboa, from, to) {
    if (off()) return;
    const frames = [];
    for (let q = 0; q < 3; q++)
      for (const [t, up, wide, high] of [[0, 0, 1.18, 0.8], [0.2, 0.3, 0.9, 1.12], [0.5, 1, 0.94, 1.08], [0.8, 0.3, 0.96, 1.05]]) {
        const left = 1 - (q + t) / 3;
        frames.push({ transform: `translate(${(from[0] - to[0]) * left}px,${(from[1] - to[1]) * left - up * 34}px) scale(${wide},${high})` });
      }
    frames.push({ transform: "none" });
    anim(jerboa, frames, { duration: 900 });
    await wait(920);
  }

  /** One card left: every lantern flares and the light falls on that seat. */
  async function lastCard([x, y]) {
    sway();
    flash("#ffc861", 0.35, 500);
    for (const [a, b] of L.lamps) burst(a + 21, b + 34, { n: 6, dist: 46, dur: 900 });
    await wait(300);
    shake(6);
    ring(x, y, { to: 1.3, dur: 800 });
    ring(x, y, { to: 0.8, dur: 600, delay: 120, color: "#ff8a2b" });
    burst(x, y, { n: 26, dist: 120, dur: 1000 });
    await wait(1150);
  }

  /** The last card of a hand is gone. */
  async function out([x, y]) {
    sway();
    ring(x, y, { to: 1.2, dur: 900 });
    burst(x, y, { n: 30, dist: 150, dur: 1200 });
    await wait(1100);
  }

  // ---------- one effect for each kind of throw ----------

  const LOUD = [
    // Single: a small flame over the card. The highest card of all has its own.
    async (cards) => {
      if (cards[0] === 39) return moth();
      const [x, y] = L.slot(0, 1);
      show(
        flamePicture(),
        40,
        [
          { opacity: 0, transform: pose(x, y - 30, 0, 0.2) },
          { opacity: 1, transform: pose(x, y - L.card.h * 0.72, 0, 1.2), offset: 0.4 },
          { opacity: 0, transform: pose(x, y - L.card.h, 0, 0.6) },
        ],
        { duration: 700, easing: OUT },
      );
      await wait(180);
    },
    // Pair: an arc of sparks there and back.
    async () => {
      const [a, b] = [L.slot(0, 2), L.slot(1, 2)];
      ring(...a, { to: 0.5, dur: 560 });
      ring(...b, { to: 0.5, dur: 560, delay: 90 });
      const arc = (t) => [a[0] + (b[0] - a[0]) * t, a[1] - L.card.h * 0.5 - Math.sin(t * Math.PI) * 44];
      trail(arc, 300, 40, 18);
      trail((t) => arc(1 - t), 300, 160, 18);
      await wait(420);
    },
    // Three of a kind: a lantern comes down over each card.
    async () => {
      sway();
      for (let k = 0; k < 3; k++) {
        const [x, y] = L.slot(k, 3);
        const delay = k * 120;
        show(
          lantern(),
          44 * L.k,
          [
            { opacity: 0, transform: pose(x, -60) },
            { opacity: 1, transform: pose(x, y - L.card.h * 0.95, 6), offset: 0.35, easing: "ease-in-out" },
            { opacity: 1, transform: pose(x, y - L.card.h * 1.05, -5), offset: 0.75 },
            { opacity: 0, transform: pose(x, -60) },
          ],
          { duration: 1700, delay, easing: OUT },
        );
        ring(x, y, { to: 0.8, dur: 800, delay: 560 + delay });
        burst(x, y - 40, { n: 14, dist: 90, delay: 560 + delay });
      }
      await wait(1500);
    },
    // Straight: a comet leaps from card to card.
    async () => {
      const at = Array.from({ length: 5 }, (_, k) => L.slot(k, 5));
      const leap = (t) => {
        const g = t * 4;
        const k = Math.min(3, Math.floor(g));
        const u = g - k;
        return [at[k][0] + (at[k + 1][0] - at[k][0]) * u, at[k][1] - Math.sin(u * Math.PI) * 56];
      };
      const frames = Array.from({ length: 31 }, (_, q) => {
        const t = q / 30;
        const [x, y] = leap(t);
        const [a, b] = [leap(Math.max(0, t - 0.02)), leap(Math.min(1, t + 0.02))];
        return { opacity: 1, transform: `${pose(x, y, Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.3)} translate(-38%,0)` };
      });
      show(piece("comet"), 130 * L.k, frames, { duration: 1300 });
      trail(leap, 1300, 40, 44);
      at.forEach((p, k) => {
        ring(...p, { to: 0.6, dur: 700, delay: k * 325 });
        burst(...p, { n: 8, dist: 70, delay: k * 325 });
      });
      await wait(1350);
      burst(...at[4], { n: 24, dist: 130 });
      shake(3);
      await wait(550);
    },
    // Flush: it rains the suit.
    async (cards) => {
      const suit = suitOf(cards[0]);
      const tone = TONE[suit];
      rain(suit, 22, 2100);
      flash(tone, 0.22, 900);
      cards.forEach((_, k) => {
        ring(...L.slot(k, 5), { to: 0.8, dur: 900, delay: 160 * k, color: tone });
        burst(...L.slot(k, 5), { n: 9, dist: 90, delay: 160 * k, colors: [tone, "#fff4d6"] });
      });
      ring(...L.mid, { to: 3, dur: 1400, delay: 700, color: tone, flat: 0.6 });
      await wait(2200);
    },
    // Full house: six books fly off the shelves and build one.
    async () => {
      sway();
      const cx = L.mid[0];
      const y = L.house;
      const w = 104 * L.k;
      const walls = [[-0.5, 74, 0], [0.5, 74, 0], [-0.5, 22, 0], [0.5, 22, 0], [-0.44, -34, -30], [0.44, -34, 30]];
      walls.forEach(([side, down, turn], k) => {
        const [x, to] = [cx + side * w, y + down * L.k];
        const right = k % 2;
        const [sx, sy] = [right ? L.W + 90 : -90, 60 + k * 60];
        show(
          piece("book")[k % 4],
          w * 1.02,
          [
            { opacity: 1, transform: pose(sx, sy, right ? 80 : -80, 0.8) },
            { opacity: 1, transform: pose((sx + x) / 2, to - 90, right ? 40 : -40), offset: 0.16 },
            { opacity: 1, transform: pose(x, to, turn), offset: 0.3, easing: "linear" },
            { opacity: 1, transform: pose(x, to, turn), offset: 0.84 },
            { opacity: 0, transform: pose(x, to - 30, turn, 1.15) },
          ],
          { duration: 2900, delay: k * 150, easing: OUT },
        );
        burst(x, to, { n: 6, dist: 60, delay: 820 + k * 150 });
      });
      await wait(1850);
      shake(4);
      ring(cx, y + 40, { to: 1.9, dur: 900 });
      burst(cx, y, { n: 34, dist: 190, dur: 1100 });
      await wait(1150);
    },
    // Four of a kind: the four animals gather and crash together.
    async () => {
      set({ flare: true });
      const [cx, cy] = L.mid;
      [[0.16, 0.2], [0.84, 0.2], [0.16, 0.72], [0.84, 0.72]].forEach(([a, b], k) => {
        const [x, y] = [a * L.W, b * L.floor];
        const frames = [
          { opacity: 0, transform: pose(x, y, -40, 0.2) },
          { opacity: 1, transform: pose(x, y, 0, 1.1), offset: 0.16, easing: "ease-out" },
          { opacity: 1, transform: pose(x, y), offset: 0.36, easing: "ease-in" },
        ];
        for (let q = 1; q <= 8; q++) {
          const t = q / 8;
          const turn = Math.atan2(y - cy, x - cx) + t * t * 5;
          const d = Math.hypot(x - cx, y - cy) * (1 - t * t);
          frames.push({ opacity: 1, transform: pose(cx + Math.cos(turn) * d, cy + Math.sin(turn) * d, t * 360, 1 - t * 0.3), offset: 0.36 + t * 0.5 });
        }
        frames.push({ opacity: 0, transform: pose(cx, cy, 360, 2.6) });
        show(piece("em")[k], 128 * L.k, frames, { duration: 2500 });
        ring(x, y, { to: 1.2, dur: 800, delay: 260, color: SUIT[k].soft });
        burst(x, y, { n: 10, dist: 100, delay: 300, colors: [SUIT[k].soft, "#fff4d6"] });
      });
      await wait(2130);
      flash("#fff4d6", 0.4, 520);
      shake(14);
      for (let k = 0; k < 3; k++) ring(cx, cy, { to: 2.2 + k * 0.9, dur: 1100, delay: k * 130 });
      burst(cx, cy, { n: 60, dist: 330, dur: 1500, size: 1.3 });
      await wait(1250);
    },
    // Straight flush: falling stars.
    async (cards) => {
      const suit = suitOf(cards[0]);
      const tone = TONE[suit];
      set({ flare: true });
      flash(tone, 0.3, 800);
      for (let k = 0; k < 11; k++) {
        const x = (0.05 + k * 0.1) * L.W;
        const d = L.floor * (0.7 + (k % 3) * 0.12);
        const delay = k * 150 + (k % 2) * 90;
        show(
          piece("comet"),
          (110 + (k % 3) * 40) * L.k,
          [
            { opacity: 0, transform: pose(x - 160, -70, 58) },
            { opacity: 1, transform: pose(x - 120, 0, 58), offset: 0.12 },
            { opacity: 1, transform: pose(x + d * 0.5, d, 58), offset: 0.85 },
            { opacity: 0, transform: pose(x + d * 0.56, d + 40, 58, 0.4) },
          ],
          { duration: 820, delay, easing: "ease-in" },
        );
        burst(x + d * 0.5, d, { n: 9, dist: 80, delay: 740 + delay, colors: [tone, "#ffe08a", "#fff4d6"] });
      }
      await wait(900);
      shake(6);
      rain(suit, 20, 1900);
      cards.forEach((_, k) => {
        ring(...L.slot(k, 5), { to: 1, dur: 900, delay: k * 130, color: tone });
        burst(...L.slot(k, 5), { n: 8, dist: 110, delay: k * 130, colors: [tone, "#fff4d6"] });
      });
      await wait(1300);
      shake(10);
      flash("#fff4d6", 0.35, 500);
      ring(...L.mid, { to: 4, dur: 1400, color: tone, flat: 0.6 });
      burst(...L.mid, { n: 44, dist: 300, dur: 1400 });
      await wait(1150);
    },
    // Royal flush: the dragon.
    (cards) => dragon(suitOf(cards[0])),
  ];

  /** The Two of Spades brings the great moth out of the dark. */
  async function moth() {
    const [cx, cy] = L.mid;
    const up = (share) => cy - L.card.h * share;
    set({ dusk: true });
    flash("#cbbdf0", 0.22, 700);
    show(
      piece("em")[3],
      190 * L.k,
      [
        { opacity: 0, transform: pose(cx, cy - 10, 0, 0.3) },
        { opacity: 1, transform: pose(cx, up(0.95), 0, 1.08), offset: 0.3 },
        { opacity: 1, transform: pose(cx, up(1.05), 0, 0.92, 1), offset: 0.45 },
        { opacity: 1, transform: pose(cx, up(1.1), 0, 1.08), offset: 0.6 },
        { opacity: 0, transform: pose(cx, up(1.7), 0, 0.7) },
      ],
      { duration: 1500, easing: OUT },
    );
    for (let k = 0; k < 3; k++) ring(cx, cy, { to: 1 + k * 0.5, dur: 800, delay: 140 + k * 130, color: "#cbbdf0" });
    burst(cx, cy, { n: 26, dist: 170, dur: 1100, delay: 200, colors: ["#cbbdf0", "#fff4d6", "#ffe08a"] });
    await wait(1100);
    set({ dusk: false });
  }

  /** The stars of the dome light up as a dragon, which then steps out of the glass and flies over the table. */
  async function dragon(suit) {
    set({ flare: true, night: true, banner: null, draco: true });
    if (off()) return void set({ draco: false, night: false });
    const [dx, dy] = L.sky;
    DRACO.forEach((line, g) => line.forEach(([x, y], q) => burst(dx + (x - 300) * L.skyScale, dy + (y - 130) * L.skyScale, { n: 3, dist: 20, delay: 200 + g * 260 + q * 40, colors: ["#fff4d6", "#ffe08a"] })));
    await wait(2150);
    flash("#ffe08a", 0.45, 700);
    shake(8);
    ring(dx, dy, { to: 3.2, dur: 1200, flat: 0.6 });
    set({ draco: false });

    // A smooth curve through the points of L.path, measured so that the body keeps its length on it.
    const points = L.path;
    const curve = (t) => {
      const g = t * (points.length - 3);
      const k = Math.min(points.length - 4, Math.floor(g));
      const u = g - k;
      const [a, b, c, d] = points.slice(k, k + 4);
      return [0, 1].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * u + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * u * u + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * u * u * u));
    };
    const table = [[...curve(0), 0]];
    for (let q = 1; q <= 400; q++) {
      const p = curve(q / 400);
      const before = table[q - 1];
      table.push([...p, before[2] + Math.hypot(p[0] - before[0], p[1] - before[1])]);
    }
    const long = table[400][2];
    const at = (wanted) => {
      const d = Math.max(0, Math.min(long, wanted));
      let lo = 0;
      let hi = 400;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (table[m][2] <= d) lo = m;
        else hi = m;
      }
      const u = (d - table[lo][2]) / (table[hi][2] - table[lo][2] || 1);
      return [0, 1].map((i) => table[lo][i] + (table[hi][i] - table[lo][i]) * u);
    };

    const body = take("scale", SIZES.scale);
    const dur = 5200;
    const gap = L.link;
    const all = long + gap * body.length;
    const taper = (k) => 1 - (k / body.length) ** 1.6 * 0.72;
    const track = (lag, size, extra = "") =>
      Array.from({ length: 57 }, (_, q) => {
        const d = (q / 56) * all - lag;
        const [a, b] = [at(d - 9), at(d + 9)];
        const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.3;
        const k = size * (0.35 + 0.65 * Math.min(1, Math.max(0, d) / (long * 0.22)));
        return { opacity: d <= 0 || d >= long ? 0 : 1, transform: pose(...at(d), turn, k, Math.abs(turn) > 90 ? -k : k) + extra };
      });
    let lag = 0.75;
    body.forEach((part, k) => {
      const head = k === 0;
      const last = k === body.length - 1;
      if (k) lag += 0.3 + 0.7 * taper(k);
      part.src = piece(head ? "head" : last ? "tail" : "scale");
      part.style.width = `${(head ? 150 : last ? 90 : 76) * L.dragon}px`;
      anim(part, track(head ? 0 : gap * lag * 0.96, last ? 0.7 : taper(k)), { duration: dur });
    });
    take("wing", 2).forEach((wing, k) => {
      anim(wing, track(gap * 3.6, k ? 0.82 : 1, k ? " rotate(24deg)" : ""), { duration: dur });
      anim(wing.firstElementChild, [{ transform: "scaleY(1)" }, { transform: "scaleY(-.35)" }, { transform: "scaleY(1)" }], { duration: 640, iterations: 9, easing: "ease-in-out", delay: k * 40 });
    });
    // Three breaths of fire, each thrown ahead of the head.
    for (const m of [0.3, 0.54, 0.78])
      for (let q = 0; q < 8; q++) {
        const side = (q - 3.5) * 17 * L.dragon;
        const late = q * 40;
        const frames = Array.from({ length: 7 }, (_, w) => {
          const u = w / 6;
          const d = m * all + ((late + u * 640) * all) / dur;
          const [p, n] = [at(d), at(d + 30)];
          const g = Math.atan2(n[1] - p[1], n[0] - p[0]);
          const far = (84 + u * (90 + (q % 3) * 46)) * L.dragon;
          return { opacity: u === 0 || u === 1 ? 0 : 1, transform: pose(p[0] + Math.cos(g) * far - Math.sin(g) * side * u, p[1] + Math.sin(g) * far + Math.cos(g) * side * u, g * 57.3 + 90, 0.5 + u * 1.5) };
        });
        show(flamePicture(), 44 * L.dragon, frames, { duration: 640, delay: m * dur + late });
      }
    trail((t) => at(t * long), dur * 0.92, 160, 70, ["#ffe08a", "#8fa2f0", "#fff4d6", "#ff8a2b"]);
    await wait(dur * 0.45);
    rain(suit, 16, 1800);
    shake(6);
    await wait(dur * 0.4);

    const [cx, cy] = L.mid;
    flash("#ffc861", 0.5, 700);
    for (let k = 0; k < 3; k++) ring(cx, cy, { to: 2.4 + k, dur: 1300, delay: k * 150 });
    burst(cx, cy, { n: 60, dist: 340, dur: 1600, size: 1.4 });
    show(
      piece("crown"),
      120 * L.k,
      [
        { opacity: 0, transform: pose(cx, -60, -14) },
        { opacity: 1, transform: pose(cx, L.house + 30, 5), offset: 0.3 },
        { opacity: 1, transform: pose(cx, L.house + 22, 0, 1.08), offset: 0.45 },
        { opacity: 1, transform: pose(cx, L.house + 26), offset: 0.85 },
        { opacity: 0, transform: pose(cx, L.house) },
      ],
      { duration: 2400, easing: OUT },
    );
    await wait(1400);
  }

  return {
    /** Lay the pieces out again: the first time, and whenever the layout changed. */
    build,
    wait,
    skip,
    stop,
    /** The next sequence plays at its own speed again. */
    calm: () => void (fast = false),
    get fast() {
      return fast;
    },
    shuffle,
    dealCard,
    sorted,
    hurl,
    slam,
    tap,
    sweep,
    hop,
    lastCard,
    out,
    coins,
    burst,
    ring,
    loud: (kind, cards) => LOUD[kind](cards),
  };
}
