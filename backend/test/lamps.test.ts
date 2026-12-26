import { test } from "node:test";
import assert from "node:assert/strict";
import { Match, fullDeck, score, type Card } from "../src/lamps.js";

/** A match whose deck is dealt from the front, in the order given. With ids a,b the deal goes b, a. */
function match(cards: Card[], ids = ["a", "b"], target = 200) {
  return new Match(ids, target, () => cards.slice(), (c) => c);
}

test("the deck has 94 cards: n copies of n, one 0, boosts and actions", () => {
  const deck = fullDeck();
  assert.equal(deck.length, 94);
  assert.equal(deck.filter((c) => c === 12).length, 12);
  assert.equal(deck.filter((c) => c === 1).length, 1);
  assert.equal(deck.filter((c) => c === 0).length, 1);
  assert.equal(deck.filter((c) => c === "lock").length, 3);
  assert.equal(deck.filter((c) => c === "x2").length, 1);
});

test("score: numbers, then double, then boosts, then the seven-lamp bonus", () => {
  assert.equal(score({ status: "in", numbers: [4, 9], boosts: ["x2", "+4"] }), 30);
  assert.equal(score({ status: "banked", numbers: [0, 1, 2, 3, 5, 7, 10], boosts: [] }), 43);
  assert.equal(score({ status: "blown", numbers: [12, 12], boosts: ["+10"] }), 0);
});

test("turns, banking and the end of a round", () => {
  const m = match([5, 7, 3]);
  assert.equal(m.turn, "b");
  assert.throws(() => m.draw("a"), /not_your_turn/);
  m.draw("b"); // b: 5, 3
  assert.equal(m.turn, "a");
  m.bank("a");
  assert.equal(m.turn, "b");
  m.bank("b");
  assert.equal(m.phase, "roundEnd");
  assert.deepEqual(m.players.map((p) => p.total), [7, 8]);
});

test("a repeated number blows the fuse; a spare fuse takes it instead", () => {
  const blown = match([5, 7, 5]);
  blown.draw("b");
  assert.equal(blown.player("b").status, "blown");
  assert.equal(blown.turn, "a");

  const saved = match(["fuse", 7, 5, 9, 5]);
  assert.equal(saved.player("b").fuse, true);
  saved.draw("b"); // 5
  saved.draw("a"); // 9
  saved.draw("b"); // 5 again
  assert.equal(saved.player("b").status, "in");
  assert.equal(saved.player("b").fuse, false);
  assert.deepEqual(saved.player("b").numbers, [5]);
});

test("seven different numbers end the round for everyone, with the bonus", () => {
  const m = match([1, 12, 2, 3, 4, 5, 6, 7]);
  m.draw("b");
  m.bank("a");
  for (let i = 0; i < 5; i++) m.draw("b"); // b now holds 1 to 7
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 28 + 15);
  assert.equal(m.player("a").gain, 12);
});

test("a lock is aimed by whoever drew it", () => {
  const m = match([5, 7, "lock"]);
  m.draw("b");
  assert.deepEqual(m.pick, { card: "lock", by: "b", targets: ["a", "b"] });
  assert.equal(m.waitingFor, "b");
  assert.throws(() => m.draw("a"), /not_your_turn/);
  assert.throws(() => m.choose("a", "a"), /not_your_pick/);
  assert.throws(() => m.choose("b", "zz"), /bad_target/);
  m.choose("b", "a");
  assert.equal(m.player("a").status, "banked");
  assert.equal(m.turn, "b");
});

test("a lock during the deal skips the locked player's first card", () => {
  const m = match(["lock", 9]);
  assert.equal(m.pick?.by, "b");
  m.choose("b", "a");
  assert.equal(m.player("a").numbers.length, 0);
  assert.equal(m.deckCount, 1);
});

test("a surge draws three; actions found on the way are aimed afterwards", () => {
  const m = match([5, 7, "surge", 1, "lock", 2]);
  m.draw("b");
  m.choose("b", "a");
  assert.deepEqual(m.player("a").numbers, [7, 1, 2]);
  assert.deepEqual(m.pick, { card: "lock", by: "a", targets: ["a", "b"] });
  m.choose("a", "b");
  assert.equal(m.player("b").status, "banked");
  assert.equal(m.turn, "a");
});

test("a surge stops at a blown fuse and drops the cards it was holding", () => {
  const m = match([5, 7, "surge", "lock", 7, 3]);
  m.draw("b");
  m.choose("b", "a");
  assert.equal(m.player("a").status, "blown");
  assert.equal(m.pick, null);
  assert.equal(m.deckCount, 1);
  assert.equal(m.turn, "b");
});

test("a second spare fuse goes to the only player without one", () => {
  const m = match(["fuse", 7, "fuse"]);
  m.draw("b");
  assert.equal(m.player("a").fuse, true);
  assert.equal(m.player("b").fuse, true);
});

test("auto() banks, or keeps the choice on whoever had to make it", () => {
  const m = match([5, 7, "lock"]);
  m.draw("b");
  m.auto(); // the lock falls on b
  assert.equal(m.player("b").status, "banked");
  assert.equal(m.turn, "a");
  m.auto();
  assert.equal(m.phase, "roundEnd");
});

test("a player who leaves stops counting and is not dealt in again", () => {
  const m = match([5, 7, 9, 2, 3, 4], ["a", "b", "c"]);
  assert.equal(m.turn, "b");
  m.remove("b");
  assert.equal(m.turn, "c");
  m.bank("c");
  m.bank("a");
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 0);
  m.startRound();
  assert.equal(m.player("b").status, "out");
  assert.equal(m.player("b").numbers.length, 0);
});

test("the game ends when one player leads at or past the target", () => {
  const m = match([12, 11], ["a", "b"], 10);
  m.bank("b");
  m.bank("a");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");
  assert.throws(() => m.startRound(), /game_over/);
});

test("whole games with shuffled decks finish, and no card is lost or duplicated", () => {
  for (let game = 0; game < 300; game++) {
    const ids = Array.from({ length: 2 + (game % 7) }, (_, i) => `p${i}`);
    const m = new Match(ids, 200);
    let steps = 0;
    while (m.phase !== "gameOver") {
      assert.ok(++steps < 5000, "a game that never ends");
      if (m.phase === "roundEnd") m.startRound();
      else if (m.pick) m.choose(m.pick.by, m.pick.targets[steps % m.pick.targets.length]);
      else if (steps % 3) m.draw(m.turn!);
      else m.bank(m.turn!);
      const inner = m as unknown as { deck: Card[]; discards: Card[]; queue: { type: string; card?: Card; held?: Card[] }[] };
      const held = inner.queue.flatMap((t) => (t.type === "pick" ? [t.card!] : t.held!));
      const hands = m.players.flatMap((p) => [...p.numbers, ...p.boosts, ...(p.fuse ? ["fuse"] : [])]);
      assert.equal(inner.deck.length + inner.discards.length + held.length + hands.length, 94, `game ${game}, step ${steps}`);
    }
    assert.ok(m.winner);
  }
});
