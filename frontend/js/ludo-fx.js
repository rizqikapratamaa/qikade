// The effects of Ludo: Shadow Village (ADR-0038). Each is a timeline of transforms and opacity over the parts
// of ludo-view.js, and resolves when it is over. With reduced motion an effect is a short fade between what
// was and what is. Lengths here and SHOW_MS in backend/src/bots.ts belong together: the server waits for the
// effects before it lights the next incense.

import { DOJO, spot } from "./ludo-board.js";
import { rng, r1 } from "./ludo-art.js";
import { spirit } from "./ludo-scene.js";
import { STANDING as S, T, cubeAt, put } from "./ludo-view.js";

const OUT = "cubic-bezier(.16,.9,.3,1)";
const FALL = "cubic-bezier(.5,0,.9,.5)";
const RISE = "cubic-bezier(.2,.6,.5,1)";
const HOP = 190; // ms for one square
const fadeIn = [{ opacity: 0 }, { opacity: 1 }];
const inAndOut = [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }];

/** @param {{view: ReturnType<typeof import("./ludo-view.js").createView>, still: () => boolean}} o */
export function createFx({ view, still }) {
  const live = new Set();
  let fast = false;
  const { one, parts, token } = view;

  /**
   * Play a list of [node, keyframes, start, length, options]. Options: `e` the easing, `calm` the keyframes for
   * reduced motion (a track without them is left out then). `len` is when the effect counts as over.
   */
  function timeline(tracks, { len, calm = 500 } = {}) {
    const quiet = still();
    const end = quiet ? calm : (len ?? Math.max(1, ...tracks.map((t) => t[2] + t[3])));
    const anims = [];
    const add = (node, frames, delay, duration, easing = "linear") => {
      if (node) anims.push(node.animate(frames, { delay, duration, easing, fill: node.classList.contains("lu-fx") ? "forwards" : "both" }));
    };
    for (const [node, frames, at, ms, o = {}] of tracks) {
      if (!quiet) add(node, frames, at, ms, o.e);
      else if (o.calm) add(node, o.calm, 0, end);
    }
    return new Promise((resolve) => {
      const run = {
        stop() {
          clearTimeout(run.timer);
          live.delete(run);
          for (const a of anims) a.cancel();
        },
        finish() {
          clearTimeout(run.timer);
          if (!live.delete(run)) return;
          for (const a of anims) a.finish();
          resolve();
          // A moment later, so that what the table shows now is drawn before the effect lets go of it.
          setTimeout(() => anims.forEach((a) => a.cancel()), 45);
        },
      };
      live.add(run);
      run.timer = setTimeout(run.finish, fast ? 0 : end);
    });
  }

  const burstOf = (x, y, turn, reach, up) => [{ transform: T(x, y, 0.3), opacity: 1 }, { transform: T(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach - up, 1.2, 180), opacity: 1, offset: 0.6 }, { transform: T(x + Math.cos(turn) * reach * 1.15, y + Math.sin(turn) * reach * 1.15 + 10, 0, 260), opacity: 0 }];

  return {
    wait: (ms) => timeline([], { len: ms, calm: Math.min(ms, 500) }),
    /** Finish what is playing at once. */
    skip: () => [...live].forEach((r) => r.finish()),
    /** From now on effects take no time, until the table has caught up. */
    hurry(on) {
      fast = on;
      if (on) [...live].forEach((r) => r.finish());
    },
    /** Drop everything: nothing resolves any more. */
    stop() {
      fast = false;
      [...live].forEach((r) => r.stop());
    },

    /** The cup shakes and the die tumbles out. */
    roll(die) {
      const at = (offset, x, y, s, easing) => ({ offset, transform: T(x, y, s), easing, opacity: offset < 0.27 ? 0 : 1 });
      const [, rx, ry] = cubeAt(die).match(/(-?\d+)deg\) rotateY\((-?\d+)/).map(Number);
      return timeline(
        [
          [one("cup"), [[0, 0, 0, 0], [0.08, 0, -16, -13], [0.16, 4, -8, 12], [0.24, -3, -18, -13], [0.32, 4, -6, 13], [0.4, -14, -22, -24], [0.5, 20, -10, 58], [0.62, 12, -6, 44], [0.8, 0, 0, -5], [1, 0, 0, 0]].map(([offset, x, y, r]) => ({ offset, transform: T(x, y, 1, r) })), 0, 1000],
          [one("die"), [at(0, -92, -34, 0.4), at(0.27, -92, -34, 0.4, RISE), at(0.42, -34, -100, 1.15, FALL), at(0.55, 22, 6, 1, RISE), at(0.66, 36, -46, 1, FALL), at(0.76, 26, 4, 1, RISE), at(0.84, 12, -18, 1, FALL), at(0.92, 3, 1, 1), at(1, 0, 0, 1)], 60, 1360, { calm: fadeIn }],
          [one("cube"), [{ transform: `rotateX(${rx + 1080}deg) rotateY(${ry - 900}deg)` }, { transform: cubeAt(die) }], 420, 1000, { e: "cubic-bezier(.2,.5,.3,1)" }],
          [one("dieShade"), [[0, -92, 0.1, 0], [0.27, -92, 0.1, 0], [0.42, -34, 0.5, 0.4], [0.55, 22, 1.1, 1], [0.66, 36, 0.7, 0.6], [0.76, 26, 1.1, 1], [0.84, 12, 0.9, 0.8], [1, 0, 1, 1]].map(([offset, x, s, a]) => ({ offset, transform: T(x, 0, s), opacity: a * 0.35 })), 60, 1360],
          [one("dieRing"), [{ transform: T(22, 14, 0.1, 0, 0.04), opacity: 0.9 }, { transform: T(22, 14, 1.1, 0, 0.42), opacity: 0 }], 800, 380, { e: OUT }],
        ],
        { calm: 350 },
      );
    },

    six() {
      const stars = parts("dieStar");
      const turn = (k) => (k / stars.length) * 6.283 + 0.3;
      return timeline(
        [
          [one("dieRing"), [{ transform: T(0, 0, 0.2), opacity: 1 }, { transform: T(0, 0, 1.9), opacity: 0 }], 0, 620, { e: OUT }],
          [one("dieBurst"), [{ opacity: 0, transform: T(0, 0, 0.5) }, { opacity: 1, offset: 0.12, transform: T(0, 0) }, { opacity: 1, offset: 0.7, transform: T(0, 0, 1.08, 14) }, { opacity: 0, transform: T(0, 0, 1.3, 18) }], 0, 1050],
          [one("cup"), [[0, 0, 0], [0.2, -40, -14], [0.4, 0, 0], [0.6, -22, 12], [0.8, 0, 0], [1, 0, 0]].map(([offset, y, r]) => ({ offset, transform: T(0, y, 1, r) })), 80, 800],
          [one("die"), [{ transform: T(0, 0) }, { transform: T(0, -26, 1.22), offset: 0.25 }, { transform: T(0, 0), offset: 0.55 }, { transform: T(0, 0) }], 0, 760, { e: "ease-out" }],
          [one("six"), [{ opacity: 0, transform: T(0, 0, 3, -14) }, { opacity: 1, offset: 0.16, transform: T(0, 0, 0.92, -7) }, { opacity: 1, offset: 0.24, transform: T(0, 0, 1, -7) }, { opacity: 1, offset: 0.82, transform: T(0, 0, 1.04, -7) }, { opacity: 0, transform: T(0, -20, 1.04, -7) }], 60, 1150, { calm: inAndOut }],
          ...stars.map((node, k) => [node, burstOf(0, 0, turn(k), 92 + (k % 3) * 26, 20), 40, 800, { e: OUT }]),
        ],
        { calm: 700 },
      );
    },

    /** A ninja goes up in smoke in its base and drops onto the clan's first square. */
    leave(id, color, i) {
      const [ax, ay] = spot(color, i, -1);
      const [x, y] = spot(color, i, 0);
      const at = (offset, X, Y, sx, sy, opacity, turn = 0) => ({ offset, transform: put(X, Y, sx, sy, turn), opacity });
      const slips = parts("tal");
      return timeline(
        [
          [token(id, i), [at(0, ax, ay, S, S, 1), at(0.1, ax, ay, S * 1.25, S * 0.6, 1), at(0.17, ax, ay - 40, 0.1, S * 1.7, 1), at(0.18, ax, ay, 0, 0, 0), at(0.4, x, y, 0, 0, 0), at(0.41, x, y - 46, S * 1.9, S * 1.9, 1, -10), at(0.6, x, y, S * 1.2, S * 0.74, 1), at(0.74, x, y - 9, S * 0.94, S * 1.1, 1), at(1, x, y, S, S, 1)], 0, 1150, { calm: [at(0, x, y, S, S, 0), at(1, x, y, S, S, 1)] }],
          [one("puff"), [{ transform: T(ax, ay, 0.3), opacity: 1 }, { transform: T(ax, ay - 14, 1.1), opacity: 1, offset: 0.5 }, { transform: T(ax, ay - 26, 1.3), opacity: 0 }], 90, 420, { e: OUT }],
          [one("splatB"), [{ transform: T(x, y, 0.05, -40), opacity: 1 }, { transform: T(x, y, 1.05), opacity: 1, offset: 0.2 }, { transform: T(x, y), opacity: 1, offset: 0.6 }, { transform: T(x, y, 0.9, 4), opacity: 0 }], 340, 900],
          [one("ringB"), [{ transform: T(x, y, 0.1), opacity: 1 }, { transform: T(x, y, 1.05), opacity: 0 }], 420, 460, { e: OUT }],
          ...slips.map((node, k) => {
            const a = (k / slips.length) * 6.283 + 0.2;
            const d = 74 + (k % 3) * 26;
            const to = (reach, dy, s, turn, opacity, offset) => ({ transform: T(x + Math.cos(a) * d * reach, y + Math.sin(a) * d + dy, s, a * 57 + turn), opacity, ...(offset && { offset }) });
            return [node, [{ transform: T(x, y, 0.2), opacity: 1 }, to(1, -14, 1, 150, 1, 0.45), to(1.12, -4, 0.95, 330, 1, 0.75), to(1.16, 26, 0.8, 400, 0)], 380, 1150 + (k % 4) * 70, { e: "cubic-bezier(.12,.75,.35,1)" }];
          }),
        ],
        { calm: 350 },
      );
    },

    /** From square to square, with three shadows behind and dust at each step. */
    move(id, color, i, from, to) {
      const steps = to - from;
      const at = Array.from({ length: steps + 1 }, (_, k) => spot(color, i, from + k));
      const end = to === DOJO ? S * 0.62 : S;
      const frames = [];
      at.forEach(([x, y], k) => {
        const size = k === steps ? end : S;
        if (k) frames.push({ offset: (k - 0.06) / steps, transform: put(x, y, size * 1.14, size * 0.84), easing: "ease-out" });
        frames.push({ offset: k / steps, transform: put(x, y, size), easing: "cubic-bezier(.2,.7,.5,1)" });
        if (k === steps) return;
        const [a, b] = at[k + 1];
        frames.push({ offset: (k + 0.46) / steps, transform: put((x + a) / 2, (y + b) / 2 - 24, S * 0.93, S * 1.12, Math.sign(a - x) * 7), easing: "cubic-bezier(.5,0,.8,.5)" });
      });
      const [x, y] = at[steps];
      return timeline(
        [
          [token(id, i), frames, 0, HOP * steps, { calm: [{ transform: put(x, y, end), opacity: 0 }, { transform: put(x, y, end), opacity: 1 }] }],
          ...parts("ghost").map((node, g) => [node, frames.map((f) => ({ ...f, opacity: [0.5, 0.32, 0.18][g] })), 48 * (g + 1), HOP * steps]),
          ...parts("puff").slice(0, steps).map((node, k) => [node, [{ transform: T(at[k][0], at[k][1] + 6, 0.25), opacity: 0.95 }, { transform: T(at[k][0], at[k][1] + 2, 0.72), opacity: 0 }], HOP * k + 20, 330, { e: OUT }]),
        ],
        { len: HOP * steps + 150, calm: 320 },
      );
    },
    hop: HOP,

    /** A lantern barrier closes round a ninja that nobody can capture now. */
    safe(color, i, place) {
      const [x, y] = spot(color, i, place);
      const at = (offset, dy, s, opacity, sy = s) => ({ offset, transform: T(x, y + dy, s, 0, sy), opacity });
      const wall = [at(0, 34, 0.8, 0, 0.05), at(0.16, -4, 1.12, 1, 1.18), at(0.28, 0, 1, 1), at(0.5, -2, 1.03, 0.8), at(0.72, 0, 1, 1), at(1, 26, 1.1, 0, 0.1)];
      const calm = inAndOut.map((f) => ({ ...f, transform: T(x, y) }));
      const stars = parts("starB");
      return timeline(
        [
          [one("barB"), wall, 0, 1500, { calm }],
          [one("barF"), wall, 0, 1500, { calm }],
          [one("ringB"), [{ transform: T(x, y + 6, 0.1, 0, 0.05), opacity: 1 }, { transform: T(x, y + 6, 0.85, 0, 0.5), opacity: 0 }], 0, 520, { e: OUT }],
          ...stars.map((node, k) => {
            const a = -40 + (k * 80) / (stars.length - 1);
            return [node, [{ transform: T(x + a * 0.7, y + 10, 0.2), opacity: 1 }, { transform: T(x + a, y - 60 - (k % 3) * 18, 0.8, 120), opacity: 0 }], 90 + ((k * 137) % 500), 760, { e: OUT }];
          }),
        ],
        { calm: 900 },
      );
    },

    /** Another throw: the seat bursts and a stamp says so. */
    extra(id, color) {
      const { seat, cardBurst } = view.L;
      const [sx, sy, w, h] = seat[color];
      const flicker = [0, 1, 2, 3, 4, 5].flatMap((k) => {
        const f = { transform: T(sx + w / 2, sy + h / 2, cardBurst * (1 + k * 0.045), k % 2 ? 5 : -3), opacity: k === 5 ? 0 : 1 };
        return [{ ...f, offset: k / 6 }, { ...f, offset: Math.min(1, (k + 0.98) / 6) }];
      });
      return timeline(
        [
          [one("cardBurst"), flicker, 0, 1050],
          ...parts("lit").map((node, n) => [node, [0, 1, 2, 3, 4, 5].map((k) => ({ offset: k / 5, opacity: k === 5 ? 0 : k % 2 === n ? 0.75 : 0, easing: "steps(1,end)" })), 0, 800]),
          [view.card(id), [{ transform: "scale(1)" }, { transform: "scale(1.1) rotate(-2deg)", offset: 0.18 }, { transform: "scale(1.03)", offset: 0.4 }, { transform: "scale(1.03)", offset: 0.8 }, { transform: "scale(1)" }], 0, 1050],
          [one("stamp"), [{ opacity: 0, transform: T(0, 0, 2.6, -10) }, { opacity: 1, offset: 0.15, transform: T(0, 0, 0.94, -5) }, { opacity: 1, offset: 0.22, transform: T(0, 0, 1, -5) }, { opacity: 1, offset: 0.82, transform: T(0, 0, 1.03, -5) }, { opacity: 0, transform: T(40, 0, 1.03, -5) }], 60, 1100, { calm: inAndOut }],
        ],
        { calm: 800 },
      );
    },

    /** In the dojo: the clan's banner comes down and says how many are there. */
    home() {
      const stars = parts("starB");
      const at = (y, s, opacity, offset) => ({ opacity, transform: T(300, y, s), ...(offset && { offset }) });
      return timeline(
        [
          [one("nob"), [at(150, 0.6, 0), at(122, 1.05, 1, 0.08), at(126, 1, 1, 0.13), at(126, 1, 1, 0.88), at(96, 1, 0)], 0, 2300, { calm: inAndOut.map((f) => ({ ...f, transform: T(300, 126) })) }],
          [one("nobClip"), [{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }], 240, 420, { e: "cubic-bezier(.5,0,.3,1)" }],
          [one("nobCloth"), [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], 240, 420, { e: "cubic-bezier(.5,0,.3,1)" }],
          [one("nobSway"), [0, 7, -6, 4, -3, 2, 0].map((r, k) => ({ offset: k / 6, transform: `skewX(${r}deg)`, easing: "ease-in-out" })), 640, 1200],
          [one("ringB"), [{ transform: T(300, 300, 0.2), opacity: 1 }, { transform: T(300, 300, 2.1), opacity: 0 }], 200, 700, { e: OUT }],
          ...stars.map((node, k) => {
            const a = (k / stars.length) * 6.283;
            return [node, [{ transform: T(300, 300, 0.4), opacity: 1 }, { transform: T(300 + Math.cos(a) * 150, 300 + Math.sin(a) * 150, 1.3, 200), opacity: 0 }], 220, 900, { e: OUT }];
          }),
        ],
        { calm: 1100 },
      );
    },

    /**
     * The big one: the picture freezes, the clan's mask cuts in, an ink stroke cuts the panel in two, and the
     * loser folds into a paper crane that flies back to its base.
     * @param {{id: string, color: number, pawn: number, place: number}} by @param {{id: string, color: number, pawn: number}} loser
     */
    capture(by, loser) {
      const { W, H, bx, by: top, bs, cut } = view.L;
      const [x, y] = spot(by.color, by.pawn, by.place);
      const [hx, hy] = spot(loser.color, loser.pawn, -1);
      const len = 3000;
      const at = (ms) => ms / len;
      const k = Math.max(0.42, Math.min(1.2, W / 1280));
      const inner = cut.w < 600 ? 0.42 : 1; // the pictures in the panel move in the panel's own pixels
      const zoom = (z) => `translate(${r1((W / 2 - bx - x * bs) * (z - 1) * 0.9)}px,${r1((H / 2 - top - y * bs) * (z - 1) * 0.9)}px) scale(${z})`;
      const ninja = (ms, X, Y, sx, sy, opacity) => ({ offset: at(ms), transform: put(X, Y, sx, sy), opacity });
      const half = (n) => {
        const d = n ? 1 : -1;
        return [
          { offset: 0, transform: "translate(-112%,0)", opacity: 1 },
          { offset: at(300), transform: "translate(-112%,0)", opacity: 1, easing: OUT },
          { offset: at(470), transform: "translate(0,0)", opacity: 1 },
          { offset: at(1130), transform: "translate(0,0)", opacity: 1, easing: "cubic-bezier(.2,.7,.5,1)" },
          { offset: at(1260), transform: `translate(${d * -26 * k}px,${d * 16 * k}px)`, opacity: 1, easing: "cubic-bezier(.75,0,.9,.5)" },
          { offset: at(1600), transform: `translate(${d * -170 * k}px,${d * 130 * k}px) rotate(${d * 5}deg)`, opacity: 0 },
          { offset: 1, transform: "translate(0,0)", opacity: 0 },
        ];
      };
      const slide = (from, ms0, ms1, drift, s = "") => [
        { offset: 0, transform: `translate(${from * inner}px,0)${s && " scale(1.1)"}` },
        { offset: at(ms0), transform: `translate(${from * inner}px,0)${s && " scale(1.1)"}`, easing: OUT },
        { offset: at(ms1), transform: `translate(0,0)${s && " scale(1.06)"}` },
        { offset: at(1130), transform: `translate(${-drift * inner}px,0)${s && " scale(1.12)"}` },
        { offset: 1, transform: `translate(${-drift * inner}px,0)${s && " scale(1.12)"}` },
      ];
      const fold = (a, b) => {
        const f = (offset, opacity, s = 0, dy = -26, sy = S) => ({ offset, opacity, transform: T(x, y + dy, s, 0, sy) });
        return [f(0, 0), f(at(a), 0), { ...f(at(a + 10), 1), easing: "ease-out" }, f(at((a + b) / 2), 1, 0.86, -34, 0.86), f(at(b - 5), 1), f(at(b), 0), f(1, 0)];
      };
      const [t0, t1] = [1840, 2660]; // the crane's flight
      const flip = hx < x ? -1 : 1;
      const roof = 70 - top / bs; // it stays in the picture, also from the top row
      const flight = [[0, 0], [0.12, 8], [0.35, 22], [0.6, 20], [0.85, 8], [1, 0]].map(([t, h], n) => ({
        offset: at(t0 + (t1 - t0) * t), opacity: 1, easing: "ease-in-out",
        transform: `translate(${r1(x + (hx - x) * t)}px,${r1(Math.max(roof, y - 20 + (hy - y) * t - h * 5.2))}px) rotate(${(n % 2 ? -9 : 7) * flip}deg) scale(${r1(0.62 + h / 40) * flip},${Math.round((0.62 + h / 40) * (n % 2 ? 1.12 : 0.8) * 100) / 100})`,
      }));
      const landed = flight[flight.length - 1];
      const calmly = (most = 1) => [{ opacity: 0 }, { opacity: most, offset: 0.15 }, { opacity: most, offset: 0.75 }, { opacity: 0 }];
      const over = (list) => list.map(([ms, opacity]) => ({ offset: at(ms), opacity }));

      return timeline(
        [
          [one("cam"), [[0, 1], [70, 1.16], [1120, 1.2], [1160, 1.32], [1500, 1.12], [2000, 1], [len, 1]].map(([ms, z]) => ({ offset: at(ms), transform: zoom(z), easing: ms === 1500 ? "ease-in-out" : "ease-out" })), 0, len],
          [one("flash"), over([[0, 1], [50, 0.9], [90, 0], [1120, 0], [1140, 1], [1200, 0.75], [1330, 0], [len, 0]]), 0, len],
          [one("freeze"), over([[0, 0], [40, 0.5], [1130, 0.5], [1560, 0], [len, 0]]), 0, len, { calm: calmly(0.5) }],
          ...parts("ink").map((node, n) => [node, [...Array.from({ length: 18 }, (_, f) => ({ offset: at(60 + f * 70), opacity: f % 2 === n ? 1 : 0, easing: "steps(1,end)" })), { offset: at(1320), opacity: 0 }, { offset: 1, opacity: 0 }], 0, len]),
          ...parts("half").map((node, n) => [node, half(n), 0, len, { calm: calmly().map((f) => ({ ...f, transform: "none" })) }]),
          ...parts("cutHead").map((node) => [node, slide(320, 330, 560, 16, "s"), 0, len]),
          ...parts("cutText").map((node) => [node, slide(520, 420, 620, 10), 0, len]),
          ...[["slashClip", "-100%"], ["slashInk", "100%"]].map(([name, from]) => [one(name), [{ offset: 0, transform: `translateX(${from})` }, { offset: at(1050), transform: `translateX(${from})`, easing: "cubic-bezier(.4,0,.6,1)" }, { offset: at(1170), transform: "translateX(0)" }, { offset: 1, transform: "translateX(0)" }], 0, len]),
          [one("slash"), over([[0, 1], [1440, 1], [1700, 0], [len, 0]]), 0, len, { calm: calmly() }],
          ...parts("splatS").map((node, n) => {
            const [a, b, z] = [[0.13, 0.74, 1], [0.88, 0.2, 1.25], [0.66, 0.8, 0.7]][n];
            const [X, Y, start] = [W * a, H * b, 1130 + n * 40];
            const f = (ms, opacity, s, dy = 0, turn = 30 * n) => ({ offset: at(ms), opacity, transform: T(X, Y + dy, s, turn) });
            return [node, [f(0, 0, 0.1), f(start - 5, 0, 0.1), { ...f(start, 1, 0.1), easing: OUT }, f(start + 90, 1, z * k), f(1460, 1, z * k), f(1760, 0, z * k, 26), f(len, 0, 0.1)], 0, len];
          }),
          [one("shake"), [[0, 0, 0], [1130, 0, 0], [1165, -20, 12], [1205, 16, -12], [1245, -11, -7], [1290, 8, 6], [1340, -4, 2], [1400, 0, 0], [len, 0, 0]].map(([ms, a, b]) => ({ offset: at(ms), transform: `translate(${a * k}px,${b * k}px)` })), 0, len],
          [token(by.id, by.pawn), [ninja(0, x, y, S, S, 1), ninja(1130, x, y, S, S, 1), ninja(1220, x, y - 26, S * 1.35, S * 1.35, 1), ninja(1420, x, y, S * 1.12, S * 0.86, 1), ninja(1560, x, y, S, S, 1), ninja(len, x, y, S, S, 1)], 0, len],
          [
            token(loser.id, loser.pawn),
            [ninja(0, x + 14, y, S, S, 1), ninja(1130, x + 14, y, S, S, 1), ninja(1200, x + 10, y, S * 1.2, S * 0.7, 1), ninja(1480, x + 4, y, S, S, 1), ninja(1580, x, y, 0, S, 1), ninja(1585, hx, hy, 0, 0, 0), ninja(2670, hx, hy, 0, 0, 0), ninja(2680, hx, hy, 0.2, 0.2, 1), ninja(2790, hx, hy - 10, S * 1.15, S * 1.2, 1), ninja(2890, hx, hy, S * 1.1, S * 0.85, 1), ninja(len, hx, hy, S, S, 1)],
            0, len, { calm: fadeIn.map((f) => ({ ...f, transform: put(hx, hy) })) },
          ],
          [one("sheetA"), fold(1585, 1735), 0, len],
          [one("sheetB"), fold(1725, 1850), 0, len],
          [one("crane"), [{ ...flight[0], offset: 0, opacity: 0 }, { ...flight[0], offset: at(t0 - 5), opacity: 0 }, ...flight, { ...landed, offset: at(t1 + 10), opacity: 0 }, { ...landed, offset: 1, opacity: 0 }], 0, len, { calm: [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }].map((f) => ({ ...f, transform: T(hx, hy - 20, 0.7) })) }],
          ...parts("tal").slice(0, 6).map((node, n) => {
            const t = 0.12 + n * 0.14;
            const [X, Y, ms] = [x + (hx - x) * t, y - 20 + (hy - y) * t - Math.sin(t * 3.14) * 110, t0 + (t1 - t0) * t];
            const hidden = { opacity: 0, transform: T(X, Y, 0.3) };
            return [node, [{ ...hidden, offset: 0 }, { ...hidden, offset: at(ms - 5) }, { offset: at(ms), opacity: 1, transform: T(X, Y, 0.34, n * 60), easing: "ease-out" }, { offset: Math.min(0.99, at(ms + 420)), opacity: 0, transform: T(X + (n % 2 ? 16 : -16), Y + 46, 0.3, n * 60 + 160) }, { ...hidden, offset: 1 }], 0, len];
          }),
          [one("puff"), [{ transform: T(hx, hy, 0.3), opacity: 0 }, { transform: T(hx, hy, 0.3), opacity: 1, offset: 0.02 }, { transform: T(hx, hy - 12, 1.1), opacity: 0 }], 2670, 330, { e: OUT }],
        ],
        { len, calm: 1300 },
      );
    },

    /** The other big one: the clan's spirit is painted across the evening sky, stroke by stroke, then fireworks. */
    victory(color) {
      const { W, H } = view.L;
      const strokes = parts("stroke");
      const inks = parts("strokeInk");
      const data = spirit(color);
      const cost = (d) => 60 + d.len * 0.22;
      const total = data.reduce((sum, d) => sum + cost(d), 0);
      const tracks = [];
      let t = 700;
      data.forEach((d, n) => {
        const ms = (cost(d) / total) * 2500;
        const [axis, sign] = { r: ["X", -1], l: ["X", 1], d: ["Y", -1], u: ["Y", 1] }[d.dir];
        const wipe = (from) => [{ transform: `translate${axis}(${from}%)` }, { transform: `translate${axis}(0)` }];
        const o = { e: "cubic-bezier(.35,.1,.4,1)" };
        tracks.push([strokes[n], wipe(sign * 100), t, ms * 1.25, o], [inks[n], wipe(sign * -100), t, ms * 1.25, o]);
        t += ms;
      });
      const f0 = 3350; // the first firework
      const k = Math.max(0.5, Math.min(1.2, W / 1280));
      const chance = rng(77);
      const sparks = parts("spark");
      parts("boom").forEach((node, n) => {
        const X = W * [0.14, 0.85, 0.5, 0.3, 0.72, 0.1, 0.92, 0.55][n];
        const Y = H * [0.2, 0.16, 0.12, 0.1, 0.26, 0.4, 0.42, 0.3][n];
        const at = f0 + n * 310;
        const size = k * (1.1 + (n % 3) * 0.4);
        tracks.push([node, [{ transform: T(X, Y + 60 * k, 0.02), opacity: 1 }, { transform: T(X, Y, size, 8), opacity: 1, offset: 0.4, easing: "linear" }, { transform: T(X, Y + 5 * k, size * 1.06, 10), opacity: 1, offset: 0.75 }, { transform: T(X, Y + 16 * k, size * 1.12, 12), opacity: 0 }], at, 950, { e: OUT }]);
        for (let j = 0; j < 6; j++) {
          const a = (j / 6) * 6.283 + n;
          const d = (130 + chance() * 60) * k * (1 + (n % 3) * 0.3);
          tracks.push([sparks[n * 6 + j], [{ transform: T(X, Y, 0.3), opacity: 1 }, { transform: T(X + Math.cos(a) * d, Y + Math.sin(a) * d, 1.1 * k, 160), opacity: 1, offset: 0.5, easing: "ease-in" }, { transform: T(X + Math.cos(a) * d * 1.1, Y + Math.sin(a) * d + 90 * k, 0.2, 300), opacity: 0 }], at + 60, 1300, { e: "cubic-bezier(.1,.8,.4,1)" }]);
        }
      });
      return timeline(
        [
          [one("sky"), fadeIn, 0, 420, { calm: fadeIn }],
          [one("sun"), [{ transform: `translateY(${H * 0.5}px)` }, { transform: "translateY(0)" }], 120, 900, { e: OUT }],
          [one("spirit"), [{ transform: "scale(1)" }, { transform: "scale(1)", offset: 0.55 }, { transform: "scale(1.05)", offset: 0.62, easing: "ease-in-out" }, { transform: "scale(1)" }], 0, f0 + 1500],
          [one("win"), [{ opacity: 0, transform: "scale(2.4) rotate(-4deg)" }, { opacity: 1, transform: "scale(.96) rotate(0deg)", offset: 0.5 }, { opacity: 1, transform: "scale(1)" }], f0 - 100, 420, { calm: fadeIn }],
          [one("flash"), [{ opacity: 0 }, { opacity: 0.8, offset: 0.2 }, { opacity: 0 }], f0 + 40, 260],
          ...tracks,
        ],
        { calm: 700 },
      );
    },
    fireworks: 3350,
  };
}
