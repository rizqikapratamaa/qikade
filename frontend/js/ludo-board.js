// Ludo's board as numbers and its pawns (ADR-0030). The squares match backend/src/ludo.ts; the
// browser only draws places, it never decides what a pawn may do.

export const COLOURS = ["#ff6a3d", "#2ec4b6", "#a99bff", "#f2a93b"];
export const COLOUR_NAMES = ["Coral", "Teal", "Violet", "Amber"];
const START = [39, 0, 13, 26];

/** The 52 squares of the ring, as centres on the 600-unit board, starting at teal's door. */
const RING = [
  [60, 260], [100, 260], [140, 260], [180, 260], [220, 260], [260, 220], [260, 180], [260, 140], [260, 100], [260, 60], [260, 20], [300, 20], [340, 20],
  [340, 60], [340, 100], [340, 140], [340, 180], [340, 220], [380, 260], [420, 260], [460, 260], [500, 260], [540, 260], [580, 260], [580, 300], [580, 340],
  [540, 340], [500, 340], [460, 340], [420, 340], [380, 340], [340, 380], [340, 420], [340, 460], [340, 500], [340, 540], [340, 580], [300, 580], [260, 580],
  [260, 540], [260, 500], [260, 460], [260, 420], [260, 380], [220, 340], [180, 340], [140, 340], [100, 340], [60, 340], [20, 340], [20, 300], [20, 260],
];
/** Where each colour's four pawns wait. */
const YARDS = [[80, 440], [80, 80], [440, 80], [440, 440]].map(([x, y]) => [[x, y], [x + 80, y], [x, y + 80], [x + 80, y + 80]]);
/** Up a colour's own column (places 51 to 55), and its row in the middle (56). */
const COLUMN = [(k) => [300, 540 - 40 * k], (k) => [60 + 40 * k, 300], (k) => [300, 60 + 40 * k], (k) => [540 - 40 * k, 300]];
const HOME = [(i) => [282 + 12 * i, 336], (i) => [264, 282 + 12 * i], (i) => [282 + 12 * i, 264], (i) => [336, 282 + 12 * i]];

/** Centre of where pawn `i` of `color` stands at `place` (-1 yard, 0-50 ring, 51-55 column, 56 home). */
export function spot(color, i, place) {
  if (place < 0) return YARDS[color][i];
  if (place <= 50) return RING[(START[color] + place) % 52];
  if (place < 56) return COLUMN[color](place - 51);
  return HOME[color](i);
}

const SHAPES = [
  "M24 5a19 19 0 1 1 0 38a19 19 0 1 1 0-38z",
  "M24 3l18 10v22L24 45 6 35V13z",
  "M13 6h22a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z",
  "M20 7a5 5 0 0 1 8 0l16 27a5 5 0 0 1-4 8H8a5 5 0 0 1-4-8z",
];
const INK = "#17121f";

/** A pawn: each colour has its own shape of head, so colour is never the only difference. */
export function ludoPawn(color, height = 55) {
  const ns = "http://www.w3.org/2000/svg";
  const node = (tag, attrs, parent) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent?.append(n);
    return n;
  };
  const fill = COLOURS[color] ?? COLOURS[0];
  const svg = node("svg", { viewBox: "0 0 48 66", width: Math.round(height * 0.73), height, class: "lu-figure", "aria-hidden": "true" });
  node("ellipse", { class: "lu-base", cx: 24, cy: 61, rx: 17, ry: 5.5, fill, stroke: INK, "stroke-width": 2 }, svg);
  node("path", { d: "M10 60q3-20 14-26 11 6 14 26z", fill, stroke: INK, "stroke-width": 2 }, svg);
  const head = node("g", { transform: "translate(2.4 -1) scale(.9)" }, svg);
  node("path", { d: SHAPES[color] ?? SHAPES[0], fill, stroke: INK, "stroke-width": 2.4 }, head);
  node("path", { d: "M15 24q3-4 6 0M27 24q3-4 6 0M17 29q7 9 14 0", fill: "none", stroke: INK, "stroke-width": 3, "stroke-linecap": "round" }, head);
  return svg;
}
