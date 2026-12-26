// "How to play" for Seven Lamps (ADR-0028): six steps, each with a moving picture, and a practice hand
// at the end. The rules it describes are the server's (backend/src/lamps.ts): change them together.

import { el } from "./api.js";
import { cardNode } from "./arcade-art.js";
import { ACTIONS, practiceDraw, practiceRisk, practiceStatus } from "./arcade-cards.js";
import { follow } from "./toast.js";

/** `node`, standing at x, y on the 500 x 430 picture. */
function at(x, y, node, tilt) {
  node.style.setProperty("--x", `${x}px`);
  node.style.setProperty("--y", `${y}px`);
  if (tilt) node.style.rotate = `${tilt}deg`;
  return node;
}
const after = (node, seconds) => ((node.style.animationDelay = `${seconds}s`), node);
const moving = (cls, node) => (node.classList.add(...cls.split(" ")), node);
const lamps = (cls = "") => el("div", { class: `lamp-row wide ${cls}` }, Array.from({ length: 7 }, (_, i) => after(el("i", { class: "on" }), i * 0.35)));
const note = (text) => el("p", { class: "scene-note wide" }, text);

function drawOrBank() {
  const back = () => el("span", { class: "card card-l card-back" });
  return [
    at(208, 26, back()),
    at(208, 26, moving("fly", cardNode(8))),
    at(150, 196, cardNode(5), -7),
    at(236, 192, cardNode(11), 5),
    at(96, 356, el("span", { class: "demo-key" }, "Draw")),
    at(272, 356, el("span", { class: "demo-key bank" }, "Bank 16")),
  ];
}
const blown = () => [
  el("span", { class: "flash" }),
  at(102, 140, cardNode(5), -9),
  at(188, 132, cardNode(9)),
  at(282, 140, moving("slam", cardNode(9)), 10),
  at(130, 300, el("span", { class: "stamp" }, "BLOWN!")),
];
const seven = () => [
  at(0, 56, lamps("lighting")),
  ...[1, 3, 4, 6, 8, 10, 12].map((n, i) => at(34 + i * 60, 150 + Math.abs(i - 3) * 9, after(moving("drop", cardNode(n)), i * 0.35), (i - 3) * 5)),
  at(168, 306, el("span", { class: "plus-15" }, "+15")),
];
const odds = () => [
  at(30, 40, el("p", { class: "odds-say" }, "The higher the number,", el("br"), "the likelier it repeats")),
  at(
    12,
    160,
    el(
      "div",
      { class: "odds", role: "img", "aria-label": "Copies of each number: as many as the number itself" },
      Array.from({ length: 12 }, (_, i) => el("span", {}, after(el("span", { class: "stack-col", "data-card": i + 1 }, Array.from({ length: i + 1 }, () => el("i"))), i * 0.07), String(i + 1))),
    ),
  ),
  at(0, 394, note("Copies of each number in the deck")),
];
function specials() {
  const special = (kind, words, i) => {
    const card = cardNode(kind);
    card.querySelector(".card-face").textContent = ACTIONS[kind].name;
    return after(el("span", { class: "drop" }, card, el("span", {}, words)), i * 0.15);
  };
  return [
    at(0, 34, el("div", { class: "specials wide" }, special("lock", "One player has to bank now", 0), special("surge", "One player draws three", 1), special("fuse", "Forgives one repeat", 2))),
    at(0, 290, el("div", { class: "boosts wide" }, ["+2", "+4", "+6", "+8", "+10", "×2"].map((t, i) => after(el("i", { class: "drop" }, t), i * 0.12)))),
    at(0, 374, note("Boosts add points and never blow your fuse")),
  ];
}

const STEPS = [
  ["Draw or bank", "Everyone is dealt one card. On your turn, take another, or bank what you hold and sit out safely.", drawOrBank],
  ["A repeat blows your fuse", "Draw a number you already hold and your whole round is worth nothing.", blown],
  ["Light all seven", "Each different number lights a lamp. Light seven and the round ends for everyone, with 15 extra points for you.", seven],
  ["Know your odds", "A number has as many copies as its value: one 1, twelve 12s, and a single 0.", odds],
  ["Special cards", "Whoever draws Lock or Surge chooses the target. ×2 doubles your number cards, then the plus cards are added.", specials],
  ["Try a hand", "Nothing is counted here. In a real game, the first to reach 100, 200 or 300 points wins.", null],
];

/** The practice table: its picture, and the two keys that go beside the words. */
function practice() {
  let hand;
  let banked;
  const row = el("div", { class: "try-hand wide" });
  const lit = el("div", { class: "lamp-row wide", role: "img" });
  const status = el("div", { class: "try-status wide", role: "status" }, el("b"), el("span"));
  const chance = el("p", { class: "scene-note wide" });
  const draw = el("button", { type: "button", class: "key go", onclick: () => ((hand = practiceDraw(hand)), show()) }, "Draw");
  const bank = el("button", { type: "button", class: "key bank", onclick: () => ((banked = true), show()) }, "Bank");
  const again = el("button", { type: "button", class: "key felt-key", onclick: () => (deal(), draw.focus()) }, "New hand");

  function show() {
    const state = banked ? "bank" : practiceStatus(hand);
    const sum = hand.reduce((a, b) => a + b, 0);
    const last = hand.at(-1);
    const count = state === "blown" ? hand.length - 1 : hand.length;
    lit.setAttribute("aria-label", `${count} of 7 lamps lit`);
    lit.replaceChildren(...Array.from({ length: 7 }, (_, i) => el("i", { class: i < count ? "on" : "" })));
    row.replaceChildren(...hand.map((n, i) => {
      const card = cardNode(n);
      if (i === hand.length - 1) card.classList.add("drop", ...(state === "blown" ? ["blew"] : []));
      return card;
    }));
    const [title, detail, tone] = {
      blown: ["Fuse blown!", `A second ${last}. This round scores nothing.`, "bad"],
      seven: ["All seven!", `You would score ${sum + 15}.`, "ok"],
      bank: [`Banked ${sum}`, "Safe. Those points are yours.", "ok"],
      playing: [`This round: ${sum}`, "Draw again, or bank it?", "plain"],
    }[state];
    status.firstChild.textContent = title;
    status.firstChild.dataset.tone = tone;
    status.lastChild.textContent = detail;
    const playing = state === "playing";
    chance.textContent = playing ? `Chance the next card repeats: ${Math.round(practiceRisk(hand) * 100)}%` : "";
    draw.hidden = bank.hidden = !playing;
    again.hidden = playing;
    if (!playing && !again.contains(document.activeElement) && keys.contains(document.activeElement)) again.focus();
  }
  function deal() {
    hand = practiceDraw([]);
    banked = false;
    show();
  }
  const keys = el("div", { class: "howto-try" }, draw, bank, again);
  deal();
  return { picture: [at(0, 40, lit), at(0, 120, row), at(0, 270, status), at(0, 372, chance)], keys };
}

/** @param {{play: () => void, label: string}} o  what the button on the last step does */
export function openRules({ play, label }) {
  if (document.querySelector("dialog.howto[open]")) return;
  const hand = practice();
  let step = 0;
  const title = el("h2", { id: "howto-title" });
  const words = el("p");
  const scene = el("div", { class: "scene" });
  const back = el("button", { type: "button", class: "key quiet", onclick: () => go(step - 1) }, "Back");
  const next = el("button", { type: "button", class: "key ink", onclick: () => go(step + 1) }, "Next");
  const done = el("button", { type: "button", class: "key go", onclick: () => (d.close(), play()) }, label);
  const dots = STEPS.map((_, i) => el("button", { type: "button", "aria-label": `Step ${i + 1}`, onclick: () => go(i) }, String(i + 1)));
  const d = el(
    "dialog",
    { class: "dialog howto", "aria-labelledby": "howto-title" },
    el("div", { class: "howto-stage" }, scene),
    el(
      "div",
      { class: "howto-text" },
      el("ol", { class: "howto-dots" }, dots.map((dot) => el("li", {}, dot))),
      el("div", { class: "howto-body" }, title, words, hand.keys),
      el("div", { class: "howto-nav" }, back, next, done),
    ),
    el("button", { type: "button", class: "howto-close", "aria-label": "Close", onclick: () => d.close() }, "×"),
  );

  function go(n) {
    step = Math.max(0, Math.min(STEPS.length - 1, n));
    const [heading, text, picture] = STEPS[step];
    title.textContent = heading;
    words.textContent = text;
    scene.replaceChildren(...(picture ? picture() : hand.picture));
    hand.keys.hidden = Boolean(picture);
    dots.forEach((dot, i) => (i === step ? dot.setAttribute("aria-current", "step") : dot.removeAttribute("aria-current")));
    const last = step === STEPS.length - 1;
    back.disabled = step === 0;
    next.hidden = last;
    done.hidden = !last;
    // The button that was just pressed may be gone or disabled now.
    if (d.open && !d.contains(document.activeElement)) (last ? done : next).focus();
  }

  d.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") go(step + 1);
    else if (e.key === "ArrowLeft") go(step - 1);
  });
  d.addEventListener("click", (e) => e.target === d && d.close());
  d.addEventListener("close", () => d.remove());
  go(0);
  document.body.append(d);
  d.showModal();
  next.focus();
  follow();
}
