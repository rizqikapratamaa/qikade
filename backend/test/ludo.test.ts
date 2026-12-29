import { test } from "node:test";
import assert from "node:assert/strict";
import { Ludo, SAFE, YARD, HOME, START, cellOf } from "../src/ludo.js";
import { Arcade, TIMINGS } from "../src/arcade.js";

const seats = [{ id: "a", color: 0 }, { id: "b", color: 1 }];
/** A die that says what it is told, then ones. */
const die = (...rolls: number[]) => () => rolls.shift() ?? 1;
const at = (m: Ludo, id: string) => m.players.find((p) => p.id === id)!;

test("a six brings a pawn out and earns another throw; anything else passes", () => {
  const m = new Ludo(seats, "classic", die(3, 6, 2));
  m.roll("a");
  assert.equal(m.turn, "b", "a three cannot leave the yard");
  m.roll("b");
  assert.deepEqual(m.movable(), [0, 1, 2, 3]);
  m.move("b", 0);
  assert.equal(at(m, "b").pawns[0], 0);
  assert.equal(m.turn, "b");
  m.roll("b");
  assert.deepEqual(m.movable(), [0]);
  assert.throws(() => m.move("b", 1), /cannot_move/);
  m.move("b", 0);
  assert.equal(m.turn, "a");
  assert.throws(() => m.roll("b"), /not_your_turn/);
});

test("three sixes in a row end the turn", () => {
  const m = new Ludo(seats, "classic", die(6, 6, 6));
  m.roll("a");
  m.move("a", 0);
  m.roll("a");
  m.move("a", 0);
  m.roll("a");
  assert.equal(m.turn, "b");
  assert.equal(at(m, "a").pawns[0], 6);
});

test("landing on a rival sends it home, except on a star or a start square", () => {
  const m = new Ludo(seats, "classic", die(4, 4));
  // Put b's pawn four squares ahead of a's, on a plain square.
  const a = at(m, "a");
  const b = at(m, "b");
  a.pawns[0] = 16;
  b.pawns[0] = (cellOf(0, 20) - START[1] + 52) % 52;
  assert.ok(!SAFE.includes(cellOf(0, 20)));
  m.roll("a");
  m.move("a", 0);
  assert.equal(b.pawns[0], YARD);
  assert.equal(a.captures, 1);
  assert.equal(m.turn, "a", "sending a rival home earns another throw");

  const safe = new Ludo(seats, "classic", die(4));
  const sa = at(safe, "a");
  const sb = at(safe, "b");
  sa.pawns[0] = 4; // ring square 43, four short of the star at 47
  sb.pawns[0] = (47 - START[1] + 52) % 52;
  assert.equal(cellOf(0, 8), 47);
  safe.roll("a");
  safe.move("a", 0);
  assert.notEqual(sb.pawns[0], YARD);
});

test("home needs the exact number, and the first with every pawn there wins", () => {
  const m = new Ludo(seats, "quick", die(5, 1, 3));
  const a = at(m, "a");
  assert.deepEqual(a.pawns, [0, YARD]);
  a.pawns = [HOME, 53];
  m.roll("a");
  assert.equal(m.turn, "b", "a five overshoots");
  m.roll("b");
  m.move("b", 0);
  m.roll("a");
  m.move("a", 1);
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "a");
  assert.deepEqual(m.places(), ["a", "b"]);
});

test("whoever leaves takes their pawns; the last one at the table wins", () => {
  const m = new Ludo([...seats, { id: "c", color: 2 }]);
  m.remove("a");
  assert.equal(m.turn, "b");
  m.remove("c");
  assert.equal(m.winner, "b");
});

test("a table left to the clock always finishes", () => {
  for (let game = 0; game < 20; game++) {
    const m = new Ludo([...seats, { id: "c", color: 2 }, { id: "d", color: 3 }]);
    let steps = 0;
    while (m.phase === "playing" && steps++ < 20_000) m.auto();
    assert.equal(m.phase, "gameOver");
  }
});

test("the room: four seats, a colour each, and the host's choices", () => {
  const arcade = new Arcade(TIMINGS);
  const host = arcade.create("Raka", 0, "ip", "ludo");
  const others = ["Dita", "Bimo", "Sari"].map((n) => arcade.join(host.code, n, 1));
  assert.throws(() => arcade.join(host.code, "Tono", 1), /room_full/);
  const me = arcade.enter(host.code, host.token);
  const dita = arcade.enter(host.code, others[0].token);
  assert.equal(me.seat.color, 0);
  assert.equal(dita.seat.color, 1);
  assert.throws(() => arcade.act(dita.room, dita.seat, "colour", 0), /colour_taken/);
  assert.throws(() => arcade.act(dita.room, dita.seat, "mode", "quick"), /host_only/);
  arcade.act(me.room, me.seat, "mode", "quick");
  arcade.act(me.room, me.seat, "start", undefined);
  const snap = arcade.snapshot(me.room, me.seat) as any;
  assert.equal(snap.game, "ludo");
  assert.deepEqual(snap.players[0].pawns, [0, -1]);
  assert.throws(() => arcade.act(me.room, me.seat, "colour", 2), /already_started/);
  assert.throws(() => arcade.act(me.room, me.seat, "bot", 2), /already_started/);
  arcade.close();
});

test("the host gives one clan to the computer, and takes it back", () => {
  const arcade = new Arcade(TIMINGS);
  const host = arcade.create("Raka", 0, "ip", "ludo");
  const dita = arcade.join(host.code, "Dita", 1);
  const { room, seat } = arcade.enter(host.code, host.token);
  arcade.act(room, seat, "bot", 3);
  assert.deepEqual(room.seats.map((s) => [s.color, s.bot]), [[0, false], [1, false], [3, true]]);
  assert.throws(() => arcade.act(room, seat, "bot", 1), /colour_taken/);
  for (const bad of [-1, 4, 1.5, "2", null]) assert.throws(() => arcade.act(room, seat, "bot", bad), /bad_value/);
  assert.throws(() => arcade.act(room, arcade.enter(host.code, dita.token).seat, "bot", 3), /host_only/);
  arcade.act(room, seat, "bot", 3);
  assert.equal(room.seats.length, 2);
  arcade.close();
});
