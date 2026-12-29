// The front door for guests (ADR-0028): a sign, one button, and a room full of games drifting behind
// them. It asks the server for nothing.

import { el } from "./api.js";
import { buddy, cardBack, cardNode, gameBox } from "./arcade-art.js";
import { accent, cartBody } from "./carts.js";
import { wireLoginLinks } from "./login-form.js";
import { applyDocumentPrefs, reducedMotion } from "./settings.js";
import { offerWayBack } from "./way-back.js";
import "./zoom-guard.js";

applyDocumentPrefs();
wireLoginLinks();
offerWayBack();

// Invented games (ADR-0019): no real titles and no cover art.
const GAMES = [["gba", "Moss Harbor"], ["nds", "Inkwell Atlas"], ["gbc", "Kite Season"], ["snes", "Saltmarsh Saga"], ["gba", "Night Courier"], ["gb", "Brick Lantern"], ["nes", "Comet Janitor"], ["genesis", "Turbo Cassowary"]];
const CARDS = [7, 3, 13, "swap", 9, "+10", 1, "lock", "l13"];

const things = {
  card: (i) => cardNode(CARDS[i % CARDS.length]),
  cart: (i) => {
    const [system, title] = GAMES[i % GAMES.length];
    return el("span", { class: "thing-cart", style: accent(system) }, cartBody({ id: title, title, system }));
  },
  buddy: (i) => buddy(i % 8, "happy"),
  box: () => gameBox(),
  back: () => cardBack(),
  pad: () => el("span", { class: "thing-pad" }, el("i")),
  keys: () => el("span", { class: "thing-keys" }, el("i", {}, "B"), el("i", {}, "A")),
  lamp: () => el("span", { class: "thing-lamp" }),
};
const ORDER = ["card", "cart", "buddy", "back", "box", "card", "cart", "pad", "lamp", "card", "keys", "cart"];
const SPEED = [70, 55, 82, 62, 74, 58, 66, 78, 60, 72]; // seconds for one trip

/** One endless row: the same twelve things twice, so the loop has no seam. */
function lane(n) {
  const half = () =>
    el(
      "span",
      { class: "lane-half" },
      Array.from({ length: 12 }, (_, i) => {
        const at = n * 5 + i;
        const node = things[ORDER[at % ORDER.length]](n + i);
        const holder = el("span", { class: i % 3 === 0 ? "thing bob" : "thing" }, node);
        holder.style.animationDelay = `-${((i * 7 + n * 3) % 40) / 10}s`;
        return holder;
      }),
    );
  const row = el("div", { class: n % 2 ? "lane back-wards" : "lane" }, half(), half());
  row.style.animationDuration = `${SPEED[n]}s`;
  return row;
}

// A tall screen needs more rows to be full from top to bottom.
document.getElementById("drift").append(...Array.from({ length: innerHeight > innerWidth ? 10 : 7 }, (_, n) => lane(n)));

const bulbs = document.getElementById("sign-bulbs");
const across = 16;
const down = 4;
const spots = [
  ...Array.from({ length: across }, (_, i) => [(i / across) * 100, 0]),
  ...Array.from({ length: down }, (_, i) => [100, (i / down) * 100]),
  ...Array.from({ length: across }, (_, i) => [100 - (i / across) * 100, 100]),
  ...Array.from({ length: down }, (_, i) => [0, 100 - (i / down) * 100]),
];
bulbs.append(
  ...spots.map(([x, y], n) => {
    const bulb = el("i", { class: `b${n % 3}` });
    bulb.style.left = `${x}%`;
    bulb.style.top = `${y}%`;
    return bulb;
  }),
);

// The lamp that follows the mouse: one transform write a frame (ADR-0020).
const glow = document.getElementById("glow");
let frame = 0;
addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || frame || reducedMotion()) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    glow.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    glow.classList.add("on");
  });
});
