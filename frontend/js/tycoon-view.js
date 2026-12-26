// What World Tycoon is drawn with (ADR-0029): a board built from CSS 3D transforms, pawns, dice, title
// deeds and the game's box. All original drawings (ADR-0019). Nothing here talks to the server.

import { el } from "./api.js";
import { BUDDIES, FACES } from "./arcade-cards.js";
import { ICONS, LANDMARKS } from "./tycoon-art.js";
import { BOARD, CORNER, DIE_TURN, PLAYER_COLORS, SPACES, colorOf, facing, money, onBand, ownerStrip, rect, spot } from "./tycoon-board.js";

const SVG = "http://www.w3.org/2000/svg";
const INK = "#231c16";

function svg(viewBox, attrs, markup) {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.innerHTML = markup; // constants from this app only, never anything a player sent
  return node;
}

/** A node placed at board pixels. */
function box(tag, attrs, x, y, w, h, ...children) {
  const node = el(tag, attrs, ...children);
  Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  return node;
}

export const landmark = (name, size = 44) =>
  svg("0 0 48 48", { width: size, height: size, class: "ty-art" }, `<g stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${LANDMARKS[name]}</g>`);

export const icon = (name, size = 28, color = INK) =>
  svg("0 0 24 24", { width: size, height: size, class: "ty-icon" }, `<path d="${ICONS[name]}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);

/** A pawn in the seat's colour, wearing the player's buddy for a head. */
export function pawn(color, buddy, height = 58) {
  const c = PLAYER_COLORS[color] ?? PLAYER_COLORS[0];
  const body = (BUDDIES[buddy] ?? BUDDIES[0]).body;
  return svg(
    "0 0 48 66",
    { width: Math.round(height * 0.72), height, class: "ty-pawn" },
    `<ellipse cx="24" cy="61" rx="17" ry="5.5" fill="${c}" stroke="#17121f" stroke-width="2"/>` +
      `<path d="M10 60q3-20 14-26 11 6 14 26z" fill="${c}" stroke="#17121f" stroke-width="2"/>` +
      `<g transform="translate(2.4 -1) scale(.9)"><path d="${body}" fill="${c}" stroke="#17121f" stroke-width="2.4"/><path d="${FACES.happy}" fill="none" stroke="#17121f" stroke-width="3" stroke-linecap="round"/></g>`,
  );
}

// ---------- solids ----------

/** A box standing on the board at x, y: a top and four sides. */
function cuboid({ x, y, w, d, h, top, side, front, cls = "", lift = 0 }) {
  const face = (name, style) => {
    const i = el("i", { class: `ty-face-${name}` });
    Object.assign(i.style, style);
    return i;
  };
  const node = box(
    "div",
    { class: `ty-solid ${cls}` },
    x,
    y,
    w,
    d,
    face("top", { background: top, transform: `translateZ(${h}px)` }),
    face("south", { background: front, top: `${d}px`, height: `${h}px` }),
    face("north", { background: side, top: `${-h}px`, height: `${h}px` }),
    face("east", { background: side, left: `${w}px`, width: `${h}px` }),
    face("west", { background: front, left: `${-h}px`, width: `${h}px` }),
  );
  if (lift) node.style.transform = `translateZ(${lift}px)`;
  return node;
}

const windows = (base, glass) => `repeating-linear-gradient(0deg, ${base} 0 4px, transparent 4px 8px), repeating-linear-gradient(90deg, ${base} 0 3px, ${glass} 3px 7px)`;

export function house(x, y, cls = "") {
  const [w, d, h, r] = [13, 13, 9, 7];
  const node = cuboid({ x, y, w, d, h, top: "#f7efd9", side: "#d9cfb4", front: "#f1e8d0", cls });
  const slope = (Math.atan2(r, d / 2) * 180) / Math.PI;
  const long = Math.hypot(d / 2, r);
  const part = (name, style) => {
    const i = el("i", { class: name });
    Object.assign(i.style, style);
    node.append(i);
  };
  part("ty-roof-s", { top: `${d - long}px`, width: `${w + 2}px`, height: `${long}px`, transform: `translateZ(${h}px) rotateX(${-slope}deg)` });
  part("ty-roof-n", { width: `${w + 2}px`, height: `${long}px`, transform: `translateZ(${h}px) rotateX(${slope}deg)` });
  part("ty-gable-e", { left: `${w}px`, width: `${r}px`, height: `${d}px`, transform: `translateZ(${h}px) rotateY(-90deg)` });
  part("ty-gable-w", { left: `${-r}px`, width: `${r}px`, height: `${d}px`, transform: `translateZ(${h}px) rotateY(90deg)` });
  return node;
}

export const hotel = (x, y, w = 34, d = 18, h = 34, cls = "") => cuboid({ x, y, w, d, h, top: "#c4401a", side: windows("#e0552b", "#ffe9a8"), front: windows("#ff6a3d", "#fff3c4"), cls });

/** What stands on a city at this level: up to four houses, or a hotel. */
export function buildings(at, level, cls = "") {
  if (level >= 5) {
    const b = onBand(at, 16, 34, 18);
    return [hotel(b.x, b.y, b.w, b.d, 34, cls)];
  }
  return Array.from({ length: level }, (_, n) => {
    const b = onBand(at, 2 + n * 16, 13, 13);
    return house(b.x, b.y, cls);
  });
}

// ---------- the board ----------

/** A flat picture that stands on the board and keeps facing the camera. (x, y) is where its feet are. */
function standing(x, y, w, h, picture, cls = "", lift = 1) {
  const bill = el("div", { class: "ty-bill" }, picture);
  Object.assign(bill.style, { left: `${-w / 2}px`, top: `${-h}px`, width: `${w}px`, height: `${h}px` });
  const node = el("div", { class: `ty-stand ${cls}` }, bill);
  node.style.transform = `translate3d(${x}px, ${y}px, ${lift}px)`;
  return node;
}

function tile(space, onPick) {
  const { x, y, w, h } = rect(space.at);
  const label = space.kind === "city" ? `${space.name}, ${money(space.price)}` : [space.name, space.note].filter(Boolean).join(", ");
  const attrs = { type: "button", class: "ty-tile", "data-at": space.at, "aria-label": label, title: space.name, onclick: onPick && (() => onPick(space.at)) };
  if (!onPick) attrs.tabindex = "-1";
  if (space.at % 10 === 0) {
    const node = box("button", { ...attrs, class: `ty-tile ty-corner-tile c${space.at}` }, x, y, w, h);
    node.append(el("span", { class: "ty-corner-in" }, icon(space.icon, 40), el("b", {}, space.name), el("span", {}, space.note)));
    return node;
  }
  // One upright drawing, turned so that its top faces the middle of the board.
  const turn = facing(space.at);
  const node = box("button", attrs, x + w / 2 - 33, y + h / 2 - CORNER / 2, 66, CORNER);
  node.style.transform = `rotate(${turn}deg)`;
  const flip = turn === 90 || turn === 180 ? " flip" : "";
  if (space.kind === "city") {
    const band = el("span", { class: "ty-band" });
    band.style.background = colorOf(space);
    node.append(band, el("span", { class: `ty-city${flip}` }, el("b", { class: space.name.length > 7 ? "long" : "" }, space.name), landmark(space.name, 31), el("span", {}, money(space.price))));
  } else {
    const color = { chance: "#c4401a", fund: "#14708c", tax: "#6b3f9e" }[space.icon] ?? INK;
    node.append(el("span", { class: `ty-other${flip}` }, el("b", {}, space.name), icon(space.icon, 36, color), el("span", {}, space.note)));
  }
  return node;
}

const BLOCKS = [
  [196, 196, 54, 54, 56, "#8f7cf5", ["#6d5cc9", "#ffe9a8"], ["#9f8ef8", "#fff3c4"]],
  [268, 176, 40, 40, 38, "#f2a93b", ["#c4841f", "#ffe9a8"], ["#f5b856", "#fff3c4"]],
  [566, 190, 52, 52, 60, "#e79ae0", ["#b96db2", "#ffe9a8"], ["#eeb0e8", "#fff3c4"]],
  [172, 266, 42, 42, 32, "#ff6a3d", ["#c4401a", "#ffe9a8"], ["#ff825c", "#fff3c4"]],
  [616, 262, 56, 56, 84, "#2ec4b6", ["#1f8f85", "#c9fff4"], ["#45d1c4", "#e6fffb"]],
  [262, 612, 46, 46, 50, "#ff8d98", ["#c95f6b", "#ffe9a8"], ["#ffa3ac", "#fff3c4"]],
  [156, 588, 54, 54, 66, "#5cc8f0", ["#3595bb", "#ffe9a8"], ["#76d2f4", "#fff3c4"]],
];
const TREES = [[300, 232], [340, 206], [520, 290], [548, 250], [270, 530], [232, 560], [350, 640], [640, 380], [660, 420], [150, 470], [190, 512], [460, 200]];

const tree = () =>
  svg("0 0 28 40", { width: 24, height: 34 }, '<path d="M14 40V26" stroke="#8a6a48" stroke-width="4"/><circle cx="14" cy="16" r="12" fill="#2ea36b"/><circle cx="9" cy="14" r="6" fill="#74e0a2"/>');
const globe = () =>
  svg(
    "0 0 44 44",
    { width: 44, height: 44 },
    '<circle cx="22" cy="22" r="19" fill="#5cc8f0" stroke="#231c16" stroke-width="2"/><path d="M11 12q9-5 13 1t-4 8q-8 0-9 7-7-6 0-16zM28 25q8-3 10 1-3 9-10 12-5-7 0-13z" fill="#74e0a2" stroke="#231c16" stroke-width="1.5"/><path d="M22 3v38M3 22h38" stroke="#f3ecdf" opacity=".5"/>',
  );

/** The city in the middle of the board. */
function middle() {
  const stone = (x, y, w, h, lift = 0) => cuboid({ x, y, w, d: w, h, top: "#f4efe0", side: "#cfc7b0", front: "#e8e1ca", lift });
  const deck = (x, y, color, label) => {
    const block = cuboid({ x, y, w: 76, d: 52, h: 12, top: color, side: "#d9cfb4", front: "#efe6cf" });
    block.append(el("b", { class: "ty-deck-name" }, label));
    return block;
  };
  return [
    box("div", { class: "ty-felt" }, CORNER, CORNER, BOARD - 2 * CORNER, BOARD - 2 * CORNER),
    box("div", { class: "ty-road" }, 235, 235, 344, 344),
    box("div", { class: "ty-lane" }, 249, 249, 316, 316),
    box("div", { class: "ty-plaza" }, 340, 340, 134, 134),
    el("div", { class: "ty-ground-title" }, "WORLD TYCOON"),
    deck(250, 460, "#ff6a3d", "CHANCE"),
    deck(480, 290, "#5cc8f0", "CITY FUND"),
    stone(367, 367, 80, 14),
    stone(385, 385, 44, 26),
    stone(397, 397, 20, 118),
    stone(392, 392, 30, 8, 112),
    standing(407, 407, 44, 44, globe(), "", 121),
    ...BLOCKS.map(([x, y, w, d, h, top, side, front]) => cuboid({ x, y, w, d, h, top, side: windows(...side), front: windows(...front) })),
    ...TREES.map(([x, y]) => standing(x, y, 24, 34, tree())),
  ];
}

/**
 * The whole board as one object. `camera` goes on the page; the rest changes it.
 * @param {(at: number) => void} [onPick]  what tapping a space does
 */
export function board3d(onPick) {
  const slab = ["south", "east", "north", "west"].map((side) => el("i", { class: `ty-slab ${side}` }));
  const owned = el("div", { class: "ty-layer" });
  const tokens = el("div", { class: "ty-layer" });
  const tiles = SPACES.map((space) => tile(space, onPick));
  const world = el("div", { class: "ty-world" }, slab, tiles, middle(), owned, tokens);
  const camera = el("div", { class: "ty-camera" }, world);
  if (!onPick) camera.setAttribute("aria-hidden", "true");
  const pawns = new Map(); // seat id -> node
  let levels = new Map();
  let shown = "";

  return {
    camera,
    tile: (at) => tiles[at],
    token: (id) => pawns.get(id)?.querySelector(".ty-pawn"),

    /** Tilt and turn, in degrees; `scale` fits the board to its place. */
    view(tilt, spin, scale) {
      world.style.setProperty("--tilt", `${tilt}deg`);
      world.style.setProperty("--spin", `${spin}deg`);
      camera.style.setProperty("--k", String(scale));
    },

    /** @param {{at: number, level: number, mortgaged: boolean, color: number}[]} deeds */
    own(deeds) {
      const key = JSON.stringify(deeds);
      if (key === shown) return;
      shown = key;
      const now = new Map();
      owned.replaceChildren(
        ...deeds.flatMap((d) => {
          const s = ownerStrip(d.at);
          const strip = box("i", { class: `ty-owner${d.mortgaged ? " mortgaged" : ""}` }, s.x, s.y, s.w, s.h);
          strip.style.background = PLAYER_COLORS[d.color] ?? PLAYER_COLORS[0];
          now.set(d.at, d.level);
          return [strip, ...buildings(d.at, d.level, d.level > (levels.get(d.at) ?? 0) ? "rise" : "")];
        }),
      );
      for (const t of tiles) t.classList.remove("mortgaged");
      for (const d of deeds) tiles[d.at].classList.toggle("mortgaged", d.mortgaged);
      levels = now;
    },

    /** Pawns for these players, and no others. */
    seats(players) {
      for (const [id, node] of pawns) {
        if (!players.some((p) => p.id === id)) {
          node.remove();
          pawns.delete(id);
        }
      }
      for (const p of players) {
        const key = `${p.color}:${p.buddy}`;
        if (pawns.get(p.id)?.dataset.key === key) continue;
        pawns.get(p.id)?.remove();
        const node = standing(...spot(p.at, p.color), 42, 58, el("div", { class: "ty-hopper" }, pawn(p.color, p.buddy)), "ty-token");
        node.dataset.key = key;
        node.dataset.color = p.color;
        pawns.set(p.id, node);
        tokens.append(node);
      }
    },

    /** Move a pawn. `hop` while it is walking. */
    move(id, at, hop = false) {
      const node = pawns.get(id);
      if (!node) return;
      const [x, y] = spot(at, Number(node.dataset.color));
      node.style.transform = `translate3d(${x}px, ${y}px, 1px)`;
      node.classList.toggle("walking", hop);
    },
  };
}

// ---------- dice, deeds and the box ----------

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
/** A cube that turns to show `value`. `turns` adds whole spins, so that the same value still tumbles. */
export function die() {
  const faces = [1, 6, 3, 4, 5, 2].map((v) => el("span", { class: `ty-pips f${v}` }, Array.from({ length: 9 }, (_, i) => el("i", { class: PIPS[v].includes(i) ? "on" : "" }))));
  const cube = el("div", { class: "ty-cube" }, faces);
  const node = el("div", { class: "ty-die" }, el("div", { class: "ty-die-tilt" }, cube));
  return {
    node,
    show(value, turns = 0, way = 1) {
      const [x, y] = DIE_TURN[value];
      cube.style.transform = `rotateX(${x + 720 * turns}deg) rotateY(${y + 360 * turns * way}deg)`;
      node.dataset.value = value;
    },
  };
}

const rentRows = (space) => {
  if (space.kind === "city") {
    const labels = ["Rent", "With 1 house", "With 2 houses", "With 3 houses", "With 4 houses", "With a hotel"];
    return labels.map((label, i) => [label, money(space.rent[i])]);
  }
  if (space.kind === "transport") return [["Rent with 1 hub", "25K"], ["With 2", "50K"], ["With 3", "100K"], ["With 4", "200K"]];
  return [["With one utility", "4 × the dice"], ["With both", "10 × the dice"]];
};

/** The title deed of something that can be owned. */
export function deed(at) {
  const space = SPACES[at];
  const head = el(
    "div",
    { class: "ty-deed-head" },
    el("span", {}, "Title deed"),
    el("b", {}, space.name),
    el("span", { class: "ty-medal" }, space.kind === "city" ? landmark(space.name, 60) : icon(space.icon, 52)),
  );
  head.style.background = colorOf(space);
  const note = space.kind === "city" ? `A house costs ${money(space.house)}. Owning every city of this colour doubles the plain rent. Mortgage value ${money(Math.floor(space.price / 2))}.` : `Mortgage value ${money(space.price / 2)}.`;
  return el(
    "div",
    { class: "ty-deed" },
    head,
    el(
      "dl",
      {},
      el("div", { class: "price" }, el("dt", {}, "Price"), el("dd", {}, money(space.price))),
      rentRows(space).map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))),
    ),
    el("p", {}, note),
  );
}

/** A small slice of board with what is built on it, for "My cities". */
export function plot(at, level) {
  const lot = el("div", { class: "ty-lot" });
  const band = el("i", { class: "ty-lot-band" });
  band.style.background = colorOf(SPACES[at]);
  lot.append(el("i", { class: "ty-lot-ground" }), band);
  const big = (x, y, solid) => {
    const holder = el("div", { class: "ty-big" }, solid);
    Object.assign(holder.style, { left: `${x}px`, top: `${y}px` });
    return holder;
  };
  if (level >= 5) lot.append(big(44, 8, hotel(0, 0)));
  else for (let n = 0; n < level; n++) lot.append(big(14 + n * 44, 14, house(0, 0)));
  return el("div", { class: "ty-plot", "aria-hidden": "true" }, lot);
}

/** World Tycoon as a box on a shelf, the same size as the Seven Lamps box. */
export function tycoonBox() {
  const skyline = [[40, 66, "#8f7cf5"], [30, 96, "#ff6a3d"], [16, 130, "#f1ebda"], [44, 80, "#2ec4b6"], [34, 56, "#f2a93b"]].map(([w, h, c]) => {
    const tower = el("i");
    Object.assign(tower.style, { width: `${w / 16}em`, height: `${h / 16}em`, background: windows(c, "#fff3c4") });
    return tower;
  });
  return el(
    "span",
    { class: "gbox", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el(
      "span",
      { class: "gbox-front" },
      el("span", { class: "gbox-title" }, "World", el("br"), "Tycoon"),
      el("span", { class: "gbox-city" }, skyline),
      el("span", { class: "gbox-pawns" }, pawn(1, 1, 62), pawn(0, 0, 76)),
      el("span", { class: "gbox-band" }, "2 to 6 players"),
    ),
  );
}
