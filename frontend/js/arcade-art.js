// What the arcade, the home page and "How to play" draw with (ADR-0027): buddies, cards and the game's
// box. All original line art (ADR-0019); the data is in arcade-cards.js, the card faces in lamps-art.js.

import { el } from "./api.js";
import { BUDDIES, FACES } from "./arcade-cards.js";
import { cardPicture } from "./lamps-art.js";
import { cardName } from "./lamps-cards.js";

const SVG = "http://www.w3.org/2000/svg";

function path(d, attrs = {}) {
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("d", d);
  for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
  return p;
}

function drawing(viewBox, cls, ...paths) {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", viewBox);
  s.setAttribute("class", cls);
  s.setAttribute("aria-hidden", "true");
  s.append(...paths);
  return s;
}

const stroke = { fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round" };

export function buddy(i, mood = "calm") {
  const b = BUDDIES[i] ?? BUDDIES[0];
  return drawing("0 0 48 48", "buddy", path(b.body, { fill: b.color }), path(FACES[mood], { ...stroke, "stroke-width": "3" }));
}

const face = (card, lit, compact) => el("img", { class: lit ? "card-lit" : "card-dark", src: cardPicture(card, lit, compact), alt: "", draggable: "false" });

/**
 * A card of Seven Lamps, the same design at every size: "l" for a hand, "m" for the other players' hands and
 * "s" for where a card is tiny, with the compact cut of its face. Its lamp is on; the class is-dark turns it
 * off, which needs `both`: the lit face laid over the dark one.
 */
export function cardNode(card, size = "l", { both = false } = {}) {
  const compact = size === "s";
  return el("span", { class: `card card-${size}`, "data-card": card, role: "img", "aria-label": cardName(card) }, ...(both ? [face(card, false, compact)] : []), face(card, true, compact));
}
/** A card face down. */
export const cardBack = () => el("span", { class: "card card-l card-back", "aria-hidden": "true" }, face("back", true));

/** Seven Lamps as a box on a shelf. Its size follows the font size of where it stands. */
export function gameBox() {
  return el(
    "span",
    { class: "gbox", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el(
      "span",
      { class: "gbox-front" },
      el("span", { class: "gbox-title" }, "Seven", el("br"), "Lamps"),
      el("span", { class: "gbox-lamps" }, Array.from({ length: 7 }, () => el("i"))),
      el("span", { class: "gbox-cards" }, [3, 7, 13].map((n) => cardNode(n))),
      el("span", { class: "gbox-band" }, "2 to 8 players"),
    ),
  );
}
