// The board the browser prints has to be the board the server charges for.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as page from "../js/tycoon-board.js";
import { BOARD, CARDS, EVENTS, REGIONS, RULES, SHARE_MAX, SPACES, TOUR_ROUNDS } from "../../backend/src/tycoon.ts";

test("every printed space, price and rent is the one the server uses", () => {
  assert.equal(page.BOARD, BOARD);
  assert.equal(page.SPACES.length, SPACES.length);
  SPACES.forEach((space, at) => {
    const printed = page.SPACES[at];
    if (space.kind === "city") assert.deepEqual([printed.kind, printed.region, printed.price], ["city", space.region, space.price], `space ${at}`);
    else assert.equal(printed.kind, space.kind, `space ${at}`);
  });
  assert.deepEqual(page.REGIONS.map((r) => r.at), REGIONS.map((r) => [...r]));
  assert.ok(page.REGIONS.every((r) => r.cities.length === r.at.length));
  assert.deepEqual([page.PRICES, page.PRICE_STEP, page.UPGRADE, page.RENT, page.RENT_CAP], [RULES.price, RULES.step, RULES.up, RULES.rent, RULES.cap]);
  assert.deepEqual([page.SALARY, page.FLY, page.ROUNDS], [RULES.salary, RULES.fly, TOUR_ROUNDS]);
  assert.equal(SHARE_MAX, 2);
});

test("every card, event, landmark and level the server knows has its words", () => {
  assert.deepEqual(Object.keys(page.CARDS).sort(), [...CARDS].sort());
  assert.deepEqual(Object.keys(page.EVENTS).sort(), [...EVENTS].sort());
  assert.equal(page.LANDMARKS.length, REGIONS.length);
  assert.equal(page.POWERS.length, REGIONS.length);
  assert.equal(page.LEVELS.length, RULES.rent.length);
});

test("money is written the way the cards write it", () => {
  assert.equal(page.money(1200), "1,200K");
  assert.equal(page.money(-30), "-30K");
});

test("the 24 spaces go round the edge of the drawn board without overlapping", () => {
  assert.equal(page.TILES.length, BOARD);
  assert.equal(page.AT.length, BOARD);
  const boxes = page.TILES.map((t) => t.box);
  for (const [u0, v0, u1, v1] of boxes) assert.ok(u0 >= -1e-9 && v0 >= -1e-9 && u1 <= 1 + 1e-9 && v1 <= 1 + 1e-9 && u1 > u0 && v1 > v0);
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b, k) => assert.ok(Math.min(a[2], b[2]) - Math.max(a[0], b[0]) < 1e-9 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) < 1e-9, `spaces ${i} and ${i + 1 + k} overlap`)),
  );
  for (const [x, y] of page.AT) assert.ok(x > 0 && x < page.BOARD_W && y > 0 && y < page.BOARD_H);
});
