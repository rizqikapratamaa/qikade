import { test } from "node:test";
import assert from "node:assert/strict";
import { StateSlots, nextFree } from "../js/states.js";

/** A save API with one shelf of slots, enough for If-Match and the pictures. */
function server(slots = {}) {
  const calls = [];
  let n = 0;
  globalThis.fetch = async (url, { method, headers, body }) => {
    calls.push(`${method} ${url}`);
    const [, slot, thumb] = /\/state\/(\w+)(\/thumb)?$/.exec(url) || [];
    const s = slots[slot];
    if (!slot) return Response.json({ saves: Object.entries(slots).map(([k, v]) => ({ kind: "state", slot: k, etag: v.etag, updatedAt: 1 })) });
    if (server.broken?.test(`${method} ${url}`)) return new Response(null, { status: 500 });
    if (thumb) {
      if (method === "PUT") s.thumb = new Uint8Array(await new Response(body).arrayBuffer());
      return s?.thumb ? new Response(s.thumb) : new Response(null, { status: 404 });
    }
    if (method === "GET") return s ? new Response(s.bytes, { headers: { ETag: s.etag, "X-Device-Label": s.from } }) : new Response(null, { status: 404 });
    if (method === "DELETE") return delete slots[slot], new Response(null, { status: 204 });
    if (s && headers.get("If-Match") !== s.etag) return new Response(null, { status: 412, headers: { ETag: s.etag } });
    slots[slot] = { ...s, bytes: new Uint8Array(body), etag: `"${++n}"`, from: headers.get("X-Device-Label") };
    return new Response(null, { status: 200, headers: { ETag: slots[slot].etag } });
  };
  server.broken = null;
  return { slots, calls };
}
const A = new Uint8Array([1, 1]);
const B = new Uint8Array([2, 2]);
const pic = (x) => new Blob([new Uint8Array([x])]);
const make = () => new StateSlots({ romId: "r", deviceLabel: "Chrome on macOS" });

test("the next empty slot, or none", () => {
  assert.equal(nextFree({ auto: {}, 1: {}, 3: {} }), "2");
  assert.equal(nextFree(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, {}]))), null);
});

test("undo of a save into an empty slot empties it again", async () => {
  const { slots } = server();
  const undo = await make().save("1", A, pic(1), null);
  assert.deepEqual(slots[1].bytes, A);
  await undo();
  assert.equal(slots[1], undefined);
});

test("undo of an overwrite brings back the old state, its picture and its device", async () => {
  const { slots } = server({ 2: { bytes: A, etag: '"old"', from: "Safari on iOS", thumb: new Uint8Array([7]) } });
  const undo = await make().save("2", B, pic(9), {});
  assert.deepEqual([slots[2].bytes, slots[2].thumb[0], slots[2].from], [B, 9, "Chrome on macOS"]);
  await undo();
  assert.deepEqual([slots[2].bytes, slots[2].thumb[0], slots[2].from], [A, 7, "Safari on iOS"]);
});

test("nothing is overwritten when the old state can't be fetched", async () => {
  const { slots, calls } = server({ 2: { bytes: A, etag: '"old"', from: "x" } });
  server.broken = /GET .*\/state\/2$/;
  await assert.rejects(make().save("2", B, null, {}));
  assert.deepEqual(slots[2].bytes, A);
  assert.ok(!calls.some((c) => c.startsWith("PUT")));
});

test("a slot another device filled in the meantime is not taken for empty", async () => {
  const { slots } = server({ 4: { bytes: A, etag: '"old"', from: "x" } });
  await assert.rejects(make().save("4", B, null, null), /412/);
  assert.deepEqual(slots[4].bytes, A);
});

test("undo of a delete puts the state back", async () => {
  const { slots } = server({ 3: { bytes: A, etag: '"old"', from: "Safari on iOS" } });
  const undo = await make().clear("3");
  assert.equal(slots[3], undefined);
  await undo();
  assert.deepEqual([slots[3].bytes, slots[3].from], [A, "Safari on iOS"]);
});
