import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../js/ludo-layout.js";

const SCREENS = [[1280, 740], [1440, 840], [1014, 750], [1920, 1000], [768, 960], [390, 784], [360, 580], [375, 500], [430, 870], [844, 330], [667, 315]];

test("Ludo: Shadow Village fits every screen: nothing outside it, and no card on the board", () => {
  for (const [w, h] of SCREENS) {
    const L = layout(w, h);
    const name = `${w}x${h} (${L.kind})`;
    assert.ok(Math.abs(L.W * L.s - w) < 2 && Math.abs(L.H * L.s - h) < 2, `${name}: the stage fills the screen`);
    const board = [L.bx, L.by, 600 * L.bs, 600 * L.bs];
    const inside = ([x, y, bw, bh]) => x >= -1 && y >= -1 && x + bw <= L.W + 1 && y + bh <= L.H + 1;
    const apart = (a, b) => a[0] + a[2] <= b[0] + 1 || b[0] + b[2] <= a[0] + 1 || a[1] + a[3] <= b[1] + 1 || b[1] + b[3] <= a[1] + 1;
    assert.ok(inside(board), `${name}: the board`);
    assert.equal(L.seat.length, 4);
    L.seat.forEach((seat, i) => {
      assert.ok(inside(seat), `${name}: seat ${i}`);
      assert.ok(apart(seat, board), `${name}: seat ${i} is beside the board`);
      L.seat.slice(i + 1).forEach((other) => assert.ok(apart(seat, other), `${name}: seats apart`));
    });
    assert.ok(inside(L.roll) || L.kind === "desk", `${name}: the key`);
  }
});
