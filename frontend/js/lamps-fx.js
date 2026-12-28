// What a card of Seven Lamps does to the table (ADR-0033): twenty-two effects, each one an answer to
// something a player did. The table (lamps.js) knows what lies where; this file only moves it, lights it
// and gives it a sound. DOM animations use transform and opacity alone (ADR-0020), everything is over after
// a second or two, and with reduced motion only the words, the sounds and the result are left.

import { el } from "./api.js";
import { cardNode, cardBack } from "./arcade-art.js";
import { bolt, burst, confetti, pulse, stream } from "./fx.js";
import { sfx } from "./game-audio.js";
import { glowOf } from "./lamps-art.js";
import { kindOf, numberOf } from "./lamps-cards.js";
import * as settings from "./settings.js";

const EASE = "cubic-bezier(.2,.8,.2,1)";
const CARD = 84; // how wide a flying card is drawn, before it is scaled to where it lands
const CARD_H = 122.5;
const GOLD = "#ffd27a";
const CREAM = "#fffaf0";
const RED = "#ff5c6c";
const PINK = "#ff8d98";
const CONFETTI = ["#ff8a70", "#ffb457", "#b3a4ff", "#c9dc70", "#eaa2ee", "#55ddcc", "#ffd27a", "#74e6b6", "#ff8fb4"];

/** Thrown inside an effect when the table it plays on is gone. */
export const STOPPED = Symbol("stopped");

/**
 * @param view  the table: `you()`, `commit(note, opts)`, `show(k)`, `tell(note)`, `count()`, `spot(card, lit)`,
 * `lamps(n)`, `mark(keys)`, `dark(k)`, `seat(id)`, `card(k)`, `hand(id)` and the fixed `nodes`
 */
export function createDirector(view) {
  const { nodes } = view;
  const air = el("div", { class: "air", "aria-hidden": "true" }); // the cards in flight, over everything
  document.body.append(air);
  const bulbs = [...nodes.felt.querySelectorAll(".bulbs i")];
  const glow = nodes.felt.querySelector(".rim-glow");
  let run = 0;
  let rate = 1;
  let pulsing = 0;

  const still = () => settings.reducedMotion();
  async function wait(ms) {
    const mine = run;
    await new Promise((r) => setTimeout(r, ms * rate));
    if (mine !== run) throw STOPPED;
  }
  /** Animate, and resolve when it is over. Not waiting for it is fine. */
  function anim(node, frames, options) {
    if (!node || still()) return Promise.resolve();
    const o = typeof options === "number" ? { duration: options } : options;
    node.animate(frames, { easing: EASE, ...o }).playbackRate = 1 / rate;
    const over = wait(o.duration + (o.delay ?? 0));
    over.catch(() => {});
    return over;
  }

  // ---------- places, in viewport pixels ----------

  function box(node) {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: node.offsetWidth || r.width, h: node.offsetHeight || r.height, left: r.left, right: r.right, top: r.top };
  }
  const mine = (id) => id === view.you();
  /** Where a card lies, and how it is turned. */
  const slot = (k) => ({ ...box(view.card(k).node), r: view.card(k).tilt });
  /** Where the lamp itself sits on a card. */
  function lampOn(k) {
    const { node, own } = view.card(k);
    const b = box(node);
    return own ? { ...b, y: b.y - b.h * 0.07 } : b;
  }
  const seatOf = (id) => view.seat(id);
  const person = (id) => box(mine(id) ? nodes.hand : seatOf(id).buddy);
  const purse = (id) => box(seatOf(id).points);
  const face = (k) => view.card(k)?.face;

  // ---------- a card in the air ----------

  function flyer(card, lit = true) {
    const front = cardNode(card, "l", { both: true });
    front.classList.toggle("is-dark", !lit);
    const node = el("span", { class: "flyer" }, el("span", { class: "flyer-front" }, front), el("span", { class: "flyer-back" }, cardBack()));
    air.append(node);
    return { node, front, card };
  }
  const at = (b, scale, turned = 0, tilt = 0) => `translate(${b.x - CARD / 2}px,${b.y - CARD_H / 2}px) perspective(900px) scale(${scale}) rotateZ(${tilt}deg) rotateY(${turned}deg)`;
  const fits = (b) => b.w / CARD;
  const fly = (f, frames, options) => anim(f.node, frames, { fill: "both", ...options });

  /** The lamp on a card in the air comes on. */
  async function switchOn(f, b, size = 1) {
    f.front.classList.remove("is-dark");
    anim(f.front.querySelector(".card-lit"), [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.15, offset: 0.3 }, { opacity: 1, offset: 0.45 }, { opacity: 0.4, offset: 0.62 }, { opacity: 1 }], { duration: 230, easing: "linear" });
    sfx.flick();
    if (f.card !== "z0") {
      const lamp = { x: b.x, y: b.y - b.w * 0.1 * size };
      pulse(lamp, glowOf(f.card), 70 * size);
      burst(lamp, "streak", size > 1 ? 26 : 14, [glowOf(f.card), CREAM], { speed: size > 1 ? 300 : 190, up: 40, life: 0.5 });
    }
    await wait(size > 1 ? 260 : 170);
  }

  /** From the deck to the middle, face down; it turns over dark and lights up. Returns the card in the air. */
  async function reveal(card, { slow = false, quick = false } = {}) {
    const f = flyer(card, false);
    const deck = box(nodes.deck);
    const spot = box(nodes.spot);
    anim(nodes.deck, [{ transform: "none" }, { transform: "translateY(4px)" }, { transform: "none" }], 220);
    if (slow) {
      const table = box(nodes.table);
      const middle = { x: table.x, y: box(nodes.felt).y, w: CARD };
      const size = Math.min(2.1, (table.w / CARD) * 0.45);
      sfx.slow();
      shade(0.68);
      await fly(f, [{ transform: at(deck, fits(deck), 180) }, { transform: at(middle, size, 180) }], { duration: 380 });
      await fly(f, [{ transform: at(middle, size, 180) }, { transform: at(middle, size * 1.03, 104) }], { duration: 480, easing: "cubic-bezier(.3,0,.2,1)" });
      await fly(f, [102, 107, 101, 106, 100, 105, 97].map((r) => ({ transform: at(middle, size * 1.04, r, (r % 3) - 1) })), { duration: 430, easing: "linear" });
      await fly(f, [{ transform: at(middle, size * 1.04, 97) }, { transform: at(middle, size * 1.1) }], { duration: 170, easing: "ease-in" });
      await switchOn(f, middle, size);
      shade(0);
      return Object.assign(f, { from: middle, scale: size * 1.1 });
    }
    sfx.deal();
    const up = { x: (deck.x + spot.x) / 2, y: deck.y - 34 };
    await fly(
      f,
      [
        { transform: at(deck, fits(deck), 180), easing: "cubic-bezier(.3,.6,.5,1)" },
        { transform: at(up, 1.16 * fits(deck), 90, 6), offset: 0.5, easing: "cubic-bezier(.4,0,.8,.5)" },
        { transform: at(spot, fits(spot)) },
      ],
      { duration: quick ? 300 : 400, easing: "linear" },
    );
    await switchOn(f, spot);
    return Object.assign(f, { from: spot, scale: fits(spot) });
  }

  /** A card lit in the middle that is about to go somewhere. */
  function fromSpot(card) {
    const spot = box(nodes.spot);
    return Object.assign(flyer(card), { from: spot, scale: fits(spot) });
  }

  /** Into a hand, where its place (`k`) has already been kept free. */
  async function toHand(f, k, id) {
    const to = slot(k);
    const own = mine(id);
    const up = { x: (f.from.x + to.x) / 2 + (own ? 26 : 0), y: (f.from.y + to.y) / 2 - 34 };
    await fly(
      f,
      [{ transform: at(f.from, f.scale) }, { transform: at(up, ((f.scale + fits(to)) / 2) * 1.06, 0, own ? 9 : -9), offset: 0.5 }, { transform: at(to, fits(to), 0, to.r) }],
      { duration: own ? 330 : 270, easing: "cubic-bezier(.45,.05,.55,.95)" },
    );
    land(f, k);
  }
  function land(f, k) {
    f.node.remove();
    view.show(k);
    anim(face(k), [{ transform: "scale(1.08,.94)" }, { transform: "scale(.97,1.04)", offset: 0.45 }, { transform: "none" }], 240);
  }

  // ---------- the table's own lights ----------

  const shade = (opacity) => (nodes.shade.style.opacity = still() ? 0 : opacity);
  const flash = (frames, duration) => anim(nodes.flash, frames.map((opacity) => ({ opacity })), { duration, easing: "linear" });

  /** Every bulb round the table takes on a colour for a moment. */
  function rim(color, spread = 40) {
    if (still()) return;
    nodes.felt.style.setProperty("--pulse", color);
    nodes.felt.classList.add("pulsing");
    clearTimeout(pulsing);
    pulsing = setTimeout(() => nodes.felt.classList.remove("pulsing"), 640);
    bulbs.forEach((bulb, i) => anim(bulb, [{ transform: "scale(1.9)" }, { transform: "scale(1)", offset: 0.7 }, { transform: "none" }], { duration: 560, delay: (i % 4) * spread * 0.5, easing: "linear" }));
    anim(glow, [{ opacity: 0.9 }, { opacity: 0 }], 620);
  }
  const shake = (node, by, duration = 320) => anim(node, [0, -by, by, -by * 0.7, by * 0.6, -by * 0.3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration, easing: "linear" });
  const hop = (id) =>
    anim(
      seatOf(id).buddy,
      [
        { transform: "none" },
        { transform: "translateY(2px) scale(1.12,.86)", offset: 0.18 },
        { transform: "translateY(-15px) scale(.94,1.08)", offset: 0.5 },
        { transform: "translateY(0) scale(1.08,.92)", offset: 0.82 },
        { transform: "none" },
      ],
      460,
    );
  const pop = (node, size = 1.22, duration = 420) => anim(node, [{ transform: "none" }, { transform: `scale(${size})` }, { transform: "none" }], duration);

  /** The light runs round the rim to whoever is next. */
  function turn(from, to) {
    if (still() || !seatOf(to)) return;
    const middle = box(nodes.felt);
    const angle = (id) => {
      const b = box(seatOf(id).zone);
      return ((Math.atan2(b.y - middle.y, b.x - middle.x) * 180) / Math.PI + 360) % 360;
    };
    const start = from && seatOf(from) ? angle(from) : angle(to) - 90;
    let end = angle(to);
    while (end <= start) end += 360;
    nodes.felt.style.setProperty("--pulse", GOLD);
    anim(glow, [{ opacity: 0 }, { opacity: 0.7 }, { opacity: 0 }], { duration: 520, easing: "linear" });
    bulbs.forEach((bulb, i) => {
      const own = (i / bulbs.length) * 360;
      const on = own < start ? own + 360 : own;
      if (on <= end) anim(bulb, [{ transform: "none" }, { transform: "scale(2.3)" }, { transform: "none" }], { duration: 300, delay: ((on - start) / (end - start)) * 260, easing: "linear" });
    });
    hop(to);
  }

  // ---------- one effect for each thing that can happen ----------

  /** A lamp comes on in a hand, and in the row of seven when the hand is yours. */
  function lit(id, k) {
    const lamp = lampOn(k);
    const color = glowOf(view.card(k).v);
    if (!mine(id)) return burst(lamp, "streak", 6, [color, CREAM], { speed: 120, up: 50, life: 0.45, size: 2 });
    const n = view.lit(id);
    const bulb = nodes.lamps.children[n - 1];
    sfx.lamp(n);
    stream(lamp, bulb, GOLD, 5, { life: 0.4 });
    anim(bulb, [{ transform: "none" }, { transform: "scale(1.7)" }, { transform: "none" }], { duration: 420, delay: 300, easing: "cubic-bezier(.34,1.4,.64,1)" });
    view.count();
  }

  async function drawn(n, next) {
    const id = n.player;
    const own = mine(id);
    const surged = n.why === "surge" || n.why === "over";
    // The next note says that this card repeats a number: it lights no lamp.
    const repeat = (next?.kind === "blown" || next?.kind === "saved") && next.player === id && next.keys[1] === n.k;
    if (surged) view.tell(n);

    if (n.why === "deal" && n.k !== undefined) {
      const deck = box(nodes.deck);
      const f = flyer(n.card, false);
      sfx.deal();
      view.commit(n, { hide: n.k, limbo: repeat });
      const to = slot(n.k);
      const up = { x: (deck.x + to.x) / 2, y: (deck.y + to.y) / 2 - 40 };
      await fly(f, [{ transform: at(deck, fits(deck), 180) }, { transform: at(up, (fits(deck) + fits(to)) / 2, 85, 10), offset: 0.55 }, { transform: at(to, fits(to), 0, to.r) }], { duration: 380, easing: "cubic-bezier(.4,.1,.5,1)" });
      land(f, n.k);
    } else {
      const f = await reveal(n.card, { slow: n.slow, quick: !own || surged });
      view.commit(n, { hide: n.k, limbo: repeat });
      if (n.k === undefined) {
        f.node.remove(); // it stays in the middle until somebody has aimed it
        view.tell(n);
        sfx.card();
        return wait(own ? 200 : 460);
      }
      await toHand(f, n.k, id);
    }
    if (repeat) return;
    if (!surged) view.tell(n);

    const kind = kindOf(n.card);
    if (n.card === "fuse") {
      sfx.boost();
      pulse(lampOn(n.k), GOLD, own ? 80 : 40);
      return wait(260);
    }
    if (kind === "boost") return boosted(id, n);
    if (n.card === "u7") return; // the wipe that follows is the effect
    lit(id, n.k);
    if (n.card === "l13") await lucky(id, n.k);
    if (n.card === "z0") await blackout(id, n.k);
    await wait(own ? 260 : 160);
  }

  async function boosted(id, n) {
    const own = mine(id);
    const to = purse(id);
    if (n.card === "x2") {
      sfx.double();
      // Every number in the hand is there twice for a moment.
      view.hand(id).filter((c) => numberOf(c.v) !== undefined).forEach((c, i) => {
        const node = face(c.k);
        const ghost = node.cloneNode(true);
        ghost.classList.add("ghost");
        node.after(ghost);
        anim(ghost, [{ opacity: 0.95, transform: "none" }, { opacity: 0, transform: `translate(${own ? 30 : 8}px,-${own ? 62 : 16}px) scale(1.14) rotate(7deg)` }], { duration: 680, delay: i * 70, easing: "cubic-bezier(.2,.7,.3,1)", fill: "both" });
        setTimeout(() => ghost.remove(), 760 + i * 70);
      });
      await wait(own ? 460 : 260);
    } else {
      sfx.boost();
      stream(lampOn(n.k), to, GOLD, own ? 16 : 5);
      await wait(own ? 480 : 260);
    }
    if (own) {
      view.count();
      pulse(to, GOLD, n.card === "x2" ? 110 : 70);
      if (n.card === "x2") burst(to, "streak", 24, [GOLD, CREAM, "#ff6a3d"], { speed: 260, up: 60 });
    }
    await wait(own ? 240 : 60);
  }

  async function lucky(id, k) {
    const own = mine(id);
    const lamp = lampOn(k);
    sfx.lucky();
    rim("#ffc94a");
    pulse(lamp, "#ffc94a", own ? 150 : 60);
    burst(lamp, "rect", own ? 34 : 10, ["#ffc94a", "#dd3d7c", CREAM], { speed: own ? 320 : 160, up: 200, life: 1.1, size: own ? 9 : 5 });
    await anim(face(k), [{ transform: "perspective(600px) rotateY(0)" }, { transform: `perspective(600px) translateY(-${own ? 26 : 6}px) rotateY(180deg)`, offset: 0.5 }, { transform: "perspective(600px) rotateY(360deg)" }], 620);
    await wait(120);
  }

  async function blackout(id, k) {
    const own = mine(id);
    sfx.dark();
    nodes.felt.classList.add("lights-out");
    shade(0.55);
    pulse(lampOn(k), "#8d80ad", own ? 160 : 60);
    if (own) anim(nodes.points, [1, 0.1, 0.8, 0.2, 1].map((opacity) => ({ opacity })), { duration: 620, easing: "linear" });
    await wait(620);
    if (own) view.count();
    nodes.felt.classList.remove("lights-out");
    shade(0);
    await wait(200);
  }

  async function wiped(n) {
    const id = n.player;
    const own = mine(id);
    const lamp = lampOn(view.hand(id).findLast((c) => c.v === "u7").k);
    const at7 = lamp.x;
    sfx.unlucky();
    rim("#a7d13f");
    pulse(lamp, "#a7d13f", own ? 170 : 60);
    burst(lamp, "shard", own ? 26 : 8, ["#a7d13f", CREAM], { speed: own ? 340 : 150, up: 60, size: own ? 7 : 4 });
    shake(own ? nodes.table : seatOf(id).zone, own ? 6 : 3);
    await wait(140);
    await Promise.all(
      n.keys.map((k, i) => {
        const side = box(view.card(k).node).x < at7 ? -1 : 1;
        const far = own ? 1 : 0.4;
        return anim(
          face(k),
          [
            { transform: "none", opacity: 1 },
            { transform: `translate(${side * 14}px,-${own ? 26 : 8}px) rotate(${side * 8}deg)`, opacity: 1, offset: 0.3 },
            { transform: `translate(${side * 60 * far}px,${own ? 190 : 46}px) rotate(${side * 60}deg)`, opacity: 0 },
          ],
          { duration: 560, delay: i * 45, easing: "cubic-bezier(.4,0,.8,.6)", fill: "both" },
        );
      }),
    );
    view.commit(n);
    if (own) view.count();
    await wait(own ? 420 : 160);
  }

  async function blown(n) {
    const id = n.player;
    const own = mine(id);
    const [first, second] = n.keys;
    view.tell(n);
    view.mark(n.keys);
    const size = own ? 3.4 : 1.6;
    await wait(own ? 160 : 60);
    for (let i = 0; i < 4; i++) {
      bolt(lampOn(first), lampOn(second), PINK, { size, jag: own ? 54 : 14 });
      sfx.flick();
      shake(seatOf(id).zone, own ? 5 : 2, 100);
      await wait(100);
    }
    sfx.blown();
    // Lamp after lamp goes out, the one that did it first.
    const hand = view.hand(id);
    const rest = hand.filter((c) => c.k !== second).reverse();
    let lamps = rest.filter((c) => numberOf(c.v) !== undefined).length;
    for (const c of [hand.find((x) => x.k === second), ...rest]) {
      burst(lampOn(c.k), "shard", own ? 14 : 5, [glowOf(c.v), CREAM, "#8b74b0"], { speed: own ? 280 : 130, life: 0.85, size: own ? 8 : 4, up: 80 });
      view.dark(c.k);
      if (own && c.k !== second && numberOf(c.v) !== undefined) {
        burst(nodes.lamps.children[--lamps], "shard", 6, [GOLD, CREAM], { speed: 150, life: 0.6, size: 4, up: 50 });
        view.lamps(lamps);
      }
      await wait(own ? 75 : 40);
    }
    shake(own ? nodes.table : seatOf(id).zone, own ? 8 : 3, 420);
    if (own) nodes.felt.classList.add("lights-out");
    anim(nodes.black, [{ opacity: 0 }, { opacity: 0.88, offset: 0.08 }, { opacity: 0.3, offset: 0.2 }, { opacity: 0.84, offset: 0.3 }, { opacity: 0 }], { duration: own ? 820 : 380, easing: "linear" });
    view.commit(n);
    if (own) view.count();
    await wait(own ? 760 : 360);
    nodes.felt.classList.remove("lights-out");
  }

  async function saved(n) {
    const own = mine(n.player);
    const [first, second] = n.keys;
    view.mark(n.keys);
    bolt(lampOn(first), lampOn(second), PINK, { size: own ? 3 : 1.6 });
    sfx.zap();
    await wait(200);
    view.tell(n);
    const fuse = lampOn(n.fuse);
    bolt(lampOn(second), fuse, GOLD, { size: own ? 3.6 : 1.6, jag: 44 });
    burst(fuse, "streak", own ? 40 : 12, [GOLD, "#ff6a3d", CREAM], { speed: own ? 320 : 150, up: 120, life: 0.8 });
    pulse(fuse, GOLD, own ? 130 : 50);
    rim(GOLD);
    const burn = (k, turn) => {
      view.dark(k);
      return anim(face(k), [{ transform: "none", opacity: 1 }, { transform: "translateY(-16px) scale(1.12)", opacity: 1, offset: 0.35 }, { transform: `translateY(-70px) rotate(${turn}deg) scale(.55)`, opacity: 0 }], { duration: 680, fill: "both" });
    };
    burn(n.fuse, -24);
    await burn(second, 24);
    view.commit(n);
    if (own) view.count();
    await wait(80);
  }

  /** An action card flies at the player it is aimed at. */
  async function throwAt(id, card) {
    const f = fromSpot(card);
    const { from, scale } = f;
    const to = person(id);
    view.spot(card, false);
    await fly(
      f,
      [
        { transform: at(from, scale), opacity: 1 },
        { transform: at({ x: from.x, y: from.y - 26 }, scale * 1.25, 0, -8), offset: 0.35, opacity: 1 },
        { transform: at(to, scale * (mine(id) ? 1 : 0.55), 0, 18), offset: 0.9, opacity: 1 },
        { transform: at(to, 0.3, 0, 30), opacity: 0 },
      ],
      { duration: 440, easing: "cubic-bezier(.5,0,.8,.6)" },
    );
    f.node.remove();
  }

  async function used(n) {
    const id = n.target;
    const own = mine(id);
    view.spot(n.card, true);
    if (n.k !== undefined) {
      const f = fromSpot(n.card);
      view.commit(n, { hide: n.k });
      view.spot(n.card, false);
      sfx.deal();
      await toHand(f, n.k, id);
      view.tell(n);
      if (n.card !== "fuse") return drained(id, n);
      sfx.boost();
      pulse(lampOn(n.k), GOLD, 60);
      return wait(320);
    }
    await throwAt(id, n.card);
    view.commit(n);
    view.tell(n);
    const to = person(id);
    if (n.card === "lock") return; // the bar falls with the points it locks
    if (n.card === "more") {
      sfx.more();
      rim("#ff9d57");
      pulse(to, "#ff9d57", own ? 140 : 60);
      burst(to, "streak", 16, ["#ff9d57", CREAM], { speed: 220, up: 60 });
      return hop(id);
    }
    const hot = n.card === "over" ? "#f284c6" : "#ffe15c";
    const from = box(nodes.spot);
    (n.card === "over" ? sfx.overload : sfx.zap)();
    rim(hot, 60);
    flash([0, 0.2, 0.04, 0.14, 0], 420);
    for (let i = 0; i < (n.card === "over" ? 7 : 4); i++) {
      bolt(from, { x: to.left + to.w * (0.2 + 0.2 * (i % 4)), y: to.y - (own ? 30 : 0) }, hot, { size: own ? 4 : 2.6, jag: 64 });
      await wait(80);
    }
    burst(to, "streak", 30, [hot, CREAM], { speed: 340, up: 120 });
    await shake(n.card === "over" ? nodes.table : seatOf(id).zone, own ? 7 : 4, 300);
  }

  async function drained(id, n) {
    const own = mine(id);
    const points = purse(id);
    rim(RED);
    if (n.card === "d2") {
      sfx.half();
      // The lower half of every number goes dark while the cut runs through the hand.
      view.hand(id).filter((c) => numberOf(c.v) !== undefined).forEach((c, i) => {
        const cut = el("span", { class: "cut", "aria-hidden": "true" });
        face(c.k).append(cut);
        anim(cut, [{ transform: "scaleY(0)", opacity: 1 }, { transform: "scaleY(1)", opacity: 1, offset: 0.3 }, { transform: "scaleY(1)", opacity: 1, offset: 0.65 }, { transform: "scaleY(1)", opacity: 0 }], { duration: 760, delay: i * 40, easing: "linear", fill: "both" });
        setTimeout(() => cut.remove(), 820 + i * 40);
      });
      const hand = box(own ? nodes.hand : seatOf(id).cards);
      bolt({ x: hand.left + 4, y: hand.y + 8 }, { x: hand.right - 4, y: hand.y - 8 }, RED, { size: own ? 3 : 2, jag: 8 });
    } else sfx.drain();
    stream(points, lampOn(n.k), RED, own ? 16 : 5);
    shake(seatOf(id).zone, own ? 4 : 2, 260);
    await wait(own ? 460 : 300);
    burst(points, "shard", own ? 16 : 6, [RED, GOLD], { speed: own ? 200 : 110, up: 30, life: 0.6, size: own ? 6 : 4 });
    if (own) view.count();
    await wait(own ? 420 : 360);
  }

  async function banked(n) {
    const id = n.player;
    const own = mine(id);
    if (n.why === "lock") {
      sfx.lock();
      rim("#5cc8f0");
      view.commit(n);
      const { bar, zone } = seatOf(id);
      anim(bar, [{ transform: "translateY(-260%)", opacity: 0 }, { transform: "translateY(-200%)", opacity: 1, offset: 0.35, easing: "cubic-bezier(.6,0,1,.6)" }, { transform: "none", offset: 0.7 }, { transform: "translateY(-14%)", offset: 0.84 }, { transform: "none" }], { duration: 520, easing: "linear" });
      await wait(365);
      const b = box(bar);
      for (const x of [b.left, b.right]) burst({ x, y: b.y }, "streak", own ? 24 : 9, ["#5cc8f0", CREAM], { speed: own ? 330 : 150, up: 40 });
      await anim(zone, [{ transform: "none" }, { transform: "translateY(7px)" }, { transform: "translateY(-3px)" }, { transform: "none" }], 260);
      return wait(420);
    }
    const to = purse(id);
    sfx.bank();
    view.hand(id).forEach((c, i) => {
      stream(lampOn(c.k), to, glowOf(c.v), own ? 7 : 2, { life: 0.5, wait: i * 0.07 });
      anim(face(c.k), [{ transform: "none" }, { transform: `translateY(-${own ? 14 : 5}px)` }, { transform: "none" }], { duration: 320, delay: i * 70 });
    });
    await wait(own ? 760 : 420);
    pulse(to, "#74e0a2", own ? 90 : 46);
    if (own) {
      burst(to, "streak", 20, ["#74e0a2", GOLD, CREAM], { speed: 240, up: 40 });
      pop(nodes.points, 1.25, 320);
    }
    view.commit(n);
    view.tell(n);
    hop(id);
    await wait(320);
  }

  /** Two cards cross in the air. */
  async function swapped(n) {
    view.spot("swap", false);
    const { a, b } = n;
    const [A, B] = [slot(a.k), slot(b.k)];
    sfx.swap();
    rim("#45cda9");
    for (const p of [A, B]) pulse(p, "#45cda9", 60);
    const [fa, fb] = [flyer(a.v), flyer(b.v)];
    view.commit(n, { hide: [a.k, b.k] });
    view.tell(n);
    const cross = (f, from, to, up) =>
      fly(f, [{ transform: at(from, fits(from), 0, from.r) }, { transform: at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + up }, Math.max(0.62, ((fits(from) + fits(to)) / 2) * 1.25), 0, up > 0 ? -10 : 10), offset: 0.5 }, { transform: at(to, fits(to), 0, to.r) }], { duration: 560, easing: "cubic-bezier(.45,.05,.4,1)" });
    await Promise.all([cross(fa, A, slot(a.k), -46), cross(fb, B, slot(b.k), 46)]);
    land(fa, a.k);
    land(fb, b.k);
    for (const k of [a.k, b.k]) burst(lampOn(k), "streak", 14, ["#45cda9", CREAM], { speed: 180 });
    if (mine(a.player) || mine(b.player)) view.count();
    await wait(420);
  }

  async function stolen(n) {
    view.spot("steal", false);
    const { player: victim, k, v } = n.from;
    const own = mine(n.player);
    sfx.steal();
    rim("#bd95f2");
    await anim(face(k), [0, -3, 3, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 240, easing: "linear" });
    const from = slot(k);
    const f = flyer(v);
    view.commit(n, { hide: k });
    view.tell(n);
    const to = slot(k);
    await fly(f, [{ transform: at(from, fits(from), 0, from.r) }, { transform: at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - 60 }, Math.max(0.62, ((fits(from) + fits(to)) / 2) * 1.25), 0, 10), offset: 0.5 }, { transform: at(to, fits(to), 0, to.r) }], { duration: 560, easing: "cubic-bezier(.45,.05,.4,1)" });
    land(f, k);
    burst(lampOn(k), "streak", own ? 24 : 10, ["#bd95f2", CREAM], { speed: own ? 260 : 140, up: 40 });
    if (own || mine(victim)) view.count();
    await wait(420);
  }

  async function tossed(n) {
    view.spot("toss", false);
    const { player: owner, k, v } = n.from;
    const own = mine(owner);
    const from = slot(k);
    const spot = box(nodes.spot);
    sfx.toss();
    pulse(lampOn(k), "#cfc8dc", own ? 100 : 50);
    const f = flyer(v);
    view.commit(n);
    view.tell(n);
    await fly(
      f,
      [
        { transform: at(from, fits(from), 0, from.r), opacity: 1 },
        { transform: at({ x: from.x, y: from.y - (own ? 40 : 12) }, fits(from) * 1.15, 0, -8), opacity: 1, offset: 0.3 },
        { transform: at(spot, 0.25, 0, 200), opacity: 0 },
      ],
      { duration: 620, easing: "cubic-bezier(.4,0,.7,.7)" },
    );
    f.node.remove();
    burst(spot, "shard", 14, [glowOf(v), "#cfc8dc"], { speed: 200, up: 60, life: 0.6, size: 5 });
    if (own) view.count();
    await wait(360);
  }

  /** A card nobody could or would use. */
  async function discarded(n) {
    view.spot(n.card, true);
    view.tell(n);
    await wait(300);
    const f = fromSpot(n.card);
    view.commit(n);
    sfx.toss();
    await fly(f, [{ transform: at(f.from, f.scale), opacity: 1 }, { transform: at({ x: f.from.x + 60, y: f.from.y + 90 }, f.scale * 0.6, 0, 80), opacity: 0 }], { duration: 420, easing: "cubic-bezier(.4,0,.8,.6)" });
    f.node.remove();
    await wait(260);
  }

  async function allSeven(n) {
    const id = n.player;
    const own = mine(id);
    view.tell(n);
    shade(0.72);
    await wait(460);
    const numbers = view.hand(id).filter((c) => numberOf(c.v) !== undefined);
    for (const [i, c] of numbers.entries()) {
      const lamp = lampOn(c.k);
      sfx.lamp(i + 1);
      pulse(lamp, glowOf(c.v), own ? 130 : 60);
      burst(lamp, "streak", own ? 24 : 10, [glowOf(c.v), CREAM], { speed: own ? 400 : 200, up: 160, life: 0.8 });
      if (own) pulse(nodes.lamps.children[i], GOLD, 46);
      anim(face(c.k), [{ transform: "none" }, { transform: `translateY(-${own ? 34 : 10}px) scale(1.12)` }, { transform: "none" }], 380);
      await wait(105);
    }
    shade(0);
    sfx.seven();
    view.commit(n);
    if (own) view.count();
    if (!still()) nodes.felt.classList.add("blaze"); // the bulbs chase for as long as the fireworks last
    nodes.bonus.hidden = false;
    flash([0, 0.2, 0], 500);
    const table = box(nodes.felt);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      burst({ x: table.x + Math.cos(a) * table.w * 0.44, y: table.y + Math.sin(a) * table.h * 0.44 }, "rect", 24, CONFETTI, { speed: 420, up: 360, life: 2.1, size: 9 });
    }
    confetti(0.8);
    anim(nodes.bonus, [{ transform: "scale(2.6) rotate(-14deg)", opacity: 0 }, { transform: "scale(.92) rotate(-7deg)", opacity: 1, offset: 0.6 }, { transform: "rotate(-7deg)", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.5,0,.7,1)" });
    hop(id);
    await wait(1700);
    nodes.felt.classList.remove("blaze");
  }

  /** The cards of the last round go back, and the next deal begins. */
  async function newRound(n) {
    const spot = box(nodes.spot);
    const lying = view.faces();
    nodes.bonus.hidden = true;
    if (lying.length) {
      sfx.shuffle();
      const gap = Math.min(18, 400 / lying.length);
      lying.forEach((node, i) => {
        const b = box(node);
        const [x, y, turn] = [spot.x - b.x, spot.y - b.y, ((i * 47) % 60) - 30];
        anim(node, [{ transform: "none", opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${turn}deg) scale(${b.w < 60 ? 1.6 : 0.95})`, opacity: 1, offset: 0.8 }, { transform: `translate(${x}px,${y}px) rotate(${turn}deg) scale(.3)`, opacity: 0 }], { duration: 520, delay: i * gap, easing: "cubic-bezier(.5,0,.3,1)", fill: "both" });
      });
      await wait(540 + lying.length * gap);
    }
    view.commit(n);
    view.count();
    view.tell(n);
    await wait(260);
  }

  async function shuffled(n) {
    view.commit(n);
    sfx.shuffle();
    for (let i = 0; i < 3; i++) await anim(nodes.deck, [{ transform: "none" }, { transform: "rotate(-7deg) translateX(-5px)" }, { transform: "rotate(7deg) translateX(5px)" }, { transform: "none" }], 190);
  }

  async function held(n) {
    view.commit(n);
    await wait(320);
  }

  const EFFECTS = { round: newRound, shuffle: shuffled, draw: drawn, wait: held, blown, saved, wipe: wiped, bank: banked, use: used, swap: swapped, steal: stolen, toss: tossed, discard: discarded, seven: allSeven };

  /** With nothing moving there is still a sound for it, and time to read. */
  async function plain(n) {
    const card = n.kind === "swap" || n.kind === "steal" || n.kind === "toss" ? n.kind : n.card;
    const sound = {
      round: () => sfx.shuffle(),
      shuffle: () => sfx.shuffle(),
      draw: () => (n.k === undefined ? sfx.card() : numberOf(card) !== undefined && mine(n.player) ? sfx.lamp(view.lit(n.player)) : kindOf(card) === "boost" ? sfx.boost() : sfx.deal()),
      blown: () => sfx.blown(),
      saved: () => sfx.zap(),
      wipe: () => sfx.unlucky(),
      bank: () => (n.why === "lock" ? sfx.lock() : sfx.bank()),
      use: () => (card === "over" ? sfx.overload() : card === "surge" ? sfx.zap() : card === "more" ? sfx.more() : card === "d2" ? sfx.half() : kindOf(card) === "drain" ? sfx.drain() : sfx.deal()),
      swap: () => sfx.swap(),
      steal: () => sfx.steal(),
      toss: () => sfx.toss(),
      discard: () => sfx.toss(),
      seven: () => sfx.seven(),
    }[n.kind];
    if (card !== undefined && n.kind !== "blown" && n.kind !== "saved") view.spot(card, n.kind === "draw" && n.k === undefined);
    view.commit(n);
    view.tell(n);
    view.count();
    sound?.();
    await wait({ blown: 1200, seven: 1600, saved: 900, use: 700, swap: 700, steal: 700, toss: 700, discard: 700, wipe: 900 }[n.kind] ?? 260);
  }

  return {
    turn,
    /** Play one note; `next` is the one after it, `backlog` how many are still waiting. */
    async play(n, next, backlog = 0) {
      rate = backlog > 16 ? 0.45 : backlog > 8 ? 0.7 : 1;
      await (still() ? plain(n) : EFFECTS[n.kind]?.(n, next));
    },
    wait,
    /** Drop everything in the air: the table is gone, or it jumps to where it should be. */
    stop() {
      run++;
      air.replaceChildren();
      shade(0);
      nodes.bonus.hidden = true;
      nodes.felt.classList.remove("blaze", "lights-out", "pulsing");
    },
  };
}
