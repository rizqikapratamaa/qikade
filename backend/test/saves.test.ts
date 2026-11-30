import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { setup, addUser, login, addRom, CSRF, sha256 } from "./helpers.js";
import { atomicWrite, sweepTmpFiles } from "../src/fsutil.js";
import { SRAM_BACKUPS, importSram } from "../src/saves.js";

let t: Awaited<ReturnType<typeof setup>>;
let alice: string;
let bob: string;
let aliceId: number;
let romId: string;

before(async () => {
  t = await setup();
  aliceId = await addUser(t, "alice");
  await addUser(t, "bob");
  alice = (await login(t, "alice")).cookie;
  bob = (await login(t, "bob")).cookie;
  romId = addRom(t, "gba", "Game.gba");
  await t.library.scan();
});
after(() => t.cleanup());

function put(cookie: string, url: string, body: Buffer, ifMatch?: string, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { ...CSRF, cookie, "content-type": "application/octet-stream", ...extra };
  if (ifMatch !== undefined) headers["if-match"] = ifMatch;
  return t.app.inject({ method: "PUT", url, headers, payload: body });
}

test("SRAM: first save with If-Match *, then GET returns bytes and ETag", async () => {
  const url = `/api/saves/${romId}/sram`;
  assert.equal((await t.app.inject({ url, headers: { cookie: alice } })).statusCode, 404);
  const sram = crypto.randomBytes(128 * 1024);
  const res = await put(alice, url, sram, "*", { "x-device-label": "Desktop Firefox" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.etag, `"${sha256(sram)}"`);
  assert.equal(res.json().deviceLabel, "Desktop Firefox");
  const get = await t.app.inject({ url, headers: { cookie: alice } });
  assert.equal(get.statusCode, 200);
  assert.equal(get.headers["content-type"], "application/octet-stream");
  assert.equal(get.headers.etag, `"${sha256(sram)}"`);
  assert.ok(Number(get.headers["x-updated-at"]) > 0);
  assert.ok(get.rawPayload.equals(sram));
  const notModified = await t.app.inject({ url, headers: { cookie: alice, "if-none-match": get.headers.etag as string } });
  assert.equal(notModified.statusCode, 304);
  const lib = (await t.app.inject({ url: "/api/library", headers: { cookie: alice } })).json();
  assert.equal(lib.roms[0].hasSram, true);
});

test("SRAM: If-Match required; stale ETag -> 412 with the server's ETag and updated_at", async () => {
  const url = `/api/saves/${romId}/sram`;
  const current = await t.app.inject({ url, headers: { cookie: alice } });
  const etag = current.headers.etag as string;

  assert.equal((await put(alice, url, crypto.randomBytes(100))).statusCode, 428);

  const next = crypto.randomBytes(128 * 1024);
  const ok = await put(alice, url, next, etag);
  assert.equal(ok.statusCode, 200);

  // Second device still holds the old ETag.
  const stale = await put(alice, url, crypto.randomBytes(128 * 1024), etag);
  assert.equal(stale.statusCode, 412);
  assert.equal(stale.headers.etag, `"${sha256(next)}"`);
  assert.ok(Number(stale.headers["x-updated-at"]) > 0);
  assert.equal(stale.json().current.etag, `"${sha256(next)}"`);

  // "*" means "there is no save yet": conflicts when one exists.
  assert.equal((await put(alice, url, crypto.randomBytes(10), "*")).statusCode, 412);

  // Re-uploading the exact current bytes is never a conflict.
  assert.equal((await put(alice, url, next, etag)).statusCode, 200);

  // Server still has `next`.
  const after = await t.app.inject({ url, headers: { cookie: alice } });
  assert.ok(after.rawPayload.equals(next));
});

test("SRAM: size validation (empty -> 400, > 1 MiB -> 413)", async () => {
  const url = `/api/saves/${romId}/sram`;
  const etag = (await t.app.inject({ url, headers: { cookie: alice } })).headers.etag as string;
  assert.equal((await put(alice, url, Buffer.alloc(0), etag)).statusCode, 400);
  assert.equal((await put(alice, url, Buffer.alloc(1024 * 1024 + 1), etag)).statusCode, 413);
  assert.equal((await put(alice, url, Buffer.alloc(1024 * 1024, 1), etag)).statusCode, 200);
});

test("SRAM backups: rotation keeps exactly 5", async () => {
  const url = `/api/saves/${romId}/sram`;
  let etag = (await t.app.inject({ url, headers: { cookie: alice } })).headers.etag as string;
  const written: Buffer[] = [];
  for (let i = 0; i < 9; i++) {
    const b = crypto.randomBytes(1024);
    written.push(b);
    const res = await put(alice, url, b, etag);
    assert.equal(res.statusCode, 200);
    etag = res.headers.etag as string;
  }
  const dir = t.store.dir(aliceId, romId);
  const backups = fs.readdirSync(dir).filter((n) => n.endsWith(".bak")).sort();
  assert.equal(backups.length, SRAM_BACKUPS);
  // The newest backup is the version before the current one.
  assert.ok(fs.readFileSync(path.join(dir, backups.at(-1)!)).equals(written.at(-2)!));
  assert.ok(fs.readFileSync(path.join(dir, "sram.sav")).equals(written.at(-1)!));
});

test("user A cannot read or write user B's saves", async () => {
  const url = `/api/saves/${romId}/sram`;
  const aliceBytes = (await t.app.inject({ url, headers: { cookie: alice } })).rawPayload;
  const aliceEtag = `"${sha256(aliceBytes)}"`;
  // Bob sees nothing.
  assert.equal((await t.app.inject({ url, headers: { cookie: bob } })).statusCode, 404);
  assert.deepEqual((await t.app.inject({ url: `/api/saves/${romId}`, headers: { cookie: bob } })).json(), { saves: [] });
  // Bob cannot overwrite Alice's save even with her ETag; it is checked against Bob's (empty) slot.
  assert.equal((await put(bob, url, Buffer.from("bob"), aliceEtag)).statusCode, 412);
  // Bob's own first save is separate.
  assert.equal((await put(bob, url, Buffer.from("bob's save"), "*")).statusCode, 200);
  const stillAlice = await t.app.inject({ url, headers: { cookie: alice } });
  assert.ok(stillAlice.rawPayload.equals(aliceBytes));
  const bobs = await t.app.inject({ url, headers: { cookie: bob } });
  assert.equal(bobs.body, "bob's save");
  const lib = (await t.app.inject({ url: "/api/library", headers: { cookie: bob } })).json();
  assert.equal(lib.roms[0].lastPlayedAt, null);
});

test("states: slots 0-9 and auto, ETag semantics, thumbnail, delete", async () => {
  const s1 = crypto.randomBytes(400 * 1024);
  const url = `/api/saves/${romId}/state/1`;
  const r1 = await put(alice, url, s1, "*");
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.json().slot, "1");
  assert.equal((await put(alice, url, crypto.randomBytes(10), "*")).statusCode, 412);
  const auto = await put(alice, `/api/saves/${romId}/state/auto`, crypto.randomBytes(1000), "*");
  assert.equal(auto.statusCode, 200);
  assert.equal(auto.json().slot, "auto");

  for (const bad of ["10", "-1", "a", "auto2", "1.5"]) {
    assert.equal((await t.app.inject({ url: `/api/saves/${romId}/state/${bad}`, headers: { cookie: alice } })).statusCode, 400, bad);
  }
  const got = await t.app.inject({ url, headers: { cookie: alice } });
  assert.ok(got.rawPayload.equals(s1));

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), crypto.randomBytes(100)]);
  const th = await t.app.inject({ method: "PUT", url: `${url}/thumb`, headers: { ...CSRF, cookie: alice, "content-type": "image/png" }, payload: png });
  assert.equal(th.statusCode, 204);
  assert.ok((await t.app.inject({ url: `${url}/thumb`, headers: { cookie: alice } })).rawPayload.equals(png));

  const list = (await t.app.inject({ url: `/api/saves/${romId}`, headers: { cookie: alice } })).json().saves;
  assert.deepEqual(list.map((s: { kind: string; slot: string }) => `${s.kind}:${s.slot}`).sort(), ["sram:0", "state:1", "state:auto"]);
  const lib = (await t.app.inject({ url: "/api/library", headers: { cookie: alice } })).json();
  assert.deepEqual(lib.roms[0].stateSlots, ["1", "auto"]);

  const del = await t.app.inject({ method: "DELETE", url, headers: { ...CSRF, cookie: alice } });
  assert.equal(del.statusCode, 204);
  assert.equal((await t.app.inject({ url, headers: { cookie: alice } })).statusCode, 404);
  assert.equal((await t.app.inject({ url: `${url}/thumb`, headers: { cookie: alice } })).statusCode, 404);
});

test("unknown rom ids are 404 for saves", async () => {
  const fake = "0".repeat(40);
  assert.equal((await t.app.inject({ url: `/api/saves/${fake}/sram`, headers: { cookie: alice } })).statusCode, 404);
  assert.equal((await put(alice, `/api/saves/${fake}/sram`, Buffer.from("x"), "*")).statusCode, 404);
  assert.equal(fs.existsSync(path.join(t.config.savesDir, String(aliceId), fake)), false);
});

test("atomic write leaves no partial file when interrupted", async () => {
  const dir = path.join(t.dir, "atomic");
  const target = path.join(dir, "sram.sav");
  await atomicWrite(target, Buffer.from("original"));

  async function* failing() {
    yield Buffer.alloc(64 * 1024, 1);
    yield Buffer.alloc(64 * 1024, 2);
    throw new Error("connection reset");
  }
  await assert.rejects(atomicWrite(target, failing()), /connection reset/);
  assert.equal(fs.readFileSync(target, "utf8"), "original");
  assert.deepEqual(fs.readdirSync(dir), ["sram.sav"]);

  // A crash (process killed) can leave a temp file; it is swept on startup and never read as a save.
  fs.writeFileSync(path.join(dir, "sram.sav.tmp-deadbeef0000"), "partial");
  assert.equal(sweepTmpFiles(dir), 1);
  assert.deepEqual(fs.readdirSync(dir), ["sram.sav"]);
});

test("concurrent PUTs with the same If-Match: exactly one wins", async () => {
  const url = `/api/saves/${romId}/state/5`;
  const results = await Promise.all([put(alice, url, crypto.randomBytes(2048), "*"), put(alice, url, crypto.randomBytes(2048), "*")]);
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 412]);
});

test("save:import puts an external battery save in place, refuses to overwrite without force", async () => {
  const id = addRom(t, "gba", "Import Target.gba");
  await t.library.scan();
  const bytes = crypto.randomBytes(131072);
  const r = await importSram(t.db, t.config, "bob", "Import Target.gba", bytes);
  assert.equal(r.rom.id, id);
  assert.equal(r.replaced, false);
  const got = await t.app.inject({ url: `/api/saves/${id}/sram`, headers: { cookie: bob } });
  assert.ok(got.rawPayload.equals(bytes));
  assert.equal(got.headers["x-device-label"], "Imported");
  await assert.rejects(importSram(t.db, t.config, "bob", id, crypto.randomBytes(16)), /--force/);
  const again = await importSram(t.db, t.config, "bob", id, Buffer.from("newer"), true);
  assert.equal(again.replaced, true);
  await assert.rejects(importSram(t.db, t.config, "nobody", id, bytes), /No such user/);
  await assert.rejects(importSram(t.db, t.config, "bob", "missing.gba", bytes), /No ROM/);
  await assert.rejects(importSram(t.db, t.config, "bob", id, Buffer.alloc(0)), /Empty/);
});
