// "How to play" (ADR-0028): steps with a moving picture each, and for Seven Lamps a practice hand at the
// end. The rules it describes are the server's (backend/src/lamps.ts, tycoon.ts, ludo.ts, wolf.ts and poker.ts):
// change them together.

import { el } from "./api.js";
import { buddy, cardBack, cardNode } from "./arcade-art.js";
import { artNode } from "./art-node.js";
import { glowOf } from "./lamps-art.js";
import { BOOSTS, DRAINS, practiceDraw, practiceRisk, practiceStatus } from "./lamps-cards.js";
import { banner, barrier, crane, cup, head, ninja, paper, pips, rush, slash, splash } from "./ludo-art.js";
import { INK } from "./ludo-board.js";
import { groundPart } from "./ludo-scene.js";
import { cardBack as pokerBack, cardFace, wizard } from "./poker-art.js";
import { KINDS, cardName } from "./poker-cards.js";
import { follow } from "./toast.js";
import { cardArt, evArt } from "./tycoon-art.js";
import { CARDS } from "./tycoon-board.js";
import { cityPicture, dieFace, pic, suitcase } from "./tycoon-view.js";
import { portrait } from "./wolf-art.js";
import { house, townFace } from "./wolf-scene.js";
import { ROLES } from "./wolf-text.js";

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
const big = (text) => el("b", { class: "howto-money" }, text);

/** A whole card, `width` wide. */
function sized(card, width, options) {
  const node = cardNode(card, "l", options);
  node.style.width = `${width}px`;
  node.style.height = `${(width * 140) / 96}px`;
  return node;
}
const both = { both: true }; // the lit face over the dark one

function drawOrBank() {
  return [
    at(208, 26, cardBack()),
    at(208, 26, moving("fly", cardNode(8))),
    at(150, 196, cardNode(5), -7),
    at(236, 192, cardNode(11), 5),
    at(96, 356, el("span", { class: "demo-key" }, "Draw")),
    at(272, 356, el("span", { class: "demo-key bank" }, "Bank 16")),
  ];
}
const blown = () => [
  el("span", { class: "flash" }),
  at(102, 140, moving("fizzle", cardNode(5, "l", both)), -9),
  at(188, 132, moving("fizzle", cardNode(9, "l", both))),
  at(282, 140, moving("slam fizzle", cardNode(9, "l", both)), 10),
  at(130, 300, el("span", { class: "stamp" }, "BLOWN!")),
];
const seven = () => [
  at(0, 56, lamps("lighting")),
  ...[1, 3, 4, 6, 8, 10, 13].map((n, i) => at(34 + i * 60, 150 + Math.abs(i - 3) * 9, after(moving("drop wake", cardNode(n, "l", both)), i * 0.35), (i - 3) * 5)),
  at(168, 306, el("span", { class: "plus-15" }, "+15")),
];
/** The copies of one number, as a pile of bricks in its colour. */
function pile(n) {
  const node = after(el("span", { class: "stack-col" }, Array.from({ length: n }, () => el("i"))), n * 0.07);
  node.style.setProperty("--card", glowOf(n));
  return node;
}
const odds = () => [
  at(30, 30, el("p", { class: "odds-say" }, "The higher the number,", el("br"), "the likelier it repeats")),
  at(12, 143, el("div", { class: "odds", role: "img", "aria-label": "Copies of each number: as many as the number itself" }, Array.from({ length: 13 }, (_, i) => el("span", {}, pile(i + 1), String(i + 1))))),
  at(0, 394, note("Copies of each number in the deck")),
];
const drop = (i, node) => after(moving("drop", node), i * 0.08);
/** Every boost and every drain, and one hand counted out. */
function mods() {
  const row = (cards, from) => el("div", {}, cards.map((c, i) => drop(from + i, sized(c, 68))));
  const sum = [[9, "9"], [12, "21"], ["x2", "42", "up"], ["+4", "46", "up"], ["-6", "40", "down"]];
  return [at(0, 0, el("div", { class: "mods wide" }, row(BOOSTS, 0), row(DRAINS, 3), el("div", { class: "sum" }, sum.map(([c, total, tone], i) => drop(10 + i * 3, el("span", {}, sized(c, 74), el("b", { "data-tone": tone }, total)))))))];
}
const captioned = (list, width, gap) => list.map(([card, words], i) => drop(i * gap, el("span", {}, sized(card, width), el("span", {}, words))));
const actions = () => [
  at(
    0,
    4,
    el(
      "div",
      { class: "kinds wide" },
      captioned(
        [
          ["lock", "One player banks now"],
          ["surge", "One player draws three"],
          ["over", "One player draws four, banked or not"],
          ["more", "One player draws one, then stops"],
          ["swap", "Trade two cards between two players"],
          ["steal", "Take a card from another player"],
          ["toss", "Throw away any card on the table"],
          ["fuse", "Keep it. It forgives one repeat"],
        ],
        82,
        1,
      ),
    ),
  ),
];
const oddOnes = () => [
  at(
    0,
    50,
    el(
      "div",
      { class: "kinds three wide" },
      captioned(
        [
          ["u7", "You can’t blow on it, but you lose your other numbers, boosts and drains"],
          ["l13", "You may hold one more 13. A third one blows your fuse"],
          ["z0", "Your round is zero unless you light all seven. You can’t bank"],
        ],
        128,
        2,
      ),
    ),
  ),
];

const STEPS = [
  ["Draw or bank", "Everyone is dealt one card. On your turn, take another, or bank what you hold and sit out safely.", drawOrBank],
  ["A repeat blows your fuse", "Draw a number you already hold and your whole round is worth nothing.", blown],
  ["Light all seven", "Each number card lights a lamp. Light seven and the round ends for everyone, with 15 extra points for you.", seven],
  ["Know your odds", "A number has as many copies as its value: one 1, thirteen 13s. Only 0 is different: there are two.", odds],
  ["Boosts and drains", "Boosts are always yours. A drain or ÷2 goes to any player you pick. Count your numbers, then ×2, then ÷2, then plus, then minus. A round never drops below zero.", mods],
  ["Action cards", "Use it the moment you draw it and choose who gets it, even yourself. If a swap or steal gives someone a repeat, their fuse blows.", actions],
  ["Odd numbers", "These count as a 7, a 13 and a 0. Swap or steal Lucky 13 or Blackout and its trick goes with it. Unlucky 7 wipes only the hand that drew it.", oddOnes],
  ["Try a hand", "Numbers only, and nothing is counted. In a real game, the first to reach 100, 200 or 300 points wins.", null],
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
      const card = cardNode(n, "l", both);
      if (state === "blown") card.classList.add("is-dark", ...(n === last ? ["is-twin"] : []));
      if (i === hand.length - 1) card.classList.add("drop");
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

// ---------- World Tycoon: Grand Tour ----------

const dice = (x, y, n, seconds = 0) => at(x, y, after(moving("drop", dieFace(n, 100)), seconds));
const tag = (x, y, text, seconds = 0, cls = "") => at(x, y, after(moving("drop", el("b", { class: `gt-howto-tag ${cls}` }, text)), seconds));
const city = (x, y, level, seconds = 0, color = 0, width = 120) => at(x, y, after(moving("drop", cityPicture(color, level, 2, width)), seconds));
const traveller = (x, y, color, seconds = 0, size = 90) => at(x, y, after(moving("drop", suitcase(color, size)), seconds));
const bonus = (x, y, id, seconds, tilt) => {
  const card = el("span", { class: "gt-howto-card" }, pic(cardArt(id), { width: 70, height: 70 }), CARDS[id][0]);
  card.style.background = CARDS[id][2];
  return at(x, y, after(moving("drop", card), seconds), tilt);
};

const choosing = () => [dice(128, 40, 5), dice(272, 40, 3, 0.2), tag(50, 220, "5 spaces", 0.6), tag(200, 270, "3 spaces", 0.8), tag(330, 220, "or all 8", 1, "gold"), traveller(205, 320, 0, 0.3)];
const buying = () => [city(190, 40, 0), traveller(60, 120, 1, 0.3), traveller(350, 120, 2, 0.4), tag(70, 280, "Buy for 180K", 0.6, "red"), tag(290, 280, "or auction", 0.8)];
const building = () => [city(20, 130, 1, 0, 0, 110), city(150, 100, 2, 0.4, 0, 130), city(300, 40, 3, 0.8, 0, 170), at(0, 370, note("Ticket office, stall, hotel, landmark"))];
const joining = () => [city(190, 30, 2, 0, 1), traveller(40, 210, 0, 0.3), traveller(370, 210, 3, 0.4), tag(40, 320, "Take a share", 0.6, "gold"), tag(260, 320, "Offer a trade", 0.8)];
const watching = () => [at(40, 40, after(moving("drop", pic(evArt("storm"), { class: "gt-howto-event" })), 0)), at(270, 40, after(moving("drop", pic(evArt("boom"), { class: "gt-howto-event" })), 0.25)), bonus(70, 210, "halfbuild", 0.6, -6), bonus(260, 210, "handshake", 0.8, 6)];
const richest = () => [traveller(190, 60, 0, 0, 120), traveller(60, 150, 1, 0.3), traveller(350, 180, 2, 0.5), tag(178, 240, "3,240K", 0.6, "gold"), tag(52, 270, "2,710K", 0.8), tag(342, 300, "2,180K", 1), at(0, 370, note("Cash plus everything you paid for your cities"))];

const TYCOON_STEPS = [
  ["Roll two dice, choose one", "Move by one die, the other, or both added together. Short hops go by train, long ones by plane.", choosing],
  ["Buy it, or let everyone bid", "Stop on a free city to buy it. Pass, and it goes to auction, where anybody can bid.", buying],
  ["Build up to a landmark", "One upgrade a turn. A landmark needs two cities in its region, only one player can have it, and it gives a power.", building],
  ["Never just waiting", "When somebody buys a city, take a share and earn a tenth of its rent. Bid in auctions, and trade at any time.", joining],
  ["Watch the world", "Each event is announced a round early. Whoever is last picks a bonus card first.", watching],
  ["The richest traveller wins", "The game ends after fifteen rounds. Nobody is knocked out: if you cannot pay, you start again with 300K and lose 200K of your score.", richest],
];
// ---------- Ludo ----------

/** A picture `width` wide on the 590 x 570 scene that Ludo has instead (ludo.css). */
const print = (x, y, src, width, tilt, cls = "") => at(x, y, el("img", { src, width, alt: "", class: cls }), tilt);
const land = (node, seconds = 0) => after(moving("drop", node), seconds);
const place = (x, y) => print(0, 0, groundPart(x, y, 190, 187, 3.1), 590);
const goOut = () => [
  place(150, 430),
  print(175, 180, splash(4), 330),
  ...[[180, 150, 0, -30], [440, 130, 1, 24], [480, 330, 2, 70], [190, 430, 1, -70], [330, 60, 2, 8]].map(([x, y, k, tilt], i) => land(print(x, y, paper(k), 54, tilt), 0.7 + i * 0.05)),
  land(print(241, 131, ninja(0, 1), 230), 0.6),
  print(26, 40, cup(), 120, 24),
  land(print(172, 34, pips(6), 92, 12), 0.1),
];
const goRound = () => [place(150, 330), print(258, 235, ninja(0, 1), 190, 0, "fade-1"), print(258, 111, ninja(0, 1), 190, 0, "fade-2"), land(print(254, -24, ninja(0, 1), 200), 0.4), land(print(40, 450, pips(2), 96, -10), 0.1)];
const foldThem = () => {
  const rays = print(0, 0, rush(1280, 1256, 0, 5), 590);
  return [rays, print(-140, 215, slash(INK, 5), 880, -24), land(print(-50, 60, head(0), 460), 0.1), land(print(380, 40, crane(2), 180, -8), 0.7), land(print(410, 400, head(2), 150, 14), 0.4)];
};
const lanterns = () => [place(250, 402), print(143, 90, barrier(0), 272), land(print(196, 137, ninja(2, 2), 190), 0.1), print(143, 90, barrier(1), 272)];
const allFour = () => [place(205, 235), ...[1, 2, 3].map((n, i) => land(print(167 + i * 56, 252, ninja(0, n), 104), i * 0.2)), land(print(212, 292, ninja(0, 4), 190), 0.7), land(print(410, 24, banner(0), 150, 3), 1)];

const LUDO_STEPS = [
  ["Roll a six to go out", "Your ninjas wait in the base. A six brings one out onto your clan’s first square.", goOut],
  ["Move round the village", "Move one ninja the number you roll. A six gives you another roll, but three sixes in a row end your turn.", goRound],
  ["Fold your rivals", "Land on another clan’s ninja and it folds into a paper crane and flies back to its base. You roll again.", foldThem],
  ["Lantern squares are safe", "Nobody can be captured on a lantern square or on a clan’s first square.", lanterns],
  ["Bring them all to the dojo", "Go once round, then up your own path. You need the exact number to enter. The first clan with every ninja in the dojo wins: four, or two in a quick game.", allFour],
];

// ---------- Wolf Moon: Pine Hollow ----------

const role = (name, width) => {
  const node = el("div", { class: `howto-role ${name}` }, artNode(portrait(name, 2)), el("b", {}, ROLES[name].name));
  node.style.width = `${width}px`;
  return node;
};
const town = (day) => at(20, 24, el("div", { class: "howto-village" }, artNode(`<svg viewBox="0 100 960 440" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${townFace({ sky: day ? "#b9c8c2" : "#12242a", day })}</svg>`)));
const home = (i, state, mood, day) => {
  const node = el("div", { class: "howto-house" }, artNode(house(i, state, { buddy: i + 1, mood, day })));
  return node;
};
const roles = () => ["werewolf", "seer", "guard", "hunter", "villager"].map((name, i) => at(i < 3 ? 40 + i * 145 : 112 + (i - 3) * 145, i < 3 ? 14 : 222, after(moving("drop", role(name, 122)), i * 0.15)));
const byNight = () => [town(false), at(70, 244, moving("drop", role("werewolf", 108))), at(196, 244, after(moving("drop", role("seer", 108)), 0.3)), at(322, 244, after(moving("drop", role("guard", 108)), 0.6))];
const byDay = () => [town(true), ...[0, 1, 2, 3, 4].map((i) => at(40 + i * 86, 258 + (i === 2 ? -24 : 0), after(moving("drop", home(i, i === 2 ? "out" : "lit", "calm", true)), i * 0.2))), at(0, 370, note("The most votes leaves; a tie spares everyone"))];
const winning = () => [at(70, 80, moving("drop", role("villager", 150))), at(290, 80, after(moving("drop", role("werewolf", 150)), 0.5)), at(0, 340, note("Players who are out talk only among themselves"))];
const dealt = () => [
  at(
    40,
    90,
    el(
      "table",
      { class: "howto-table" },
      el("thead", {}, el("tr", {}, ["Players", "Wolves", "Special roles"].map((t) => el("th", {}, t)))),
      el("tbody", {}, [["5 to 6", "1", "Seer"], ["7 to 9", "2", "Seer, Guard"], ["10 to 12", "3", "Seer, Guard, Hunter"]].map((row) => el("tr", {}, row.map((t) => el("td", {}, t))))),
    ),
  ),
  at(0, 320, note("Everyone else is a Villager")),
];

const WOLF_STEPS = [
  ["A secret role each", "You are dealt one card that only you can see. Some villagers have a gift; the wolves know each other.", roles],
  ["Night", "The wolves choose one player, the Seer checks one, the Guard protects one. Only the wolves can talk.", byNight],
  ["Day", "Everyone learns who was taken. Talk it over for two minutes, then vote. Whoever gets the most shows their card.", byDay],
  ["Who wins", "The village wins when every wolf is out. The wolves win when they are as many as everyone else.", winning],
  ["Who is dealt", "The host can switch the Seer, the Guard and the Hunter on or off before dealing.", dealt],
];

// ---------- Candlewick Poker ----------

/** Card number `rank` (Two = 0 ... Ace = 12) of suit h, d, c or s. */
const pc = (suit, rank) => "hdcs".indexOf(suit) * 13 + rank;
const pokerCard = (c) => el("img", { src: c === null ? pokerBack() : cardFace(c), alt: c === null ? "A face-down card" : cardName(c) });
const thrown = (list, y, x, gap = 78) => list.map((c, i) => at(x + i * gap, y, after(moving("drop po-howto", el("span", {}, pokerCard(c))), i * 0.15)));
const fullHand = () => [
  ...Array.from({ length: 13 }, (_, i) => at(24 + i * 31, 210 + Math.abs(i - 6) * 3, after(moving("drop po-howto", el("span", {}, pokerCard([14, 41, 3, 17, 5, 32, 46, 8, 35, 49, 11, 13, 39][i]))), i * 0.06))),
  ...[60, 213, 366].map((x, i) => at(x, 40, after(moving("drop po-howto", el("span", {}, pokerCard(null))), 0.8 + i * 0.1))),
  at(0, 380, note("Thirteen cards each. The lowest card starts")),
];
const beating = () => [...thrown([pc("c", 5), pc("h", 5)], 50, 60), at(238, 80, after(moving("drop", big("→")), 0.5)), ...thrown([pc("d", 9), pc("s", 9)], 50, 296).map((n) => after(n, 0.8)), at(0, 200, note("A pair only beats a pair, five cards beat five cards")), ...thrown([pc("d", 0), pc("c", 0), pc("h", 0), pc("s", 0)], 232, 95), at(0, 380, note("Two is the highest: Diamonds, Clubs, Hearts, Spades"))];
const POKER_KINDS = [
  [3, [pc("d", 3), pc("c", 4), pc("h", 5), pc("s", 6), pc("d", 7)]],
  [4, [2, 5, 7, 9, 11].map((r) => pc("h", r))],
  [5, [pc("d", 8), pc("c", 8), pc("h", 8), pc("d", 4), pc("s", 4)]],
  [6, [...["d", "c", "h", "s"].map((s) => pc(s, 10)), pc("d", 2)]],
  [7, [4, 5, 6, 7, 8].map((r) => pc("c", r))],
  [8, [8, 9, 10, 11, 12].map((r) => pc("s", r))],
];
const pokerRanks = () => [at(0, 16, el("div", { class: "po-ranks wide" }, POKER_KINDS.map(([kind, cards], i) => after(moving("drop", el("span", {}, KINDS[kind], el("span", {}, cards.map(pokerCard)))), i * 0.12))))];
const wizardAt = (i, mood, x, y, width) => {
  const node = el("span", {}, wizard(i, mood));
  node.style.width = `${width}px`;
  return at(x, y, node);
};
const passing = () => [wizardAt(1, "worry", 50, 110, 96), wizardAt(2, "calm", 202, 60, 96), wizardAt(3, "worry", 354, 110, 96), ...[27, 179, 331].map((x, i) => at(x, i === 1 ? 200 : 250, after(moving("drop", el("span", { class: "demo-key" }, "Pass")), i * 0.4))), at(0, 380, note("Pass, and you sit out until the table is cleared"))];
const paying = () => [wizardAt(0, "happy", 186, 20, 128), ...thrown([pc("c", 6), pc("h", 11), pc("s", 0)], 210, 60, 60), at(270, 236, after(moving("drop", big("3 × 10")), 0.5)), at(0, 350, note("10 or more cards left pays double, all 13 pays triple"))];

const POKER_STEPS = [
  ["Empty your hand first", "Everyone gets thirteen cards. The first throw of the game holds the lowest card on the table; after that, whoever won the round starts.", fullHand],
  ["Beat the throw", "Throw one card, a pair, three of a kind or five cards. The next player needs the same number of cards, and higher.", beating],
  ["Five-card hands", "A higher kind beats a lower one, from a straight up to a royal flush. As a bomb, four of a kind or better also beats Twos.", pokerRanks],
  ["Pass or stay", "Cannot or will not beat it? Pass. When everyone else has passed, the last one to throw leads with anything they like.", passing],
  ["Pay for what you hold", "When someone is out, everyone else pays them for every card left. Most play chips after the last round wins. They are only for play.", paying],
];

const GAMES = { poker: POKER_STEPS, lamps: STEPS, tycoon: TYCOON_STEPS, ludo: LUDO_STEPS, wolf: WOLF_STEPS };

/**
 * @param {{play: () => void, label: string, game?: "lamps"|"tycoon"|"ludo"|"wolf"|"poker"}} o  what the button on the last
 * step does, and whose rules to show
 */
export function openRules({ play, label, game = "lamps" }) {
  if (document.querySelector("dialog.howto[open]")) return;
  const steps = GAMES[game];
  const hand = game === "lamps" ? practice() : { picture: [], keys: el("div", { class: "howto-try" }) };
  let step = 0;
  const title = el("h2", { id: "howto-title" });
  const words = el("p");
  const scene = el("div", { class: "scene" });
  const back = el("button", { type: "button", class: "key quiet", onclick: () => go(step - 1) }, "Back");
  const next = el("button", { type: "button", class: "key ink", onclick: () => go(step + 1) }, "Next");
  const done = el("button", { type: "button", class: "key go", onclick: () => (d.close(), play()) }, label);
  const dots = steps.map((_, i) => el("button", { type: "button", "aria-label": `Step ${i + 1}`, onclick: () => go(i) }, String(i + 1)));
  const d = el(
    "dialog",
    { class: `dialog howto ${game}`, "aria-labelledby": "howto-title" },
    el("div", { class: "howto-stage" }, el("p", { class: "howto-head" }, "How to play"), scene),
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
    step = Math.max(0, Math.min(steps.length - 1, n));
    const [heading, text, picture] = steps[step];
    title.textContent = heading;
    words.textContent = text;
    scene.replaceChildren(...(picture ? picture() : hand.picture));
    hand.keys.hidden = Boolean(picture);
    dots.forEach((dot, i) => (i === step ? dot.setAttribute("aria-current", "step") : dot.removeAttribute("aria-current")));
    const last = step === steps.length - 1;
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
