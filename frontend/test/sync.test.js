import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.addEventListener ??= () => {};
const { addKept, SramSync } = await import("../js/sync.js");
const save = (n, from = "Safari on iOS") => ({ bytes: new Uint8Array([n, 1]), savedAt: n, from });

test("kept saves: newest first, no duplicates, at most five", () => {
  let list;
  for (const n of [1, 2, 3, 4, 5, 6]) list = addKept(list, save(n));
  assert.deepEqual(list.map((k) => k.savedAt), [6, 5, 4, 3, 2]);
  list = addKept(list, save(3));
  assert.deepEqual(list.map((k) => k.savedAt), [3, 6, 5, 4, 2]);
});

const syncWith = (kept, ok = true) => {
  const s = new SramSync({ romId: "r", userId: 1, deviceLabel: "Safari on iOS", onStatus() {} });
  s.keep = async (k) => (kept.push(k), ok);
  return s;
};

test("the save that was not picked is the one put aside", async () => {
  const kept = [];
  const s = syncWith(kept);
  s.pending = { bytes: new Uint8Array([7]), sha: "x", savedAt: 70 };
  const server = { bytes: new Uint8Array([8]), updatedAt: 80, deviceLabel: "Chrome on macOS" };
  await s.keepOther("cloud", server);
  await s.keepOther("device", server);
  assert.deepEqual(kept.map((k) => [k.bytes[0], k.savedAt, k.from]), [[7, 70, "Safari on iOS"], [8, 80, "Chrome on macOS"]]);
  assert.equal(await s.keepOther("device", null), true); // deleted in the cloud: nothing to keep
  assert.equal(kept.length, 2);
});

test("a browser without storage reports that nothing was kept", async () => {
  const s = new SramSync({ romId: "r", userId: 1, deviceLabel: "", onStatus() {} });
  assert.equal(await s.keep({ bytes: new Uint8Array([1, 2]), savedAt: 1, from: "" }), false);
  assert.equal(await s.keep({ bytes: new Uint8Array([255, 255]), savedAt: 1, from: "" }), true); // blank: nothing to keep
});
