import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { setup, CSRF, ORIGIN, freshIp } from "./helpers.js";
import { RuleError, type Card } from "../src/lamps.js";
import { Arcade, TIMINGS, CODE_ALPHABET, MAX_ROOMS_PER_IP, clean } from "../src/arcade.js";

let t: Awaited<ReturnType<typeof setup>>;
let base: string;
before(async () => {
  t = await setup();
  base = await t.app.listen({ port: 0, host: "127.0.0.1" });
});
after(() => t.cleanup());

type Seat = { code: string; seat: string; token: string };
type Event = { type: string; [k: string]: any };

const post = (url: string, payload: object, headers: Record<string, string> = {}, ip = freshIp()) =>
  t.app.inject({ method: "POST", url, headers: { ...CSRF, ...headers }, payload, remoteAddress: ip });

async function create(name = "Raka", ip?: string): Promise<Seat> {
  const res = await post("/api/arcade/rooms", { name, buddy: 0 }, {}, ip);
  assert.equal(res.statusCode, 200, res.body);
  return res.json();
}
const join = (code: string, name: string) => post(`/api/arcade/rooms/${code}/join`, { name, buddy: 1 });
const act = (s: Seat, type: string, value?: unknown) => post(`/api/arcade/rooms/${s.code}/action`, value === undefined ? { type } : { type, value }, { "x-arcade-token": s.token });
const chat = (s: Seat, text: string) => post(`/api/arcade/rooms/${s.code}/chat`, { text }, { "x-arcade-token": s.token });

/** A real connection to the live stream: inject() cannot read a response that never ends. */
async function listen(s: Seat) {
  const abort = new AbortController();
  const res = await fetch(`${base}/api/arcade/rooms/${s.code}/events`, { headers: { "x-arcade-token": s.token }, signal: abort.signal });
  const events: Event[] = [];
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const parts = (buffer + value).split("\n\n");
      buffer = parts.pop()!;
      for (const p of parts) if (p.startsWith("data: ")) events.push(JSON.parse(p.slice(6)));
    }
  })().catch(() => {});
  const until = async (ok: (e: Event) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const hit = events.findLast(ok);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("event never came");
  };
  return { res, events, until, close: () => (abort.abort(), pump) };
}

test("a guest can create a room, and a friend joins with its code in any spelling", async () => {
  const host = await create();
  assert.match(host.code, new RegExp(`^[${CODE_ALPHABET}]{6}$`));
  const res = await join(`${host.code.slice(0, 3).toLowerCase()}-${host.code.slice(3)}`, "Dita");
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().code, host.code);
  assert.equal((await join(host.code, "dita")).json().error, "name_taken");
  assert.equal((await join("ZZZZZZ", "Bimo")).statusCode, 404);
  const page = await t.app.inject({ url: "/arcade" });
  assert.equal(page.statusCode, 200);
  assert.equal(page.headers["cross-origin-embedder-policy"], "require-corp");
  assert.doesNotMatch(page.headers["content-security-policy"] as string, /'unsafe-eval'/);
});

test("guest routes keep the CSRF rule, and every seat route needs the seat's token", async () => {
  const bare = await t.app.inject({ method: "POST", url: "/api/arcade/rooms", payload: { name: "x", buddy: 0 }, headers: { origin: ORIGIN } });
  assert.equal(bare.statusCode, 403);
  const host = await create();
  const forged = { ...host, token: "nope" };
  // A wrong token and a room that does not exist look the same.
  assert.equal((await act(forged, "start")).statusCode, 401);
  assert.equal((await act({ ...forged, code: "ZZZZZZ" }, "start")).statusCode, 401);
  assert.equal((await chat(forged, "hi")).statusCode, 401);
  assert.equal((await t.app.inject({ url: `/api/arcade/rooms/${host.code}/events` })).statusCode, 401);
  // The guest door opens the arcade only.
  assert.equal((await t.app.inject({ url: "/api/library" })).statusCode, 401);
  assert.equal((await t.app.inject({ url: "/api/arcade/../library" })).statusCode, 401);
  assert.equal((await t.app.inject({ url: "/%61pi/library" })).statusCode, 401);
});

test("a game over the live stream: host starts, turns are enforced, the deck stays on the server", async () => {
  const host = await create();
  const guest: Seat = (await join(host.code, "Dita")).json();
  const a = await listen(host);
  const b = await listen(guest);
  assert.match(a.res.headers.get("content-type")!, /text\/event-stream/);
  assert.match(a.res.headers.get("cache-control")!, /no-transform/);
  assert.equal((await act(guest, "start")).statusCode, 403);
  assert.equal((await act(host, "target", 100)).statusCode, 200);
  assert.equal((await act(host, "start")).statusCode, 200);
  const state = await a.until((e) => e.type === "state" && e.phase !== "lobby");
  assert.equal(state.target, 100);
  assert.equal(state.players.length, 2);
  assert.equal(typeof state.deck, "number");
  assert.ok(!JSON.stringify(state).includes(guest.token));
  assert.equal((await join(host.code, "Late")).json().error, "already_started");
  if (state.phase === "playing") {
    const waiting = state.pick?.by ?? state.turn;
    const other = waiting === host.seat ? guest : host;
    assert.equal((await act(other, "draw")).statusCode, 409);
  }
  // Leaving during a two-player game sends the other back to the lobby.
  assert.equal((await act(guest, "leave")).statusCode, 200);
  await a.until((e) => e.type === "state" && e.phase === "lobby" && e.players.length === 1);
  await a.close();
  await b.close();
});

test("chat reaches the room, is cleaned, limited, and never written down", async () => {
  const host = await create();
  const guest: Seat = (await join(host.code, "Dita")).json();
  const a = await listen(host);
  const secret = "pesan-rahasia-7f3a";
  assert.equal((await chat(guest, `  ${secret}\u202E\n  <b>x</b> `)).statusCode, 200);
  const got = await a.until((e) => e.type === "chat");
  assert.equal(got.message.text, `${secret} <b>x</b>`);
  assert.equal(got.message.name, "Dita");
  // A reconnecting page gets what is still in memory.
  const again = await listen(guest);
  assert.equal((await again.until((e) => e.type === "history")).messages.length, 1);
  for (let i = 0; i < 4; i++) assert.equal((await chat(guest, "spam")).statusCode, 200);
  assert.equal((await chat(guest, "spam")).json().error, "slow_down");
  assert.equal((await chat(guest, "   ")).statusCode, 400);
  // Nothing about it is on disk: not in the database, its log, or anywhere else under the data folder.
  t.db.pragma("wal_checkpoint(TRUNCATE)");
  for (const file of fs.readdirSync(t.dir, { recursive: true, encoding: "utf8" })) {
    const full = path.join(t.dir, file);
    if (fs.statSync(full).isFile()) assert.ok(!fs.readFileSync(full).includes(secret), file);
  }
  await a.close();
  await again.close();
});

test("typing is passed on to the others, not too often, and without a word of what is typed", async () => {
  const host = await create();
  const guest: Seat = (await join(host.code, "Dita")).json();
  const [a, b] = [await listen(host), await listen(guest)];
  await b.until((e) => e.type === "state");
  const typing = (body: object, token = guest.token) => post(`/api/arcade/rooms/${host.code}/typing`, body, { "x-arcade-token": token });
  const heard = (l: typeof a) => l.events.filter((e) => e.type === "typing").map((e) => e.on);
  assert.equal((await typing({ on: false })).statusCode, 200); // nobody thought so: nothing to tell
  assert.equal((await typing({ on: true })).statusCode, 200);
  assert.equal((await typing({ on: true })).statusCode, 200); // too soon to repeat
  assert.deepEqual(await a.until((e) => e.type === "typing"), { type: "typing", from: guest.seat, on: true });
  await typing({ on: false });
  await a.until((e) => e.type === "typing" && !e.on);
  assert.deepEqual(heard(a), [true, false]);
  assert.deepEqual(heard(b), [], "the one who types is not told");
  assert.equal((await typing({ on: true }, "wrong")).statusCode, 401);
  assert.equal((await typing({ on: "yes please" })).statusCode, 400);
  await new Promise((r) => setTimeout(r, 1100));
  await typing({ on: true, text: "psst" }); // Fastify drops what the schema does not name
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(heard(a), [true, false, true]);
  assert.ok(!JSON.stringify(a.events).includes("psst"));
  await a.close();
  await b.close();
});

test("the newest page takes a seat over, and the old one is told", async () => {
  const host = await create();
  const first = await listen(host);
  const second = await listen(host);
  await first.until((e) => e.type === "replaced");
  await second.until((e) => e.type === "state");
  await first.close();
  await second.close();
});

test("one address cannot hold the whole arcade", async () => {
  const ip = "203.0.113.9";
  for (let i = 0; i < MAX_ROOMS_PER_IP; i++) await create("Raka", ip);
  const res = await post("/api/arcade/rooms", { name: "Raka", buddy: 0 }, {}, ip);
  assert.equal(res.json().error, "too_many_rooms");
});

test("guessing codes is rate limited", async () => {
  const ip = "203.0.113.10";
  for (let i = 0; i < 20; i++) assert.equal((await post("/api/arcade/rooms/ABCDEF/join", { name: "x", buddy: 0 }, {}, ip)).statusCode, 404);
  assert.equal((await post("/api/arcade/rooms/ABCDEF/join", { name: "x", buddy: 0 }, {}, ip)).statusCode, 429);
});

test("the table moves on for a silent player, and empty rooms are swept", async () => {
  const arcade = new Arcade({ ...TIMINGS, awayMs: 30, unusedMs: 40 }, () => [5, 7, 9, 2]);
  const host = arcade.create("a", 0);
  const guest = arcade.join(host.code, "b", 1);
  const { room, seat } = arcade.enter(host.code, host.token);
  arcade.act(room, seat, "start", undefined);
  assert.equal(room.match!.phase, "playing");
  await new Promise((r) => setTimeout(r, 120)); // nobody is connected: the server banks for both
  assert.equal(room.match!.phase, "roundEnd");
  assert.ok(arcade.enter(host.code, guest.token));
  room.lastActive = Date.now() - 100;
  (arcade as unknown as { sweep(): void }).sweep();
  assert.equal(arcade.rooms.size, 0);
  arcade.close();
});

test("a card to aim: everyone sees the choice, only a sound answer counts, and nobody can stall it", async () => {
  const table = (cards: Card[], names = ["a", "b", "c"]) => {
    const arcade = new Arcade({ ...TIMINGS, awayMs: 40 }, () => cards.slice());
    const first = arcade.create(names[0], 0);
    const seats = [first, ...names.slice(1).map((n) => arcade.join(first.code, n, 1))].map((s) => arcade.enter(first.code, s.token).seat);
    const { room } = arcade.enter(first.code, first.token);
    const act = (i: number, type: string, value?: unknown) => arcade.act(room, seats[i], type, value);
    const see = (i: number) => arcade.snapshot(room, seats[i]) as any;
    act(0, "start");
    return { arcade, room, seats, act, see };
  };
  // Dealt b, c, a; then b draws a drain and has to give it to somebody.
  const t = table([5, 7, 9, "-8", 1, 2, 3, 4]);
  t.act(1, "draw");
  const { pick, deck, notes } = t.see(0);
  assert.equal(deck, 4);
  assert.deepEqual(pick.targets.map((x: any) => [x.id, x.now, x.then]), [["p1", 9, 1], ["p2", 5, 0], ["p3", 7, 0]]);
  assert.ok(!JSON.stringify(notes).includes("[1,2,3,4]"));
  assert.deepEqual(Object.keys(t.see(0)).filter((k) => /deck|queue|discard/.test(k)), ["deck"]);
  for (const bad of [undefined, "p1", { id: pick.id }, { id: pick.id, to: "p9" }, { id: pick.id, cards: [1] }, { id: 99, to: "p1" }]) assert.throws(() => t.act(1, "pick", bad), RuleError);
  assert.throws(() => t.act(2, "pick", { id: pick.id, to: "p1" }), RuleError);
  t.act(1, "pick", { id: pick.id, to: "p1" });
  assert.equal(t.see(2).players[0].points, 1);
  assert.throws(() => t.act(1, "pick", { id: pick.id, to: "p1" }), RuleError); // a second tap
  t.arcade.close();

  // Nobody is connected: the choice is dropped, then everyone is moved on.
  const slow = table([5, 7, 9, 3, 4, 6, "swap", 1]);
  for (const i of [1, 2, 0, 1]) slow.act(i, "draw");
  assert.equal(slow.see(0).pick.kind, "swap");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(slow.room.match!.phase, "roundEnd");
  slow.arcade.close();

  // The one who had to choose leaves: the others play on.
  const left = table([5, 7, 9, "steal", 1]);
  left.act(1, "draw");
  assert.equal(left.see(0).pick.by, "p2");
  left.act(1, "leave");
  assert.equal(left.see(0).pick, null);
  assert.equal(left.see(0).turn, "p3");
  assert.equal(left.see(0).players.length, 2);
  left.arcade.close();
});

test("names and messages keep only what can be seen", () => {
  assert.equal(clean("  a\tb\u0000c\u200B  ", 16), "a b c");
  assert.equal(clean("😀😀😀", 2), "😀😀");
});

test("the voice route: a seat token, the host's switch and a bounded body", async () => {
  const host = await create("Vira");
  const speak = (audio: string, headers: Record<string, string> = { "x-arcade-token": host.token }) =>
    post(`/api/arcade/rooms/${host.code}/voice`, { channel: "all", audio }, headers);
  assert.equal((await speak("AAAA", {})).statusCode, 401);
  assert.equal((await speak("AAAA")).json().error, "voice_off");
  const on = await post(`/api/arcade/rooms/${host.code}/action`, { type: "voice", value: true }, { "x-arcade-token": host.token });
  assert.equal(on.statusCode, 200, on.body);
  assert.equal((await speak("AAAA")).statusCode, 200);
  assert.equal((await speak("not base64!")).statusCode, 400);
  assert.equal((await speak("A".repeat(12_004))).statusCode, 400);
});

test("away: the seat is kept, the others see it, and only its token can find the way back", async () => {
  const host = await create();
  const friend = (await join(host.code, "Dita")).json() as Seat;
  const seat = (s: { code: string; token: string }) => t.app.inject({ url: `/api/arcade/rooms/${s.code}/seat`, headers: { "x-arcade-token": s.token } });
  const a = await listen(host);
  const b = await listen(friend);
  // What the host is being told now, not something it was told earlier.
  const dita = (away: boolean) => a.until((e) => e === a.events.findLast((x) => x.type === "state") && e.players.some((p: any) => p.name === "Dita" && p.away === away && p.connected === !away));
  await dita(false);
  assert.deepEqual((await seat(friend)).json(), { code: host.code, game: "lamps", connected: true });

  // The page says it goes to the background: the line is still open, the others see "Away".
  assert.equal((await act(friend, "away", "yes")).json().error, "bad_value");
  assert.equal((await act(friend, "away", true)).statusCode, 200);
  await dita(true);
  assert.equal((await seat(friend)).json().connected, false);

  // A new connection is a return.
  await b.close();
  const c = await listen(friend);
  await dita(false);

  // A closed page: away too, and the seat is still there to come back to.
  await c.close();
  await dita(true);
  assert.equal((await seat(friend)).json().connected, false);
  assert.equal((await seat({ ...friend, token: "nope" })).statusCode, 401);
  assert.equal((await seat({ ...friend, code: "ZZZZZZ" })).statusCode, 401);
  await a.close();
});

test("a lobby seat waits five minutes for someone who switched apps", () => {
  assert.equal(TIMINGS.lobbyMs, 300_000);
});
