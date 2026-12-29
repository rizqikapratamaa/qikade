// What is printed on World Tycoon: Grand Tour's board (ADR-0039): the spaces, the regions and their
// landmarks, the cards and world events, and where each space lies. The server has its own copy of the
// spaces and prices in backend/src/tycoon.ts; a test keeps the two the same. No DOM here.

export const INK = "#14224a";
export const PLAYER_COLORS = ["#e02f35", "#2458d6", "#0f8550", "#8a35c9", "#d65a00", "#0b7f91"];
export const PLAYER_DARK = ["#a3161f", "#143a9c", "#075c35", "#5f1b92", "#993d00", "#04596a"];
export const REGION_LIGHT = ["#ff8fa3", "#ffa44d", "#cdbcff", "#ffe37d", "#ff7b63", "#79e0a4", "#c9e25c", "#e6ab68"];
export const REGION_DARK = ["#d9546c", "#d47414", "#9680dd", "#d9ac25", "#c74a34", "#37ad6b", "#8eab1f", "#b0743a"];

export const PRICES = [150, 160, 170, 180, 190, 200, 210, 220];
export const PRICE_STEP = 10;
export const UPGRADE = [0.5, 0.7, 0.9];
export const RENT = [0.35, 0.9, 1.7, 2.8];
export const RENT_CAP = 500;
export const SALARY = 200;
export const FLY = 40;
export const ROUNDS = 15;

export const REGIONS = [
  { name: "Carnival Coast", at: [1, 2], cities: ["Rio", "Lima"] },
  { name: "Skyline Shores", at: [3, 4, 5], cities: ["Mexico City", "New York", "Toronto"] },
  { name: "Northern Lights", at: [7, 8], cities: ["Reykjavik", "Oslo"] },
  { name: "Old Sea", at: [9, 10, 11], cities: ["Lisbon", "Athens", "Istanbul"] },
  { name: "Pacific Rim", at: [13, 14], cities: ["Seoul", "Tokyo"] },
  { name: "Island Seas", at: [15, 16, 17], cities: ["Manila", "Jakarta", "Sydney"] },
  { name: "Monsoon Coast", at: [19, 20], cities: ["Colombo", "Mumbai"] },
  { name: "Great Savanna", at: [21, 22, 23], cities: ["Nairobi", "Zanzibar", "Cape Town"] },
];

export const LEVELS = ["Ticket office", "Stall", "Hotel", "Landmark"];
export const LANDMARKS = ["Carnival Wheel", "Sky Tower", "Aurora Dome", "Grand Theatre", "Cloud Terminal", "Floating Market", "Monsoon Light", "Great Reserve"];
export const POWERS = [
  "The bank pays you 30K each time you stop in one of your own cities.",
  "Every upgrade costs you 20% less.",
  "Once a turn, roll both dice again.",
  "You pay 40% less rent.",
  "After you choose, you may go one space further.",
  "Shares cost you half and pay you 30% of the rent.",
  "Storms miss your cities. Grand Station pays you 50K more.",
  "The bank pays you 40K at the start of every round.",
];

export const BOARD = 24;
const STOPS = { 0: ["station", "Grand Station"], 6: ["airport", "Sky Airport"], 12: ["festival", "Festival Square"], 18: ["customs", "Customs"] };
export const SPACES = Array.from({ length: BOARD }, (_, at) => (STOPS[at] ? { at, kind: STOPS[at][0], name: STOPS[at][1] } : null));
REGIONS.forEach((r, region) => r.at.forEach((at, k) => (SPACES[at] = { at, kind: "city", region, name: r.cities[k], price: PRICES[region] + PRICE_STEP * k })));

export const CARDS = {
  grant: ["Travel grant", "Take 100K from the bank now.", "#0f8550"],
  halfbuild: ["Half-price builders", "Your next upgrade costs half.", "#8a35c9"],
  firstclass: ["First class", "Choose any number from 1 to 12 in place of a roll.", "#2458d6"],
  freepass: ["Free stay", "Skip one rent.", "#d65a00"],
  craze: ["Postcard craze", "One of your cities earns double rent this round.", "#e02f35"],
  handshake: ["Warm handshake", "The next city you buy costs 30% less.", "#0b7f91"],
};

export const EVENTS = {
  boom: { name: "Tourism boom", short: "Rent is double", color: "#e02f35" },
  storm: { name: "Storm", short: "Half rent, no upgrades", color: "#4a5f92" },
  fuel: { name: "Fuel price up", short: "Each space costs 10K", color: "#d65a00" },
  fair: { name: "Trade fair", short: "Cities cost 25% less", color: "#0f8550" },
  build: { name: "Building season", short: "Upgrades cost 30% less", color: "#8a35c9" },
  wind: { name: "Tailwind", short: "Grand Station pays double", color: "#2458d6" },
};

export const money = (v) => `${v < 0 ? "-" : ""}${Math.abs(Math.round(v)).toLocaleString("en-US")}K`;
export const round10 = (v) => Math.round(v / 10) * 10;

/** The rent printed on a city's card, level by level. */
export const printedRent = (at, level) => Math.min(RENT_CAP, round10(SPACES[at].price * RENT[level]));
/** What a level costs: the city itself, then each upgrade. */
export const printedCost = (at, level) => round10(level ? SPACES[at].price * UPGRADE[level - 1] : SPACES[at].price);

const REASONS = {
  not_now: "Not right now.",
  not_your_turn: "It is not your turn.",
  no_money: "You do not have that much.",
  bid_too_low: "Someone bid more first.",
  cannot_build: "That cannot be built now.",
  bad_trade: "That trade cannot be made any more.",
  too_many_offers: "Three offers a turn is the most.",
  not_your_offer: "That offer is gone.",
  not_yours: "That city is not yours.",
};
export const reason = (code) => REASONS[code];

// ---------- the board: a square seen at a slight tilt, 740 by 736, with a corner at every sixth space ----------

export const BOARD_W = 740;
export const BOARD_H = 736;
export const EDGE = 0.158;
const STEP = (1 - 2 * EDGE) / 5;

/** A point of the flat square (0 to 1 both ways) on the drawn board, with how much it shrank. */
export function proj(u, v) {
  const s = 1 / (1 + (1 - v) * 0.11);
  return [370 + (u - 0.5) * 728 * s, 708 - 690 * (1 - v) * s * 1.11, s];
}

/** Each space: its side (0 bottom... clockwise), its place on the side, and its square. */
export const TILES = Array.from({ length: BOARD }, (_, i) => {
  const side = Math.floor(i / 6);
  const k = i % 6;
  const a = k ? EDGE + (k - 1) * STEP : 0;
  const b = k ? a + STEP : EDGE;
  return { side, k, box: side === 0 ? [0, 1 - b, EDGE, 1 - a] : side === 1 ? [a, 0, b, EDGE] : side === 2 ? [1 - EDGE, a, 1, b] : [1 - b, 1 - EDGE, 1 - a, 1] };
});

/** Where things stand on a space: x, the ground line and the scale. Its name sits under the ground line. */
export const AT = TILES.map(({ side, k, box: [u0, , u1, v1] }) => {
  const p = proj((u0 + u1) / 2, v1);
  const top = side === 1 && k > 0;
  const inward = k === 0 ? 0 : side === 0 ? -9 : side === 2 ? 9 : 0;
  return [p[0] + inward, p[1] - (top ? 54 : 38), k === 0 ? 0.74 : side % 2 ? 0.72 : 0.62];
});
