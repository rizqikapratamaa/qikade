// The nodes of World Tycoon: Grand Tour's table (ADR-0039). The table is laid out in its own pixels and
// scaled as one piece, so that a coin can fly from a city to the ranking. `draw` shows a table as
// tycoon.js describes it, without motion; tycoon-fx.js moves the parts, which it asks for by name
// (data-p). Pictures come from tycoon-art.js, places on the board from tycoon-board.js. No rules here.

import { el } from "./api.js";
import { badge, bitArt, blockArt, burstArt, caseArt, cardArt, cityArt, coinArt, coverArt, dieArt, evArt, hammerArt, mapArt, planeArt, puffArt, rayArt, stampArt, starArt, stopArt, trainArt } from "./tycoon-art.js";
import { AT, BOARD_H, BOARD_W, CARDS, EVENTS, FLY, LANDMARKS, LEVELS, PLAYER_COLORS, POWERS, REGIONS, REGION_LIGHT, ROUNDS, SPACES, TILES, money, printedCost, printedRent, proj } from "./tycoon-board.js";

const r1 = (n) => Math.round(n * 10) / 10;
const list = (n, make) => Array.from({ length: n }, (_, k) => make(k));
const styled = (node, style) => (Object.assign(node.style, style), node);
const px = (x, y, w, h) => ({ left: `${r1(x)}px`, top: `${r1(y)}px`, ...(w !== undefined && { width: `${r1(w)}px` }), ...(h !== undefined && { height: `${r1(h)}px` }) });
const src = (node, uri) => node.getAttribute("src") !== uri && node.setAttribute("src", uri);
const text = (node, words) => node.textContent !== words && (node.textContent = words);
export const pic = (uri, attrs = {}) => el("img", { alt: "", draggable: "false", src: uri, ...attrs });
const part = (name, attrs = {}, ...kids) => el("div", { "data-p": name, ...attrs }, ...kids);
/** A key of the table: red for the thing to do, the rest plain. */
export const key = (label, onclick, cls = "", attrs = {}) => el("button", { type: "button", class: `gt-key ${cls}`, onclick, ...attrs }, label);
export const dieFace = (n, size = 72) => pic(dieArt(n), { width: size, height: Math.round(size * 1.083) });
export const suitcase = (color, size = 38) => pic(caseArt(color), { class: "gt-case", width: size, height: Math.round(size * 1.033) });
export const cityPicture = (owner, level, region, w = 60) => pic(cityArt(owner, level, region), { width: w, height: Math.round(w * 1.167) });

/** Run `make` again only when what it shows has changed, so that a press is never lost under the pointer. */
function paint(node, sign, make) {
  if (node.dataset.sign === sign) return;
  node.dataset.sign = sign;
  const held = node.contains(document.activeElement);
  node.replaceChildren(...[make()].flat().filter(Boolean));
  if (held) node.querySelector("button:not(:disabled)")?.focus();
}

// ---------- layouts ----------

const DESK = { W: 1108, H: 744 };

/** @param {number} width @param {number} height  the room there is, in CSS pixels */
export function layout(width, height) {
  if (width < height * 0.86) {
    const s = Math.min(width / 390, height / 640);
    const W = width / s;
    const H = height / s;
    const view = [0, 128, W, H - 128 - 44 - 232];
    return { kind: "phone", s, W, H, view };
  }
  if (height < 480) {
    const s = Math.min(width / 800, height / 400);
    const W = width / s;
    const H = height / s;
    return { kind: "low", s, W, H, view: [0, 24, W - 356, H - 24] };
  }
  const s = Math.min(width / DESK.W, height / DESK.H);
  const W = width / s;
  const H = height / s;
  const x = (W - DESK.W) / 2;
  return { kind: "desk", s, W, H, view: [x + 4, (H - DESK.H) / 2 + 4, BOARD_W, BOARD_H], column: [x + 756, (H - DESK.H) / 2 + 4, 348, 736] };
}

/** How the board lies in its window: `zoom` looks close at one space, otherwise all of it shows. */
export function camera(L, zoom) {
  const [, , w, h] = L.view;
  if (L.kind === "phone" && zoom !== null) {
    const [x, y] = AT[zoom];
    return { s: 1, x: Math.max(w - BOARD_W, Math.min(0, w / 2 - x)), y: h >= BOARD_H ? (h - BOARD_H) / 2 : Math.max(h - BOARD_H, Math.min(0, h / 2 - y + 20)) };
  }
  const s = Math.min(1, w / BOARD_W, h / BOARD_H);
  return { s, x: (w - BOARD_W * s) / 2, y: (h - BOARD_H * s) / 2 };
}

// ---------- the board ----------

/** The click area of each space, on the drawn square. */
const HIT = TILES.map(({ box: [a, b, c, d] }) => {
  const p = proj(a, d);
  const q = proj(c, b);
  return px(p[0], q[1], q[0] - p[0], p[1] - q[1]);
});

function buildBoard(press) {
  const title = el("div", { class: "gt-title", "aria-hidden": "true" }, el("b", {}, "World Tycoon"), el("span", {}, "Grand Tour"));
  const stops = [0, 6, 12, 18].map((i) => {
    const [x, y, z] = AT[i];
    const note = el("span");
    return {
      i,
      note,
      nodes: [
        styled(pic(stopArt(SPACES[i].kind), { class: "gt-stop" }), { ...px(x - 50 * z, y - 3 - 108 * z, 100 * z), zIndex: String(Math.round(y)) }),
        styled(el("span", { class: "gt-stopname", "aria-hidden": "true" }, SPACES[i].name, note), px(x, y + 2)),
      ],
    };
  });
  const tags = new Map();
  const cities = new Map();
  for (const s of SPACES.filter((x) => x.kind === "city")) {
    const [x, y] = AT[s.at];
    const chip = el("span", { class: "gt-chip" });
    const tag = styled(el("span", { class: "gt-tag", "aria-hidden": "true" }, s.name, chip), px(x, y));
    tags.set(s.at, { tag, chip });
  }
  const hits = SPACES.map((s, i) => styled(el("button", { type: "button", class: "gt-hit", onclick: () => press(i) }), HIT[i]));
  const node = el("div", { class: "gt-board" }, pic(mapArt(), { class: "gt-map", width: BOARD_W, height: BOARD_H, alt: "A square board with 24 spaces round the edge and a map of the world in the middle" }), title, ...stops.flatMap((s) => s.nodes), ...[...tags.values()].map((t) => t.tag), ...hits);
  node.querySelector("img").setAttribute("alt", "");
  return { node, stops, tags, cities, hits, tokens: new Map(), badges: [], pins: [] };
}

function drawBoard(B, v) {
  const { node } = B;
  for (const { i, note } of B.stops) text(note, { station: `pays ${v.now?.kind === "wind" ? 400 : 200}K`, airport: `fly for ${FLY}K`, festival: "double rent", customs: "pay 10%" }[SPACES[i].kind]);
  for (const s of SPACES) {
    const hit = B.hits[s.at];
    if (s.kind !== "city") {
      hit.setAttribute("aria-label", s.name);
      continue;
    }
    const d = v.deeds.get(s.at);
    const [x, y, z] = AT[s.at];
    const { chip } = B.tags.get(s.at);
    const amount = d ? d.rent : (v.prices[s.at] ?? s.price);
    const sign = JSON.stringify([d?.owner, d?.shares, amount, v.flag === s.at]);
    paint(chip, sign, () => [
      d && pic(badge(v.color(d.owner)), { width: 14, height: 14 }),
      el("span", { class: "gt-word" }, d ? "" : "buy "),
      money(amount),
      v.flag === s.at && d && el("i", { class: "gt-flag", title: "Festival: double rent" }, "★"),
      ...(d?.shares ?? []).map((id) => styled(el("i", { class: "gt-share" }), { background: PLAYER_COLORS[v.color(id)] })),
    ]);
    chip.classList.toggle("owned", !!d);
    chip.style.background = d ? PLAYER_COLORS[v.color(d.owner)] : "";
    hit.setAttribute("aria-label", `${s.name}, ${d ? `owned by ${v.name(d.owner)}, ${LEVELS[d.level]}, rent ${money(d.rent)}` : `for sale, ${money(amount)}`}`);
    let city = B.cities.get(s.at);
    if (!d) {
      city?.remove();
      B.cities.delete(s.at);
      continue;
    }
    if (!city) {
      city = pic("", { class: "gt-city", "data-p": `city${s.at}` });
      B.cities.set(s.at, city);
      node.append(city);
    }
    const w = [86, 86, 88, 98][d.level] * z;
    src(city, cityArt(v.color(d.owner), d.level, s.region));
    styled(city, { ...px(x - w / 2, y - 3 - (w * 128) / 120, w), zIndex: String(Math.round(y)) });
  }

  // Suitcases, spread out where several stand on one space.
  const tokens = v.tokens;
  for (const [id, token] of B.tokens) if (!tokens.some((t) => t.id === id)) (token.remove(), B.tokens.delete(id));
  for (const t of tokens) {
    let token = B.tokens.get(t.id);
    if (!token) {
      token = el("span", { class: "gt-token", "data-p": `tok${t.id}`, "aria-hidden": "true" }, el("span", { "data-p": `tokin${t.id}` }, pic(caseArt(t.color), { width: 40, height: 41 })));
      B.tokens.set(t.id, token);
      node.append(token);
    }
    const [x, y] = AT[t.at];
    const here = tokens.filter((o) => o.at === t.at);
    const k = here.indexOf(t);
    const dx = (k - (here.length - 1) / 2) * (here.length > 2 ? 19 : 25) + (here.length === 1 ? 22 : 6);
    styled(token, { transform: `translate(${r1(x + dx - 20)}px,${r1(y - 37)}px)`, zIndex: String(Math.round(y) + 3 + k) });
  }

  // What the world event falls on wears its picture.
  B.badges.forEach((b) => b.remove());
  B.badges = (v.now && v.now.region >= 0 ? REGIONS[v.now.region].at : []).map((i) => {
    const { side, box: [u0, v0, u1, v1] } = TILES[i];
    const q = proj(side === 0 ? u1 + 0.038 : side === 2 ? u0 - 0.038 : (u0 + u1) / 2, side === 1 ? v1 + 0.035 : side === 3 ? v0 - 0.035 : (v0 + v1) / 2);
    const mark = styled(el("span", { class: "gt-badge", "aria-hidden": "true" }, pic(evArt(v.now.kind), { width: 50, height: 33 })), px(q[0], q[1]));
    node.append(mark);
    return mark;
  });

  const sign = JSON.stringify(v.pins.map((p) => [p.at, p.n, p.tone]));
  if (B.pinSign !== sign) {
    B.pinSign = sign;
    B.pins.forEach((p) => p.remove());
    B.pins = v.pins.map((p) => {
      const [x, y, z] = AT[p.at];
      const lift = (v.deeds.get(p.at)?.level ?? 0) > 1 ? 38 : 22;
      const pin = el("button", { type: "button", class: `gt-pin ${p.tone}`, "data-p": "pinb", "aria-label": `Go to ${SPACES[p.at].name}`, onclick: p.act }, el("span", {}, el("b", {}, String(p.n))));
      styled(pin, px(x, Math.max(62, y - lift * z)));
      node.append(pin);
      return pin;
    });
  }
}

// ---------- panels over the board ----------

export function cityCard(v, at, actions) {
  const s = SPACES[at];
  const d = v.deeds.get(at);
  const owner = d ? v.color(d.owner) : v.color(v.you);
  const region = REGIONS[s.region];
  const holder = v.marks[s.region];
  const mine = region.at.filter((a) => v.deeds.get(a)?.owner === (d?.owner ?? v.you)).length;
  const need = holder ? (holder === v.you ? "You hold this power." : `${v.name(holder)} holds this power.`) : `Needs two cities in ${region.name}. ${d ? `${d.owner === v.you ? "You have" : `${v.name(d.owner)} has`} ${mine}.` : ""}`;
  return el(
    "section",
    { class: "gt-pan gt-citycard", "aria-label": "City card" },
    styled(
      el(
        "header",
        {},
        cityPicture(owner, d?.level ?? 0, s.region, 64),
        el("div", {}, el("p", {}, region.name), el("h2", {}, s.name), el("p", { class: "gt-owner" }, d && pic(badge(owner), { width: 20, height: 20 }), d ? (d.owner === v.you ? "Yours" : `${v.name(d.owner)} owns it`) : `For sale, ${money(v.prices[at] ?? s.price)}`)),
        el("div", { class: "gt-rent" }, el("span", {}, d ? "Rent now" : "First rent"), el("b", {}, money(d ? d.rent : printedRent(at, 0)))),
      ),
      { background: REGION_LIGHT[s.region] },
    ),
    el(
      "table",
      {},
      el("thead", {}, el("tr", {}, el("th", {}, "One step a turn"), el("th", {}, "Cost"), el("th", {}, "Rent"))),
      el(
        "tbody",
        {},
        LEVELS.map((name, l) => el("tr", { class: d && d.level === l ? "now" : "" }, el("th", { scope: "row" }, pic(cityArt(owner, l, s.region), { width: 30, height: 35 }), l === 3 ? LANDMARKS[s.region] : name), el("td", {}, money(printedCost(at, l))), el("td", {}, money(printedRent(at, l))))),
      ),
    ),
    el("p", { class: "gt-power" }, el("b", {}, "Landmark power. "), POWERS[s.region], el("span", {}, need)),
    el("p", { class: "gt-shares" }, "Shares", d?.shares.length ? d.shares.map((id) => el("span", {}, pic(badge(v.color(id)), { width: 20, height: 20 }), `${id === v.you ? "You" : v.name(id)} 10%`)) : el("i", {}, "none sold, two at most")),
    actions.length ? el("div", { class: "gt-row" }, actions) : null,
  );
}

export function auctionPanel(v, a, { left, span, sold, bids, fold, note }) {
  const s = SPACES[a.space];
  const d = v.deeds.get(a.space);
  return el(
    "section",
    { class: "gt-pan gt-auction", "aria-label": "Auction" },
    styled(el("header", {}, el("div", {}, el("p", {}, `Auction, ${REGIONS[s.region].name}`), el("h2", {}, s.name)), el("p", {}, "Printed price ", el("b", {}, money(s.price)), d ? "" : el("span", {}, `About ${money(v.worthToMe(a.space))} to you`))), { background: REGION_LIGHT[s.region] }),
    el(
      "div",
      { class: "gt-bidding" },
      el("div", {}, el("p", {}, "Highest bid"), el("b", { class: "gt-bid", "data-p": "bidbox" }, a.bidder ? money(a.bid) : "No bid yet"), el("p", { class: "gt-lead" }, a.bidder ? suitcase(v.color(a.bidder), 26) : null, a.bidder ? (a.bidder === v.you ? "You lead" : `${v.name(a.bidder)} leads`) : `Starts at ${money(a.min)}`)),
      el("div", { class: "gt-count" }, el("b", { class: left <= 3 ? "hot" : "", "data-p": "clock" }, sold ? (a.bidder ? "Sold" : "No sale") : String(left)), sold ? null : el("span", {}, "seconds left")),
    ),
    el("div", { class: "gt-fuse", "aria-hidden": "true" }, styled(el("i"), { transform: `scaleX(${sold ? 0 : Math.min(1, left / span)})` })),
    el(
      "div",
      { class: "gt-bidders" },
      v.seats.map((p) => {
        const state = p.id === a.bidder ? "Leads" : a.passed.includes(p.id) || !a.who.includes(p.id) ? "Out" : "In";
        return el("div", { class: state.toLowerCase() }, suitcase(p.color, 28), el("span", {}, p.id === v.you ? "You" : p.name, el("i", {}, state)));
      }),
    ),
    el("div", { class: "gt-row" }, bids, fold),
    note ? el("p", { class: "gt-note" }, note) : null,
  );
}

export function bonusCards(cards, pick) {
  return el(
    "section",
    { class: "gt-bonus", "aria-label": "Choose a bonus card" },
    cards.map((c, i) => styled(el("button", { type: "button", onclick: () => pick(i) }, pic(cardArt(c), { width: 90, height: 90 }), el("b", {}, CARDS[c][0]), el("span", {}, CARDS[c][1])), { background: CARDS[c][2] })),
  );
}

export function toastCard({ art, title, words, color, who }) {
  return el("section", { class: "gt-pan gt-toast", "data-p": "toast" }, styled(el("span", { class: "gt-toast-art" }, pic(art)), { background: color }), el("span", {}, el("span", { class: "gt-who" }, who), el("b", {}, title), el("span", {}, words)));
}

// ---------- the table ----------

/**
 * @param {HTMLElement} root
 * @param {{press: (at: number) => void, player: (id: string) => void, trade: () => void, zoom: () => void}} on
 */
export function createView(root, on) {
  let L = null;
  let N = {};
  let B = null;
  let zoom = null; // phone: the space looked at closely, or null for the whole board
  const ranks = new Map(); // seat id -> its row

  function fit() {
    const { clientWidth: w, clientHeight: h } = root;
    if (!w || !h) return false;
    const next = layout(w, h);
    if (L && L.kind === next.kind && Math.abs(L.W - next.W) < 1 && Math.abs(L.H - next.H) < 1 && Math.abs(L.s - next.s) < 0.002) return false;
    L = next;
    build();
    return true;
  }

  function build() {
    ranks.clear();
    B = buildBoard(on.press);
    const [vx, vy, vw, vh] = L.view;
    N = {
      events: el("div", { class: "gt-events", role: "status", "aria-label": "World events" }),
      rounds: el("div", { class: "gt-rounds" }),
      ranks: el("section", { class: "gt-ranks", "aria-label": "Ranking by net worth" }, el("h2", {}, "Net worth")),
      hand: el("section", { class: "gt-hand", "aria-label": "Your cards and powers" }),
      dock: el("section", { class: "gt-dock", "aria-label": "What you can do now" }),
      panel: el("div", { class: "gt-over" }),
      offer: el("div", { class: "gt-offer" }),
      dice: part("dice", { class: "gt-dice", role: "img", "aria-label": "Dice" }),
      sweep: el("div", { class: "gt-sweep", "aria-hidden": "true" }),
    };
    N.die = [0, 1].map(() => part("die", {}, list(6, (n) => pic(dieArt(n + 1), { width: 72, height: 78 }))));
    N.dice.append(...N.die);
    N.board = styled(el("div", { class: "gt-window" }, styled(el("div", { class: "gt-cam" }, B.node), { width: `${BOARD_W}px`, height: `${BOARD_H}px` })), px(vx, vy, vw, vh));
    N.cam = N.board.firstChild;
    styled(N.panel, px(vx, vy, vw, vh));
    styled(N.offer, px(vx, vy, vw, vh));
    N.dice.style.left = `${r1(vx + vw / 2)}px`;
    N.dice.style.top = `${r1(vy + vh * 0.74)}px`;
    N.banner = part("banner", { class: "gt-fx gt-banner" }, el("b"), el("span"));
    N.fx = el(
      "div",
      { class: "gt-fxlayer", "aria-hidden": "true" },
      part("tint", { class: "gt-fx gt-wash" }),
      part("flash", { class: "gt-fx gt-wash gt-white" }),
      part("ring", { class: "gt-fx gt-ring" }),
      part("shade", { class: "gt-fx gt-shade" }),
      list(12, () => pic(puffArt, { "data-p": "puff", class: "gt-fx gt-puff", width: 42, height: 31 })),
      list(6, (i) => pic(trainArt(i), { "data-p": "train", class: "gt-fx gt-train", width: 104, height: 54 })),
      list(6, (i) => pic(planeArt(i), { "data-p": "plane", class: "gt-fx gt-plane", width: 112, height: 72 })),
      list(6, (i) => pic(stampArt(i), { "data-p": "stamp", class: "gt-fx gt-stamp", width: 130, height: 130 })),
      list(22, (i) => pic(bitArt(["#e02f35", "#ffc933", "#fff", "#8a35c9", "#0f8550"][i % 5]), { "data-p": "bit", class: "gt-fx" })),
      Object.keys(EVENTS).map((k) => pic(evArt(k), { "data-p": "ev", "data-k": k, class: "gt-fx gt-ev", width: 300, height: 196 })),
      pic(blockArt, { "data-p": "block", class: "gt-fx gt-block", width: 150, height: 40 }),
      pic(hammerArt, { "data-p": "hammer", class: "gt-fx gt-hammer", width: 170, height: 150 }),
      list(7, (i) => pic(burstArt(["#ffc933", "#ff7b63", "#79e0a4", "#cdbcff"][i % 4]), { "data-p": "burst", class: "gt-fx gt-burst", width: 200, height: 200 })),
      list(18, (i) => pic(starArt(["#ffc933", "#fff", "#ff7b63", "#79e0a4"][i % 4]), { "data-p": "spark", class: "gt-fx gt-spark", width: 26, height: 26 })),
      list(16, () => pic(coinArt, { "data-p": "coin", class: "gt-fx gt-coin", width: 32, height: 32 })),
      list(2, () => pic(cityArt(0, 0, 0), { "data-p": "swap", class: "gt-fx gt-swap", width: 96, height: 112 })),
      part("float", { class: "gt-fx gt-float" }),
      N.banner,
    );
    N.stage = styled(el("div", { class: "gt-stage" }, styled(pic(rayArt, { class: "gt-rays" }), { width: "100%", height: "100%" }), N.board, N.dice, N.events, N.rounds, N.ranks, N.hand, N.dock, N.panel, N.offer, N.fx), { width: `${L.W}px`, height: `${L.H}px`, transform: `scale(${L.s})` });
    place();
    root.dataset.layout = L.kind;
    root.replaceChildren(N.stage);
  }

  /** Where the parts that are not the board stand. */
  function place() {
    const [vx, vy, vw, vh] = L.view;
    if (L.kind === "desk") {
      const [x, y, w] = L.column;
      styled(N.rounds, px(x, y, w, 24));
      styled(N.events, px(x, y + 28, w, 92));
      styled(N.ranks, px(x, y + 124, w, 250));
      styled(N.hand, px(x, y + 378, w, 110));
      styled(N.dock, px(x, y + 494, w, 242));
    } else if (L.kind === "low") {
      const x = vx + vw + 4;
      styled(N.events, px(x, 4, 348, 46));
      styled(N.ranks, px(x, 54, 348, 44));
      styled(N.hand, px(x, 100, 348, 40));
      styled(N.dock, px(x, 142, 348, L.H - 146));
      styled(N.rounds, px(8, 3, vw));
    } else {
      styled(N.events, px(8, 4, L.W - 16, 46));
      styled(N.ranks, px(8, 54, L.W - 16, 46));
      styled(N.rounds, px(8, 104, L.W - 16));
      styled(N.hand, px(8, vy + vh + 2, L.W - 16, 40));
      styled(N.dock, px(8, vy + vh + 44, L.W - 16, 228));
    }
  }

  // ---------- drawing ----------

  function aim(at) {
    zoom = at;
    if (!N.cam) return;
    const c = camera(L, zoom);
    N.cam.style.transform = `translate(${r1(c.x)}px,${r1(c.y)}px) scale(${r1(c.s * 1000) / 1000})`;
    N.board.classList.toggle("far", c.s < 0.75);
    N.dice.style.scale = L.kind === "desk" ? "" : String(r1(Math.max(0.4, Math.min(0.75, c.s * 1.4)) * 10) / 10);
  }

  /** Where a space of the board is on the table, for the effects. */
  function spot(at, dy = 0) {
    const c = camera(L, zoom);
    const [x, y, s] = AT[at];
    return { x: L.view[0] + c.x + x * c.s, y: L.view[1] + c.y + (y + dy) * c.s, s: (L.kind === "phone" ? 0.62 : s * 1.1) * Math.max(c.s, 0.6) };
  }

  function drawEvents(v) {
    const flap = (e, label, quiet) => {
      const known = e && EVENTS[e.kind];
      return styled(
        el(
          "div",
          { class: "gt-flap" },
          el("span", { class: "gt-flap-when" }, label),
          pic(evArt(e ? e.kind : "wind"), { "data-p": "flap", width: 54, height: 36 }),
          el("span", { "data-p": "flap" }, el("b", {}, known ? known.name : quiet[0]), el("span", {}, known ? [e.region >= 0 ? el("em", {}, `${REGIONS[e.region].name}: `) : null, known.short] : quiet[1])),
        ),
        { "--ev": known ? known.color : "#5f79ad" },
      );
    };
    paint(N.events, JSON.stringify([v.now, v.next, v.round]), () => [flap(v.now, "Now", ["Quiet skies", "No event this round"]), flap(v.next, v.round < ROUNDS ? `Round ${v.round + 1}` : "After this", ["Last round", "No more events"])]);
  }

  function drawRanks(v) {
    const n = v.seats.length;
    for (const [id, row] of ranks) if (!v.seats.some((p) => p.id === id)) (row.node.remove(), ranks.delete(id));
    for (const p of v.seats) {
      let row = ranks.get(p.id);
      if (!row) {
        const rank = el("b", { class: "gt-place" });
        const name = el("b", { class: "gt-name" });
        const cash = el("span", { class: "gt-cash" });
        const worth = el("b", { class: "gt-worth", "data-p": `worth${p.id}` });
        const said = el("span", { class: "gt-said", "aria-hidden": "true" });
        const node = el("button", { type: "button", class: "gt-rank", onclick: () => on.player(p.id) }, rank, suitcase(p.color, 34), el("span", { class: "gt-who" }, name, cash), worth, said);
        row = { node, rank, name, cash, worth, said };
        ranks.set(p.id, row);
        N.ranks.append(node);
      }
      const k = v.ranking.indexOf(p.id);
      text(row.rank, String(k + 1));
      text(row.name, p.id === v.you ? `${p.name} (you)` : p.name);
      text(row.cash, `cash ${money(p.cash)}${p.busts ? `, −${p.busts * 200}K` : ""}`);
      text(row.worth, money(p.worth));
      text(row.said, p.said);
      row.said.hidden = !p.said;
      row.node.classList.toggle("turn", p.id === v.turn);
      row.node.classList.toggle("you", p.id === v.you);
      row.node.classList.toggle("away", !p.connected);
      row.node.setAttribute("aria-label", `${p.id === v.you ? "You" : p.name}, number ${k + 1}, net worth ${money(p.worth)}, cash ${money(p.cash)}${p.id === v.turn ? ", on the move" : ""}`);
      if (L.kind !== "desk") {
        const w = ((L.kind === "low" ? 348 : L.W - 16) - (n - 1) * 4) / n;
        styled(row.node, { width: `${r1(w)}px`, transform: `translateX(${r1(k * (w + 4))}px)` });
        row.node.classList.toggle("tight", w < 76);
      } else styled(row.node, { width: "", transform: `translateY(${k * (n > 4 ? 37 : 55)}px)` });
      row.node.classList.toggle("slim", L.kind === "desk" && n > 4);
    }
  }

  function drawHand(v) {
    const me = v.seats.find((p) => p.id === v.you);
    const cards = [...(me?.cards ?? []), ...(me?.half ? ["halfbuild"] : []), ...(me?.hand ? ["handshake"] : [])];
    const powers = v.marks.flatMap((id, region) => (id === v.you ? [region] : []));
    paint(N.hand, JSON.stringify([cards, powers, me?.cash, L.kind, zoom === null]), () => {
      const chips = [
        ...cards.map((c) => styled(el("span", { class: "gt-card", title: `${CARDS[c][0]}. ${CARDS[c][1]}`, role: "img", "aria-label": `${CARDS[c][0]}. ${CARDS[c][1]}` }, pic(cardArt(c), { width: 28, height: 28 }), el("b", {}, CARDS[c][0])), { background: CARDS[c][2] })),
        ...powers.map((r) => el("span", { class: "gt-card gt-mark", title: `${LANDMARKS[r]}. ${POWERS[r]}`, role: "img", "aria-label": `${LANDMARKS[r]}. ${POWERS[r]}` }, cityPicture(v.color(v.you), 3, r, 26), el("b", {}, LANDMARKS[r]))),
      ];
      const trade = key("Trade", on.trade, "gt-gold gt-trade");
      if (L.kind !== "desk") return [el("span", { class: "gt-mycash" }, "Your cash", el("b", {}, money(me?.cash ?? 0))), ...chips.slice(-3), key(zoom === null ? "Zoom in" : "Whole board", on.zoom, "gt-flatkey", { "aria-pressed": String(zoom !== null) }), trade];
      return [el("h2", {}, "Your cards and powers"), el("div", { class: "gt-cards" }, chips.length ? chips : el("p", {}, "Last place picks a card every round. A landmark gives you a power.")), trade];
    });
  }

  function draw(v) {
    if (!L) return;
    drawBoard(B, v);
    aim(zoom);
    drawEvents(v);
    drawRanks(v);
    drawHand(v);
    paint(N.rounds, String(v.round), () => [el("b", {}, `Round ${v.round} of ${ROUNDS}`), el("span", { "aria-hidden": "true" }, list(ROUNDS, (i) => el("i", { class: i + 1 < v.round ? "gone" : i + 1 === v.round ? "now" : "" })))]);
    const [a, b] = v.dice ?? [3, 5];
    [a, b].forEach((n, k) => [...N.die[k].children].forEach((face, i) => (face.style.opacity = i === n - 1 ? "1" : "0")));
    N.dice.setAttribute("aria-label", v.dice ? `Dice: ${a} and ${b}` : "Dice");
  }

  /** Take the table away: the next `fit` builds it anew. */
  function drop() {
    L = null;
    N = {};
    B = null;
    zoom = null;
    ranks.clear();
    delete root.dataset.layout;
    root.replaceChildren();
  }

  return {
    fit,
    drop,
    draw,
    aim,
    spot,
    row(id) {
      const r = ranks.get(id)?.node;
      if (!r) return { x: L.W - 100, y: 160 };
      const box = r.getBoundingClientRect();
      const stage = N.stage.getBoundingClientRect();
      return { x: (box.left + box.width / 2 - stage.left) / L.s, y: (box.top + box.height / 2 - stage.top) / L.s };
    },
    /** The middle of the board's window. */
    middle: () => ({ x: L.view[0] + L.view[2] / 2, y: L.view[1] + L.view[3] / 2 }),
    banner(kind, words) {
      N.banner.style.background = EVENTS[kind].color;
      N.banner.firstChild.textContent = EVENTS[kind].name;
      N.banner.lastChild.textContent = words;
      styled(N.banner, px(L.view[0], L.view[1] + L.view[3] * 0.56, L.view[2]));
    },
    get L() {
      return L;
    },
    get zoom() {
      return zoom;
    },
    get nodes() {
      return N;
    },
    paint,
  };
}

// ---------- outside the table ----------

/** The game's box on the shelf. */
export function tycoonBox() {
  return el(
    "span",
    { class: "gbox gt-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el("span", { class: "gbox-front" }, pic(coverArt(), { class: "gt-box-art" }), el("span", { class: "gbox-title" }, "World", el("br"), "Tycoon", el("small", {}, "Grand Tour")), el("span", { class: "gbox-band" }, "2 to 6 players")),
  );
}

/** The board as it stands before a game, for the lobby. */
export const boardPicture = () => pic(mapArt(), { class: "gt-lobby-board", width: BOARD_W, height: BOARD_H });
