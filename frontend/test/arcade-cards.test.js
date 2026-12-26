import test from "node:test";
import assert from "node:assert/strict";
import { BUDDIES, cardInfo, cleanCode, headline, noteLine, parseEvents, practiceDraw, practiceRisk, practiceStatus, showCode } from "../js/arcade-cards.js";
import { BUDDIES as SERVER_BUDDIES } from "../../backend/src/arcade.ts";
import { fullDeck } from "../../backend/src/lamps.ts";

test("every card in the server's deck has a face", () => {
  for (const card of fullDeck()) {
    const info = cardInfo(card);
    assert.ok(info.art && info.name && info.label !== "undefined", String(card));
  }
  assert.equal(BUDDIES.length, SERVER_BUDDIES);
});

test("event lines speak to the reader as you", () => {
  const name = (id) => ({ a: "Dita", b: "Bimo" })[id];
  assert.equal(noteLine({ kind: "draw", player: "a", card: 7 }, name, "b"), "Dita drew a 7");
  assert.equal(noteLine({ kind: "blown", player: "b", card: 10 }, name, "b"), "A second 10. Your fuse blew");
  assert.equal(noteLine({ kind: "action", player: "a", target: "b", card: "lock" }, name, "b"), "Dita locked you");
  assert.equal(noteLine({ kind: "action", player: "a", target: "a", card: "surge" }, name, "b"), "Dita surged themself");
});

test("the headline says whose move it is", () => {
  const state = { you: "a", turn: "a", pick: null, notes: [], players: [{ id: "a", name: "Raka", status: "in", points: 0 }, { id: "b", name: "Bimo", status: "in", points: 0 }] };
  assert.equal(headline(state).title, "Your turn");
  assert.equal(headline({ ...state, turn: "b" }).title, "Bimo’s turn");
  assert.equal(headline({ ...state, turn: null, pick: { card: "lock", by: "a", targets: ["a", "b"] } }).title, "You drew a Lock");
});

test("the stream parser keeps a half event for the next read and ignores pings", () => {
  const first = parseEvents(': ping\n\ndata: {"a":1}\n\ndata: {"a"');
  assert.deepEqual(first.events, [{ a: 1 }]);
  assert.deepEqual(parseEvents(first.rest + ':2}\n\n').events, [{ a: 2 }]);
});

test("invite codes are read in any spelling", () => {
  assert.equal(cleanCode(" k7q-4md "), "K7Q4MD");
  assert.equal(showCode("k7q4md"), "K7Q-4MD");
});

test("the practice hand draws from what is left of the deck", () => {
  // Always the last card: the twelves run out, and twelve of them were all there were.
  let hand = [];
  for (let i = 0; i < 12; i++) hand = practiceDraw(hand, () => 0.999999);
  assert.deepEqual(hand, Array(12).fill(12));
  assert.equal(practiceDraw(hand, () => 0.999999).at(-1), 11);
  assert.equal(practiceDraw([], () => 0).at(-1), 0);
});

test("the practice hand is blown by a repeat and ends at seven lamps", () => {
  assert.equal(practiceStatus([3, 9]), "playing");
  assert.equal(practiceStatus([3, 9, 3]), "blown");
  assert.equal(practiceStatus([0, 1, 2, 3, 4, 5, 6]), "seven");
  assert.equal(practiceRisk([0]), 0); // the only 0 is in the hand
  assert.equal(practiceRisk([12]), 11 / 78); // 79 number cards, one of them held
});
