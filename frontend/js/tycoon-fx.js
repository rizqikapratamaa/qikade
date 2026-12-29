// The effects of World Tycoon: Grand Tour (ADR-0039): transform and opacity only, every one of them can be
// skipped, and with reduced motion they are over at once. The parts they move are built by
// tycoon-view.js and found by data-p; places are in the table's own pixels. How long each one takes is
// also written down in backend/src/bots.ts (TOUR_MS), so that the server's clock starts after it.

import { BOARD, EVENTS, PLAYER_COLORS } from "./tycoon-board.js";

const r1 = (v) => Math.round(v * 10) / 10;
const T = (x, y) => `translate(${r1(x)}px,${r1(y)}px)`;

export function createFx({ view, root, still }) {
  const live = new Set();
  const waits = new Set();
  let held = [];
  let skip = false;

  const all = (name) => [...root.querySelectorAll(`[data-p="${name}"]`)];
  const one = (name) => all(name)[0];
  const off = () => skip || still();
  const at = (i, dy = 0) => view.spot(i, dy);
  const calmly = (ms) => (off() ? Math.min(ms, 900) : ms);

  function run(node, frames, ms, o = {}) {
    if (!node) return Promise.resolve();
    const quiet = off() && !o.force;
    const a = node.animate(frames, { duration: quiet ? 1 : ms, delay: quiet ? 0 : (o.delay ?? 0), easing: o.ease ?? "cubic-bezier(.3,.7,.3,1)", fill: o.hold ? "both" : "backwards" });
    if (o.hold) held.push(a);
    live.add(a);
    return a.finished.catch(() => {}).then(() => void live.delete(a));
  }

  function wait(ms) {
    if (skip) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        waits.delete(done);
        resolve();
      };
      const timer = setTimeout(done, calmly(ms));
      waits.add(done);
    });
  }

  /** End whatever is going on now, and hurry through the rest. */
  function jump() {
    skip = true;
    for (const a of live) {
      try {
        a.finish();
      } catch {
        a.cancel();
      }
    }
    for (const done of [...waits]) done();
  }

  const clear = () => {
    for (const a of held) a.cancel();
    held = [];
  };

  /** Two dice tumble in, their faces flick by, and they stop. */
  async function dice(a, b) {
    await Promise.all(
      all("die").flatMap((die, k) => {
        const want = k ? b : a;
        const ms = 1050 + k * 110;
        const tumble = run(die, [{ transform: `translate(${k ? 210 : 260}px,-190px) rotate(${k ? 700 : 620}deg) scale(.7)`, opacity: 0 }, { transform: "translate(120px,-70px) rotate(420deg) scale(1.12)", opacity: 1, offset: 0.3 }, { transform: "translate(40px,14px) rotate(200deg) scale(1)", offset: 0.55, easing: "ease-out" }, { transform: "translate(16px,-26px) rotate(80deg) scale(1.04)", offset: 0.72, easing: "ease-in" }, { transform: "translate(0,0) rotate(0) scale(1)", offset: 0.9 }, { transform: "none" }], ms, { ease: "linear" });
        const faces = [...die.children].map((face, n) => {
          const frames = Array.from({ length: 10 }, (_, i) => ({ opacity: (i === 9 ? want - 1 : (i * 5 + k * 2) % 6) === n ? 1 : 0, offset: (i / 9) * 0.86, easing: "steps(1,end)" }));
          frames.push({ opacity: want - 1 === n ? 1 : 0, offset: 1 });
          return run(face, frames, ms, { ease: "linear" });
        });
        return [tumble, ...faces];
      }),
    );
  }

  /** The curve round the board through the spaces passed, as points. */
  function path(from, steps) {
    const points = [];
    for (let s = 0; s < steps; s++) {
      const [a, b, c, e] = [-1, 0, 1, 2].map((d) => at((from + s + d + BOARD) % BOARD));
      const t = 0.15;
      const p1 = [b.x + (c.x - a.x) * t, b.y + (c.y - a.y) * t];
      const p2 = [c.x - (e.x - b.x) * t, c.y - (e.y - b.y) * t];
      for (let i = s ? 1 : 0; i <= 5; i++) {
        const u = i / 5;
        const v = 1 - u;
        points.push([v * v * v * b.x + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * c.x, v * v * v * b.y + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * c.y]);
      }
    }
    return points;
  }

  /** By train for 1 to 6 spaces, by plane for more, or when flying from the airport. `seat` is the colour. */
  async function travel(id, seat, from, to, steps) {
    const token = one(`tok${id}`);
    const z = at(to).s;
    if (token) run(token, [{ opacity: 0 }, { opacity: 0 }], 60_000, { hold: true, force: true });
    if (off()) return clear();
    if (steps && steps <= 6) {
      const q = path(from, steps);
      const n = q.length - 1;
      const frames = q.map(([x, y], i) => {
        const [ax, ay] = q[Math.max(0, i - 1)];
        const [bx, by] = q[Math.min(n, i + 1)];
        const d = bx - ax;
        const tip = Math.max(-26, Math.min(26, Math.atan2(by - ay, Math.abs(d) + 14) * 34));
        return { transform: `${T(x, y - (i % 2 ? 3 : 0))} scale(${r1((d < 0 ? -1 : 1) * z)},${r1(z)}) rotate(${r1(tip)}deg)`, opacity: 1 };
      });
      all("puff")
        .slice(0, steps * 2)
        .forEach((puff, i) => {
          const [x, y] = q[Math.min(n, Math.floor(i * 2.5))];
          run(puff, [{ transform: `${T(x, y - 26)} scale(.2)`, opacity: 0 }, { transform: `${T(x, y - 40)} scale(.7)`, opacity: 1, offset: 0.3 }, { transform: `${T(x, y - 78)} scale(1)`, opacity: 0 }], 900, { delay: 120 + i * 125 });
        });
      await run(all("train")[seat], frames, 330 + steps * 250, { ease: "cubic-bezier(.35,.05,.4,1)" });
    } else {
      const a = at(from);
      const b = at(to);
      const up = 70 + Math.hypot(b.x - a.x, b.y - a.y) * 0.28;
      const face = b.x < a.x ? -1 : 1;
      const flight = [];
      const shadow = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u;
        const h = Math.sin(u * Math.PI);
        const k = z * (0.8 + h * 0.55);
        flight.push({ transform: `${T(x, y - h * up - 14)} scale(${(face * k).toFixed(2)},${k.toFixed(2)}) rotate(${r1(-Math.cos(u * Math.PI) * 24)}deg)`, opacity: 1 });
        shadow.push({ transform: `${T(x, y)} scale(${(z * (1 - h * 0.4)).toFixed(2)})`, opacity: 0.28 });
      }
      run(one("shade"), shadow, 1500, { ease: "cubic-bezier(.45,.05,.4,1)" });
      await run(all("plane")[seat], flight, 1500, { ease: "cubic-bezier(.45,.05,.4,1)" });
    }
    clear();
  }

  /** The pins drop on the map, one for each choice. */
  const drop = () => Promise.all(all("pinb").map((pin, k) => run(pin, [{ transform: "translateY(-90px) scale(.6)", opacity: 0 }, { transform: "translateY(0) scale(1.1,.86)", opacity: 1, offset: 0.55 }, { transform: "translateY(-10px) scale(.96,1.05)", offset: 0.78 }, { transform: "none" }], 460, { delay: k * 110 })));
  const land = (id) => run(one(`tokin${id}`), [{ transform: "translateY(-26px) scale(.92,1.1)" }, { transform: "translateY(0) scale(1.14,.84)", offset: 0.5 }, { transform: "translateY(-7px) scale(.98,1.04)", offset: 0.75 }, { transform: "none" }], 420);
  const pop = (name) => run(one(name), [{ transform: "scale(1.28)" }, { transform: "scale(1)" }], 300);

  function ring(i, color, delay = 0) {
    const q = at(i);
    const node = one("ring");
    if (node) node.style.borderColor = color;
    return run(node, [{ transform: `${T(q.x, q.y)} scale(.2,.12)`, opacity: 0 }, { transform: `${T(q.x, q.y)} scale(.5,.3)`, opacity: 1, offset: 0.15 }, { transform: `${T(q.x, q.y)} scale(1.6,.95)`, opacity: 0 }], 620, { delay });
  }

  const shake = (by, ms, delay = 0) => run(root.querySelector(".gt-window"), [{ translate: "0 0" }, { translate: `${by}px ${-by}px` }, { translate: `${-by}px ${by}px` }, { translate: `${by / 2}px ${by / 2}px` }, { translate: "0 0" }], ms, { delay, ease: "linear" });

  /** The ownership stamp slams on the city. */
  async function stamp(seat, i) {
    const q = at(i, -34);
    const x = Math.max(62, Math.min(view.L.W - 62, q.x));
    const to = T(x, q.y);
    if (off()) return;
    shake(4, 260, 250);
    ring(i, PLAYER_COLORS[seat], 240);
    await run(all("stamp")[seat], [{ transform: `${to} translate(60px,-150px) scale(2.5) rotate(24deg)`, opacity: 0 }, { transform: `${to} translate(30px,-70px) scale(1.9) rotate(14deg)`, opacity: 1, offset: 0.16, easing: "cubic-bezier(.7,0,1,.6)" }, { transform: `${to} scale(.78) rotate(0)`, opacity: 1, offset: 0.26 }, { transform: `${to} scale(.9)`, opacity: 1, offset: 0.34 }, { transform: `${to} scale(.86)`, opacity: 1, offset: 0.82 }, { transform: `${to} scale(.86)`, opacity: 0 }], 900, { ease: "linear" });
  }

  function sparks(x, y, n, far) {
    if (off()) return;
    all("spark")
      .slice(0, n)
      .forEach((spark, k) => {
        const a = (k / n) * 6.283 + 0.3;
        const d = far * (0.6 + ((k * 7) % 5) / 10);
        run(spark, [{ transform: `${T(x, y)} scale(.2)`, opacity: 1 }, { transform: `${T(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8)} scale(1) rotate(160deg)`, opacity: 1, offset: 0.55 }, { transform: `${T(x + Math.cos(a) * d * 1.15, y + Math.sin(a) * d * 0.8 + 34)} scale(.5) rotate(260deg)`, opacity: 0 }], 900 + (k % 4) * 90);
      });
  }

  /** A building rises: dust, an overshoot, then sparks. A landmark takes longer. */
  async function rise(i, level) {
    const big = level === 3;
    const q = at(i);
    if (off()) return;
    all("puff")
      .slice(0, big ? 10 : 6)
      .forEach((puff, k) => {
        const side = k % 2 ? 1 : -1;
        const x = q.x + side * (14 + k * 4) * q.s;
        const y = q.y - 2;
        run(puff, [{ transform: `${T(q.x, y)} scale(.3)`, opacity: 0 }, { transform: `${T(x, y - 6)} scale(.9)`, opacity: 1, offset: 0.35 }, { transform: `${T(x + side * 26, y - 18)} scale(.5)`, opacity: 0 }], 760, { delay: k * (big ? 90 : 40) });
      });
    if (big) shake(3, 900);
    await run(one(`city${i}`), [{ transform: "scale(1.1,.02)", opacity: 1 }, { transform: "scale(.88,1.18)", offset: 0.5 }, { transform: "scale(1.08,.92)", offset: 0.7 }, { transform: "scale(.98,1.04)", offset: 0.86 }, { transform: "none" }], big ? 1150 : 700, { ease: "ease-out" });
    sparks(q.x, q.y - 60 * q.s, big ? 18 : 8, big ? 130 : 70);
    if (big) {
      ring(i, "#ffc933");
      await wait(650);
    }
  }

  /** Coins fly from one place to another, one arc each. */
  async function coins(a, b, n = 8, shift = 0) {
    if (off()) return;
    await Promise.all(
      all("coin")
        .slice(shift, shift + n)
        .map((coin, k) => {
          const mx = (a.x + b.x) / 2 + ((k % 3) - 1) * 26;
          const my = Math.min(a.y, b.y) - 70 - (k % 4) * 16;
          const frames = Array.from({ length: 9 }, (_, i) => {
            const u = i / 8;
            const v = 1 - u;
            return { transform: `${T(v * v * a.x + 2 * v * u * mx + u * u * b.x, v * v * a.y + 2 * v * u * my + u * u * b.y)} scale(${i === 0 ? 0.4 : i === 8 ? 0.6 : 1})`, opacity: i === 8 ? 0 : 1 };
          });
          return run(coin, frames, 600, { delay: k * 45, ease: "cubic-bezier(.45,.1,.6,1)" });
        }),
    );
  }

  /** A sum that floats up from where it happened. */
  function say(words, x, y, color) {
    const node = one("float");
    if (!node || skip) return Promise.resolve();
    node.textContent = words;
    node.style.background = color || "#14224a";
    const X = Math.max(70, Math.min(view.L.W - 70, x));
    const Y = Math.max(view.L.kind === "phone" ? 130 : 60, y);
    return run(node, [{ transform: `${T(X, Y)} translate(-50%,0) scale(.6)`, opacity: 0 }, { transform: `${T(X, Y - 20)} translate(-50%,0) scale(1.08)`, opacity: 1, offset: 0.16 }, { transform: `${T(X, Y - 24)} translate(-50%,0) scale(1)`, opacity: 1, offset: 0.8 }, { transform: `${T(X, Y - 44)} translate(-50%,0) scale(1)`, opacity: 0 }], 1400, { force: true });
  }

  /** The auction's hammer: three knocks, then the big one. */
  async function hammer() {
    if (off()) return;
    const { x, y } = view.middle();
    const base = T(x, y);
    run(one("block"), [{ transform: `${base} translate(0,40px)`, opacity: 0 }, { transform: base, opacity: 1, offset: 0.1 }, { transform: base, opacity: 1, offset: 0.9 }, { transform: base, opacity: 0 }], 1300, { ease: "linear" });
    wait(840).then(() => {
      sparks(x, y, 14, 110);
      shake(5, 260);
    });
    await run(one("hammer"), [[34, 0, 0], [34, 0.08, 1], [-4, 0.18, 1], [22, 0.28, 1], [-4, 0.38, 1], [60, 0.56, 1], [-6, 0.65, 1], [6, 0.72, 1], [0, 0.78, 1], [0, 0.92, 1], [0, 1, 0]].map(([d, offset, opacity]) => ({ transform: `${base} rotate(${d}deg)`, opacity, offset })), 1300, { ease: "linear" });
  }

  /** A world event sweeps the whole map from left to right. `words` is the line under its name. */
  async function sweep(kind, words) {
    view.banner(kind, words);
    const banner = one("banner");
    const [vx, vy, W, vh] = view.L.view;
    if (still() || skip) return run(banner, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }], skip ? 1 : 1800, { ease: "linear", force: !skip });
    const storm = kind === "storm";
    const tint = one("tint");
    if (tint) Object.assign(tint.style, { background: storm ? "#14224a" : EVENTS[kind].color, left: `${vx}px`, top: `${vy}px`, width: `${W}px`, height: `${vh}px` });
    run(tint, [{ opacity: 0 }, { opacity: storm ? 0.42 : 0.16, offset: 0.2 }, { opacity: storm ? 0.42 : 0.16, offset: 0.75 }, { opacity: 0 }], 1800, { ease: "linear" });
    if (storm) {
      const flash = one("flash");
      Object.assign(flash.style, { left: `${vx}px`, top: `${vy}px`, width: `${W}px`, height: `${vh}px` });
      for (const delay of [500, 900]) run(flash, [{ opacity: 0 }, { opacity: 0.75, offset: 0.1 }, { opacity: 0.1, offset: 0.3 }, { opacity: 0.6, offset: 0.4 }, { opacity: 0 }], 420, { delay, ease: "linear" });
    }
    run(banner, [{ transform: `translateX(${-W}px)`, opacity: 1 }, { transform: "translateX(0)", offset: 0.2, easing: "linear" }, { transform: "translateX(8px)", offset: 0.78, easing: "cubic-bezier(.6,0,.9,.4)" }, { transform: `translateX(${W}px)`, opacity: 1 }], 1800);
    all("bit").forEach((bit, k) => {
      const y = vy + 40 + ((k * 53) % Math.max(1, vh - 80));
      run(bit, [{ transform: `${T(vx - 40, y)} rotate(0)`, opacity: 1 }, { transform: `${T(vx + W - 10, y + ((k % 5) - 2) * 34)} rotate(${k % 2 ? 900 : -700}deg)`, opacity: 0 }], 1100 + (k % 6) * 90, { delay: 100 + k * 20, ease: "linear" });
    });
    const picture = all("ev").find((n) => n.dataset.k === kind);
    const mid = view.middle();
    await run(picture, [{ transform: `${T(vx - 320, vy + vh * 0.18)} scale(.9)`, opacity: 1 }, { transform: `${T(mid.x - 150, vy + vh * 0.16)} scale(1)`, opacity: 1, offset: 0.42, easing: "ease-in-out" }, { transform: `${T(mid.x - 136, vy + vh * 0.15)} scale(1.04)`, opacity: 1, offset: 0.7, easing: "cubic-bezier(.6,0,.9,.5)" }, { transform: `${T(vx + W - 220, vy + vh * 0.14)} scale(.9)`, opacity: 0 }], 1800);
  }

  /** The departure board turns over. */
  const flip = () => all("flap").forEach((flap, k) => run(flap, [{ transform: "rotateX(-90deg)" }, { transform: "rotateX(24deg)", offset: 0.6 }, { transform: "none" }], 460, { delay: k * 130 }));

  /** Two cities change hands, passing each other over the map. */
  async function swap(a, b, pictures) {
    if (off()) return;
    const nodes = all("swap");
    nodes.forEach((n, k) => pictures[k] && (n.src = pictures[k]));
    await Promise.all(
      [
        [a, b, -1],
        [b, a, 1],
      ].map(([p, q, side], k) => {
        const frames = Array.from({ length: 13 }, (_, i) => {
          const u = i / 12;
          const h = Math.sin(u * Math.PI);
          return { transform: `${T(p.x + (q.x - p.x) * u + h * side * 30, p.y + (q.y - p.y) * u - h * (90 + side * 46))} scale(${(0.7 + h * 0.7).toFixed(2)}) rotate(${r1(h * side * 14)}deg)`, opacity: i === 12 ? 0 : 1 };
        });
        return run(nodes[k], frames, 900, { ease: "cubic-bezier(.45,.05,.4,1)" });
      }),
    );
    sparks(b.x, b.y, 14, 90);
  }

  const turnOver = () => run(one("toast"), [{ transform: "perspective(900px) rotateY(88deg) scale(.8)", opacity: 0 }, { transform: "perspective(900px) rotateY(-14deg) scale(1.04)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], 420);

  return {
    wait,
    jump,
    pop,
    dice,
    travel,
    drop,
    land,
    ring,
    stamp,
    sparks,
    rise,
    coins,
    say,
    hammer,
    sweep,
    flip,
    swap,
    turnOver,
    /** A new thing to show: nothing is skipped until asked for again. */
    fresh() {
      skip = false;
    },
    get skipping() {
      return skip;
    },
    clear,
  };
}
