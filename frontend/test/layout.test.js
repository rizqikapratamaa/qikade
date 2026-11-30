import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStageLayout, fitVideo, SIDE_W } from "../js/layout.js";

const GBA = { h: 160, dar: 3 / 2 };
const DS_STACKED = { h: 384, dar: 256 / 384 };
const DS_SIDE = { h: 192, dar: 512 / 192 };
const noSafe = { top: 0, right: 0, bottom: 0, left: 0 };
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("fit keeps the aspect ratio and centres", () => {
  const { box } = fitVideo({ x: 0, y: 0, w: 1000, h: 500 }, GBA, "fit");
  assert.equal(Math.round(box.w / box.h * 100), 150);
  assert.equal(box.h, 500);
  assert.equal(Math.round(box.x), Math.round((1000 - 750) / 2));
});

test("integer uses the largest whole multiple of device pixels", () => {
  const { box } = fitVideo({ x: 0, y: 0, w: 1000, h: 500 }, GBA, "integer", 1);
  assert.equal(box.h, 480); // 3x
  assert.equal(box.w, 720);
  const hi = fitVideo({ x: 0, y: 0, w: 1000, h: 500 }, GBA, "integer", 2).box;
  assert.equal(hi.h * 2 % 160, 0); // whole device-pixel multiple at dpr 2 (6x)
  const tiny = fitVideo({ x: 0, y: 0, w: 100, h: 60 }, GBA, "integer", 1).box;
  assert.equal(Math.round(tiny.w / tiny.h * 100), 150); // falls back to fit when < 1x
});

test("stretch reports the scale needed to fill the area", () => {
  const r = fitVideo({ x: 0, y: 0, w: 1000, h: 500 }, GBA, "stretch");
  assert.ok(Math.abs(r.stretch.sx * r.box.w - 1000) < 1e-6);
  assert.ok(Math.abs(r.stretch.sy * r.box.h - 500) < 1e-6);
});

test("desktop: no controls, the screen fills the safe area", () => {
  const l = computeStageLayout({ stage: { w: 1440, h: 900 }, safe: noSafe, video: GBA, mode: "fit", touch: false });
  assert.equal(l.controls, null);
  assert.equal(l.screen.h, 900);
});

test("safe-area insets are respected (notch, home indicator)", () => {
  const safe = { top: 47, right: 0, bottom: 34, left: 0 };
  const l = computeStageLayout({ stage: { w: 390, h: 844 }, safe, video: DS_STACKED, mode: "fit", touch: true, ds: true });
  assert.ok(l.screen.y >= 47);
  assert.ok(l.controls.below.y + l.controls.below.h <= 844 - 34 + 1);
});

test("portrait phone, DS stacked: controls sit below the screens and never overlap them", () => {
  const l = computeStageLayout({ stage: { w: 390, h: 844 }, safe: noSafe, video: DS_STACKED, mode: "fit", touch: true, ds: true });
  assert.equal(l.controls.mode, "below");
  assert.ok(!overlaps(l.screen, l.controls.below));
  assert.ok(l.controls.below.h >= 200);
});

test("landscape phone, DS side by side: D-pad and buttons beside the screens, never on them", () => {
  const l = computeStageLayout({ stage: { w: 844, h: 390 }, safe: noSafe, video: DS_SIDE, mode: "fit", touch: true, ds: true });
  assert.equal(l.controls.mode, "sides");
  assert.ok(!overlaps(l.screen, l.controls.left));
  assert.ok(!overlaps(l.screen, l.controls.right));
});

test("landscape phone, GBA: overlays the edges when the middle would be too small", () => {
  const l = computeStageLayout({ stage: { w: 600, h: 390 }, safe: noSafe, video: GBA, mode: "fit", touch: true });
  assert.equal(l.controls.mode, "overlay");
  const roomy = computeStageLayout({ stage: { w: 1000, h: 390 }, safe: noSafe, video: GBA, mode: "fit", touch: true });
  assert.equal(roomy.controls.mode, "sides");
});

test("DS never stretches (touch mapping needs the native aspect)", () => {
  const l = computeStageLayout({ stage: { w: 1000, h: 700 }, safe: noSafe, video: DS_STACKED, mode: "stretch", touch: false, ds: true });
  assert.equal(l.mode, "fit");
  assert.equal(l.stretch, null);
});

test("reserveTop keeps the HUD corner free", () => {
  const l = computeStageLayout({ stage: { w: 1200, h: 800 }, safe: noSafe, video: DS_SIDE, mode: "fit", touch: false, ds: true, reserveTop: 54 });
  assert.ok(l.screen.y >= 54);
});

test("control scale widens the side columns", () => {
  const a = computeStageLayout({ stage: { w: 1200, h: 500 }, safe: noSafe, video: GBA, mode: "fit", touch: true, controlScale: 1 });
  const b = computeStageLayout({ stage: { w: 1200, h: 500 }, safe: noSafe, video: GBA, mode: "fit", touch: true, controlScale: 1.2 });
  assert.equal(a.controls.left.w, SIDE_W);
  assert.ok(b.controls.left.w > a.controls.left.w);
});
