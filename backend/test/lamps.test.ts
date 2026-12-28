import { test } from "node:test";
import assert from "node:assert/strict";
import { Match, RuleError, canBank, fullDeck, score, twins, worth, type Card, type Note, type Player } from "../src/lamps.js";

/** A match whose deck is dealt from the front, in the order given. With ids a,b the deal goes b, a. */
function match(cards: Card[], ids = ["a", "b"], target = 200) {
  return new Match(ids, target, () => cards.slice(), (c) => c);
}
const hand = (m: Match, id: string) => m.player(id).cards.map((c) => c.v);
const key = (m: Match, id: string, card: Card) => m.player(id).cards.find((c) => c.v === card)!.k;
const last = <K extends Note["kind"]>(m: Match, kind: K) => m.notes.findLast((n) => n.kind === kind) as Extract<Note, { kind: K }> | undefined;
/** Aim the pending card at a player, or at cards given as [holder, card]. */
function aim(m: Match, at: string | [string, Card][]) {
  const pick = m.pick!;
  m.choose(pick.by, typeof at === "string" ? { id: pick.id, to: at } : { id: pick.id, cards: at.map(([id, card]) => key(m, id, card)) });
}
const targets = (m: Match) => (m.pick?.kind === "player" ? m.pick.targets.map((t) => t.id) : null);
/** What may be taken, as "holder:card". */
const spots = (m: Match) => (m.pick && m.pick.kind !== "player" ? m.pick.cards.map((c) => `${c.player}:${m.player(c.player).cards.find((x) => x.k === c.k)!.v}`) : null);

// ---------- the deck and the score ----------

test("the deck has 125 cards", () => {
  const deck = fullDeck();
  const count = (c: Card) => deck.filter((x) => x === c).length;
  assert.equal(deck.length, 125);
  for (let n = 1; n <= 13; n++) assert.equal(count(n), n === 7 ? 6 : n, `copies of ${n}`);
  for (const one of [0, "u7", "l13", "z0", "+2", "+4", "+6", "+8", "+10", "x2", "-2", "-4", "-6", "-8", "-10", "d2"] as Card[]) assert.equal(count(one), 1, String(one));
  for (const three of ["lock", "surge", "fuse"] as Card[]) assert.equal(count(three), 3, String(three));
  for (const two of ["more", "swap", "steal", "toss", "over"] as Card[]) assert.equal(count(two), 2, String(two));
});

test("score: numbers, double, half rounded down, plus, minus, never below zero, seven lamps last", () => {
  assert.equal(worth([4, 9, 11, "+4"]), 28);
  assert.equal(worth([4, 9, "x2", "+4"]), 30);
  assert.equal(worth([10, 9, "x2", "d2"]), 19);
  assert.equal(worth([12, 9, "d2", "-4", "+6"]), 12); // 21 / 2 = 10, + 6, - 4
  assert.equal(worth([3, "-10"]), 0);
  assert.equal(worth(["+4"]), 4);
  assert.equal(worth(["u7", "l13", 1]), 21);
  assert.equal(worth(["z0", 9, 8]), 0);
  assert.equal(worth(["z0", 1, 2, 3, 4, 5, 6]), 36);
  assert.equal(worth([0, 1, 2, 3, 5, 7, 10]), 43);
  assert.equal(worth([0, 1, 2, 3, 4, 5, 6, "-10", "-8", "-6"]), 15); // the bonus comes after the floor
});

test("which cards may not lie together", () => {
  assert.deepEqual(twins([13, 5, 13]), [0, 2]);
  assert.deepEqual(twins([7, "u7"]), [0, 1]);
  assert.deepEqual(twins([0, "z0"]), [0, 1]);
  assert.equal(twins([13, "l13"]), null);
  assert.deepEqual(twins([13, "l13", 13]), [0, 2]);
  assert.equal(twins(["+4", "x2", "fuse", 4]), null);
});

// ---------- turns ----------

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

test("a repeated number blows the fuse; a held fuse takes it instead", () => {
  const blown = match([5, 7, 5]);
  blown.draw("b");
  assert.equal(blown.player("b").status, "blown");
  assert.deepEqual(hand(blown, "b"), [5, 5]); // everyone sees what blew it
  assert.equal(blown.turn, "a");

  const saved = match(["fuse", 7, 5, 9, 5]);
  assert.deepEqual(hand(saved, "b"), ["fuse"]);
  saved.draw("b"); // 5
  saved.draw("a"); // 9
  saved.draw("b"); // 5 again
  assert.equal(saved.player("b").status, "in");
  assert.deepEqual(hand(saved, "b"), [5]);
});

test("seven number cards end the round for everyone, with the bonus", () => {
  const m = match([1, 12, 2, 3, 4, 5, 6, 7]);
  m.draw("b");
  m.bank("a");
  for (let i = 0; i < 5; i++) m.draw("b"); // b now holds 1 to 7
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 28 + 15);
  assert.equal(m.player("a").gain, 12);
});

test("without a number or a boost there is nothing to bank", () => {
  const m = match(["fuse", 7, "+2"]);
  assert.equal(m.turn, "b");
  assert.equal(canBank(m.player("b")), false);
  assert.throws(() => m.bank("b"), /cannot_bank/);
  m.draw("b");
  m.bank("a");
  m.bank("b"); // a boost alone is enough
  assert.equal(m.player("b").gain, 2);
});

// ---------- boosts and drains ----------

test("a boost stays with whoever drew it; a drain goes where they say, banked players included", () => {
  const m = match([5, 7, "+4", 9, "-6"], ["a", "b"]);
  m.draw("b");
  assert.equal(m.pick, null);
  assert.deepEqual(hand(m, "b"), [5, "+4"]);
  m.bank("a");
  m.draw("b"); // 9
  m.draw("b"); // -6
  assert.deepEqual(m.pick, { id: 1, card: "-6", by: "b", kind: "player", targets: [{ id: "a", now: 7, then: 1 }, { id: "b", now: 18, then: 12 }] });
  aim(m, "a");
  assert.equal(m.player("a").status, "banked");
  assert.equal(score(m.player("a")), 1);
  assert.equal(m.turn, "b");
});

test("a drain with nobody else to take it stays with whoever drew it", () => {
  const m = match([5, 7, 9, 7, "d2"]);
  m.draw("b");
  m.draw("a"); // blown
  m.draw("b");
  assert.equal(m.pick, null);
  assert.deepEqual(hand(m, "b"), [5, 9, "d2"]);
  assert.equal(score(m.player("b")), 7);
});

// ---------- lock, surge, overload, one more ----------

test("a lock is aimed by whoever drew it, and only its answer counts", () => {
  const m = match([5, 7, "lock"]);
  m.draw("b");
  assert.deepEqual(targets(m), ["a", "b"]);
  assert.equal(m.waitingFor, "b");
  const id = m.pick!.id;
  assert.throws(() => m.draw("a"), /not_your_turn/);
  assert.throws(() => m.choose("a", { id, to: "a" }), /not_your_pick/);
  assert.throws(() => m.choose("b", { id: id + 1, to: "a" }), /not_your_pick/);
  for (const bad of [{ id, to: "zz" }, { id }, { id, cards: [1] }, { id, to: ["a"] }]) assert.throws(() => m.choose("b", bad), /bad_target/);
  for (const bad of [undefined, null, "a", 7]) assert.throws(() => m.choose("b", bad), RuleError);
  m.choose("b", { id, to: "a" });
  assert.equal(m.player("a").status, "banked");
  assert.equal(m.turn, "b");
});

test("a lock during the deal skips the locked player's first card", () => {
  const m = match(["lock", 9]);
  assert.equal(m.pick?.by, "b");
  aim(m, "a");
  assert.equal(m.player("a").cards.length, 0);
  assert.equal(m.deckCount, 1);
});

test("lock and surge reach only players still in; with one of those they need no choice", () => {
  const m = match([5, 7, "lock"]);
  m.bank("b");
  m.draw("a"); // only a is in
  assert.equal(m.pick, null);
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("a").gain, 7);
});

test("a surge draws three; actions and drains found on the way are aimed afterwards", () => {
  const m = match([5, 7, "surge", "-2", "lock", 2]);
  m.draw("b");
  aim(m, "a");
  assert.deepEqual(hand(m, "a"), [7, 2]);
  assert.deepEqual(m.notes.filter((n) => n.kind === "wait").map((n) => n.kind === "wait" && n.card), ["-2", "lock"]);
  assert.equal(m.pick?.card, "-2");
  assert.equal(m.pick?.by, "a");
  aim(m, "b");
  assert.equal(m.pick?.card, "lock");
  aim(m, "b");
  assert.equal(m.player("b").status, "banked");
  assert.equal(m.player("b").cards.length, 2);
  assert.equal(m.turn, "a");
});

test("a surge stops at a blown fuse and drops the cards it was holding", () => {
  const m = match([5, 7, "surge", "lock", 7, 3]);
  m.draw("b");
  aim(m, "a");
  assert.equal(m.player("a").status, "blown");
  assert.equal(m.pick, null);
  assert.equal(m.deckCount, 1);
  assert.equal(m.turn, "b");
});

test("a second fuse found in a surge is passed on at once, then the draws go on", () => {
  const m = match([5, 7, 9, "surge", "fuse", "fuse", 2, 3], ["a", "b", "c"]);
  m.draw("b");
  aim(m, "c"); // c draws: fuse (kept), fuse (passed on), 2
  assert.equal(m.pick?.card, "fuse");
  assert.equal(m.pick?.by, "c");
  assert.deepEqual(targets(m), ["a", "b"]);
  assert.deepEqual(m.storm, { player: "c", card: "surge", left: 1 });
  aim(m, "a");
  assert.deepEqual(hand(m, "a"), [9, "fuse"]);
  assert.deepEqual(hand(m, "c"), [7, "fuse", 2]);
  assert.equal(m.storm, null);
  assert.equal(m.turn, "c");
});

test("a second fuse goes to the only player without one, or away", () => {
  const m = match(["fuse", 7, "fuse"]);
  m.draw("b");
  assert.deepEqual(hand(m, "a"), [7, "fuse"]);
  const none = match(["fuse", 7, 3, "fuse"]);
  none.draw("b");
  none.bank("a");
  none.draw("b");
  assert.equal(last(none, "discard")?.why, "nobody");
  assert.equal(none.turn, "b");
});

test("an overload reaches a banked player, who stays out of the round either way", () => {
  const n = match([5, 7, 6, "over", 1, "steal", 2, 3, 9]);
  n.draw("b");
  n.bank("a");
  n.draw("b");
  assert.deepEqual(targets(n), ["a", "b"]);
  aim(n, "a"); // banked: draws 1, steal, 2, 3 and then aims the steal
  assert.equal(n.player("a").status, "banked");
  assert.deepEqual(hand(n, "a"), [7, 1, 2, 3]);
  assert.equal(n.pick?.by, "a");
  assert.equal(n.waitingFor, "a");
  aim(n, [["b", 6]]);
  assert.deepEqual(hand(n, "a"), [7, 1, 2, 3, 6]);
  assert.equal(n.turn, "b");
  n.bank("b");
  assert.equal(n.player("a").gain, 19);
  const blown = match([5, 7, 6, "over", 7]);
  blown.draw("b");
  blown.bank("a");
  blown.draw("b");
  aim(blown, "a");
  assert.equal(blown.player("a").status, "blown");
  assert.equal(blown.turn, "b");
});

test("an overload can light the seventh lamp of a banked player", () => {
  const m = match([1, 12, 2, 11, 3, 10, "over", 4, 5, 6, 8]);
  for (const id of ["b", "a", "b", "a"]) m.draw(id);
  m.bank("b");
  m.draw("a");
  aim(m, "b"); // four more on top of 1, 2 and 3
  assert.equal(last(m, "seven")?.player, "b");
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 29 + 15);
  assert.equal(m.player("a").gain, 33);
});

test("one more: a card, whatever it does, and then the bank", () => {
  const m = match([5, 7, "more", 9]);
  m.draw("b");
  aim(m, "a");
  assert.deepEqual(hand(m, "a"), [7, 9]);
  assert.equal(m.player("a").status, "banked");
  assert.equal(last(m, "bank")?.why, "more");
  assert.equal(m.turn, "b");

  const chain = match([5, 7, "more", "surge", 1, 2, 3]);
  chain.draw("b");
  aim(chain, "a"); // a draws a surge and keeps it
  assert.equal(chain.pick?.by, "a");
  aim(chain, "a");
  assert.deepEqual(hand(chain, "a"), [7, 1, 2, 3]);
  assert.equal(chain.player("a").status, "banked");

  const already = match([5, 7, 6, "more", 9]);
  already.draw("b");
  already.bank("a");
  already.draw("b");
  aim(already, "a");
  assert.equal(score(already.player("a")), 16);
  assert.equal(already.notes.filter((n) => n.kind === "bank").length, 1); // still banked, not banked again
});

// ---------- swap, steal, discard ----------

test("a swap trades two cards of different players, never fuses", () => {
  const m = match(["fuse", 7, 9, 8, 5, "+4", "swap"], ["a", "b", "c"]);
  m.draw("b"); // b: fuse, 8
  m.draw("c"); // c: 7, 5
  m.draw("a"); // a: 9, +4
  m.draw("b");
  assert.equal(m.pick?.kind, "swap");
  assert.deepEqual(spots(m), ["a:9", "a:+4", "b:8", "c:7", "c:5"]);
  const id = m.pick!.id;
  const k = (who: string, card: Card) => key(m, who, card);
  for (const cards of [[k("c", 7)], [k("c", 7), k("c", 5)], [k("c", 7), k("c", 7)], [k("c", 7), k("b", "fuse")], [k("c", 7), 999], ["x", "y"], 5]) {
    assert.throws(() => m.choose("b", { id, cards }), /bad_target/, JSON.stringify(cards));
  }
  assert.equal(m.pick?.id, id); // a refused choice changes nothing
  aim(m, [["a", "+4"], ["c", 7]]); // two others may trade
  assert.deepEqual(hand(m, "a"), [9, 7]);
  assert.deepEqual(hand(m, "c"), ["+4", 5]);
  assert.equal(m.turn, "c");
});

test("a swap with one possible trade is made, and with none it is thrown away", () => {
  const one = match([5, 7, "swap"]);
  one.draw("b");
  assert.deepEqual([hand(one, "a"), hand(one, "b")], [[5], [7]]);
  const none = match(["fuse", 7, "swap"]);
  none.draw("b");
  assert.equal(last(none, "discard")?.why, "nobody");
  assert.equal(none.turn, "a");
});

test("a repeat made by a swap blows a fuse, unless one is held", () => {
  const m = match([5, 7, 9, 5, "swap"]);
  m.draw("b"); // b: 5, 9
  m.draw("a"); // a: 7, 5
  m.draw("b");
  aim(m, [["b", 9], ["a", 5]]); // b: 5, 5; a: 7, 9
  assert.equal(m.player("b").status, "blown");
  assert.deepEqual(hand(m, "a"), [7, 9]);
  assert.equal(m.turn, "a");

  const saved = match(["fuse", 7, 5, 5, 9, 3, "swap"]);
  saved.draw("b"); // b: fuse, 5
  saved.draw("a"); // a: 7, 5
  saved.draw("b"); // b: fuse, 5, 9
  saved.draw("a"); // a: 7, 5, 3
  saved.draw("b");
  aim(saved, [["b", 9], ["a", 5]]);
  assert.equal(saved.player("b").status, "in");
  assert.deepEqual(hand(saved, "b"), [5]);
});

test("losing Lucky 13 in a trade can leave two 13s behind", () => {
  const m = match(["l13", 13, 5, "swap"]);
  m.draw("b"); // b: 13 lucky, 5
  m.draw("a");
  aim(m, [["b", "l13"], ["a", 13]]);
  assert.equal(m.player("b").status, "in"); // 13, 5
  assert.equal(m.player("a").status, "in"); // lucky 13
  const n = match(["l13", 13, 13, 4, "swap"], ["a", "b"]);
  n.draw("b"); // b: lucky 13, 13
  n.draw("a"); // a: 13, 4
  n.draw("b");
  aim(n, [["b", "l13"], ["a", 13]]); // b: 13, 13
  assert.equal(n.player("b").status, "blown");
});

test("a steal takes from others, a banked player included, and not a second fuse", () => {
  const m = match(["fuse", "fuse", 7, 5, 6, "steal"], ["a", "b", "c"]);
  m.draw("b"); // b: fuse, 5
  m.draw("c"); // c: fuse, 6
  m.bank("a");
  m.draw("b");
  assert.deepEqual(spots(m), ["a:7", "c:6"]);
  aim(m, [["a", 7]]);
  assert.deepEqual(hand(m, "b"), ["fuse", 5, 7]);
  assert.equal(score(m.player("a")), 0);
  assert.equal(m.player("a").status, "banked");

  const repeat = match([5, 5, "steal"]);
  repeat.draw("b"); // the only card there is to take
  assert.equal(repeat.pick, null);
  assert.equal(repeat.player("b").status, "blown");
});

test("a seventh number that was stolen ends the round", () => {
  const m = match([1, 12, 2, 11, 3, 10, 4, 9, 5, 8, 6, 7, "steal"]);
  while (m.turn && !m.pick) m.draw(m.turn);
  assert.equal(m.pick?.by, "b"); // both hold six
  aim(m, [["a", 12]]);
  assert.equal(last(m, "seven")?.player, "b");
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 21 + 12 + 15);
  assert.equal(m.player("a").gain, 11 + 10 + 9 + 8 + 7);
});

test("a discard removes any face-up card, your own included, but not from a blown hand", () => {
  const m = match(["fuse", 7, 9, "-8", 7, 4, "toss"], ["a", "b", "c"]);
  m.draw("b"); // -8
  aim(m, "b");
  m.draw("c"); // blown
  m.draw("a"); // 4
  m.draw("b");
  assert.deepEqual(spots(m), ["a:9", "a:4", "b:fuse", "b:-8"]);
  aim(m, [["b", "-8"]]);
  assert.deepEqual(hand(m, "b"), ["fuse"]);
});

// ---------- the odd numbers ----------

test("Unlucky 7 never blows a fuse, but only it and a fuse stay; then it counts as a 7", () => {
  const m = match(["fuse", 3, 7, 4, "+8", 5, "u7", 6, 7, 1]);
  m.draw("b"); // 7
  m.draw("a"); // 4
  m.draw("b"); // +8
  m.draw("a"); // 5
  m.draw("b"); // u7
  assert.deepEqual(hand(m, "b"), ["fuse", "u7"]);
  assert.equal(score(m.player("b")), 7);
  m.draw("a"); // 6
  m.draw("b"); // 7: a repeat now
  assert.deepEqual(hand(m, "b"), ["u7"]);
  assert.equal(last(m, "saved")?.card, 7);
});

test("Lucky 13 allows one pair of 13s, a third blows", () => {
  const m = match([13, 2, "l13", 3, 13]);
  m.draw("b");
  assert.equal(m.player("b").status, "in");
  assert.equal(score(m.player("b")), 26);
  m.draw("a");
  m.draw("b");
  assert.equal(m.player("b").status, "blown");
});

test("Blackout: no banking, and zero unless seven are lit", () => {
  const m = match(["z0", 12, 1, 2, 3, 4, 5, 6]);
  assert.throws(() => m.bank("b"), /cannot_bank/);
  m.draw("b");
  assert.equal(score(m.player("b")), 0);
  m.bank("a");
  for (let i = 0; i < 5; i++) m.draw("b");
  assert.equal(m.phase, "roundEnd");
  assert.equal(m.player("b").gain, 21 + 15);

  const repeat = match([0, 12, "z0"]);
  repeat.draw("b"); // a second 0
  assert.equal(repeat.player("b").status, "blown");
});

// ---------- slow players and leavers ----------

test("auto() throws away a card nobody aims, then banks", () => {
  const m = match([5, 7, "lock"]);
  m.draw("b");
  m.auto();
  assert.equal(last(m, "discard")?.why, "late");
  assert.equal(m.player("b").status, "in");
  assert.equal(m.turn, "a");
  m.auto();
  m.auto();
  assert.equal(m.phase, "roundEnd");
  assert.deepEqual(m.players.map((p) => p.gain), [7, 5]);
});

test("auto() never gets stuck: a card choice, no cards at all, or a Blackout", () => {
  const swap = match([5, 7, 9, 3, "swap"]);
  swap.draw("b");
  swap.draw("a");
  swap.draw("b");
  swap.auto();
  assert.equal(swap.pick, null);
  assert.equal(swap.turn, "a");

  const empty = match(["fuse", 7]);
  empty.auto();
  assert.equal(empty.player("b").status, "banked");
  assert.equal(empty.player("b").cards.length, 1);
  assert.equal(empty.turn, "a");

  const dark = match(["z0", 7, 9, 2]);
  dark.draw("b");
  dark.bank("a");
  dark.auto();
  assert.equal(dark.phase, "roundEnd");
  assert.equal(dark.player("b").gain, 0);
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
  assert.equal(m.player("b").cards.length, 0);
});

test("leaving in the middle of a choice: the card goes, and nobody waits for it", () => {
  const m = match([5, 7, 9, "surge", "swap", "-4", 1, 3], ["a", "b", "c"]);
  m.draw("b");
  aim(m, "c"); // c holds back a swap and a -4
  assert.equal(m.pick?.by, "c");
  m.remove("c");
  assert.equal(m.pick, null);
  assert.equal(last(m, "discard")?.why, "left");
  assert.equal(m.turn, "a");

  // The one it could be aimed at leaves: what is left is no longer a choice.
  const n = match([5, 7, 9, "-4"], ["a", "b", "c"]);
  n.bank("b");
  n.draw("c");
  assert.deepEqual(targets(n), ["a", "b", "c"]);
  n.remove("a");
  assert.deepEqual(targets(n), ["b", "c"]);
  n.remove("b");
  assert.equal(n.pick, null);
  assert.deepEqual(hand(n, "c"), [7, "-4"]);
});

// ---------- whole games ----------

test("the game ends when one player leads at or past the target", () => {
  const m = match([12, 11], ["a", "b"], 10);
  m.bank("b");
  m.bank("a");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");
  assert.throws(() => m.startRound(), /game_over/);
});

/** Applies the notes to an empty table, as the browser does, so that they must tell the whole story. */
function replay(m: Match) {
  const hands = new Map<string, Map<number, Card>>(m.players.map((p) => [p.id, new Map()]));
  for (const n of m.notes) {
    const of = (id: string) => hands.get(id)!;
    if (n.kind === "draw" && n.k) of(n.player).set(n.k, n.card);
    if (n.kind === "use" && n.k) of(n.target).set(n.k, n.card);
    if (n.kind === "saved") [n.keys[1], n.fuse].forEach((k) => of(n.player).delete(k));
    if (n.kind === "wipe") n.keys.forEach((k) => of(n.player).delete(k));
    if (n.kind === "toss" || n.kind === "steal") of(n.from.player).delete(n.from.k);
    if (n.kind === "steal") of(n.player).set(n.from.k, n.from.v);
    if (n.kind === "swap") for (const [x, y] of [[n.a, n.b], [n.b, n.a]]) (of(x.player).delete(x.k), of(y.player).set(x.k, x.v));
  }
  return hands;
}

test("random games with shuffled decks finish; all 125 cards are accounted for at every step", () => {
  let seed = 7;
  const roll = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n); // the same moves every run
  const used = new Set<string>();
  for (let game = 0; game < 400; game++) {
    const ids = Array.from({ length: 2 + (game % 7) }, (_, i) => `p${i}`);
    const m = new Match(ids, 200);
    const gone = new Set<string>();
    let steps = 0;
    while (m.phase !== "gameOver") {
      assert.ok(++steps < 8000, "a game that never ends");
      const pick = m.pick;
      if (m.phase === "roundEnd") m.startRound();
      else if (roll(60) === 0 && ids.length - gone.size > 2) {
        const leaver = ids.filter((id) => !gone.has(id))[roll(ids.length - gone.size)];
        gone.add(leaver);
        m.remove(leaver);
      } else if (roll(25) === 0) m.auto();
      else if (pick?.kind === "player") m.choose(pick.by, { id: pick.id, to: pick.targets[roll(pick.targets.length)].id });
      else if (pick) {
        const a = pick.cards[roll(pick.cards.length)];
        const rest = pick.cards.filter((c) => c.player !== a.player);
        m.choose(pick.by, { id: pick.id, cards: pick.kind === "swap" ? [a.k, rest[roll(rest.length)].k] : [a.k] });
      } else if (roll(3) || !canBank(m.player(m.turn!))) m.draw(m.turn!);
      else m.bank(m.turn!);

      for (const n of m.notes) used.add(n.kind);
      const inner = m as unknown as { deck: Card[]; discards: Card[]; queue: { type: string; card?: Card; held?: Card[] }[] };
      const waiting = inner.queue.flatMap((t) => (t.type === "pick" ? [t.card!] : (t.held ?? [])));
      const all = [...inner.deck, ...inner.discards, ...waiting, ...m.players.flatMap((p) => p.cards.map((c) => c.v))];
      assert.deepEqual(all.map(String).sort(), fullDeck().map(String).sort(), `game ${game}, step ${steps}`);
      const stuck = (p: Player) => (p.status === "in" || p.status === "banked") && twins(p.cards.map((c) => c.v));
      assert.ok(!m.players.some(stuck), "a repeat that nobody noticed");
      if (m.phase === "playing") assert.ok(m.waitingFor && !gone.has(m.waitingFor), "nobody to wait for");
      if (m.notes[0].kind === "round") {
        const shown = replay(m);
        for (const p of m.players) assert.deepEqual([...shown.get(p.id)!.keys()].sort(), p.cards.map((c) => c.k).sort(), `notes of game ${game}, step ${steps}`);
      }
    }
    assert.ok(m.winner && !gone.has(m.winner));
  }
  assert.deepEqual([...used].sort(), ["bank", "blown", "discard", "draw", "round", "saved", "seven", "shuffle", "steal", "swap", "toss", "use", "wait", "wipe"]);
});
