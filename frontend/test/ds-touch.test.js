import { test } from "node:test";
import assert from "node:assert/strict";
import { mapPointerToDsTouch, dsTouchToClient, bottomScreenRect, coreLayoutName, contentRect, coreClientPoint, CORE_DIMS } from "../js/ds-touch.js";

const L = (core) => ({ core, dims: CORE_DIMS[core] });
// Canvas rects as getBoundingClientRect() would report them.
const exact = (w, h, left = 0, top = 0) => ({ left, top, width: w, height: h });

test("layout names map to melonDS option values", () => {
  assert.equal(coreLayoutName("stacked", false), "Top/Bottom");
  assert.equal(coreLayoutName("stacked", true), "Bottom/Top");
  assert.equal(coreLayoutName("side", false), "Left/Right");
  assert.equal(coreLayoutName("side", true), "Right/Left");
  assert.equal(coreLayoutName("bigBottom", false), "Hybrid Bottom");
  assert.equal(coreLayoutName("bogus", false), "Top/Bottom");
});

test("stacked: bottom half maps 1:1 at native size, top screen is rejected", () => {
  const rect = exact(256, 384);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 0, 192), { x: 0, y: 0 });
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 128.5, 288.5), { x: 128, y: 96 });
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 255.9, 383.9), { x: 255, y: 191 });
  assert.equal(mapPointerToDsTouch(rect, L("Top/Bottom"), 128, 100), null); // top screen
  assert.equal(mapPointerToDsTouch(rect, L("Top/Bottom"), 128, 191.9), null); // just above the touch screen
});

test("swapped stacked: the touch screen is the top half", () => {
  const rect = exact(256, 384);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Bottom/Top"), 128.5, 96.5), { x: 128, y: 96 });
  assert.equal(mapPointerToDsTouch(rect, L("Bottom/Top"), 128, 300), null);
});

test("side by side and swapped side by side", () => {
  const rect = exact(1024, 384, 10, 20); // 2x scale, offset on the page
  assert.deepEqual(mapPointerToDsTouch(rect, L("Left/Right"), 10 + 512 + 257, 20 + 193), { x: 128, y: 96 });
  assert.equal(mapPointerToDsTouch(rect, L("Left/Right"), 10 + 100, 20 + 100), null);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Right/Left"), 10 + 257, 20 + 193), { x: 128, y: 96 });
  assert.equal(mapPointerToDsTouch(rect, L("Right/Left"), 10 + 700, 20 + 100), null);
});

test("large bottom screen (hybrid): big screen on the left fills the height", () => {
  // Measured in the browser: a 1024x768 canvas, hybrid 772x384, tap at (0.2, 0.5) -> (76, 96).
  const rect = exact(1024, 768);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Hybrid Bottom"), 0.2 * 1024, 0.5 * 768), { x: 76, y: 96 });
  assert.equal(mapPointerToDsTouch(rect, L("Hybrid Bottom"), 0.9 * 1024, 0.25 * 768), null); // small screens column
});

test("letterboxed canvas: matches the core's own mapping measured in the browser", () => {
  // 1024x768 canvas showing a 512x192 side-by-side picture: tap at (0.999, 0.74) -> (255, 188).
  const rect = exact(1024, 768);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Left/Right"), 0.999 * 1024, 0.74 * 768), { x: 255, y: 188 });
  // Stacked in the same canvas: (0.3125, 0.501) -> (32, 0) and (0.5, 0.75) -> (128, 96).
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 0.3125 * 1024, 0.501 * 768), { x: 32, y: 0 });
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 0.5 * 1024, 0.75 * 768), { x: 128, y: 96 });
  // The letterbox bars are not part of the screen.
  assert.equal(mapPointerToDsTouch(rect, L("Top/Bottom"), 50, 600), null);
});

test("clamping keeps a drag on the edge of the touch screen", () => {
  const rect = exact(256, 384);
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), -40, 500, { clamp: true }), { x: 0, y: 191 });
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 900, 10, { clamp: true }), { x: 255, y: 0 });
  assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 128.2, 250.7, { clamp: true }), { x: 128, y: 58 });
});

test("scaled containers (CSS transform / integer scaling) map the same DS pixel", () => {
  for (const s of [0.5, 1, 1.5, 3, 4.25]) {
    const rect = exact(256 * s, 384 * s, 33, 7);
    assert.deepEqual(mapPointerToDsTouch(rect, L("Top/Bottom"), 33 + 200.5 * s, 7 + (192 + 150.5) * s), { x: 200, y: 150 }, `scale ${s}`);
  }
});

test("portrait and landscape containers for every layout round-trip through dsTouchToClient", () => {
  const rects = [exact(390, 585, 0, 60), exact(844, 390), exact(1180, 820, 5, 5), exact(300, 900)];
  const points = [{ x: 0, y: 0 }, { x: 255, y: 191 }, { x: 17, y: 133 }, { x: 128, y: 96 }];
  for (const core of ["Top/Bottom", "Bottom/Top", "Left/Right", "Right/Left", "Hybrid Bottom"]) {
    for (const rect of rects) {
      for (const p of points) {
        const c = dsTouchToClient(rect, L(core), p);
        assert.deepEqual(mapPointerToDsTouch(rect, L(core), c.x, c.y), p, `${core} ${JSON.stringify(rect)} ${JSON.stringify(p)}`);
      }
    }
  }
});

test("rotated containers: callers pass the axis-aligned rect of the canvas; a 90° box swaps the aspect", () => {
  // A stacked picture in a canvas whose box is wider than tall still letterboxes correctly.
  const rect = exact(800, 300);
  const c = contentRect(rect, CORE_DIMS["Top/Bottom"]);
  assert.equal(Math.round(c.width), 200);
  assert.equal(Math.round(c.left), 300);
  const b = bottomScreenRect(rect, L("Top/Bottom"));
  assert.equal(Math.round(b.top), 150);
  assert.equal(Math.round(b.height), 150);
});

test("no touch screen when the layout does not show one", () => {
  assert.equal(mapPointerToDsTouch(exact(256, 192), { core: "Top Only", dims: { w: 256, h: 192 } }, 10, 10), null);
});

test("coreClientPoint is the identity for a correctly sized canvas and compensates a lagging one", () => {
  const rect = exact(400, 300, 10, 20);
  const p = { x: 210, y: 170 };
  assert.deepEqual(coreClientPoint(rect, { width: 800, height: 600 }, 2, p), p);
  // Backing still at CSS size on a 2x screen: the core would read 2x too far; we halve the offset.
  // Core reads (targetX * dpr / backing.width): ((210-10)/2 * 2) / 400 = 0.5 of the width, as intended.
  const c = coreClientPoint(rect, { width: 400, height: 300 }, 2, p);
  assert.deepEqual(c, { x: 110, y: 95 });
  assert.equal(((c.x - rect.left) * 2) / 400, (p.x - rect.left) / rect.width);
  // Degenerate sizes fall back to the identity.
  assert.deepEqual(coreClientPoint(rect, { width: 0, height: 0 }, 2, p), p);
});
