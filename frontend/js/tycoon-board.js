// World Tycoon, the parts with no DOM and no network (ADR-0029): what is printed on the board, where
// each space lies on it, and the words for what happened. The rules live only on the server
// (backend/src/tycoon.ts); a test keeps the printed prices equal to the ones it charges.

export const GROUP_COLORS = ["#b8865c", "#5cc8f0", "#e79ae0", "#f2a93b", "#ff6a5c", "#ffd27a", "#74e0a2", "#8f7cf5"];
export const PLAYER_COLORS = ["#ff6a3d", "#2ec4b6", "#a99bff", "#f2a93b", "#5cc8f0", "#ff8d98"];

const CITY_NAMES = [["Manila", "Hanoi"], ["Kuala Lumpur", "Bangkok", "Singapore"], ["Cairo", "Athens", "Istanbul"], ["Mumbai", "Moscow", "Dubai"], ["Mexico City", "Rio", "Toronto"], ["Madrid", "Amsterdam", "Rome"], ["Sydney", "Tokyo", "London"], ["Paris", "New York"]];
export const GROUP_AT = [[1, 3], [6, 8, 9], [11, 13, 14], [16, 18, 19], [21, 23, 24], [26, 27, 29], [31, 32, 34], [37, 39]];
const PRICES = [[80, 100], [120, 120, 140], [160, 160, 180], [200, 200, 220], [240, 240, 260], [280, 280, 300], [320, 320, 350], [400, 450]];

const OTHER = {
  0: ["start", "START", "Collect 200K"], 2: ["fund", "City Fund", ""], 4: ["tax", "Income Tax", "Pay 200K", 200], 5: ["rail", "Train Station", "200K"],
  7: ["chance", "Chance", ""], 10: ["jail", "JAIL", "Just visiting"], 12: ["power", "Power Plant", "150K"], 15: ["port", "Sea Port", "200K"],
  17: ["fund", "City Fund", ""], 20: ["park", "FREE PARKING", ""], 22: ["chance", "Chance", ""], 25: ["bus", "Bus Terminal", "200K"],
  28: ["water", "Waterworks", "150K"], 30: ["police", "GO TO JAIL", ""], 33: ["fund", "City Fund", ""], 35: ["plane", "Airport", "200K"],
  36: ["chance", "Chance", ""], 38: ["tax", "Luxury Tax", "Pay 100K", 100],
};
export const TRANSPORT_AT = [5, 15, 25, 35];
export const UTILITY_AT = [12, 28];

export const SPACES = Array.from({ length: 40 }, (_, at) => {
  const group = GROUP_AT.findIndex((spots) => spots.includes(at));
  if (group >= 0) {
    const k = GROUP_AT[group].indexOf(at);
    const price = PRICES[group][k];
    const base = Math.round((price * 0.08) / 2) * 2;
    return { at, kind: "city", name: CITY_NAMES[group][k], group, price, house: 50 * (Math.floor(group / 2) + 1), rent: [1, 5, 14, 30, 40, 50].map((n) => base * n) };
  }
  const [icon, name, note] = OTHER[at];
  const kind = TRANSPORT_AT.includes(at) ? "transport" : UTILITY_AT.includes(at) ? "utility" : icon;
  return { at, kind, icon, name, note, price: kind === "transport" ? 200 : kind === "utility" ? 150 : 0 };
});

/** Something a player can own. */
export const forSale = (space) => space.price > 0;
export const colorOf = (space) => (space.kind === "city" ? GROUP_COLORS[space.group] : "#bdb3c2");

export const CARDS = {
  flight: ["chance", "Flight upgrade", "Fly to the Airport. Collect 200K if you pass Start."],
  speeding: ["chance", "Speeding ticket", "Go straight to jail."],
  roadtrip: ["chance", "Road trip", "Move back three spaces."],
  headstart: ["chance", "Head start", "Move to Start and collect 200K."],
  dividend: ["chance", "Lucky ticket", "The bank pays you 50K."],
  parking: ["chance", "Parking fine", "Pay 50K."],
  bankerror: ["fund", "Bank error", "The bank pays you 150K."],
  repairs: ["fund", "Roof repairs", "Pay 40K for each house and 100K for each hotel."],
  birthday: ["fund", "Your birthday", "Each player gives you 20K."],
  refund: ["fund", "Tax refund", "The bank pays you 100K."],
  hospital: ["fund", "Hospital bill", "Pay 100K."],
  festival: ["fund", "Street festival", "Each player gives you 10K."],
};

export const money = (value) => `${value.toLocaleString("en-US")}K`;

// ---------- where things are, in board pixels ----------

export const CORNER = 110;
export const WIDTH = 66;
export const BOARD = 2 * CORNER + 9 * WIDTH;

/** The box of a space. Start is bottom right and play runs clockwise. */
export function rect(at) {
  const far = BOARD - CORNER;
  if (at === 0) return { x: far, y: far, w: CORNER, h: CORNER };
  if (at < 10) return { x: far - at * WIDTH, y: far, w: WIDTH, h: CORNER };
  if (at === 10) return { x: 0, y: far, w: CORNER, h: CORNER };
  if (at < 20) return { x: 0, y: far - (at - 10) * WIDTH, w: CORNER, h: WIDTH };
  if (at === 20) return { x: 0, y: 0, w: CORNER, h: CORNER };
  if (at < 30) return { x: CORNER + (at - 21) * WIDTH, y: 0, w: WIDTH, h: CORNER };
  if (at === 30) return { x: far, y: 0, w: CORNER, h: CORNER };
  return { x: far, y: CORNER + (at - 31) * WIDTH, w: CORNER, h: WIDTH };
}

/** How a side's tiles are turned, so that their tops face the middle. */
export const facing = (at) => (at < 10 ? 0 : at < 20 ? 90 : at < 30 ? 180 : -90);

const OFFSETS = [[-13, -8], [13, -8], [-13, 16], [13, 16], [0, -22], [0, 30]];
/** Where the pawn of seat `color` stands on a space. */
export function spot(at, color) {
  const { x, y, w, h } = rect(at);
  const [dx, dy] = OFFSETS[color] ?? OFFSETS[0];
  return [Math.round(x + w / 2 + dx), Math.round(y + h / 2 + dy)];
}

/** A w by d footprint on the colour band of a city, `along` px from the start of the band. */
export function onBand(at, along, w, d) {
  const t = rect(at);
  if (at < 10) return { x: t.x + along, y: t.y + 5, w, d };
  if (at < 20) return { x: t.x + t.w - 5 - d, y: t.y + along, w: d, d: w };
  if (at < 30) return { x: t.x + along, y: t.y + t.h - 5 - d, w, d };
  return { x: t.x + 5, y: t.y + along, w: d, d: w };
}

/** The strip in the owner's colour, on the outer edge of the tile. */
export function ownerStrip(at) {
  const t = rect(at);
  if (at < 10) return { x: t.x + 4, y: t.y + t.h - 13, w: t.w - 8, h: 9 };
  if (at < 20) return { x: t.x + 4, y: t.y + 4, w: 9, h: t.h - 8 };
  if (at < 30) return { x: t.x + 4, y: t.y + 4, w: t.w - 8, h: 9 };
  return { x: t.x + t.w - 13, y: t.y + 4, w: 9, h: t.h - 8 };
}

/** The turn of a die, in degrees about x and y, that brings each value to the front. */
export const DIE_TURN = { 1: [0, 0], 2: [90, 0], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 6: [0, 180] };

// ---------- words ----------

/** One line about one event. `name(id)` gives a nickname; `you` is the reader's seat id. */
export function tycoonLine(note, name, you) {
  const me = note.player === you;
  const who = me ? "You" : name(note.player);
  const s = me ? "" : "s";
  const city = note.space === undefined ? "" : SPACES[note.space].name;
  const to = note.to === you ? "you" : typeof note.to === "string" ? name(note.to) : "";
  switch (note.kind) {
    case "roll":
      return `${who} rolled ${note.dice[0]} and ${note.dice[1]}`;
    case "move":
      return `${who} moved to ${SPACES[note.to].name}`;
    case "salary":
      return `${who} passed Start and collected ${money(note.amount)}`;
    case "buy":
      return `${who} bought ${city}`;
    case "auction":
      return `${city} is up for auction`;
    case "bid":
      return `${who} bid ${money(note.amount)}`;
    case "won":
      return note.player ? `${who} won ${city} for ${money(note.amount)}` : `Nobody bid for ${city}`;
    case "rent":
      return `${who} paid ${to} ${money(note.amount)} rent in ${city}`;
    case "tax":
      return `${who} paid ${money(note.amount)} ${city}`;
    case "card":
      return `${who} drew ${CARDS[note.card][1]}`;
    case "jail":
      return `${who} went to jail`;
    case "free":
      return note.how === "double" ? `${who} rolled a double and left jail` : `${who} paid to leave jail`;
    case "build":
      return `${who} built in ${city}`;
    case "sell":
      return `${who} sold a building in ${city}`;
    case "mortgage":
      return `${who} mortgaged ${city}`;
    case "redeem":
      return `${who} lifted the mortgage on ${city}`;
    case "offer":
      return `${who} offered ${to} a trade`;
    case "trade":
      return `${who} and ${to} traded`;
    case "declined":
      return `No deal between ${me ? "you" : who} and ${to}`;
    case "owes":
      return `${who} need${s} ${money(note.amount)}`;
    case "bankrupt":
      return `${who} went bankrupt`;
    default:
      return "";
  }
}

const REASONS = {
  need_colour_set: "Own every city of this colour first",
  build_evenly: "Build and sell evenly",
  no_money: "Not enough money",
  mortgaged: "Mortgaged",
  full: "Hotel built",
  nothing_built: "Nothing built",
  sell_houses_first: "Sell the buildings first",
};
export const reason = (code) => REASONS[code] ?? "";

export const levelName = (level) => (level === 5 ? "A hotel" : level === 0 ? "No buildings" : `${level} ${level === 1 ? "house" : "houses"}`);
