import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, addUser, login, CSRF, ORIGIN, PASSWORD, freshIp, addRom } from "./helpers.js";
import { hashToken } from "../src/auth.js";
import { loadConfig } from "../src/config.js";

let t: Awaited<ReturnType<typeof setup>>;
let romId: string;
before(async () => {
  t = await setup();
  await addUser(t, "alice", true);
  romId = addRom(t, "gba", "Game.gba");
  await t.library.scan();
});
after(() => t.cleanup());

test("login success sets a hardened session cookie and /me works", async () => {
  const { res, cookie } = await login(t, "alice");
  assert.equal(res.statusCode, 200);
  const c = res.cookies.find((x) => x.name === "qikade_session")!;
  assert.equal(c.httpOnly, true);
  assert.equal(c.secure, true);
  assert.equal(c.sameSite, "Lax");
  assert.equal(c.path, "/");
  assert.ok(Number(c.maxAge) > 29 * 24 * 3600);
  // Only a hash of the token is stored.
  const rows = t.db.prepare("SELECT token_hash FROM sessions").all() as { token_hash: string }[];
  assert.ok(rows.some((r) => r.token_hash === hashToken(c.value)));
  assert.ok(!rows.some((r) => r.token_hash === c.value));
  const me = await t.app.inject({ url: "/api/auth/me", headers: { cookie } });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().username, "alice");
  assert.equal(me.json().isAdmin, true);
});

test("username lookup is case-insensitive", async () => {
  const { res } = await login(t, "ALICE");
  assert.equal(res.statusCode, 200);
});

test("login failure: wrong password and unknown user both 401", async () => {
  assert.equal((await login(t, "alice", "wrong password")).res.statusCode, 401);
  assert.equal((await login(t, "nobody", "whatever123")).res.statusCode, 401);
  assert.equal((await login(t, "nobody", "whatever123")).cookie, "");
});

test("login is rate limited to 5 per minute per IP", async () => {
  const ip = freshIp();
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await login(t, `user${i}`, "badpassword", ip)).res.statusCode);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 429]);
  // Another IP is unaffected.
  assert.equal((await login(t, "alice")).res.statusCode, 200);
});

test("per-username exponential backoff after repeated failures", async () => {
  await addUser(t, "bob");
  for (let i = 0; i < 3; i++) assert.equal((await login(t, "bob", "nope-nope")).res.statusCode, 401);
  // Locked now, even with the right password and a new IP.
  const locked = await login(t, "bob", PASSWORD);
  assert.equal(locked.res.statusCode, 429);
  assert.ok(Number(locked.res.headers["retry-after"]) >= 1);
});

test("logout deletes the session", async () => {
  const { cookie } = await login(t, "alice");
  const out = await t.app.inject({ method: "POST", url: "/api/auth/logout", headers: { ...CSRF, cookie } });
  assert.equal(out.statusCode, 200);
  assert.equal((await t.app.inject({ url: "/api/auth/me", headers: { cookie } })).statusCode, 401);
});

test("expired sessions are rejected and removed", async () => {
  const { cookie } = await login(t, "alice");
  const token = cookie.split("=")[1];
  t.db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(Date.now() - 1000, hashToken(token));
  assert.equal((await t.app.inject({ url: "/api/library", headers: { cookie } })).statusCode, 401);
  assert.equal((t.db.prepare("SELECT COUNT(*) n FROM sessions WHERE token_hash = ?").get(hashToken(token)) as { n: number }).n, 0);
});

test("session expiry slides forward on use", async () => {
  const { cookie } = await login(t, "alice");
  const h = hashToken(cookie.split("=")[1]);
  const soon = Date.now() + 60_000;
  t.db.prepare("UPDATE sessions SET expires_at = ?, last_seen = ? WHERE token_hash = ?").run(soon, Date.now() - 10 * 60_000, h);
  const res = await t.app.inject({ url: "/api/auth/me", headers: { cookie } });
  assert.equal(res.statusCode, 200);
  const row = t.db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").get(h) as { expires_at: number };
  assert.ok(row.expires_at > Date.now() + 29 * 24 * 3600 * 1000);
  assert.ok(res.cookies.some((c) => c.name === "qikade_session"));
});

test("CSRF: mutating requests need X-Qikade header and matching Origin", async () => {
  const { cookie } = await login(t, "alice");
  const url = `/api/saves/${romId}/sram`;
  const base = { method: "PUT" as const, url, payload: Buffer.from("x"), headers: { cookie, "content-type": "application/octet-stream", "if-match": "*" } };
  const noHeader = await t.app.inject({ ...base, headers: { ...base.headers, origin: ORIGIN } });
  assert.equal(noHeader.statusCode, 403);
  const badOrigin = await t.app.inject({ ...base, headers: { ...base.headers, "x-qikade": "1", origin: "https://evil.example" } });
  assert.equal(badOrigin.statusCode, 403);
  const noOrigin = await t.app.inject({ ...base, headers: { ...base.headers, "x-qikade": "1" } });
  assert.equal(noOrigin.statusCode, 403);
  const loginNoCsrf = await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { username: "alice", password: PASSWORD } });
  assert.equal(loginNoCsrf.statusCode, 403);
  const ok = await t.app.inject({ ...base, headers: { ...base.headers, ...CSRF } });
  assert.equal(ok.statusCode, 200);
});

test("every /api route rejects anonymous access", async () => {
  const routes: [string, string][] = [
    ["GET", "/api/auth/me"],
    ["POST", "/api/auth/logout"],
    ["GET", "/api/library"],
    ["GET", `/api/roms/${romId}`],
    ["GET", `/api/roms/${romId}/file/${romId}.gba`],
    ["HEAD", `/api/roms/${romId}/file/${romId}.gba`],
    ["POST", `/api/roms/${romId}/played`],
    ["GET", `/api/roms/${romId}/cover`],
    ["GET", "/api/bios/gba"],
    ["GET", "/api/bios/gba/gba_bios.bin"],
    ["GET", `/api/saves/${romId}`],
    ["GET", `/api/saves/${romId}/sram`],
    ["PUT", `/api/saves/${romId}/sram`],
    ["GET", `/api/saves/${romId}/state/1`],
    ["PUT", `/api/saves/${romId}/state/1`],
    ["DELETE", `/api/saves/${romId}/state/1`],
    ["GET", `/api/saves/${romId}/state/1/thumb`],
    ["PUT", `/api/saves/${romId}/state/1/thumb`],
    ["POST", "/api/admin/rescan"],
    ["GET", "/api/does-not-exist"],
  ];
  for (const [method, url] of routes) {
    const res = await t.app.inject({ method: method as never, url, headers: CSRF, payload: method === "PUT" ? Buffer.from("x") : undefined });
    assert.equal(res.statusCode, 401, `${method} ${url} -> ${res.statusCode}`);
  }
  // The router decodes %xx before matching, so an encoded prefix must not slip past the gate.
  for (const [method, url] of routes.filter(([, u]) => u !== "/api/does-not-exist")) {
    for (const encoded of [url.replace("/api/", "/%61pi/"), url.replace("/api/", "/a%70%69/")]) {
      const res = await t.app.inject({ method: method as never, url: encoded, headers: CSRF, payload: method === "PUT" ? Buffer.from("x") : undefined });
      assert.equal(res.statusCode, 401, `${method} ${encoded} -> ${res.statusCode}`);
    }
  }
  // A garbage cookie is the same as none.
  const res = await t.app.inject({ url: "/api/library", headers: { cookie: "qikade_session=garbage" } });
  assert.equal(res.statusCode, 401);
});

test("public endpoints and page redirects", async () => {
  assert.equal((await t.app.inject({ url: "/healthz" })).statusCode, 200);
  // The front door (ADR-0028): a guest gets the home page, never the shelf.
  const home = await t.app.inject({ url: "/" });
  assert.equal(home.statusCode, 200);
  assert.match(home.body, /Explore games/);
  assert.doesNotMatch(home.body, /library\.js|id="library"/);
  assert.equal(home.headers["content-security-policy"], (await t.app.inject({ url: "/login" })).headers["content-security-policy"]);
  assert.equal(home.headers["cross-origin-embedder-policy"], "require-corp");
  assert.equal((await t.app.inject({ url: `/play/${romId}` })).headers.location, "/login");
  const loginPage = await t.app.inject({ url: "/login" });
  assert.equal(loginPage.statusCode, 200);
  assert.match(loginPage.headers["content-security-policy"] as string, /wasm-unsafe-eval/);
  assert.equal(loginPage.headers["strict-transport-security"], "max-age=31536000");
  assert.equal(loginPage.headers["x-content-type-options"], "nosniff");
  assert.equal(loginPage.headers["referrer-policy"], "no-referrer");
  // Every page is cross-origin isolated so library <-> player navigations share a browsing context group.
  assert.equal(loginPage.headers["cross-origin-opener-policy"], "same-origin");
  assert.equal(loginPage.headers["cross-origin-embedder-policy"], "require-corp");
  // Page JS/CSS are referenced through a content-hashed, immutable prefix.
  const m = /src="(\/v\/[0-9a-f]{12}\/js\/login\.js)"/.exec(loginPage.body);
  assert.ok(m, "login.html references a versioned login.js");
  const js = await t.app.inject({ url: m[1] });
  assert.equal(js.statusCode, 200);
  assert.equal(js.headers["cache-control"], "public, max-age=31536000, immutable");
  assert.equal((await t.app.inject({ url: m[1].replace("/js/login.js", "/pages/login.html") })).statusCode, 404);
  // HTML is never served by the static handler (would bypass the auth redirect).
  assert.equal((await t.app.inject({ url: "/pages/index.html" })).statusCode, 404);
});

test("signed in, the front door is the shelf and the arcade knows who is asking", async () => {
  const { cookie } = await login(t, "alice");
  const shelf = await t.app.inject({ url: "/", headers: { cookie } });
  assert.match(shelf.body, /id="library"/);
  assert.match((await t.app.inject({ url: "/arcade", headers: { cookie } })).body, /<body data-member /);
  assert.doesNotMatch((await t.app.inject({ url: "/arcade" })).body, /<body data-member /);
  assert.doesNotMatch((await t.app.inject({ url: "/arcade", headers: { cookie: "qikade_session=garbage" } })).body, /<body data-member /);
});

test("player page is cross-origin isolated", async () => {
  const { cookie } = await login(t, "alice");
  const res = await t.app.inject({ url: `/play/${romId}`, headers: { cookie } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["cross-origin-opener-policy"], "same-origin");
  assert.equal(res.headers["cross-origin-embedder-policy"], "require-corp");
  // 'unsafe-eval' is a player-only relaxation (EmulatorJS decompression worker); never elsewhere.
  assert.match(res.headers["content-security-policy"] as string, /'unsafe-eval'/);
  assert.match(res.headers["content-security-policy"] as string, /'wasm-unsafe-eval'/);
  for (const url of ["/login", "/", "/api/library", "/js/api.js"]) {
    const other = await t.app.inject({ url, headers: { cookie } });
    assert.doesNotMatch(other.headers["content-security-policy"] as string, /'unsafe-eval'/, url);
  }
});

test("admin-only rescan", async () => {
  await addUser(t, "carol");
  const { cookie } = await login(t, "carol");
  assert.equal((await t.app.inject({ method: "POST", url: "/api/admin/rescan", headers: { ...CSRF, cookie } })).statusCode, 403);
  const admin = await login(t, "alice");
  assert.equal((await t.app.inject({ method: "POST", url: "/api/admin/rescan", headers: { ...CSRF, cookie: admin.cookie } })).statusCode, 200);
});

test("config: insecure cookies only for local http origins; TRUST_PROXY=true is one hop", () => {
  assert.throws(() => loadConfig({ ORIGIN: "https://qikade.itsqika.com", COOKIE_SECURE: "false" }));
  assert.doesNotThrow(() => loadConfig({ ORIGIN: "http://localhost:3000", COOKIE_SECURE: "false" }));
  assert.throws(() => loadConfig({ ENABLED_SYSTEMS: "gba,dreamcast" }));
  assert.equal(loadConfig({ TRUST_PROXY: "true" }).trustProxy, 1);
});
