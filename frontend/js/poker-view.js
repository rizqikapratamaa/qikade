// Candlewick Poker's table as nodes (ADR-0035). It draws what poker.js says is on the table and knows no
// rules. The stage has its own pixels (poker-layout.js) and is scaled as a whole. A new shape of screen builds
// it again; anything else only changes styles, so that the moves between two states are CSS transitions.

import { el } from "./api.js";
import { BUDDIES } from "./arcade-cards.js";
import { cardBack, cardFace, snuff, wizard } from "./poker-art.js";
import { KINDS, cardName, throwText } from "./poker-cards.js";
import { layout } from "./poker-layout.js";
import { fire, flamePicture, glow, lantern, piece, room, rune, tableArt } from "./poker-scene.js";

const px = (n) => `${Math.round(n * 10) / 10}px`;
const at = (x, y, w, h) => ({ left: px(x), top: px(y), ...(w !== undefined && { width: px(w) }), ...(h !== undefined && { height: px(h) }) });
const put = (node, style) => (Object.assign(node.style, style), node);
const text = (node, value) => node.textContent !== value && (node.textContent = value);
const img = (src, cls = "", alt = "") => el("img", { src, alt, class: cls, draggable: "false" });
export const money = (n) => n.toLocaleString("en-US");

/** A small candle, w wide and h high. Its wax shrinks and its flame sinks while it burns. */
function candleNode(w, h) {
  const wax = put(el("span", { class: "po-wax" }), { width: px(w), height: px(h) });
  const flame = put(el("span", { class: "po-flame" }, img(flamePicture(), "po-flick")), { left: px(w / 2 - 11) });
  const node = put(el("span", { class: "po-candle", "aria-hidden": "true" }, wax, flame, put(el("span", { class: "po-dish" }), { width: px(w + 10) })), { width: px(w), height: px(h) });
  return Object.assign(node, { wax, flame, high: h });
}

/**
 * @param {HTMLElement} root
 * @param {Record<string, (value?: any) => void>} on  what a press does
 * @param {() => boolean} still
 */
export function createView(root, on, still) {
  let L = null;
  let N = {}; // the nodes that change
  let seats = new Map(); // player id -> their block
  let hand = new Map(); // card -> its button
  let burning = [];
  let talkers = new Set();

  const button = (cls, label, press) => el("button", { type: "button", class: cls, onclick: press }, label);

  // ---------- building ----------

  /** Lay the table out for the room there is. Returns whether anything changed. */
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
    seats = new Map();
    hand = new Map();
    burning = [];
    const { W, H, card, mid, block } = L;
    root.dataset.layout = L.kind;

    const scenery = put(img(room({ w: Math.ceil(W), h: Math.ceil(H), ...L.room }), "po-full"), at(0, 0, W, H));
    N = {
      lamps: L.lamps.map(([x, y], k) => {
        const node = el("div", { class: "po-lamp po-bob", "aria-hidden": "true" }, img(glow(), "po-glow"), img(lantern(), "po-lamp-body"));
        return put(node, { ...at(x, y), animationDuration: `${[5.6, 7, 5.6, 7][k]}s` });
      }),
      dusk: el("div", { class: "po-shade po-dusk po-fade", "aria-hidden": "true" }),
      runes: Array.from({ length: 5 }, (_, k) => {
        const [x, y] = [mid[0] + (k - 2) * card.step, mid[1]];
        return put(el("span", { class: "po-rune po-fade", "aria-hidden": "true" }, img(rune(k)), img(rune(k, true), "po-lit")), at(x - card.w / 2, y - card.h / 2, card.w, card.h));
      }),
      under: Array.from({ length: 10 }, () => put(el("span", { class: "po-under", "aria-hidden": "true" }, img(cardBack())), { width: px(card.w), height: px(card.h) })),
      pile: Array.from({ length: 5 }, () => put(el("div", { class: "po-pile" }, el("div", { class: "po-lift" }, el("span", { class: "po-halo po-fade", "aria-hidden": "true" }), img(cardBack()))), { width: px(card.w), height: px(card.h) })),
      what: put(el("p", { class: "po-what" }), { ...at(mid[0] - 230, mid[1] + card.h / 2 + (L.kind === "desk" ? 12 : 7), 460) }),
      seats: el("div", { class: "po-seats" }),
      snuff: el("div", { class: "po-snuff" }, img(snuff(), "", "")),
      title: el("div", { class: "po-title", role: "status" }, el("b"), el("span")),
      clock: el("span", { class: "po-clock" }),
      dark: el("div", { class: "po-shade po-dark po-fade", "aria-hidden": "true" }, el("div")),
      night: el("div", { class: "po-shade po-night po-fade", "aria-hidden": "true" }),
      draco: put(el("div", { class: "po-draco", "aria-hidden": "true" }, piece("draco").map((src) => img(src, "po-full"))), at(L.sky[0] - 300 * L.skyScale, L.sky[1] - 130 * L.skyScale, 600 * L.skyScale, 260 * L.skyScale)),
      banner: el("div", { class: "po-banner", role: "status", hidden: true }, el("b"), el("span")),
      end: el("section", { class: "po-end", "aria-label": "Round result", hidden: true }),
      layer: el("div", { class: "po-layer", "aria-hidden": "true" }),
      last: el("div", { class: "po-last", hidden: true }),
      cards: el("div", { class: "po-hand", role: "group", "aria-label": "Your cards" }),
      cover: el("div", { class: "po-shade po-night po-cover po-fade", "aria-hidden": "true" }),
      dock: el("section", { class: "po-dock", "aria-label": "You" }),
      keys: el("div", { class: "po-keys" }),
      ideas: el("section", { class: "po-ideas", "aria-label": "What you can throw", hidden: true }),
      skip: button("po-pill po-skip", "Skip", () => on.skip()),
    };
    N.banner.style.top = px(L.banner[1]);
    put(N.title, L.kind === "low" ? at(14, L.title[1], 240) : at(L.title[0] - 220, L.title[1], 440));
    N.title.append(N.clock);
    put(N.end, L.kind === "desk" ? at(L.W / 2 - 306.5, L.ends, 613) : L.kind === "phone" ? at(W / 2 - 187, L.ends, 374) : at(8, L.ends, W - 186, H - 8));
    if (L.kind !== "low") put(N.last, L.kind === "desk" ? at(W / 2 - 306, L.dock + 14, 773) : at(W / 2 - 175, L.dock + 46, 350));
    put(N.dock, at(0, L.dock, W, H - L.dock));
    put(N.cover, at(0, L.dock - 4, W, H - L.dock + 4));

    // You: face, name, chips, candle.
    N.face = el("span", { class: "po-face" });
    N.name = el("b", { class: "po-me-name" });
    N.chips = el("span", { class: "po-me-chips" });
    N.has = el("span", { class: "po-me-has" });
    N.said = el("span", { class: "po-said" });
    const wax = L.kind === "desk" ? [13, 50] : [10, 22];
    N.candle = put(candleNode(...wax), L.kind === "desk" ? at((W - 965) / 2 + 146, 72) : L.kind === "phone" ? at(W / 2 - 13, 18) : at(82, 82));
    N.sort = button("po-pill po-sort", "", () => on.sort());
    N.dock.append(put(el("div", { class: "po-me" }, N.face, el("span", { class: "po-me-line" }, N.name, N.chips), N.has, N.said), at((W - (L.kind === "desk" ? 965 : L.kind === "phone" ? 390 : W)) / 2, 0)), N.candle);

    // What you can press. A phone has the kinds behind "Ideas"; a wide table shows them as a row.
    N.kinds = el("div", { class: "po-kinds", role: "group", "aria-label": "What you can throw" });
    N.pass = button("key po-pass", "Pass", () => on.pass());
    N.open = button("key bank po-open", "Ideas", () => on.ideas());
    N.throw = button("key go po-throw", "", () => on.throw());
    N.turn = el("div", { class: "po-turn" }, N.pass, N.open, N.throw);
    N.next = button("key go po-next", "", () => on.next());
    N.wait = el("p", { class: "po-wait" });
    N.back = button("key go po-next", "I am back", () => on.back());
    if (L.kind === "desk") N.keys.append(el("div", { class: "po-side" }, N.sort, N.kinds), el("div", { class: "po-main" }, N.turn, N.next, N.wait, N.back));
    else {
      N.keys.append(N.turn, N.next, N.wait, N.back);
      N.dock.append(N.sort);
    }
    const inset = (W - (L.kind === "desk" ? 965 : 390)) / 2 + (L.kind === "desk" ? 16 : 12);
    put(N.keys, L.kind === "low" ? { right: "10px", bottom: "8px", width: "152px" } : { left: px(inset), right: px(inset), ...(L.kind === "desk" ? { bottom: px(H - L.dock + 14) } : { bottom: "14px" }) });
    put(N.ideas, L.kind === "low" ? { right: "172px", bottom: "8px", width: "360px", maxHeight: px(H - 16) } : { left: px(W / 2 - 187), width: "374px", bottom: px(H - L.dock + 4), maxHeight: px(L.dock - 14) });
    put(N.skip, L.kind === "desk" ? { right: "14px", top: "14px" } : L.kind === "phone" ? { right: "10px", top: px(L.dock + 6) } : { right: "10px", top: "110px" });

    N.shaken = el(
      "div",
      { class: "po-shaken" },
      scenery,
      ...N.lamps,
      L.fire && put(img(fire(), "po-fire po-flick"), at(L.fire[0], L.fire[1], 66, 66)),
      N.dusk,
      put(img(tableArt({ w: Math.ceil(W), h: Math.ceil(H), ...L.table }), "po-full"), at(0, 0, W, H)),
      ...N.runes,
      ...N.under,
      ...N.pile,
      N.what,
      N.seats,
      N.snuff,
      N.title,
      N.dark,
      N.night,
      N.draco,
      N.banner,
      N.end,
    );
    N.stage = put(el("div", { class: "po-stage" }, N.shaken, N.dock, N.cards, N.cover, N.last, N.keys, N.ideas, N.layer, N.skip), { width: px(W), height: px(H), transform: `scale(${L.s})` });
    root.replaceChildren(N.stage);
  }

  /** The block of another player: a fan of cards, a plate and a face. */
  function seatNode(id) {
    const { block: B } = L;
    const p = {};
    p.fan = el("div", { class: "po-fan po-fade", "aria-hidden": "true" });
    p.backs = B.cards ? Array.from({ length: 13 }, (_, k) => put(img(cardBack(), "po-fade"), { left: px(k * B.cards[4]), width: px(B.cards[2]), height: px(B.cards[3]) })) : [];
    p.fan.append(...p.backs);
    if (B.cards) put(p.fan, at(B.cards[0], B.cards[1]));
    p.name = el("b");
    p.chips = el("span");
    p.plate = put(el("span", { class: "po-plate po-fade" }, p.name, p.chips), at(...B.plate));
    p.face = put(el("span", { class: "po-face po-fade" }), at(B.face[0], B.face[1], B.face[2]));
    p.left = put(el("b", { class: "po-left" }), at(B.left[0], B.left[1], B.left[2], B.left[2]));
    p.candle = put(candleNode(9, B.wax[2]), at(B.wax[0], B.wax[1]));
    p.talk = put(el("span", { class: "po-talk", role: "img", "aria-label": "Talking", hidden: true }), at(B.face[0] - 6, B.face[1] + 14));
    p.say = put(el("span", { class: "po-say" }, el("b")), at(B.plate[0], B.plate[1] + B.plate[3] - 3, B.plate[2]));
    p.said = put(el("span", { class: "po-said" }), { top: px(B.plate[1] + B.plate[3] + 6) });
    p.node = el("section", { class: "po-seat", "data-player": id }, p.fan, p.plate, p.face, p.left, p.candle, p.talk, p.say, p.said);
    seats.set(id, p);
    N.seats.append(p.node);
    return p;
  }

  function cardNode(c) {
    const { mine: m } = L;
    const face = el("span", { class: "po-turner" }, img(cardBack()), img(cardFace(c), "po-front"));
    const press = el("button", { type: "button", class: "po-card", "data-card": c, onclick: () => on.pick(c) }, el("span", { class: "po-halo po-fade", "aria-hidden": "true" }), put(face, { width: px(m.w), height: px(m.h) }), el("span", { class: "po-shadow po-fade", "aria-hidden": "true" }));
    const slide = put(el("div", { class: "po-slide" }, press), { width: px(m.w), height: px(m.h) });
    const node = { slide, press, face };
    hand.set(c, node);
    N.cards.append(slide);
    return node;
  }

  // ---------- drawing ----------

  const spot = (v, id) => {
    const i = v.seats.findIndex((p) => p.id === id);
    return i < 0 ? L.chair(0, 1) : L.chair(i, v.seats.length);
  };

  function drawSeats(v) {
    for (const [id, p] of seats)
      if (!v.seats.some((s) => s.id === id)) {
        p.node.remove();
        seats.delete(id);
      }
    v.seats.slice(1).forEach((s) => {
      const p = seats.get(s.id) ?? seatNode(s.id);
      const place = spot(v, s.id);
      const mine = v.turn === s.id;
      const out = s.passed;
      const won = v.winner === s.id;
      put(p.node, { ...at(place.x, place.y, L.block.w, L.block.h) });
      p.node.classList.toggle("is-turn", mine);
      p.node.classList.toggle("is-out", out);
      p.node.classList.toggle("is-winner", won);
      p.node.classList.toggle("is-gone", !s.connected || s.away);
      p.node.setAttribute("aria-label", `${s.name}, ${s.left} ${s.left === 1 ? "card" : "cards"} left${out ? ", passed" : ""}`);
      text(p.name, s.name);
      text(p.chips, !s.connected || s.away ? "Away" : money(s.chips));
      const mood = `${s.buddy}${mine ? "wow" : s.face}`;
      if (p.mood !== mood) p.face.replaceChildren(wizard(s.buddy, mine ? "wow" : s.face));
      p.mood = mood;
      text(p.left, String(s.left));
      p.left.dataset.few = s.left === 1 ? "one" : s.left < 4 ? "few" : "";
      p.left.style.opacity = s.left ? 1 : 0;
      p.backs.forEach((back, k) => put(back, { opacity: k < s.left ? 1 : 0, transform: `translateX(${(13 - s.left) * L.block.cards[4] * 0.5}px) rotate(${((k - (s.left - 1) / 2) * 2.2).toFixed(1)}deg)` }));
      p.candle.classList.toggle("is-lit", mine);
      p.talk.hidden = !talkers.has(s.id);
      text(p.say.firstChild, s.say || " ");
      p.say.classList.toggle("on", !!s.say);
      p.said.replaceChildren(...(s.bubble ? [s.bubble] : []));
    });
  }

  function drawTable(v) {
    const { card } = L;
    const loud = !!v.banner && !v.dark;
    N.pile.forEach((node, k) => {
      const c = v.pile?.cards[k];
      node.style.opacity = c === undefined ? 0 : 1;
      node.style.zIndex = v.night ? 24 : 1;
      node.firstChild.classList.toggle("is-loud", loud && c !== undefined);
      if (c === undefined) return;
      const [x, y] = L.slot(k, v.pile.cards.length);
      node.style.transform = `translate(${px(x - card.w / 2)},${px(y - card.h / 2)})`;
      const face = node.querySelector("img");
      if (face.dataset.card !== String(c)) Object.assign(face, { src: cardFace(c), alt: cardName(c) }).dataset.card = c;
    });
    N.under.forEach((node, i) => {
      const deep = i < 5 ? 1 : 0; // the older one lies first
      const cards = v.under[deep];
      const c = cards?.[i % 5];
      node.style.opacity = c === undefined ? 0 : 1;
      if (c === undefined) return;
      const [x, y] = L.slot(i % 5, cards.length);
      node.style.transform = `translate(${px(x - card.w / 2 - 14 - deep * 6)},${px(y - card.h / 2 - (22 + deep * 12) * L.k)}) rotate(${(deep ? 5 : -4) + (i % 5)}deg)`;
      node.firstChild.src = cardFace(c);
    });
    const free = !v.pile && !v.under.length && !v.hush;
    N.runes.forEach((node, k) => {
      const lit = v.runes && Math.abs(k - 2) <= (v.runes - 1) / 2 + 0.1;
      node.style.opacity = free || lit ? 1 : 0;
      node.classList.toggle("is-lit", !!lit);
    });
    N.what.hidden = !v.pile || !!v.end || loud;
    if (v.pile) {
      const by = v.seats.find((s) => s.id === v.pile.by);
      const who = el("b", {}, by ? (by === v.seats[0] ? "You" : by.name) : "Gone");
      who.style.color = by && by !== v.seats[0] ? (BUDDIES[by.buddy] ?? BUDDIES[0]).color : "#ffc861";
      N.what.replaceChildren(el("span", {}, who, ` ${throwText(v.pile.cards)}`));
    }
    const hop = spot(v, v.lead).hop;
    put(N.snuff, at(...hop));
    N.snuff.firstChild.alt = v.seats[0]?.id === v.lead ? "Snuff sits with you: you lead" : `Snuff sits with ${v.seats.find((s) => s.id === v.lead)?.name ?? "nobody"}, who leads`;
    N.snuff.hidden = !v.lead;
  }

  function drawLight(v) {
    N.dusk.style.opacity = v.dusk ? 0.62 : 0;
    N.dark.style.opacity = v.dark ? 1 : 0;
    const [x, y] = v.dark ? spot(v, v.dark).plate : L.mid;
    N.dark.firstChild.style.transform = `translate(${px(x)},${px(y)})`;
    N.night.style.opacity = N.cover.style.opacity = v.night ? 0.78 : 0;
    N.lamps.forEach((lamp) => lamp.classList.toggle("is-flaring", v.flare));
    [...N.draco.children].forEach((part, k) => put(part, { opacity: v.draco ? 1 : 0, transitionDelay: v.draco && !still() ? `${0.2 + k * 0.26}s` : "0s" }));
    N.title.hidden = !v.title || !!v.banner || !!v.end;
    text(N.title.children[0], v.title);
    text(N.title.children[1], v.sub);
    N.title.dataset.tone = v.tone;
    N.banner.hidden = !v.banner || !!v.end;
    if (v.banner) {
      text(N.banner.firstChild, v.banner.title);
      text(N.banner.lastChild, v.banner.sub);
      N.banner.firstChild.style.fontSize = px(L.banner[2][v.banner.size]);
    }
  }

  function drawMe(v) {
    const me = v.seats[0];
    const mood = `${me.buddy}${me.face}`;
    if (N.mood !== mood) N.face.replaceChildren(wizard(me.buddy, me.face));
    N.mood = mood;
    text(N.name, me.name);
    text(N.chips, money(me.chips));
    const n = me.left;
    text(N.has, me.say || (v.hush ? "Dealing" : n ? `${n} ${n === 1 ? "card" : "cards"} left` : "No cards left"));
    N.candle.classList.toggle("is-lit", v.turn === me.id);
    N.candle.hidden = !!v.end;
    N.said.replaceChildren(...(me.bubble ? [me.bubble] : []));

    const { mine: m } = L;
    for (const [c, node] of hand)
      if (!v.hand.includes(c)) {
        node.slide.remove();
        hand.delete(c);
      }
    v.hand.forEach((c, k) => {
      const node = hand.get(c) ?? cardNode(c);
      const seen = v.dealt === null || k < v.dealt;
      const i = v.dealt === null ? v.order.indexOf(c) : k;
      const [x, y] = L.place(i, v.dealt === null ? v.order.length : 13);
      const on = v.picked.includes(c);
      const open = v.open;
      put(node.slide, { zIndex: i + 1, opacity: seen ? 1 : 0, transform: `translate(${px(x - m.w / 2)},${px(y - m.h / 2 - (on ? m.up : 0))})`, pointerEvents: seen && open ? "auto" : "none" });
      put(node.face, { transform: open ? "rotateY(180deg)" : "none", transitionDelay: v.dealt !== null && open ? `${k * 28}ms` : "0ms" });
      node.press.classList.toggle("is-on", on);
      node.press.classList.toggle("is-dim", v.asked && !!v.usable && !v.usable.has(c) && !on);
      node.press.setAttribute("aria-pressed", String(on));
      node.press.setAttribute("aria-label", open ? cardName(c) : "Card, face down");
      node.press.tabIndex = seen && open ? 0 : -1;
    });
    // The order on the screen is the order for a keyboard.
    if (v.dealt === null && !N.cards.contains(document.activeElement)) for (const c of v.order) if (hand.has(c)) N.cards.append(hand.get(c).slide);
  }

  function drawKeys(v) {
    const show = (node, on) => (node.hidden = !on);
    show(N.turn, v.asked && !v.away);
    show(N.back, v.asked && v.away);
    show(N.sort, v.dealt === null && v.order.length > 1 && !v.end);
    text(N.sort, v.sort === "rank" ? "Sort by suit" : "Sort by rank");
    text(N.throw, v.button.text);
    N.throw.disabled = !v.button.ok || v.sent;
    N.pass.disabled = !v.pile || v.sent;
    N.pass.className = `key po-pass ${v.stuck ? "bank" : "quiet"}`;
    N.open.disabled = !v.kinds.length;
    N.open.setAttribute("aria-expanded", String(v.ideasOpen));
    show(N.next, !!v.next);
    text(N.next, v.next ?? "");
    show(N.wait, !!v.waiting);
    text(N.wait, v.waiting ?? "");
    show(N.skip, v.busy && !still());

    const small = L.kind !== "desk";
    show(N.kinds, v.asked && !v.away && !small);
    if (!small)
      N.kinds.replaceChildren(
        ...(v.asked ? v.kinds : []).map((k) => el("button", { type: "button", class: "po-pill po-kind", "aria-pressed": String(k.on), onclick: () => on.choose(k.kind) }, KINDS[k.kind], el("span", {}, k.on && k.count > 1 ? `${k.nth + 1} of ${k.count}` : String(k.count)))),
      );
    const open = small && v.ideasOpen && v.asked && !v.away;
    show(N.ideas, open);
    if (!open) return void N.ideas.replaceChildren();
    const had = N.ideas.querySelector(".po-list")?.scrollTop ?? 0;
    N.ideas.replaceChildren(
      el("header", {}, el("h2", {}, "What you can throw"), button("po-pill", "Close", () => on.ideas())),
      el(
        "div",
        { class: "po-list" },
        v.kinds.map((k) =>
          el(
            "button",
            { type: "button", class: "po-idea", "aria-pressed": String(k.on), onclick: () => on.choose(k.kind) },
            el("span", {}, KINDS[k.kind], el("small", {}, k.on && k.count > 1 ? `${k.nth + 1} of ${k.count}` : `${k.count} ${k.count > 1 ? "ways" : "way"}`)),
            el("span", { class: "po-minis" }, k.cards.map((c) => img(cardFace(c), "", cardName(c)))),
          ),
        ),
      ),
    );
    N.ideas.querySelector(".po-list").scrollTop = had;
  }

  /** The bill of a round: what everyone still holds, and what it costs them. */
  function drawEnd(v) {
    const e = v.end;
    N.end.hidden = N.last.hidden = !e;
    if (!e) return void (N.endKey = "");
    const key = JSON.stringify([e.round, e.shown, e.got]);
    if (key === N.endKey) return;
    if (!N.endKey || !N.endKey.startsWith(`[${e.round},`)) {
      const name = (id) => (id === v.seats[0].id ? "You" : e.names[id]?.name ?? "Gone");
      N.sum = el("b", { class: "po-sum" });
      N.rows = e.rows.map((r) =>
        el(
          "li",
          {},
          el("b", {}, name(r.id), el("span", {}, `${r.cards.length} ${r.cards.length === 1 ? "card" : "cards"}${r.rate > 1 ? ` × ${r.rate}` : ""}`)),
          el("span", { class: "po-held" }, r.cards.map((c) => img(cardFace(c), "", cardName(c)))),
          el("b", { class: "po-pay" }, `−${money(r.pay)}`),
        ),
      );
      N.end.replaceChildren(
        el("header", {}, wizard(e.names[e.winner]?.buddy ?? 0, "happy"), el("div", {}, el("h2", {}, `${e.winner === v.seats[0].id ? "You win" : `${e.names[e.winner]?.name ?? "Someone"} wins`} round ${e.round}`), el("p", {}, `${e.price} chips for every card left`)), N.sum),
        el("ul", {}, N.rows),
      );
      N.last.replaceChildren(el("p", {}, "Last throw", el("b", {}, throwText(e.last))), el("div", {}, e.last.map((c) => img(cardFace(c), "", cardName(c)))));
    }
    N.endKey = key;
    text(N.sum, `+${money(e.got)}`);
    N.rows.forEach((row, k) => row.classList.toggle("on", k < e.shown));
  }

  function draw(v) {
    if (!L || !v.seats.length) return;
    drawSeats(v);
    drawTable(v);
    drawLight(v);
    drawMe(v);
    drawKeys(v);
    drawEnd(v);
  }

  // ---------- the candle ----------

  function snuffOut() {
    for (const a of burning) a.cancel();
    burning = [];
  }

  /** Burn the candle of whoever is to move. `left` of `full` ms remain; more than that is a wait before it starts. */
  function light(id, left, full) {
    snuffOut();
    const candle = seats.get(id)?.candle ?? N.candle;
    if (!candle || !full || !left) return;
    const delay = Math.max(0, left - full);
    const options = { duration: full, delay, easing: still() ? "steps(10)" : "linear", fill: "both" };
    burning = [
      candle.wax.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(.1)" }], options),
      candle.flame.animate([{ transform: "translateY(0)" }, { transform: `translateY(${candle.high * 0.9}px)` }], options),
    ];
    if (left < full) for (const a of burning) a.currentTime = full - left;
  }

  return {
    fit,
    draw,
    light,
    snuffOut,
    clock: (words) => L && text(N.clock, words),
    /** Who is talking right now (ADR-0032). */
    talk(ids) {
      talkers = new Set(ids);
      for (const [id, p] of seats) p.talk.hidden = !talkers.has(id);
    },
    /** Where a player's things are. */
    spot,
    get L() {
      return L;
    },
    get layer() {
      return N.layer;
    },
    get shaken() {
      return N.shaken;
    },
    get jerboa() {
      return N.snuff?.firstChild;
    },
    /** Forget the table: the next one is built from nothing. */
    clear() {
      snuffOut();
      root.replaceChildren();
      L = null;
      N = {};
      seats = new Map();
      hand = new Map();
    },
  };
}
