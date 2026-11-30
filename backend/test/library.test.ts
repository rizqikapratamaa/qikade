import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { setup, addUser, login, addRom } from "./helpers.js";
import { titleFromFilename, imageType } from "../src/library.js";

let t: Awaited<ReturnType<typeof setup>>;
let cookie: string;
const romBytes = crypto.randomBytes(3 * 1024 * 1024 + 123); // > 1 chunk of the streaming hash
let romId: string;

before(async () => {
  t = await setup({ enabledSystems: ["gba", "gb", "gbc", "nes", "snes", "genesis"] });
  await addUser(t, "alice", true);
  cookie = (await login(t, "alice")).cookie;
  romId = addRom(t, "gba", "Pokemon - Emerald Version (USA, Europe).gba", romBytes);
  addRom(t, "gba", "notes.txt", Buffer.from("not a rom"));
  addRom(t, "psx", "Some Game (USA).chd"); // psx is disabled by default
  await t.library.scan();
});
after(() => t.cleanup());

test("title derivation strips extension and region/dump tags", () => {
  assert.equal(titleFromFilename("Pokemon - Emerald Version (USA, Europe).gba"), "Pokemon - Emerald Version");
  assert.equal(titleFromFilename("Super_Game (J) [!] (Rev 1).sfc"), "Super Game");
  assert.equal(titleFromFilename("(Proto).nes"), "(Proto)");
});

test("scan hashes ROMs by content (sha1) and lists only enabled systems", async () => {
  const res = await t.app.inject({ url: "/api/library", headers: { cookie } });
  assert.equal(res.statusCode, 200);
  const { roms, systems } = res.json();
  assert.equal(roms.length, 1);
  assert.equal(roms[0].id, crypto.createHash("sha1").update(romBytes).digest("hex"));
  assert.equal(roms[0].title, "Pokemon - Emerald Version");
  assert.equal(roms[0].core, "gba");
  assert.equal(roms[0].hasSram, false);
  assert.deepEqual(roms[0].stateSlots, []);
  assert.equal(roms[0].lastPlayedAt, null);
  assert.equal(roms[0].fileUrl, `/api/roms/${romId}/file/${romId}.gba`);
  assert.ok(!systems.some((s: { id: string }) => s.id === "psx"));
  // psx was still indexed (mapped), just not exposed.
  assert.equal((t.db.prepare("SELECT COUNT(*) n FROM roms WHERE system = 'psx'").get() as { n: number }).n, 1);
  const psxId = (t.db.prepare("SELECT id FROM roms WHERE system = 'psx'").get() as { id: string }).id;
  assert.equal((await t.app.inject({ url: `/api/roms/${psxId}`, headers: { cookie } })).statusCode, 404);
});

test("rescan is incremental and survives renames without changing the id", async () => {
  const again = await t.library.scan();
  assert.equal(again.added, 0);
  assert.ok(again.unchanged >= 1);
  const dir = path.join(t.config.romsDir, "gba");
  fs.renameSync(path.join(dir, "Pokemon - Emerald Version (USA, Europe).gba"), path.join(dir, "Emerald.gba"));
  await t.library.scan();
  const row = t.db.prepare("SELECT * FROM roms WHERE id = ?").get(romId) as { filename: string; title: string };
  assert.equal(row.filename, "Emerald.gba");
  assert.equal(row.title, "Pokemon - Emerald Version"); // title kept (may have been edited)
  fs.renameSync(path.join(dir, "Emerald.gba"), path.join(dir, "Pokemon - Emerald Version (USA, Europe).gba"));
  await t.library.scan();
});

test("removed files disappear from the library", async () => {
  const id = addRom(t, "nes", "Temp.nes");
  await t.library.scan();
  assert.ok(t.library.get(id));
  fs.rmSync(path.join(t.config.romsDir, "nes", "Temp.nes"));
  const res = await t.library.scan();
  assert.equal(res.removed, 1);
  assert.equal(t.library.get(id), undefined);
});

test("ROM download: full, ranges, HEAD, 416", async () => {
  const url = `/api/roms/${romId}/file/${romId}.gba`;
  const full = await t.app.inject({ url, headers: { cookie } });
  assert.equal(full.statusCode, 200);
  assert.equal(full.headers["accept-ranges"], "bytes");
  assert.equal(Number(full.headers["content-length"]), romBytes.length);
  assert.ok(full.rawPayload.equals(romBytes));

  const part = await t.app.inject({ url, headers: { cookie, range: "bytes=10-19" } });
  assert.equal(part.statusCode, 206);
  assert.equal(part.headers["content-range"], `bytes 10-19/${romBytes.length}`);
  assert.ok(part.rawPayload.equals(romBytes.subarray(10, 20)));

  const open = await t.app.inject({ url, headers: { cookie, range: `bytes=${romBytes.length - 5}-` } });
  assert.equal(open.statusCode, 206);
  assert.ok(open.rawPayload.equals(romBytes.subarray(romBytes.length - 5)));

  const suffix = await t.app.inject({ url, headers: { cookie, range: "bytes=-7" } });
  assert.equal(suffix.statusCode, 206);
  assert.ok(suffix.rawPayload.equals(romBytes.subarray(romBytes.length - 7)));

  const bad = await t.app.inject({ url, headers: { cookie, range: `bytes=${romBytes.length + 10}-` } });
  assert.equal(bad.statusCode, 416);
  assert.equal(bad.headers["content-range"], `bytes */${romBytes.length}`);

  const head = await t.app.inject({ method: "HEAD", url, headers: { cookie } });
  assert.equal(head.statusCode, 200);
  assert.equal(Number(head.headers["content-length"]), romBytes.length);
  assert.equal(head.rawPayload.length, 0);
});

test("anonymous ROM request is 401", async () => {
  const res = await t.app.inject({ url: `/api/roms/${romId}/file/${romId}.gba` });
  assert.equal(res.statusCode, 401);
  assert.equal(res.rawPayload.length < 100, true);
});

test("BIOS: optional for GBA, listed and served when present", async () => {
  const list0 = await t.app.inject({ url: "/api/bios/gba", headers: { cookie } });
  assert.deepEqual(list0.json(), { system: "gba", required: false, files: [] });
  const meta0 = (await t.app.inject({ url: `/api/roms/${romId}`, headers: { cookie } })).json();
  assert.equal(meta0.bios, null);

  fs.mkdirSync(path.join(t.config.biosDir, "gba"), { recursive: true });
  fs.writeFileSync(path.join(t.config.biosDir, "gba", "gba_bios.bin"), Buffer.alloc(16384, 7));
  const list = await t.app.inject({ url: "/api/bios/gba", headers: { cookie } });
  assert.deepEqual(list.json().files, ["gba_bios.bin"]);
  const file = await t.app.inject({ url: "/api/bios/gba/gba_bios.bin", headers: { cookie } });
  assert.equal(file.statusCode, 200);
  assert.equal(file.rawPayload.length, 16384);
  const meta = (await t.app.inject({ url: `/api/roms/${romId}`, headers: { cookie } })).json();
  assert.equal(meta.bios.url, "/api/bios/gba/gba_bios.bin");
  // Disabled system: nothing.
  assert.equal((await t.app.inject({ url: "/api/bios/psx", headers: { cookie } })).statusCode, 404);
});

test("path traversal attempts are rejected", async () => {
  fs.writeFileSync(path.join(t.dir, "secret.txt"), "top secret");
  const urls = [
    "/api/bios/gba/..%2F..%2Fsecret.txt",
    "/api/bios/gba/..%2f..%2fqikade.db",
    "/api/bios/..%2F/secret.txt",
    "/api/bios/gba/%2e%2e%2f%2e%2e%2fsecret.txt",
    "/api/bios/gba/....//....//secret.txt",
    `/api/roms/..%2F..%2Fsecret.txt/file/x.gba`,
    `/api/roms/${romId}/file/..%2F..%2F..%2Fsecret.txt`,
    `/api/saves/..%2F..%2F/sram`,
    `/api/saves/${romId}/state/..%2F..%2Fsecret`,
    `/api/saves/${romId}/state/1%2F..%2F..`,
    "/vendor/../../data/secret.txt",
    "/..%2F..%2Fdata%2Fsecret.txt",
    "/%2e%2e/%2e%2e/etc/passwd",
  ];
  for (const url of urls) {
    const res = await t.app.inject({ url, headers: { cookie } });
    assert.ok([400, 403, 404].includes(res.statusCode), `${url} -> ${res.statusCode}`);
    assert.ok(!res.body.includes("top secret"), url);
  }
  // A file named with the right id but different extension still maps to the real ROM only.
  const res = await t.app.inject({ url: `/api/roms/${romId}/file/anything.gba`, headers: { cookie } });
  assert.equal(res.statusCode, 200);
});

test("played is recorded per user and shows up in the library", async () => {
  const res = await t.app.inject({ method: "POST", url: `/api/roms/${romId}/played`, headers: { cookie, "x-qikade": "1", origin: t.config.origin } });
  assert.equal(res.statusCode, 200);
  const lib = (await t.app.inject({ url: "/api/library", headers: { cookie } })).json();
  assert.ok(lib.roms[0].lastPlayedAt > 0);
});

test("covers: optional per-ROM art from data/covers/<system>/<rom basename>.<ext>", async () => {
  const lib0 = (await t.app.inject({ url: "/api/library", headers: { cookie } })).json();
  assert.equal(lib0.roms.find((r: { id: string }) => r.id === romId).coverUrl, null);
  assert.equal((await t.app.inject({ url: `/api/roms/${romId}/cover`, headers: { cookie } })).statusCode, 404);

  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(200)]);
  fs.mkdirSync(path.join(t.config.coversDir, "gba"), { recursive: true });
  fs.writeFileSync(path.join(t.config.coversDir, "gba", "Pokemon - Emerald Version (USA, Europe).JPG"), jpeg);
  const lib = (await t.app.inject({ url: "/api/library", headers: { cookie } })).json();
  const url = lib.roms.find((r: { id: string }) => r.id === romId).coverUrl;
  assert.match(url, new RegExp(`^/api/roms/${romId}/cover\\?v=\\d+$`));
  const res = await t.app.inject({ url, headers: { cookie } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["content-type"], "image/jpeg");
  assert.ok(res.rawPayload.equals(jpeg));
  assert.equal((await t.app.inject({ url })).statusCode, 401); // never public

  // Not an image (wrong magic bytes) -> not served.
  fs.writeFileSync(path.join(t.config.coversDir, "gba", "Pokemon - Emerald Version (USA, Europe).JPG"), "<svg onload=alert(1)>");
  assert.equal((await t.app.inject({ url: `/api/roms/${romId}/cover`, headers: { cookie } })).statusCode, 404);
  fs.rmSync(path.join(t.config.coversDir, "gba"), { recursive: true });
});

test("imageType sniffs JPEG, PNG and WebP only", () => {
  assert.equal(imageType(Buffer.from([0xff, 0xd8, 0xff, 0x00])), "image/jpeg");
  assert.equal(imageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(imageType(Buffer.from("RIFF0000WEBPVP8 ", "latin1")), "image/webp");
  assert.equal(imageType(Buffer.from("<svg></svg>")), null);
  assert.equal(imageType(Buffer.from("GIF89a")), null);
});

test("EmulatorJS is served from a versioned, immutable path advertised to the player", async () => {
  const meta = (await t.app.inject({ url: `/api/roms/${romId}`, headers: { cookie } })).json();
  assert.match(meta.ejsPath, /^\/ejs\/[A-Za-z0-9._-]+\/data\/$/);
  const loader = await t.app.inject({ url: `${meta.ejsPath}loader.js` });
  if (loader.statusCode === 404) return; // EmulatorJS not fetched in this checkout
  assert.equal(loader.statusCode, 200);
  assert.equal(loader.headers["cache-control"], "public, max-age=31536000, immutable");
  const legacy = await t.app.inject({ url: "/vendor/emulatorjs/data/loader.js" });
  assert.equal(legacy.headers["cache-control"], "no-cache");
  assert.equal((await t.app.inject({ url: `${meta.ejsPath}../../../backend/src/app.ts` })).statusCode, 404);
});
