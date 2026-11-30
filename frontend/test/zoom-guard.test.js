import { test } from "node:test";
import assert from "node:assert/strict";

const handlers = {};
globalThis.Element = class {
  closest(sel) {
    return this.editable && /input/.test(sel) ? this : null;
  }
};
globalThis.document = { addEventListener: (type, fn) => (handlers[type] = fn) };
let now = 1000;
Date.now = () => now;
await import("../js/zoom-guard.js");

const tap = (target = new Element()) => {
  let prevented = false;
  handlers.touchend({ target, preventDefault: () => (prevented = true) });
  return prevented;
};

test("second tap within 350 ms is cancelled, a slow one is not", () => {
  assert.equal(tap(), false);
  now += 200;
  assert.equal(tap(), true);
  now += 1000;
  assert.equal(tap(), false);
});

test("taps in form fields are never cancelled", () => {
  const input = new Element();
  input.editable = true;
  tap(input);
  now += 100;
  assert.equal(tap(input), false);
});

test("pinch gesture events are cancelled", () => {
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    let prevented = false;
    handlers[type]({ preventDefault: () => (prevented = true) });
    assert.equal(prevented, true, type);
  }
});
