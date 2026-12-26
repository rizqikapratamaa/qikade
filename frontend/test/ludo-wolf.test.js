import { test } from "node:test";
import assert from "node:assert/strict";
import { START, SAFE, cellOf } from "../../backend/src/ludo.ts";
import { specialsFor, wolvesFor } from "../../backend/src/wolf.ts";
import { spot } from "../js/ludo-board.js";
import { historyLines, mixLine, seatPlace } from "../js/wolf-text.js";

test("Ludo's drawn squares match the server's ring", () => {
  for (let color = 0; color < 4; color++) {
    for (let place = 0; place <= 50; place++) {
      // The same ring square is drawn at the same point, whichever colour stands on it.
      const teal = (cellOf(color, place) - START[1] + 52) % 52;
      if (teal <= 50) assert.deepEqual(spot(color, 0, place), spot(1, 0, teal), `${color}:${place}`);
    }
    // A walk never jumps: each place is next to the one before it.
    for (let place = 1; place <= 55; place++) {
      const [ax, ay] = spot(color, 0, place - 1);
      const [bx, by] = spot(color, 0, place);
      assert.ok(Math.hypot(ax - bx, ay - by) <= 57, `${color} jumps at ${place}`);
    }
  }
  assert.ok(START.every((cell) => SAFE.includes(cell)));
});

test("Wolf Moon's lobby line, seats and timeline", () => {
  assert.equal(mixLine(3, wolvesFor(3), specialsFor(3)), "2 more players needed");
  assert.equal(mixLine(8, wolvesFor(8), specialsFor(8)), "2 wolves, 2 special, 4 villagers");
  assert.deepEqual(seatPlace(0, 8), [50, 89], "you sit at the bottom");
  const roles = { a: "seer", b: "villager" };
  const lines = historyLines(
    [{ day: 1, kind: "taken", player: "a" }, { day: 1, kind: "voted", player: "b" }, { day: 2, kind: "saved", player: "b" }],
    (id) => ({ a: "Nina", b: "Tono" })[id],
    (id) => roles[id],
  );
  assert.deepEqual(lines, [["Night 1", "The pack took Nina, the Seer."], ["Day 1", "Tono was voted out."], ["Night 2", "The Guard saved Tono."]]);
});
