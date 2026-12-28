import test from "node:test";
import assert from "node:assert/strict";
import { BUDDIES, cleanCode, parseEvents, showCode } from "../js/arcade-cards.js";
import { BUDDIES as SERVER_BUDDIES } from "../../backend/src/arcade.ts";

test("there is a buddy for every one the server hands out", () => {
  assert.equal(BUDDIES.length, SERVER_BUDDIES);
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
