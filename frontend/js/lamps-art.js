// The cards of Seven Lamps (ADR-0033), drawn by code: every face is an SVG built here from our own lines,
// letters included, so there is no image file and no font to wait for. All of it is original (ADR-0019).
// A card has a lit and a dark version, and a compact cut of both for tiny sizes. No DOM: the pictures are data URIs for an <img>.

import { ACTION_IDS, BOOSTS, DRAINS, kindOf } from "./lamps-cards.js";

const INK = "#1d1733";
const CREAM = "#fffdf6";
const GOLD = "#e6b248";

/** Colour `a` moved towards `b`; `t` from 0 to 1. Both as #rrggbb. */
export function mix(a, b, t) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const to = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

// ---------- colours ----------

/** 0 to 13. The light tones are for sparks, the deep ones for the numerals on paper. */
const TONE = ["#d8d0c4", "#ff8a70", "#ffb457", "#b3a4ff", "#c9dc70", "#eaa2ee", "#93b0ff", "#55ddcc", "#8fdcf8", "#ffa291", "#ffd27a", "#c2b4ff", "#74e6b6", "#ff8fb4"];
const DEEP = ["#8a7d70", "#e4572e", "#d98a12", "#6d4fc4", "#7f9c1c", "#b843ad", "#3f6fd8", "#0f9d8a", "#2791c6", "#cf3f4e", "#b98308", "#4d3bb0", "#1f8a55", "#dd3d7c"];
const FIELD = { lock: "#6bcbf0", surge: "#f6d13d", fuse: "#ee5a52", more: "#ff9d57", swap: "#45cda9", steal: "#bd95f2", toss: "#b9b3c6", over: "#f284c6" };

/** The colour of its light: sparks, rings and streams. */
export function glowOf(v) {
  const kind = kindOf(v);
  if (kind === "number") return TONE[v];
  if (kind === "boost") return "#f3a83c";
  if (kind === "drain") return "#ff5c6c";
  return { u7: "#a7d13f", l13: "#ffc94a", z0: "#8d80ad" }[v] ?? FIELD[v];
}

// ---------- numerals and letters ----------

// Tall lamp-sign numerals: a width and one line, stroked in four layers.
const DIGITS = {
  0: [26, "M13 0a13 13 0 0 1 13 13v34a13 13 0 0 1-26 0V13a13 13 0 0 1 13-13z"],
  1: [13, "M1 9L11 1V60"],
  2: [26, "M0 15v-2a13 13 0 0 1 26 0c0 17-26 27-26 47h26"],
  3: [26, "M0 13a13 13 0 0 1 26 0v3a13 13 0 0 1-13 13a13 13 0 0 1 13 13v5a13 13 0 0 1-26 0"],
  4: [27, "M19 60V1L0 43H27"],
  5: [26, "M24 0H1V27c6-6 25-6 25 11v9a13 13 0 0 1-26 0"],
  6: [26, "M26 13a13 13 0 0 0-26 0v34a13 13 0 0 0 26 0v-6a13 13 0 0 0-26 0"],
  7: [26, "M0 0H26L9 60"],
  8: [26, "M13 29a12 13 0 0 1-12-13v-3a12 13 0 0 1 24 0v3a12 13 0 0 1-12 13a13 13 0 0 1 13 13v5a13 13 0 0 1-26 0v-5a13 13 0 0 1 13-13z"],
  9: [26, "M0 47a13 13 0 0 0 26 0V13a13 13 0 0 0-26 0v6a13 13 0 0 0 26 0"],
  "+": [17, "M0 34H17M8.5 25V43"],
  "-": [16, "M0 34H16"],
  x: [15, "M0 27L15 42M15 27L0 42"],
  "/": [17, "M0 34H17M8.5 20v.1M8.5 48v.1"],
};
function digits(text, gap) {
  let x = 0;
  let paths = "";
  for (const c of text) {
    const [width, d] = DIGITS[c];
    paths += `<path transform="translate(${x})" d="${d}"/>`;
    x += width + gap;
  }
  return { width: x - gap, paths };
}
const lines = (ink, width, paths) => `<g stroke="${ink}" stroke-width="${width}">${paths}</g>`;

/** The big number in the middle of a card. */
function numeral(text, tone, cy, maxWidth, size = 0.92, rim = CREAM) {
  const { width, paths } = digits(text, 20);
  const k = Math.min(size, maxWidth / (width + 17));
  const layers = [[17, INK], [13.6, rim], [10.4, INK], [7.6, tone]].map(([w, c]) => lines(c, w, paths)).join("");
  return `<g transform="translate(${48 - (width * k) / 2} ${cy - 30 * k}) scale(${k})" fill="none" stroke-linecap="square" stroke-linejoin="round">${layers}</g>`;
}
/** The small number in the corner, which stays in view when cards overlap. */
function corner(text, ink, rim) {
  const { paths } = digits(text, 15);
  return `<g transform="translate(14 15.5) scale(.215)" fill="none" stroke-linecap="square" stroke-linejoin="round">${lines(rim, 24, paths)}${lines(ink, 11.5, paths)}</g>`;
}

// Wide sign letters on a 10 by 10 grid.
const LETTERS = {
  A: "M0 10V4L4 0H6L10 4V10M0 6.5H10", B: "M0 0H7L9 2V3L7 5H0M7 5L10 7V8L8 10H0V0", C: "M10 2L8 0H2L0 2V8L2 10H8L10 8",
  D: "M0 0H7L10 3V7L7 10H0z", E: "M10 0H0V10H10M0 5H8", F: "M10 0H0V10M0 5H8", G: "M10 2L8 0H2L0 2V8L2 10H8L10 8V5.5H6",
  H: "M0 0V10M10 0V10M0 5H10", I: "M1 0V10", K: "M0 0V10M10 0L1 5.5L10 10", L: "M0 0V10H9", M: "M0 10V0L5.5 6L11 0V10",
  N: "M0 10V0L10 10V0", O: "M2 0H8L10 2V8L8 10H2L0 8V2z", P: "M0 10V0H8L10 2V4L8 6H0", R: "M0 10V0H8L10 2V4L8 6H0M5 6L10 10",
  S: "M10 1.5L8.5 0H2L0 2V3L2 5H8L10 7V8L8 10H1.5L0 8.5", T: "M0 0H10M5 0V10", U: "M0 0V8L2 10H8L10 8V0", V: "M0 0L5 10L10 0",
  W: "M0 0L3 10L6.5 2L10 10L13 0", X: "M0 0L10 10M10 0L0 10", Y: "M0 0L5 5L10 0M5 5V10", Z: "M0 0H10L0 10H10",
};
const WIDTHS = { I: 2, M: 11, W: 13 };
/** A word centred on cx, cy, squeezed when it is longer than maxWidth. */
function word(text, cx, cy, height, maxWidth) {
  let x = 0;
  let paths = "";
  for (const c of text) {
    paths += `<path transform="translate(${x})" d="${LETTERS[c]}"/>`;
    x += (WIDTHS[c] ?? 10) + 5;
  }
  x -= 5;
  const kx = Math.min(height / 10, maxWidth / x);
  const ky = height / 10;
  return `<g transform="translate(${cx - (x * kx) / 2} ${cy - 5 * ky}) scale(${kx} ${ky})" fill="none" stroke-linecap="square" stroke-linejoin="round">${lines(INK, (3.1 / Math.sqrt(kx / ky)).toFixed(2), paths)}</g>`;
}

// ---------- the parts every card shares ----------

const FRAME = "M19 8.5H77V13H83V19H87.5V121H83V127H77V131.5H19V127H13V121H8.5V19H13V13H19z";
const frame = (gold) => `<path d="${FRAME}" fill="none" stroke="${INK}" stroke-width="3.6"/><path d="${FRAME}" fill="none" stroke="${gold}" stroke-width="2"/>`;
const ring = (cx, cy, r, fill, width = 1.2) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${width}"/>`;
/** Half a lamp at the top and one at the bottom. */
const lampEnds = (tone, paper) =>
  [0, 140].map((y) => ring(48, y, 17, tone) + ring(48, y, 12.5, paper)).join("") +
  `<path d="M44.5 1.5a5 5 0 0 1 7 0c1 3-1.5 3.5-1.5 6h-4c0-2.5-2.5-3-1.5-6zM51.5 138.5a5 5 0 0 1-7 0c-1-3 1.5-3.5 1.5-6h4c0 2.5 2.5 3 1.5 6z" fill="${tone}"/>`;
/** Half a glowing lamp on each side: two cards side by side make a whole one. */
function lampSides(tone) {
  const y = 60;
  return [0, 96]
    .map((x) => {
      let rays = "";
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * 2 * Math.PI;
        const b = a + 0.3;
        const at = (r, angle) => `${(x + r * Math.cos(angle)).toFixed(1)} ${(y + r * Math.sin(angle)).toFixed(1)}`;
        rays += `M${at(7, a)} ${at(15, a - 0.06)} ${at(15, b + 0.06)} ${at(7, b)}z`;
      }
      return `<path d="${rays}" fill="${tone}" stroke="${INK}"/>${ring(x, y, 6, tone)}<circle cx="${x}" cy="${y}" r="2.6" fill="#fffaf0"/>`;
    })
    .join("");
}
/** The paper band with the card's name. */
const band = (text, paper = CREAM) =>
  `<path d="M6 103l-3 4v15l7-3M90 103l3 4v15l-7-3" fill="#cdbfa9" stroke="${INK}" stroke-width="1.2"/><path d="M5 99H91V117H5z" fill="${paper}" stroke="${INK}" stroke-width="1.4"/><path d="M8 101.6H88M8 114.4H88" stroke="#e0a93b" stroke-width=".8"/>${word(text, 48, 108, 7, 72)}`;
/** The slanted bands of an action card, one for each word. */
const slashes = (words) =>
  words
    .map((text, k) => `<g transform="translate(48 ${70 + (k - (words.length - 1) / 2) * 23}) rotate(-11)"><path d="M-60-10.5H60V10.5H-60z" fill="${CREAM}" stroke="${INK}" stroke-width="1.6"/><path d="M-60-7.6H60M-60 7.6H60" stroke="#e0a93b" stroke-width=".9"/>${word(text, 0, 0, 9, 74)}</g>`)
    .join("");

// Icons sit in a 34 box around 0,0.
const pen = (width) => `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const LINE = pen(2.4);
const PAPER = `fill="#fffaf0" ${LINE}`;
const ICONS = {
  lock: `<path d="M-7-2v-5a7 7 0 0 1 14 0v5" fill="none" stroke="${INK}" stroke-width="7"/><path d="M-7-1v-6a7 7 0 0 1 14 0v6" fill="none" stroke="#fffaf0" stroke-width="3"/><rect x="-12" y="-3" width="24" height="17" rx="3" fill="#f2b544" ${LINE}/><path d="M0 2a2.6 2.6 0 0 1 1.3 4.8l.7 4h-4l.7-4A2.6 2.6 0 0 1 0 2z" fill="${INK}"/>`,
  surge: `<path d="M3-15L-11 3h8l-4 13L11-4H2l5-11z" ${PAPER}/>`,
  fuse: `<path d="M0-16v32" ${pen(4)}/><rect x="-7" y="-8" width="14" height="16" fill="#d9f3ff" ${LINE}/><path d="M0-8c-5 4 5 5 0 8s5 4 0 8" fill="none" stroke="#ff6a3d" stroke-width="2.6"/><rect x="-9" y="-13" width="18" height="6" rx="1.5" ${PAPER}/><rect x="-9" y="7" width="18" height="6" rx="1.5" ${PAPER}/>`,
  more: `<rect x="-11" y="-14" width="19" height="27" rx="3" ${PAPER}/><path d="M-1.5-6v11M-7-.5H4" fill="none" stroke="#e4572e" stroke-width="4"/><path d="M13-9v18" fill="none" ${pen(4)}/>`,
  swap: `<path d="M-14-3v-6H4v-5L14-6 4 2v-5h-12z" ${PAPER}/><path d="M14 3v6H-4v5L-14 6-4-2v5H8z" fill="#ffd27a" ${LINE}/>`,
  steal: `<rect x="-3" y="-15" width="15" height="21" rx="2.5" transform="rotate(12)" fill="#ffd27a" ${LINE}/><path d="M-14 8c3-6 7-9 11-9l9 1c3 0 3 4 0 4l-6 .5 8 .5 5-2c3-1 4 2 2 4l-9 7c-2 1.5-10 1-14 0z" ${PAPER}/>`,
  toss: `<path d="M-10-6H10L8 15H-8z" ${PAPER}/><path d="M-13-6H13M-5-6v-5H5v5" fill="none" ${pen(3)}/><path d="M-3.5-1L-3 10M3.5-1L3 10" fill="none" ${LINE}/>`,
  over: `<path d="M-5-15L-15 0h6l-3 9L1-5h-6l3-10z" ${PAPER}/><path d="M9-13L-1 2h6L2 15 15-3H8l4-10z" fill="#ffd27a" ${LINE}/>`,
};

// ---------- faces ----------

const NUMBER_WORDS = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE", "THIRTEEN"];
const ACTION_WORDS = { lock: ["LOCK"], surge: ["SURGE"], fuse: ["FUSE"], more: ["ONE", "MORE"], swap: ["SWAP"], steal: ["STEAL"], toss: ["DISCARD"], over: ["OVERLOAD"] };
const field = (color, inner) => `<rect width="96" height="140" fill="${color}"/>${inner}`;

const numberFace = (v) =>
  field("#f6efe1", `<path d="M12 14H84V126H12z" fill="#fbf7ec"/>${frame(GOLD)}${lampSides(DEEP[v])}${lampEnds(DEEP[v], "#fbf7ec")}${numeral(String(v), DEEP[v], v > 9 ? 62 : 60, 62)}${band(NUMBER_WORDS[v])}${corner(String(v), DEEP[v], "#fbf7ec")}`);

const ODD_FACES = {
  u7() {
    const crack = "M28 74l13-8 5 9 9-12 6 8 9-7";
    return field(
      "#241b33",
      `<path d="M48 60L-20 10V-20H20zM48 60L116-10V30zM48 60L116 100V150H80zM48 60L-20 150V80z" fill="#33264a"/>${frame("#8a7bb0")}${lampSides("#a7d13f")}${lampEnds("#a7d13f", "#241b33")}${numeral("7", "#a7d13f", 60, 68)}` +
        `<path d="${crack}" fill="none" stroke="#241b33" stroke-width="7"/><path d="${crack}" fill="none" stroke="${CREAM}" stroke-width="1.8"/>${band("UNLUCKY")}${corner("7", "#a7d13f", "#241b33")}`,
    );
  },
  l13() {
    let rays = "";
    for (let k = 0; k < 8; k++) {
      const at = (a) => `${(48 + 130 * Math.cos(a)).toFixed(1)} ${(60 + 130 * Math.sin(a)).toFixed(1)}`;
      rays += `M48 60L${at((k * Math.PI) / 4)}L${at((k * Math.PI) / 4 + Math.PI / 8)}z`;
    }
    return field(
      "#ffc94a",
      `<path d="${rays}" fill="#ffdc85"/>${frame(CREAM)}${lampSides("#dd3d7c")}${lampEnds("#dd3d7c", CREAM)}${numeral("13", "#dd3d7c", 62, 62)}` +
        `<path d="M78 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="${CREAM}" stroke="${INK}" stroke-width="1.2"/>${band("LUCKY")}${corner("13", "#b81f5c", "#ffdc85")}`,
    );
  },
  z0() {
    const zero = numeral("0", "#2c2540", 60, 62, 0.92, "#8d80ad");
    return field("#14101f", `<circle cx="48" cy="60" r="36" fill="#1f1930"/>${frame("#5b4f78")}${lampSides("#5b4f78")}${lampEnds("#5b4f78", "#14101f")}${zero}<path d="M22 86L74 34" stroke="#ff5c6c" stroke-width="6"/>${band("BLACKOUT", "#cfc6de")}${corner("0", "#cfc6de", "#14101f")}`);
  },
};

function pointsFace(v) {
  const drain = DRAINS.includes(v);
  const text = v === "d2" ? "/2" : v;
  const [paper, disc, line, end, endPaper, tone, small] = drain
    ? ["#40306b", "#56438a", "#b7a4e6", "#ff7d8a", "#40306b", "#ff5c6c", "#ffb3bb"]
    : ["#f3a83c", "#f9c777", "#fff1cf", "#d8372f", "#fff1cf", "#d8372f", "#a81f1c"];
  const name = v === "x2" ? "DOUBLE" : v === "d2" ? "HALF" : drain ? "DRAIN" : "BOOST";
  return field(paper, `<circle cx="48" cy="60" r="35" fill="${disc}"/>${frame(line)}${lampEnds(end, endPaper)}${numeral(text, tone, 60, 72, 0.8)}${band(name)}${corner(text, small, paper)}`);
}

function actionFace(v) {
  const color = FIELD[v];
  return field(
    color,
    `<circle cx="48" cy="70" r="44" fill="${mix(color, "#ffffff", 0.32)}"/>${frame("#fff1cf")}${lampEnds(mix(color, INK, 0.35), CREAM)}${slashes(ACTION_WORDS[v])}` +
      `<g transform="translate(29 33) scale(.98)">${ICONS[v]}</g><g transform="translate(67 107) rotate(180) scale(.98)">${ICONS[v]}</g>`,
  );
}

/**
 * The same card for tiny sizes: its paper, frame and colours, with a bigger numeral or icon and none of the
 * small print (no band, no corner number).
 */
function compactFace(v) {
  const disc = (color) => `<circle cx="48" cy="70" r="40" fill="${color}"/>`;
  const card = (paper, inside, line, end, endPaper, middle) => field(paper, `${inside}${frame(line)}${lampEnds(end, endPaper)}${middle}`);
  const big = (text, tone, rim) => numeral(text, tone, 70, 86, 1.3, rim);
  if (typeof v === "number") return card("#f6efe1", '<path d="M12 14H84V126H12z" fill="#fbf7ec"/>', GOLD, DEEP[v], "#fbf7ec", big(String(v), DEEP[v]));
  if (v === "u7") {
    const crack = "M18 88l18-11 7 12 13-16 8 11 14-10";
    const cracked = `<path d="${crack}" fill="none" stroke="#241b33" stroke-width="10"/><path d="${crack}" fill="none" stroke="${CREAM}" stroke-width="3"/>`;
    return card("#241b33", disc("#33264a"), "#8a7bb0", "#a7d13f", "#241b33", big("7", "#a7d13f") + cracked);
  }
  if (v === "l13") return card("#ffc94a", disc("#ffe6a6"), CREAM, "#dd3d7c", CREAM, big("13", "#dd3d7c"));
  if (v === "z0") return card("#14101f", disc("#1f1930"), "#5b4f78", "#5b4f78", "#14101f", `${big("0", "#2c2540", "#8d80ad")}<path d="M14 104L82 36" stroke="#ff5c6c" stroke-width="8"/>`);
  if (BOOSTS.includes(v)) return card("#f3a83c", disc("#f9c777"), "#fff1cf", "#d8372f", "#fff1cf", big(v, "#d8372f"));
  if (DRAINS.includes(v)) return card("#40306b", disc("#56438a"), "#b7a4e6", "#ff7d8a", "#40306b", big(v === "d2" ? "/2" : v, "#ff5c6c"));
  const color = FIELD[v];
  return card(color, disc(mix(color, "#ffffff", 0.32)), "#fff1cf", mix(color, INK, 0.35), CREAM, `<g transform="translate(48 70) scale(2.1)">${ICONS[v]}</g>`);
}

function backFace() {
  let rays = "";
  let lamps = "";
  const at = (r, a) => [(48 + r * Math.cos(a)).toFixed(1), (70 + r * Math.sin(a)).toFixed(1)];
  for (let k = 0; k < 14; k++) {
    const a = -Math.PI / 2 - Math.PI / 14 + (k * Math.PI) / 7;
    rays += `M48 70L${at(110, a).join(" ")}L${at(110, a + Math.PI / 14).join(" ")}z`;
  }
  for (let k = 0; k < 7; k++) lamps += ring(...at(24, -Math.PI / 2 + (k * 2 * Math.PI) / 7), 5, "#ffd27a");
  return field(
    "#2c1d4a",
    `<path d="${rays}" fill="#40296b"/>${frame(GOLD)}${lampEnds("#ff6a3d", "#2c1d4a")}${ring(48, 70, 35, CREAM, 1.4)}<circle cx="48" cy="70" r="32" fill="#5d4835"/><circle cx="48" cy="70" r="14" fill="#2c1d4a"/>${lamps}<path d="M42.5 62h8l4 4v13h-12z" fill="#ff6a3d"/>`,
  );
}

const draw = (v) => (typeof v === "number" ? numberFace(v) : v in ODD_FACES ? ODD_FACES[v]() : BOOSTS.includes(v) || DRAINS.includes(v) ? pointsFace(v) : ACTION_IDS.includes(v) ? actionFace(v) : backFace());

/** The same drawing with its lamp off: every colour sinks towards the night. */
const dim = (inner) => inner.replace(/#[0-9a-f]{6}\b/g, (c) => mix(c, "#15101f", c === INK ? 1 : 0.7));
const svg = (inner, rim) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 140"><clipPath id="u"><rect width="96" height="140" rx="9"/></clipPath><g clip-path="url(#u)">${inner}</g><rect x=".6" y=".6" width="94.8" height="138.8" rx="8.6" fill="none" stroke="${rim}" stroke-width="1.2"/></svg>`;

const drawn = new Map();
/**
 * The picture of a card for an <img>, drawn once. `v` is what the server calls the card, or "back";
 * `compact` is the cut for tiny sizes.
 */
export function cardPicture(v, lit = true, compact = false) {
  const key = `${lit ? "lit" : "dark"} ${compact ? "compact " : ""}${v}`;
  let picture = drawn.get(key);
  if (!picture) {
    const inner = compact ? compactFace(v) : draw(v);
    picture = `data:image/svg+xml,${encodeURIComponent(lit ? svg(inner, INK) : svg(dim(inner), "#4b4260"))}`;
    drawn.set(key, picture);
  }
  return picture;
}
