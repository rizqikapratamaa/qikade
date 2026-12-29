// Ludo: Shadow Village as numbers (ADR-0030, ADR-0038): the four clans, the squares and who stands where.
// The squares match backend/src/ludo.ts; the browser only draws places, it never decides what a ninja may
// do. No DOM in here, so that a test can load it.

export const INK = "#17101f";
export const PAPER = "#f7ecd2";
export const PAPER2 = "#e2cfa4";
export const GOLD = "#ffc23d";

/** The clans by colour number, clockwise from the bottom left corner. `on` is ink that reads on the colour. */
export const CLANS = [
  { name: "Ember Crane", beast: "crane", line: "Fast hands, faster beak", base: "#e8392d", dark: "#9d1c22", light: "#ff8a66", on: "#fff4dc" },
  { name: "Bamboo Mantis", beast: "mantis", line: "Waits, then strikes", base: "#35a84a", dark: "#1b6432", light: "#a4e67c", on: "#0d2413" },
  { name: "Tide Koi", beast: "koi", line: "Never swims alone", base: "#2b83ea", dark: "#164b99", light: "#8fd0ff", on: "#fff4dc" },
  { name: "Thunder Ibex", beast: "ibex", line: "Loud on every roof", base: "#f8bd1c", dark: "#ad7206", light: "#ffe98c", on: "#2a1b00" },
];

export const BASE = -1;
export const LAST_ON_RING = 50;
export const DOJO = 56;

/** The 52 squares of the ring, as centres on the 600-unit board, starting at Bamboo Mantis's first square. */
export const TRACK = [
  [60, 260], [100, 260], [140, 260], [180, 260], [220, 260], [260, 220], [260, 180], [260, 140], [260, 100], [260, 60], [260, 20], [300, 20], [340, 20],
  [340, 60], [340, 100], [340, 140], [340, 180], [340, 220], [380, 260], [420, 260], [460, 260], [500, 260], [540, 260], [580, 260], [580, 300], [580, 340],
  [540, 340], [500, 340], [460, 340], [420, 340], [380, 340], [340, 380], [340, 420], [340, 460], [340, 500], [340, 540], [340, 580], [300, 580], [260, 580],
  [260, 540], [260, 500], [260, 460], [260, 420], [260, 380], [220, 340], [180, 340], [140, 340], [100, 340], [60, 340], [20, 340], [20, 300], [20, 260],
];
export const START = [39, 0, 13, 26];
/** First squares and lantern squares: nobody is captured on these. */
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
/** A clan's own path: where it begins and which way it goes. */
export const LANE = [[300, 540, 0, -40], [60, 300, 40, 0], [300, 60, 0, 40], [540, 300, -40, 0]];
/** The top left corner of each clan's quarter of the board. */
export const YARD = [[0, 360], [0, 0], [360, 0], [360, 360]];

/** The ring square of a clan's ninja that has walked `place` squares. */
export const cellOf = (color, place) => (START[color] + place) % 52;
export const isSafe = (color, place) => place >= 0 && place <= LAST_ON_RING && SAFE.includes(cellOf(color, place));

/** Centre of where ninja `i` of `color` stands at `place` (-1 base, 0-50 ring, 51-55 own path, 56 dojo). */
export function spot(color, i, place) {
  if (place < 0) return [YARD[color][0] + [80, 160, 80, 160][i], YARD[color][1] + [78, 78, 158, 158][i]];
  if (place <= LAST_ON_RING) return TRACK[cellOf(color, place)];
  if (place < DOJO) {
    const [x, y, dx, dy] = LANE[color];
    return [x + dx * (place - 51), y + dy * (place - 51)];
  }
  const a = 300 + [-27, -9, 9, 27][i];
  return [[a, 350], [250, a], [a, 250], [350, a]][color];
}

/**
 * Who would be captured by a ninja of `color` that stops on `place`.
 * @param {{id: string, color: number, pawns: number[]}[]} players
 */
export function victims(color, place, players) {
  if (place > LAST_ON_RING || isSafe(color, place)) return [];
  const at = cellOf(color, place);
  return players.filter((p) => p.color !== color).flatMap((p) => p.pawns.flatMap((q, i) => (q >= 0 && q <= LAST_ON_RING && cellOf(p.color, q) === at ? [{ id: p.id, pawn: i }] : [])));
}
