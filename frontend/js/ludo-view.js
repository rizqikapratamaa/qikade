// The nodes of Ludo: Shadow Village's table (ADR-0038). `draw` shows a table as ludo.js describes it, without
// motion; ludo-fx.js moves the parts, which it asks for by name (`part`, `parts`). Places come from
// ludo-layout.js, pictures from ludo-art.js and ludo-scene.js.

import { el } from "./api.js";
import { banner, barrier, boom, burner, burst, crane, crest, cup, head, ninja, paper, pips, puff, ring, rush, sheet, slash, smoke, splash, star } from "./ludo-art.js";
import { CLANS, DOJO, GOLD, INK, PAPER, isSafe, spot, victims } from "./ludo-board.js";
import { layout } from "./ludo-layout.js";
import { ground, hills, sky, spirit, village } from "./ludo-scene.js";

export const STANDING = 0.74; // how large a ninja stands on a square
const FOOT = [40, 96]; // its feet in the picture
const r1 = (n) => Math.round(n * 10) / 10;

/** A ninja with its feet on x, y of the board. */
export const put = (x, y, sx = STANDING, sy = sx, turn = 0) => `translate(${r1(x - FOOT[0])}px,${r1(y - FOOT[1] + 11)}px) rotate(${turn}deg) scale(${sx},${sy})`;
/** Anything else, by its middle. */
export const T = (x, y, s = 1, turn = 0, sy = s) => `translate(${r1(x)}px,${r1(y)}px) rotate(${r1(turn)}deg) scale(${s},${sy})`;

/** How the die is turned to show each number. */
export const FACE = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
export const cubeAt = (die) => `rotateX(${FACE[die][0]}deg) rotateY(${FACE[die][1]}deg)`;
const SIDES = ["translateZ(32px)", "rotateX(90deg) translateZ(32px)", "rotateY(90deg) translateZ(32px)", "rotateY(-90deg) translateZ(32px)", "rotateX(-90deg) translateZ(32px)", "rotateY(180deg) translateZ(32px)"];

const list = (n, make) => Array.from({ length: n }, (_, k) => make(k));
const box = (x, y, w, h) => ({ left: `${r1(x)}px`, top: `${r1(y)}px`, ...(w !== undefined && { width: `${r1(w)}px` }), ...(h !== undefined && { height: `${r1(h)}px` }) });
const styled = (node, style) => (Object.assign(node.style, style), node);
const text = (node, words) => node.textContent !== words && (node.textContent = words);
const src = (node, uri) => node.getAttribute("src") !== uri && node.setAttribute("src", uri);
const pic = (uri, cls, style) => styled(el("img", { alt: "", draggable: "false", ...(cls && { class: cls }), ...(uri && { src: uri }) }), style ?? {});
/** A picture for the effects: its middle (or `hold`) lies on the point it is moved to. */
const flying = (name, uri, w, h, z, hold = [w / 2, h / 2]) => {
  const node = pic(uri, "lu-fx", { ...box(-hold[0], -hold[1], w, h), zIndex: String(z), transformOrigin: `${hold[0]}px ${hold[1]}px` });
  node.dataset.p = name;
  return node;
};
const part = (name, cls, style, ...kids) => styled(el("div", { "data-p": name, ...(cls && { class: cls }) }, ...kids), style ?? {});

/**
 * @param {HTMLElement} root
 * @param {{roll: () => void, move: (i: number) => void, skip: () => void, over: () => void}} on  what the keys do
 */
export function createView(root, on, still) {
  let L = null;
  let N = {};
  let tokens = new Map(); // `${id}:${pawn}` -> node
  let cards = new Map(); // seat id -> its nodes
  let choices = [];
  let marks = [];
  let burning = [];

  /** Lay the table out for the room there is. Returns whether anything changed. */
  function fit() {
    const { clientWidth: w, clientHeight: h } = root;
    if (!w || !h) return false;
    const next = layout(w, h);
    if (L && L.kind === next.kind && Math.abs(L.W - next.W) < 1 && Math.abs(L.H - next.H) < 1 && Math.abs(L.s - next.s) < 0.002) return false;
    L = next;
    build();
    return true;
  }

  // ---------- building ----------

  function build() {
    tokens = new Map();
    cards = new Map();
    marks = [];
    burning = [];
    const { W, H } = L;
    const full = box(0, 0, W, H);
    const w = Math.ceil(W);
    const h = Math.ceil(H);
    const line = (seed, k) => pic(burst(w, h, w / 2, h / 2, w * 0.36 * k, h * 0.3 * k, INK, seed, 110), "lu-fx", { ...full, objectFit: "cover" });

    N = { marks: el("div", { "aria-hidden": "true" }), skip: el("button", { type: "button", class: "key pap", onclick: on.skip }, "Skip"), over: el("button", { type: "button", class: "key flame lu-pop", onclick: on.over }, "See the places") };
    N.board = styled(
      el(
        "div",
        { class: "lu-board" },
        pic(ground(), "", box(-50, -50, 700, 700)),
        N.marks,
        flying("splatB", splash(4), 260, 260, 899),
        flying("ringB", ring(PAPER), 200, 200, 899),
        flying("barB", barrier(0), 88, 96, 899, [44, 66]),
        ...list(3, () => styled(flying("ghost", "", 92, 104, 890, FOOT), { left: "0", top: "0" })),
        flying("barF", barrier(1), 88, 96, 1600, [44, 66]),
        ...list(6, () => flying("puff", puff(), 80, 60, 880, [40, 40])),
        ...list(10, (k) => flying("tal", paper(k % 3), 34, 66, 1700)),
        ...list(8, () => flying("starB", star(PAPER), 30, 30, 1700)),
        flying("sheetA", "", 100, 100, 1800),
        flying("sheetB", "", 100, 100, 1800),
        flying("crane", "", 150, 114, 1800),
        nobori(),
      ),
      { ...box(L.bx, L.by, 600, 600), transform: `scale(${L.bs})` },
    );
    N.board.firstChild.alt = "The board: a mountain training ground with a dojo in the middle";
    N.seats = el("div");
    const cam = part("cam", "", full, N.board, flying("cardBurst", burst(520, 360, 260, 180, 150, 74, GOLD, 3, 64), 520, 360, 2), N.seats, panel());
    // Under the panel on a phone, the camera must not pull the edge of the scene into view.
    const shake = part("shake", "", full, pic(village(w, h, L.horizon), "lu-scene", full), cam);

    const [sx, sy, size] = L.stamp;
    N.stamp = el("b", {});
    const stamp = part("stamp", "lu-fx lu-shout", { ...box(sx - 300, sy, 600), zIndex: "39", fontSize: `${size}px` }, N.stamp);
    const lit = burst(w, h, w / 2, h / 2, w * 0.4, h * 0.4, PAPER, 21, 80);
    N.stage = styled(
      el(
        "div",
        { class: "lu-stage" },
        shake,
        ...list(2, () => named("lit", pic(lit, "lu-fx", { ...full, zIndex: "38", objectFit: "cover" }))),
        part("flash", "lu-fx", { ...full, zIndex: "44", background: "#fffaf0" }),
        stamp,
        styled(
          el(
            "div",
            { class: "lu-layer", "aria-hidden": "true" },
            part("freeze", "lu-fx", { ...full, background: "#2a0f2e" }),
            named("ink", line(4, 1)),
            named("ink", line(12, 1.03)),
            ...L.cut.clips.map(cutHalf),
            brushStroke(),
            ...[4, 9, 15].map((seed) => flying("splatS", splash(seed), 260, 260, 1)),
          ),
          { ...full, zIndex: "40" },
        ),
        (N.sky = part("sky", "lu-layer lu-sky", { ...full, zIndex: "42" })),
        (N.win = part("win", "lu-win", { ...box(0, L.win[0], W), zIndex: "43", fontSize: `${L.win[1]}px` }, (N.winLine = el("b", {})), (N.winClan = el("span", {})))),
        key(N.skip, L.skip, 60),
        key(N.over, L.over, 61),
      ),
      { width: `${W}px`, height: `${H}px`, transform: `scale(${L.s})` },
    );
    root.dataset.layout = L.kind;
    root.replaceChildren(N.stage);
    skyFor = null;
  }

  const named = (name, node) => ((node.dataset.p = name), node);
  const key = (node, [x, y, w, h, size], z) => styled(node, { ...box(x, y, w), minHeight: `${h}px`, fontSize: `${size}px`, ...(z && { zIndex: String(z) }) });

  /** The banner that comes down when a ninja reaches the dojo. */
  function nobori() {
    N.flag = pic("", "", box(0, 0, 130, 230));
    N.flagText = el("b", {});
    const cloth = part("nobClip", "lu-clip", box(0, 6, 130, 230), part("nobCloth", "", box(0, 0, 130, 230), N.flag, N.flagText));
    return part("nob", "lu-fx lu-nob", { ...box(-65, 0, 130, 240), zIndex: "1750", transformOrigin: "65px 0" }, part("nobSway", "", { inset: "0", transformOrigin: "65px 0" }, cloth), el("i", {}));
  }

  /** One half of the panel that a capture cuts in. The effect moves both, so they start as one picture. */
  function cutHalf(clip) {
    const { x, y, w, h, k } = L.cut;
    const small = w < 600;
    const bar = small ? 11 : 19 * k; // the ink and paper lines along its edges
    const inner = styled(
      el(
        "div",
        { class: "lu-cut-in" },
        named("cutHead", pic("", "", small ? box(-72, -51, 330, 297) : box(-20, -127, 620, 558))),
        part("cutText", "lu-cut-text", small ? box(176, 44, 210) : box(560, 56, 700), el("p", { "data-t": "who" }), el("p", { class: "lu-strikes" }, "Strikes!"), el("p", { class: "lu-loser" }, el("img", { alt: "", "data-t": "face" }), el("span", { "data-t": "line" }))),
      ),
      { width: `${w}px`, height: `${h / k}px`, left: `${x}px`, top: `${-bar}px`, transform: `scale(${k})` },
    );
    const cut = styled(el("div", { class: `lu-cut${small ? " small" : ""}` }, el("img", { alt: "", "data-t": "bg" }), styled(el("div", { class: "lu-clip" }, inner), { left: "0", right: "0", top: `${bar}px`, bottom: `${bar}px` })), { clipPath: clip });
    cut.style.setProperty("--bar", `${bar}px`);
    return part("half", "lu-fx", box(0, y, L.W, h), cut);
  }

  function brushStroke() {
    const [x, y, w, h] = L.cut.slash;
    const at = (top, tall) => box(0, top, w, tall);
    return part("slash", "lu-fx", { ...box(x, y, w, h), transform: `rotate(${-L.cut.angle}deg)` }, part("slashClip", "lu-clip", { inset: "0" }, part("slashInk", "", { inset: "0" }, pic(slash(INK, 5), "", at(0, h)), pic(slash(PAPER, 8, 1), "", at(h * 0.22, h / 2)))));
  }

  /** The die on its mat, what is asked, and the keys. */
  function panel() {
    const [x, y, w, h] = L.panel;
    const [tx, ty, k] = L.tray;
    N.head = el("p", { class: "lu-turn" });
    N.note = el("p", { class: "lu-note" });
    N.clock = el("span", { class: "lu-clock" });
    N.die = part("die", "lu-die", { zIndex: "4" }, el("div", { class: "lu-tilt" }, (N.cube = part("cube", "lu-cube", {}, ...SIDES.map((at, i) => pic(pips(i + 1), "", { transform: at }))))));
    N.die.setAttribute("role", "img");
    N.cup = named("cup", pic(cup(), "lu-cup"));
    const tray = styled(
      el(
        "div",
        { class: "lu-tray" },
        el("i", { class: "lu-mat" }),
        named("dieBurst", pic(burst(360, 360, 180, 180, 62, 62, GOLD, 6, 40), "lu-fx", { ...box(-30, -62, 360, 360), zIndex: "1" })),
        N.cup,
        part("dieShade", "lu-die-shade"),
        named("dieRing", pic(ring(GOLD), "lu-fx", { ...box(50, 18, 200, 200), zIndex: "3" })),
        N.die,
        ...list(9, () => named("dieStar", pic(star(GOLD), "lu-fx", { ...box(133, 101, 34, 34), zIndex: "5" }))),
        part("six", "lu-fx lu-shout lu-six", {}, "SIX!"),
      ),
      { ...box(tx, ty), transform: `scale(${k})` },
    );
    N.roll = key(el("button", { type: "button", class: "key flame", onclick: on.roll }, "Roll"), L.roll);
    choices = [];
    N.picks = L.choices && styled(el("div", { class: "lu-picks", role: "group", "aria-label": "Pick a ninja" }), box(...L.choices));
    const words = el("div", { class: "lu-status", role: "status" }, N.head, N.note, N.clock);
    if (L.text) styled(words, box(...L.text));
    return styled(el("section", { class: "lu-panel", "aria-label": "Your move" }, words, tray, N.roll, N.picks), box(x, y, w, h));
  }

  /** A player's card: the mask, the name, who is in the dojo, and the incense that times a turn. */
  function card(p) {
    const clan = CLANS[p.color];
    const small = L.kind !== "desk";
    const wick = el("i", { class: "lu-wick" });
    const curl = pic(smoke(), "lu-smoke");
    const ember = el("i", { class: "lu-ember" }, curl);
    const n = {
      name: el("b", {}),
      clan: el("span", { class: "lu-clan" }, clan.name),
      pips: el("span", { class: "lu-pips", "aria-hidden": "true" }, p.pawns.map(() => pic("", ""))),
      left: el("span", { class: "lu-left" }),
      stick: el("span", { class: "lu-stick" }, pic(burner(), "lu-burner"), el("span", { class: "lu-clip" }, wick), ember),
      said: el("p", { class: "lu-said", "aria-hidden": "true", hidden: "" }),
      wick, ember, curl,
    };
    n.node = styled(el("section", { class: "lu-seat", "data-player": p.id, "data-colour": String(p.color) }, el("i", { class: "lu-crest" }), pic(head(p.color), "lu-mask"), n.name, ...(small ? [] : [n.clan, n.pips]), n.left, n.stick, n.said), box(...L.seat[p.color]));
    n.node.style.setProperty("--clan", clan.base);
    if (L.strip) n.node.style.setProperty("--strip", `${L.strip}px`);
    return n;
  }

  // ---------- drawing ----------

  function draw(v) {
    const { you, seats } = v;
    const mine = seats.find((p) => p.id === you);
    drawBoard(v, mine);
    for (const [id, n] of cards) {
      if (seats.some((p) => p.id === id)) continue;
      n.node.remove();
      cards.delete(id);
    }
    for (const p of seats) {
      let n = cards.get(p.id);
      if (!n) {
        n = card(p);
        cards.set(p.id, n);
        N.seats.append(n.node);
      }
      drawSeat(n, p, v);
    }
    const turn = seats.find((p) => p.id === v.turn);
    text(N.head, v.phase === "over" ? "Game over" : !turn ? "" : turn.id === you ? "Your turn" : `${turn.name}’s turn`);
    N.head.style.color = CLANS[turn?.color ?? 0].light;
    text(N.note, v.note);
    if (N.cube.style.transform !== cubeAt(v.die || 1)) N.cube.style.transform = cubeAt(v.die || 1);
    N.die.setAttribute("aria-label", v.die ? `The die shows ${v.die}` : "The die");
    const pick = v.phase === "pick" && !!N.picks && !!mine;
    N.roll.disabled = v.phase !== "roll" || v.sent;
    N.roll.hidden = pick || (v.big && L.kind !== "desk");
    if (N.picks) {
      N.picks.hidden = !pick;
      if (pick) drawPicks(v, mine);
    }
    N.skip.hidden = !v.big;
    N.over.hidden = !v.over;
    text(N.stamp, v.stamp);
    drawVictory(v);
  }

  function drawBoard(v, mine) {
    const { seats, mover } = v;
    const moving = (p, i) => mover?.[0] === p.id && mover[1] === i;
    const together = new Map(); // ninjas that share a square stand side by side
    for (const p of seats) {
      p.pawns.forEach((place, i) => {
        if (place < 0 || place === DOJO || moving(p, i)) return;
        const at = spot(p.color, i, place).join();
        together.set(at, [...(together.get(at) ?? []), `${p.id}:${i}`]);
      });
    }
    const signs = [];
    const seen = new Set();
    for (const p of seats) {
      p.pawns.forEach((place, i) => {
        const id = `${p.id}:${i}`;
        seen.add(id);
        let [x, y] = spot(p.color, i, place);
        const ready = p === mine && v.phase === "pick" && !v.sent && v.can.includes(i);
        if (isSafe(p.color, place) && !moving(p, i)) signs.push(["lu-guard", x, y, 26, ""]);
        if (ready) {
          const to = place < 0 ? 0 : place + v.die;
          const hot = victims(p.color, to, seats).length > 0;
          signs.push([`lu-mark${hot ? " hot" : ""}`, ...spot(p.color, i, to), hot ? 29 : 18, hot ? "" : String(i + 1)]);
        }
        let size = place === DOJO ? STANDING * 0.62 : STANDING;
        const same = together.get([x, y].join());
        if (same?.length > 1 && !moving(p, i)) {
          const k = same.indexOf(id) % 4;
          x += [-11, 11, -11, 11][k];
          y += same.length > 2 ? [-7, -7, 9, 9][k] : 0;
          size = STANDING * 0.82;
        }
        let node = tokens.get(id);
        if (!node) {
          node = el("button", { type: "button", class: "lu-token", onclick: () => on.move(i) }, el("i", {}), el("span", {}, pic(ninja(p.color, i + 1), "")));
          tokens.set(id, node);
          N.board.append(node);
        }
        node.style.transform = put(x, y, size);
        node.style.zIndex = String(Math.round(y) + (ready ? 700 : 0) + (moving(p, i) ? 900 : 0));
        node.classList.toggle("can", ready);
        node.disabled = !ready;
        node.setAttribute("aria-label", `${p.name}, ninja ${i + 1}${ready ? `, ${what(v, p, i).toLowerCase()}` : ""}`);
      });
    }
    for (const [id, node] of tokens) {
      if (seen.has(id)) continue;
      node.remove();
      tokens.delete(id);
    }
    const now = JSON.stringify(signs);
    if (marks.now === now) return;
    marks.now = now;
    N.marks.replaceChildren(...signs.map(([cls, x, y, r, words]) => styled(el("span", { class: cls }, words), box(x - r, y - r, r * 2, r * 2))));
  }

  /** What ninja `i` would do with this throw, in a word or two. */
  function what(v, p, i) {
    const place = p.pawns[i];
    if (!v.can.includes(i)) return place === DOJO ? "In the dojo" : place < 0 ? "Needs a 6" : "No move";
    const to = place < 0 ? 0 : place + v.die;
    if (victims(p.color, to, v.seats).length) return "Capture";
    if (to === DOJO) return "Dojo";
    if (place < 0) return "Go out";
    return isSafe(p.color, to) ? "Lantern" : `Move ${v.die}`;
  }

  function drawPicks(v, mine) {
    if (choices.length !== mine.pawns.length || choices.color !== mine.color) {
      choices = mine.pawns.map((_, i) => {
        const word = el("span", {});
        const node = el("button", { type: "button", onclick: () => on.move(i) }, pic(ninja(mine.color, i + 1), ""), el("b", {}, String(i + 1)), word);
        return { node, word };
      });
      choices.color = mine.color;
      N.picks.style.gridTemplateColumns = `repeat(${Math.min(L.choices[4], choices.length)}, minmax(0, 1fr))`;
      N.picks.replaceChildren(...choices.map((c) => c.node));
    }
    choices.forEach(({ node, word }, i) => {
      const does = what(v, mine, i);
      text(word, does);
      node.disabled = v.sent || !v.can.includes(i);
      node.classList.toggle("hot", does === "Capture");
      node.setAttribute("aria-label", `Ninja ${i + 1}: ${does}`);
    });
  }

  function drawSeat(n, p, v) {
    const mine = p.id === v.you;
    const small = L.kind !== "desk";
    const home = p.pawns.filter((q) => q === DOJO).length;
    const base = p.pawns.filter((q) => q < 0).length;
    const all = p.pawns.length;
    const away = !p.connected;
    text(n.name, small ? (mine ? "You" : p.name) : `${p.name}${mine ? " (you)" : ""}`);
    text(n.left, away ? "Away" : small ? `${home} of ${all}` : base ? `${base} in base` : "all out");
    n.node.setAttribute("aria-label", `${p.name}, ${CLANS[p.color].name}, ${home} of ${all} in the dojo${away ? ", away" : ""}`);
    [...n.pips.children].forEach((dot, i) => src(dot, crest(p.color, i < home ? CLANS[p.color].dark : "#c9b78e")));
    n.node.classList.toggle("is-turn", v.turn === p.id && v.phase !== "over");
    n.node.classList.toggle("is-away", away);
    n.said.hidden = !p.said;
    if (p.said) n.said.replaceChildren(el("b", {}, p.name), p.said);
  }

  // ---------- before an effect: its pictures ----------

  /** Wait until pictures that are about to fly can be shown, but never for long. */
  const ready = (nodes) => Promise.race([Promise.all(nodes.map((n) => n.decode?.().catch(() => {}))), new Promise((r) => setTimeout(r, 150))]);

  function castMove(color, i) {
    for (const g of parts("ghost")) src(g, ninja(color, i + 1));
  }
  /** The capture: who strikes, and who is folded. */
  function castCapture(by, loser) {
    const waiting = [];
    const show = (node, uri) => (src(node, uri), waiting.push(node));
    for (const half of parts("half")) {
      const t = (name) => half.querySelector(`[data-t="${name}"]`);
      show(t("bg"), rush(1280, 310, by, 7 + by));
      show(half.querySelector('[data-p="cutHead"]'), head(by));
      show(t("face"), head(loser));
      text(t("who"), CLANS[by].name);
      text(t("line"), `${CLANS[loser].name} is folded`);
      half.querySelector(".lu-cut").style.color = CLANS[by].on;
    }
    show(one("sheetA"), sheet(loser, 0));
    show(one("sheetB"), sheet(loser, 1));
    show(one("crane"), crane(loser));
    return ready(waiting);
  }
  function castHome(color, words) {
    src(N.flag, banner(color));
    text(N.flagText, words);
    return ready([N.flag]);
  }

  let skyFor = null;
  /** The sky the winner's spirit is painted on. It is built only when there is a winner. */
  function drawVictory(v) {
    N.sky.classList.toggle("on", v.sky);
    N.win.classList.toggle("on", v.sky);
    if (v.hero === null) return;
    text(N.winLine, v.winLine);
    text(N.winClan, CLANS[v.hero].name);
    if (skyFor === v.hero) return;
    skyFor = v.hero;
    const { W, H } = L;
    const [w, h] = [Math.ceil(W), Math.ceil(H)];
    const [cx, cy, r] = L.sun;
    const [sx, sy, k] = L.spirit;
    const strokes = spirit(v.hero).map((d) => part("stroke", "lu-clip", box(d.x, d.y, d.w, d.h), named("strokeInk", pic(d.src, "", { width: "100%", height: "100%" }))));
    N.sky.replaceChildren(
      pic(sky(w, h), "", box(0, 0, W, H)),
      part("sun", "lu-sun", box(cx - r, cy - r, r * 2, r * 2)),
      pic(hills(w, h), "", box(0, 0, W, H)),
      part("spirit", "", box(sx - 600 * k, sy - 260 * k, 1200 * k, 520 * k), styled(el("div", { class: "lu-paint" }, ...strokes), { transform: `scale(${k})` })),
      ...list(8, (n) => flying("boom", boom("#fff", [CLANS[0].base, CLANS[2].base, CLANS[1].base, GOLD][n % 4]), 200, 200, 2)),
      ...list(48, (n) => flying("spark", star(n % 2 ? GOLD : PAPER), 26, 26, 3)),
    );
  }

  const parts = (name) => (N.stage ? [...N.stage.querySelectorAll(`[data-p="${name}"]`)] : []);
  const one = (name) => N.stage?.querySelector(`[data-p="${name}"]`) ?? null;

  // ---------- the incense ----------

  function snuffOut() {
    for (const a of burning) a.cancel();
    burning = [];
  }

  /** Burn the incense of whoever is to move. `left` of `full` ms remain; more than that waits before it starts. */
  function light(id, left, full) {
    snuffOut();
    const n = cards.get(id);
    if (!n || !full || left <= 0) return;
    const down = [{ transform: "translateY(0)" }, { transform: `translateY(${L.wick}px)` }];
    const options = { duration: full, delay: Math.max(0, left - full), easing: still() ? "steps(9, end)" : "linear", fill: "both" };
    burning = [n.wick.animate(down, options), n.ember.animate(down, options)];
    if (left < full) for (const a of burning) a.currentTime = full - left;
    if (still()) return;
    const rise = [{ transform: "translateY(6px) scale(.5,.4)", opacity: 0 }, { transform: "translateY(-4px) scale(.9,1)", opacity: 0.9, offset: 0.35 }, { transform: "translateY(-22px) scale(1.3,1.2)", opacity: 0 }];
    burning.push(n.curl.animate(rise, { duration: 1500, iterations: Math.ceil(left / 1500) }));
  }

  return {
    fit, draw, light, snuffOut, one, parts, castMove, castCapture, castHome,
    clock: (words) => L && text(N.clock, words),
    /** Decode the winner's sky before it is shown. */
    skyReady: () => ready([...N.sky.querySelectorAll("img")]),
    token: (id, i) => tokens.get(`${id}:${i}`),
    card: (id) => cards.get(id)?.node,
    get L() {
      return L;
    },
    /** Forget the table: the next one is built from nothing. */
    clear() {
      snuffOut();
      root.replaceChildren();
      L = null;
      N = {};
      tokens = new Map();
      cards = new Map();
    },
  };
}
