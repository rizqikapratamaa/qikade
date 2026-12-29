// Candlewick Poker in the browser (ADR-0035): the copy that names a throw agrees with the server's rules, and
// every layout keeps the cards and seats on the table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, askText, beats, cardName, read, throwLabel, throwText } from "../js/poker-cards.js";
import { layout } from "../js/poker-layout.js";
import { cardBack, cardFace } from "../js/poker-art.js";
import * as rules from "../../backend/src/poker.ts";

const deck = Array.from({ length: 52 }, (_, i) => i);
let seed = 7;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648);
const some = (n) => [...deck].map((c) => [random(), c]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, c]) => c);
/** Five cards that make something, more often than chance would. */
const five = () => {
  const [c] = some(1);
  const suit = Math.floor(c / 13) * 13;
  const kind = Math.floor(random() * 5);
  if (kind === 0) return [0, 1, 2, 3, 4].map((k) => suit + ((c + k) % 13));
  if (kind === 1) return [0, 1, 2, 3, 4].map((k) => Math.floor(random() * 4) * 13 + ((c + k) % 13));
  if (kind === 2) return [...[0, 13, 26, 39].map((s) => s + (c % 13)), some(1)[0]];
  if (kind === 3) return [0, 13, 26].map((x) => x + (c % 13)).concat([13, 39].map((x) => x + ((c + 5) % 13)));
  return some(13).filter((x) => Math.floor(x / 13) * 13 === suit).slice(0, 5);
};

test("a throw is read and compared as on the server", () => {
  const pairs = deck.flatMap((a) => deck.filter((b) => b > a && b % 13 === a % 13).map((b) => [a, b]));
  const royals = [0, 13, 26, 39].map((suit) => [8, 9, 10, 11, 12].map((rank) => suit + rank));
  const throws = [...deck.map((c) => [c]), ...pairs, ...royals, ...Array.from({ length: 13 }, (_, r) => [r, 13 + r, 26 + r]), ...Array.from({ length: 1500 }, five), ...Array.from({ length: 1500 }, (_, i) => some(1 + (i % 5)))].filter((t) => new Set(t).size === t.length);
  const good = [];
  const kinds = new Set();
  for (const cards of throws) {
    const [here, there] = [read(cards), rules.read(cards)];
    assert.equal(here?.kind, there?.kind, cards.map(cardName).join());
    if (there) {
      good.push(cards);
      kinds.add(there.kind);
      assert.ok(throwText(cards));
    }
  }
  assert.equal(kinds.size, KINDS.length, "every kind came up");
  for (let i = 0; i < 20_000; i++) {
    const [a, b] = [good[Math.floor(random() * good.length)], good[Math.floor(random() * good.length)]];
    for (const bombs of [true, false]) assert.equal(!!beats(read(a), read(b), bombs), !!rules.beats(rules.read(a), rules.read(b), bombs), `${a} on ${b}, bombs ${bombs}`);
  }
});

test("the button says what will be thrown, or why not", () => {
  const free = { pile: null, must: null, bombs: true, stuck: false };
  assert.equal(throwLabel([], free).ok, false);
  assert.deepEqual(throwLabel([1], free).ok, true);
  assert.equal(throwLabel([1, 3], free).ok, false);
  assert.equal(throwLabel([1], { ...free, must: 14 }).ok, false, "the first throw holds the lowest card");
  assert.equal(throwLabel([1], { ...free, pile: { cards: [39], what: 0 } }).ok, false);
  assert.match(askText({ ...free, must: 14 }), /3 of Diamonds|Three of Diamonds/);
});

test("every card has a name and a face of its own", () => {
  assert.equal(new Set(deck.map(cardName)).size, 52);
  assert.equal(new Set(deck.map(cardFace)).size, 52);
  assert.ok(!deck.map(cardFace).includes(cardBack()));
});

test("on every screen the cards, seats and keys stay inside the table", () => {
  for (const [w, h] of [[320, 510], [375, 600], [390, 784], [430, 870], [640, 330], [844, 330], [932, 370], [768, 960], [980, 760], [1440, 840], [2200, 1100]]) {
    const L = layout(w, h);
    const where = `${w}x${h} (${L.kind})`;
    assert.ok(L.s > 0.5, where);
    assert.ok(Math.abs(L.W * L.s - w) < 1 && Math.abs(L.H * L.s - h) < 1, where);
    for (const n of [1, 5, 7, 8, 13])
      for (let k = 0; k < n; k++) {
        const [x, y] = L.place(k, n);
        assert.ok(x - L.mine.w / 2 >= 0 && x + L.mine.w / 2 <= L.W, `${where}: card ${k} of ${n} at ${x}`);
        assert.ok(y - L.mine.h / 2 >= L.dock - L.mine.up && y + L.mine.h / 2 <= L.H, `${where}: card ${k} of ${n} at y ${y}`);
      }
    for (const n of [2, 3, 4])
      for (let i = 1; i < n; i++) {
        const seat = L.chair(i, n);
        assert.ok([...seat.plate, ...seat.hand, ...seat.hop, ...seat.tap].every(Number.isFinite), where);
        assert.ok(seat.x >= 0 && seat.x + L.block.w <= L.W + 6, `${where}: seat ${i} of ${n}`);
      }
    for (let k = 0; k < 5; k++) assert.ok(L.slot(k, 5)[0] - L.card.w / 2 >= 0 && L.slot(k, 5)[0] + L.card.w / 2 <= L.W, where);
  }
});
