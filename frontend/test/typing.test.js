import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { AGAIN_MS, FADES_MS, createTyping, typingLine } from "../js/typing.js";

function setup() {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const told = [];
  const seen = [];
  return { told, seen, now: () => seen.at(-1), typing: createTyping({ tell: (on) => told.push(on), changed: (ids) => seen.push(ids) }) };
}

test("the others are told at the first letter, then now and then, and when the field is empty again", (t) => {
  t.after(() => mock.timers.reset());
  const { told, typing } = setup();
  typing.wrote("   ");
  assert.deepEqual(told, [], "spaces are not a message");
  typing.wrote("h");
  typing.wrote("ha");
  assert.deepEqual(told, [true]);
  mock.timers.tick(AGAIN_MS);
  typing.wrote("hal");
  assert.deepEqual(told, [true, true]);
  typing.wrote("");
  typing.wrote("");
  assert.deepEqual(told, [true, true, false]);
  typing.wrote("a");
  typing.sent();
  typing.wrote("");
  assert.deepEqual(told, [true, true, false, true], "a sent message needs no goodbye");
});

test("who is writing: in the order they began, gone when they stop, leave or fall silent", (t) => {
  t.after(() => mock.timers.reset());
  const { seen, now, typing } = setup();
  typing.hear("a", true);
  typing.hear("b", true);
  assert.deepEqual(now(), ["a", "b"]);
  mock.timers.tick(AGAIN_MS);
  const drawn = seen.length;
  typing.hear("a", true);
  assert.equal(seen.length, drawn, "still writing: nothing to draw");
  mock.timers.tick(FADES_MS - AGAIN_MS);
  assert.deepEqual(now(), ["a"], "b was not heard from again");
  typing.hear("a", false);
  assert.deepEqual(now(), []);
  typing.hear("c", true);
  typing.hear("d", true);
  typing.keep(["d"]);
  assert.deepEqual(now(), ["d"]);
  typing.reset();
  assert.deepEqual(now(), []);
});

test("the line a screen reader finds", () => {
  assert.equal(typingLine([]), "");
  assert.equal(typingLine(["Dita"]), "Dita is typing");
  assert.equal(typingLine(["Dita", "Bram"]), "Dita and Bram are typing");
  assert.equal(typingLine(["Dita", "Bram", "Sari"]), "Dita, Bram and Sari are typing");
  assert.equal(typingLine(["Dita", "Bram", "Sari", "Joko"]), "Dita, Bram and 2 more are typing");
});
