import { test } from "node:test";
import assert from "node:assert/strict";
import { Arcade, TIMINGS } from "../src/arcade.js";
import { CHIPS, HAND, KINDS, Poker, beats, byPower, rate, read, throwsOf } from "../src/poker.js";
import { chooseThrow, suggest } from "../src/poker-plan.js";

/** "3d 10h As" as card numbers. */
const cards = (text: string) =>
  text.split(" ").map((t) => "hdcs".indexOf(t.at(-1)!) * 13 + ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].indexOf(t.slice(0, -1)));
const kind = (text: string) => {
  const t = read(cards(text));
  return t && KINDS[t.kind];
};
const stronger = (a: string, b: string, bombs = true) => beats(read(cards(a))!, read(cards(b))!, bombs);

/** A deck that deals these hands first; the rest of the pack follows. */
function deckFor(...hands: string[]) {
  const dealt = hands.map(cards);
  const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !dealt.flat().includes(c));
  return () => {
    const spare = rest.slice();
    return dealt.flatMap((h) => [...h, ...spare.splice(0, HAND - h.length)]).concat(spare);
  };
}

test("every kind of throw is recognised", () => {
  assert.equal(kind("3d"), "single");
  assert.equal(kind("7d 7s"), "pair");
  assert.equal(kind("7d 8s"), null);
  assert.equal(kind("7d 7s 7h"), "three");
  assert.equal(kind("7d 7s 7h 7c"), null, "four cards are never a throw");
  assert.equal(kind("3d 4s 5h 6c 7d"), "straight");
  assert.equal(kind("10d Js Qh Kc Ad"), "straight");
  assert.equal(kind("Js Qh Kc Ad 2d"), null, "a Two is in no straight");
  assert.equal(kind("As 2h 3c 4d 5d"), null);
  assert.equal(kind("3d 9d Jd Kd 2d"), "flush");
  assert.equal(kind("7d 7s 7h 9c 9d"), "house");
  assert.equal(kind("7d 7s 7h 7c 9d"), "four");
  assert.equal(kind("5s 6s 7s 8s 9s"), "straightflush");
  assert.equal(kind("10h Jh Qh Kh Ah"), "royal");
});

test("what beats what", () => {
  assert.ok(stronger("2d", "As"));
  assert.ok(stronger("9s", "9h") && stronger("9h", "9c") && stronger("9c", "9d"), "diamonds, clubs, hearts, spades");
  assert.ok(stronger("9d 9s", "9h 9c"));
  assert.ok(!stronger("9d 9s", "8h"), "the number of cards has to match");
  assert.ok(stronger("3d 9d Jd Kd 2d", "10d Js Qh Kc As"));
  assert.ok(stronger("4d 4s 4h 3c 3d", "2d 9d Jd Kd Ad"));
  assert.ok(stronger("5d 5s 5h 3c 3d", "4d 4s 4h 2c 2d"), "a full house goes by its three");
  for (const twos of ["2s", "2d 2s", "2d 2h 2s"]) {
    assert.ok(stronger("6d 6c 6h 6s 3d", twos), "a bomb beats Twos");
    assert.ok(!stronger("6d 6c 6h 6s 3d", twos, false), "unless the host switched it off");
    assert.ok(!stronger("6d 6c 6h 9s 9d", twos));
  }
  assert.ok(!stronger("6d 6c 6h 6s 3d", "As"));
});

test("every throw of a hand is found once", () => {
  const hand = cards("3d 3c 3h 4d 5s 6c 7d 2s");
  const found = throwsOf(hand).map((t) => [...t.cards].sort((a, b) => a - b).join());
  assert.equal(new Set(found).size, found.length);
  // 8 singles, 3 pairs, 1 three, 3 straights.
  assert.equal(found.length, 15);
});

test("the 3 of Diamonds opens the first round; a trick goes on until everyone else has passed", () => {
  const m = new Poker(["a", "b", "c"], undefined, deckFor("4d 9h", "3d 9s 5c", "9c Kd"));
  assert.equal(m.turn, "b");
  assert.throws(() => m.throw("a", cards("4d")), /not_your_turn/);
  assert.throws(() => m.throw("b", cards("5c")), /cannot_throw/);
  assert.throws(() => m.pass("b"), /must_throw/);
  assert.throws(() => m.throw("b", cards("4d")), /not_your_cards/);
  for (const bad of [undefined, "3d", [], [14, 14], [14, 14.5], [999]]) assert.throws(() => m.throw("b", bad), /not_your_cards|cannot_throw/);
  m.throw("b", cards("3d"));
  assert.equal(m.turn, "c");
  m.throw("c", cards("9c"));
  assert.throws(() => m.throw("a", cards("4d")), /cannot_throw/);
  m.throw("a", cards("9h"));
  m.pass("b");
  assert.equal(m.turn, "c", "the one who passed is out of this trick");
  m.throw("c", cards("Kd"));
  assert.equal(m.turn, "a");
  m.pass("a");
  assert.equal(m.turn, "c");
  assert.equal(m.pile, null, "the table is clear");
  assert.equal(m.lead, "c");
  assert.ok(m.players.every((p) => !p.passed));
  assert.throws(() => m.pass("c"), /must_throw/);
});

test("without the 3 of Diamonds, the lowest card dealt opens", () => {
  const m = new Poker(["a", "b"], undefined, deckFor("9h 8s", "4c 4s"));
  const low = m.players.flatMap((p) => p.hand).sort(byPower)[0];
  assert.equal(m.must, low);
  assert.ok(m.players.find((p) => p.id === m.turn)!.hand.includes(low));
});

test("the round is paid for card by card, and nobody pays more than they have", () => {
  assert.deepEqual([1, 9, 10, 12, 13].map(rate), [1, 1, 2, 2, 3]);
  const m = new Poker(["a", "b", "c"], { price: 10, rounds: 5, bombs: true }, deckFor("3d", "4d", "5d"));
  m.players[0].hand = cards("3d");
  m.players[1].hand = cards("4d 6d");
  m.players[2].chips = 50;
  m.throw("a", cards("3d"));
  assert.equal(m.phase, "gameOver", "somebody has no chips left");
  assert.deepEqual(m.bill!.rows.map((r) => [r.id, r.cards.length, r.rate, r.pay]), [["b", 2, 1, 20], ["c", 13, 3, 50]]);
  assert.equal(m.bill!.sum, 70);
  assert.deepEqual(m.biggest, { id: "a", sum: 70 });
  assert.deepEqual(m.best && [m.best.id, m.best.what, m.best.cards], ["a", 0, cards("3d")]);
  assert.deepEqual(m.players.map((p) => p.chips), [CHIPS + 70, CHIPS - 20, 0]);
  assert.deepEqual(m.places(), ["a", "b", "c"]);
});

test("the last winner opens the next round, with any card", () => {
  const m = new Poker(["a", "b"], undefined, deckFor("4d", "3d"));
  m.players[1].hand = cards("3d");
  m.throw("b", cards("3d"));
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.waitingFor, null);
  m.startRound();
  assert.equal(m.round, 2);
  assert.equal(m.turn, "b");
  assert.equal(m.must, null);
  assert.throws(() => m.startRound(), /not_now/);
});

test("the candle: pass, or the lowest card when nothing lies there", () => {
  const m = new Poker(["a", "b"], undefined, deckFor("3d 5d", "4c"));
  m.auto();
  assert.deepEqual(m.pile!.cards, cards("3d"));
  assert.equal(m.players[0].idle, 1);
  m.auto();
  assert.equal(m.turn, "a");
  m.auto();
  assert.equal(m.players[0].idle, 2);
  m.back("a");
  assert.equal(m.players[0].idle, 0);
});

test("somebody leaves in the middle of it", () => {
  const table = () => new Poker(["a", "b", "c"], undefined, deckFor("3d Kd", "4d 9s", "5d Ks"));
  // The one whose turn it is.
  let m = table();
  m.throw("a", cards("3d"));
  m.remove("b");
  assert.equal(m.turn, "c");
  m.pass("c");
  assert.equal(m.turn, "a");
  // The one whose throw lies there: the next player starts afresh.
  m = table();
  m.throw("a", cards("3d"));
  m.remove("a");
  assert.equal(m.pile, null);
  assert.equal(m.turn, "b");
  // The one who had to open.
  m = table();
  m.remove("a");
  const low = m.players.flatMap((p) => p.hand).sort(byPower)[0];
  assert.equal(m.must, low);
  assert.ok(m.players.find((p) => p.id === m.turn)!.hand.includes(low));
  // The last one at the table wins.
  m.remove("c");
  assert.equal(m.waitingFor, null);
  assert.equal(m.phase, "gameOver");
  assert.deepEqual(m.places(), ["b"]);
});

test("suggestions are all legal, one for each strength, and cover every kind there is", () => {
  for (let i = 0; i < 30; i++) {
    const m = new Poker(["a", "b", "c", "d"]);
    for (let step = 0; step < 12 && m.phase === "playing"; step++) {
      const legal = m.legal();
      const { ideas, usable } = suggest(m);
      assert.deepEqual(ideas.map((x) => x.kind), [...new Set(legal.map((t) => t.kind))].sort((a, b) => a - b));
      for (const { kind: k, throws } of ideas) {
        const values = throws.map((c) => read(c)!);
        assert.ok(values.every((t) => t.kind === k));
        assert.ok(values.every((t, n) => !n || t.value > values[n - 1].value));
      }
      assert.deepEqual(new Set(usable), new Set(legal.flatMap((t) => t.cards)));
      const pick = chooseThrow(m);
      if (pick) m.throw(m.turn, pick);
      else m.pass(m.turn);
    }
  }
});

test("computer players finish every game, and chips are only moved around", () => {
  let longest = 0;
  for (let game = 0; game < 12; game++) {
    const ids = ["a", "b", "c", "d"].slice(0, 2 + (game % 3));
    const m = new Poker(ids, { price: 20, rounds: 5, bombs: game % 2 === 0 });
    let steps = 0;
    while (m.phase !== "gameOver" && steps++ < 3000) {
      if (m.phase === "roundEnd") {
        m.startRound();
        continue;
      }
      const began = performance.now();
      const pick = chooseThrow(m);
      longest = Math.max(longest, performance.now() - began);
      if (pick) m.throw(m.turn, pick);
      else m.pass(m.turn);
    }
    assert.equal(m.phase, "gameOver");
    assert.equal(m.players.reduce((s, p) => s + p.chips, 0), CHIPS * ids.length);
  }
  assert.ok(longest < 250, `a move took ${longest} ms: it holds up every other room`);
});

test("the room: the host's options, and no seat is sent another hand", () => {
  const arcade = new Arcade(TIMINGS);
  const host = arcade.create("Raka", 0, "ip", "poker");
  const others = ["Dita", "Bimo", "Sari"].map((n) => arcade.join(host.code, n, 1));
  assert.throws(() => arcade.join(host.code, "Tono", 1), /room_full/);
  const seats = [host, ...others].map((s) => arcade.enter(host.code, s.token));
  const [me, dita] = seats;
  assert.throws(() => arcade.act(dita.room, dita.seat, "price", 20), /host_only/);
  assert.throws(() => arcade.act(me.room, me.seat, "price", 7), /bad_value/);
  assert.throws(() => arcade.act(me.room, me.seat, "rounds", "10"), /bad_value/);
  arcade.act(me.room, me.seat, "price", 20);
  arcade.act(me.room, me.seat, "rounds", 5);
  arcade.act(me.room, me.seat, "bombs", false);
  assert.throws(() => arcade.act(me.room, me.seat, "throw", [1]), /not_started/);
  arcade.act(me.room, me.seat, "start", undefined);
  assert.throws(() => arcade.act(me.room, me.seat, "price", 5), /already_started/);

  const match = me.room.match as Poker;
  assert.deepEqual(match.options, { price: 20, rounds: 5, bombs: false });
  const check = () => {
    for (const { room, seat } of seats) {
      const snap = arcade.snapshot(room, seat) as any;
      const own = match.players.find((p) => p.id === seat.id)!.hand;
      assert.deepEqual(snap.hand, own);
      assert.equal("ideas" in snap, match.waitingFor === seat.id, "only the player to move is told what fits");
      const { hand, ideas, usable, ...rest } = snap;
      assert.deepEqual(Object.keys(rest.players[0]).sort(), ["away", "bot", "buddy", "chips", "connected", "id", "idle", "left", "name", "passed", "won"]);
      // Cards may be named only where they were thrown, or as the card to open with.
      const open = JSON.stringify([rest.pile?.cards ?? [], rest.under, rest.notes.map((n: any) => n.cards ?? [])]);
      const hidden = match.players.filter((p) => p.id !== seat.id).flatMap((p) => p.hand);
      const named = new Set<number>(JSON.parse(open).flat(3));
      assert.ok(hidden.every((c) => !named.has(c)));
      assert.equal(snap.bill, match.bill);
    }
  };
  check();
  for (let i = 0; i < 300 && match.phase === "playing"; i++) {
    const at = seats.find((s) => s.seat.id === match.turn)!;
    const pick = chooseThrow(match);
    arcade.act(at.room, at.seat, pick ? "throw" : "pass", pick ?? undefined);
    if (match.phase === "playing") check();
  }
  assert.equal(match.phase, "roundEnd");
  const snap = arcade.snapshot(dita.room, dita.seat) as any;
  assert.equal(snap.bill.rows.length, 3, "the round is over: the hands are open");
  assert.throws(() => arcade.act(dita.room, dita.seat, "next", undefined), /host_only/);
  arcade.act(me.room, me.seat, "next", undefined);
  assert.equal(match.round, 2);
  arcade.close();
});
