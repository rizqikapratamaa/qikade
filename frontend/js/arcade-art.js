// What the arcade, the home page and "How to play" draw with (ADR-0027): buddies, cards and the game's
// box. All original line art (ADR-0019); the data is in arcade-cards.js.

import { el } from "./api.js";
import { BUDDIES, FACES, cardInfo } from "./arcade-cards.js";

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

/** size: "l" (hand and piles) or "s" (other players). */
export function cardNode(card, size = "l") {
  const info = cardInfo(card);
  const node = el("span", { class: `card card-${size}`, "data-card": info.tone, role: "img", "aria-label": info.name });
  if (size === "s") node.append(el("span", { "aria-hidden": "true" }, info.label === "FUSE" ? "F" : info.label));
  else {
    node.append(
      el("span", { class: "card-corner", "aria-hidden": "true" }, info.corner),
      el("span", { class: `card-face${info.label.length > 2 ? " word" : ""}`, "aria-hidden": "true" }, info.label),
      drawing("0 0 40 18", "card-art", path(info.art, { ...stroke, "stroke-width": "2" })),
    );
  }
  return node;
}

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
      el("span", { class: "gbox-cards" }, [3, 7, 12].map((n) => cardNode(n))),
      el("span", { class: "gbox-band" }, "2 to 8 players"),
    ),
  );
}
