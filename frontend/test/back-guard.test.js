// The Back button stays inside a held game (ADR-0034), checked against a tiny stand-in for history.
import { test } from "node:test";
import assert from "node:assert/strict";

const listeners = {};
const entries = [null];
let at = 0;
globalThis.addEventListener = (type, fn) => (listeners[type] ??= []).push(fn);
const emit = (type) => (listeners[type] ?? []).forEach((fn) => fn({}));
globalThis.history = {
  get state() {
    return entries[at];
  },
  pushState(state) {
    entries.splice(++at, entries.length, state);
  },
  back() {
    if (at > 0) queueMicrotask(() => (at--, emit("popstate")));
  },
};

const { createBackGuard } = await import("../js/back-guard.js");
const pressBack = async () => {
  history.back();
  await new Promise((r) => setImmediate(r));
};

test("Back is caught while held, and leaves as usual once released", async () => {
  let presses = 0;
  const guard = createBackGuard(() => presses++);
  guard.hold();
  guard.hold();
  assert.equal(entries.length, 2, "one extra entry, however often it is held");

  await pressBack();
  await pressBack();
  assert.equal(presses, 2);
  assert.equal(at, 1, "the extra entry is put back");

  await guard.release();
  assert.equal(at, 0, "nothing extra is left behind");
  assert.equal(presses, 2, "our own step back is not a press");
  emit("click");
  assert.equal(at, 0, "and no tap brings it back");
});

test("held again before its own step back arrives, it ends up held", async () => {
  let presses = 0;
  const guard = createBackGuard(() => presses++);
  guard.hold();
  const released = guard.release();
  guard.hold();
  await released;
  assert.equal(at, 1);
  assert.equal(presses, 0);
  await guard.release();
});
