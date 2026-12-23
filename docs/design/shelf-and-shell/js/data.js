// Sample library. Every title is invented. Nothing here is a real game.
import { hash } from "./art.js";

export const SYSTEMS = {
  gba: { tag: "GBA", shape: "wide", w: 240, h: 160, dar: 3 / 2, face: ["A", "B"], sh: true },
  gb: { tag: "GB", shape: "tall", w: 160, h: 144, dar: 10 / 9, face: ["A", "B"] },
  gbc: { tag: "GBC", shape: "tall", w: 160, h: 144, dar: 10 / 9, face: ["A", "B"] },
  nes: { tag: "NES", shape: "block", w: 256, h: 240, dar: 4 / 3, face: ["A", "B"] },
  snes: { tag: "SNES", shape: "round", w: 256, h: 224, dar: 4 / 3, face: ["A", "B", "X", "Y"], sh: true },
  genesis: { tag: "MD", shape: "slab", w: 320, h: 224, dar: 4 / 3, face: ["A", "B", "C"], meta: ["Mode", "Start"] },
  nds: { tag: "DS", shape: "mini", w: 256, h: 192, dar: 2 / 3, face: ["A", "B", "X", "Y"], sh: true },
};

const MADE = {
  gba: ["Ember Vale", "Tidewater Couriers", "Moth Hour", "Circuit Orchard"],
  gb: ["Brick Lantern", "Pocket Lighthouse", "Mole Post"],
  gbc: ["Glass Harbor", "Kite Season"],
  nes: ["Night Tram", "Comet Janitor", "Snowplow Hero"],
  snes: ["Saltmarsh Saga", "Hexwood", "The Very Long Voyage of Captain Marrow and Crew"],
  genesis: ["Turbo Cassowary", "Vantage Nine"],
  nds: ["Inkwell Atlas", "Two Moons Bakery"],
};
const A = ["Amber", "Copper", "Drift", "Fathom", "Gravel", "Hollow", "Juniper", "Lantern", "Marble", "Nettle", "Opal", "Quarry", "Rust", "Sable", "Thistle", "Umber", "Velvet", "Willow"];
const B = ["Relay", "Bazaar", "Descent", "Parade", "Signal", "Almanac", "Orbit", "Causeway"];
const COUNT = { gba: 31, gb: 14, gbc: 12, nes: 16, snes: 19, genesis: 9, nds: 11 };
/** Owner-supplied covers come in any shape; these four prove none of them is cropped. */
const COVERS = { "Tidewater Couriers": 0.72, "Glass Harbor": 1, "Night Tram": 0.72, "Two Moons Bakery": 1.12 };

let n = 0;
export const GAMES = Object.entries(COUNT).flatMap(([sys, count]) =>
  Array.from({ length: count }, (_, i) => {
    const title = MADE[sys][i] ?? `${A[(n * 7) % A.length]} ${B[(n++ * 5 + 3) % B.length]}${n > 72 ? " II" : ""}`;
    return { id: `${sys}-${i}`, sys, title, seed: hash(title), cover: COVERS[title] };
  }),
);
export const game = (id) => GAMES.find((g) => g.id === id);

// Fixed clock, so every mockup says the same thing.
export const NOW = new Date(2026, 11, 23, 21, 14).getTime();
const MIN = 60e3, H = 60 * MIN, DAY = 24 * H;
export const PLAYED = { "gba-0": NOW - 2 * MIN, "nds-0": NOW - 26 * H, "gba-1": NOW - 2 * DAY, "snes-2": NOW - 4 * DAY, "gbc-0": NOW - 5 * DAY, "nes-0": NOW - 9 * DAY };
export const FAVS = ["gba-0", "gb-1", "gbc-0", "snes-1", "nds-0", "genesis-0"];

const slot = (x, ago, dev, size = "430 KB") => ({ x, at: NOW - ago, dev, size });
export const SLOTS = {
  auto: slot(500, 2 * MIN, "iPhone"),
  1: slot(150, 5 * DAY, "Mac"),
  2: slot(610, 28 * H, "iPhone"),
  3: slot(930, 3 * H, "Mac"),
  5: slot(1330, 41 * MIN, "iPhone"),
};
export const SLOTS_FULL = { ...SLOTS, 4: slot(300, 3 * DAY, "Mac"), 6: slot(610, 6 * DAY, "Android phone"), 7: slot(820, 7 * DAY, "Mac"), 8: slot(1100, 8 * DAY, "iPhone"), 9: slot(1240, 9 * DAY, "iPhone") };

export function when(ms, now = NOW) {
  const d = new Date(ms), t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / DAY);
  return days === 0 ? `Today, ${t}` : days === 1 ? `Yesterday, ${t}` : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${t}`;
}
export const day = (ms) => when(ms).split(",")[0];
