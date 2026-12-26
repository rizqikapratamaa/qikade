// The board the browser prints has to be the board the server charges for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOARD, CARDS, SPACES as PRINTED, onBand, rect, spot, tycoonLine } from "../js/tycoon-board.js";
import { LANDMARKS } from "../js/tycoon-art.js";
import { DECKS, SPACES, TRANSPORT_RENT, UTILITY_TIMES } from "../../backend/src/tycoon.ts";

test("every printed price, rent and building cost is the one the server uses", () => {
  assert.equal(PRINTED.length, SPACES.length);
  SPACES.forEach((space, at) => {
    const printed = PRINTED[at];
    if (space.kind === "city") {
      assert.deepEqual([printed.kind, printed.price, printed.house, printed.rent, printed.group], ["city", space.price, space.house, space.rent, space.group], `space ${at}`);
      assert.ok(LANDMARKS[printed.name], `${printed.name} has a drawing`);
    } else if (space.kind === "transport" || space.kind === "utility") assert.deepEqual([printed.kind, printed.price], [space.kind, space.price], `space ${at}`);
    else if (space.kind === "tax") assert.equal(printed.note, `Pay ${space.amount}K`);
    else if (space.kind === "card") assert.equal(printed.icon, space.deck);
    else assert.equal(printed.price, 0);
  });
  assert.deepEqual(TRANSPORT_RENT, [25, 50, 100, 200]);
  assert.deepEqual(UTILITY_TIMES, [4, 10]);
});

test("every card the server can turn over has its words", () => {
  for (const [deck, ids] of Object.entries(DECKS)) for (const id of ids) assert.equal(CARDS[id]?.[0], deck, id);
  assert.equal(Object.keys(CARDS).length, DECKS.chance.length + DECKS.fund.length);
});

test("the 40 spaces go round the edge without overlapping, and pawns and houses stay on them", () => {
  const boxes = SPACES.map((_, at) => rect(at));
  boxes.forEach((a, i) => {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= BOARD && a.y + a.h <= BOARD);
    boxes.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
    for (let color = 0; color < 6; color++) {
      const [x, y] = spot(i, color);
      assert.ok(x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h, `pawn ${color} on ${i}`);
    }
    const house = onBand(i, 2, 13, 13);
    assert.ok(house.x >= a.x && house.y >= a.y && house.x + house.w <= a.x + a.w && house.y + house.d <= a.y + a.h);
  });
});

test("events read as sentences for the player and for everyone else", () => {
  const name = () => "Dita";
  assert.equal(tycoonLine({ kind: "buy", player: "p1", space: 1 }, name, "p1"), "You bought Manila");
  assert.equal(tycoonLine({ kind: "rent", player: "p2", to: "p1", space: 3, amount: 8 }, name, "p1"), "Dita paid you 8K rent in Hanoi");
  assert.equal(tycoonLine({ kind: "owes", player: "p2", amount: 200 }, name, "p1"), "Dita needs 200K");
});
