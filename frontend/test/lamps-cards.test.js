// Seven Lamps in the browser, without a browser (ADR-0033): faces, words, and the replay of the server's notes.
import test from "node:test";
import assert from "node:assert/strict";
import { ACTION_IDS, BOOSTS, DRAINS, askFor, cardName, headline, kindOf, label, lampsOf, moodOf, noteHead, noteLine, pillOf, practiceDraw, practiceRisk, practiceStatus, preview, step, tableOf } from "../js/lamps-cards.js";
import { cardPicture, glowOf } from "../js/lamps-art.js";
import * as server from "../../backend/src/lamps.ts";

const name = (id) => ({ a: "Dita", b: "Bimo" })[id];
const hand = (...cards) => cards.map((v, i) => ({ k: i + 1, v }));

test("every card in the server's deck has a kind, a name, a light and four faces", () => {
  assert.deepEqual([BOOSTS, DRAINS, ACTION_IDS].map((l) => [...l].sort()), [server.BOOSTS, server.DRAINS, Object.keys(server.ACTIONS)].map((l) => [...l].sort()));
  for (const card of new Set(server.fullDeck())) {
    const kind = kindOf(card);
    assert.ok(kind, String(card));
    assert.ok(cardName(card) && label(card) && !/undefined|NaN/.test(cardName(card) + label(card)), String(card));
    assert.match(glowOf(card), /^#[0-9a-f]{6}$/, String(card));
    const faces = [cardPicture(card, true), cardPicture(card, false), cardPicture(card, true, true), cardPicture(card, false, true)];
    assert.equal(new Set(faces).size, 4); // lit and dark, whole and compact
    for (const face of faces) {
      assert.match(face, /^data:image\/svg\+xml/);
      assert.doesNotMatch(decodeURIComponent(face), /undefined|NaN|href="http/, String(card));
    }
  }
  assert.match(cardPicture("back"), /^data:image\/svg\+xml/);
});

/** What the server would send to the first player (backend/src/arcade.ts, `view`). */
const snapshot = (m) => ({
  you: m.players[0].id,
  phase: m.phase,
  turn: m.turn,
  pick: m.pick,
  storm: m.storm,
  deck: m.deckCount,
  notes: m.notes.slice(-48),
  players: m.players.map((p) => ({ id: p.id, name: p.id, status: p.status, cards: p.cards.map((c) => ({ ...c })), total: p.total, ...m.ending(p), points: server.score(p), canBank: server.canBank(p) })),
});

test("replaying the notes of any move ends at the server's own table, and every note has its words", () => {
  let seed = 11;
  const roll = (n) => ((seed = (seed * 48271) % 2147483647), seed % n);
  const seen = new Set();
  for (let game = 0; game < 120; game++) {
    const m = new server.Match(Array.from({ length: 2 + (game % 7) }, (_, i) => `p${i}`), 200);
    let table = tableOf(snapshot(m));
    let seq = m.notes.at(-1).seq;
    for (let move = 0; m.phase !== "gameOver" && move < 3000; move++) {
      const { pick } = m;
      if (m.phase === "roundEnd") m.startRound();
      else if (roll(25) === 0) m.auto();
      else if (pick?.kind === "player") m.choose(pick.by, { id: pick.id, to: pick.targets[roll(pick.targets.length)].id });
      else if (pick) {
        const a = pick.cards[roll(pick.cards.length)];
        const rest = pick.cards.filter((c) => c.player !== a.player);
        m.choose(pick.by, { id: pick.id, cards: pick.kind === "swap" ? [a.k, rest[roll(rest.length)].k] : [a.k] });
      } else if (roll(3) || !server.canBank(m.player(m.turn))) m.draw(m.turn);
      else m.bank(m.turn);

      const state = snapshot(m);
      const fresh = state.notes.filter((n) => n.seq > seq);
      seq = state.notes.at(-1).seq;
      for (const n of fresh) {
        step(table, n);
        seen.add(n.kind);
        for (const you of ["p0", n.player]) {
          const words = JSON.stringify([noteLine(n, (id) => id, you), noteHead(n, (id) => id, you)]);
          assert.doesNotMatch(words, /undefined|NaN/, JSON.stringify(n));
        }
      }
      const then = tableOf(state);
      const shape = (t) => ({ deck: t.deck, last: t.last, players: t.players.map(({ id, status, points, cards, locked, twins }) => ({ id, status, points, cards, locked, twins })) });
      if (fresh.length < 48) assert.deepEqual(shape(table), shape(then), `game ${game}, move ${move}: ${JSON.stringify(fresh)}`);
      table = then;
      assert.doesNotMatch(JSON.stringify([headline(state), ...then.players.map((p) => pillOf(p, then.storm))]), /undefined|NaN/);
    }
  }
  for (const kind of ["round", "shuffle", "draw", "wait", "blown", "saved", "wipe", "bank", "use", "swap", "steal", "toss", "discard", "seven"]) assert.ok(seen.has(kind), `never saw ${kind}`);
});

test("event lines speak to the reader as you", () => {
  const line = (n) => noteLine(n, name, "b")?.text;
  assert.equal(line({ kind: "draw", player: "a", card: 7, k: 1 }), undefined); // it is seen, not told
  assert.equal(line({ kind: "blown", player: "b", card: 10, keys: [1, 2] }), "A second 10 blew your fuse");
  assert.equal(line({ kind: "use", player: "a", target: "b", card: "lock", was: 9 }), "Dita used Lock on you");
  assert.equal(line({ kind: "use", player: "a", target: "a", card: "surge", was: 9 }), "Dita used Surge on themselves");
  assert.equal(line({ kind: "swap", player: "b", a: { v: 9 }, b: { v: "-4" } }), "You swapped 9 and −4");
  assert.equal(line({ kind: "steal", player: "a", from: { player: "b", k: 1, v: "x2" } }), "Dita stole ×2 from you");
  assert.equal(line({ kind: "bank", player: "a", points: 12, why: "late" }), "Time ran out: Dita banked 12");
});

test("the headline says whose move it is, and a swap asks twice", () => {
  const state = { you: "a", turn: "a", pick: null, storm: null, notes: [], players: [{ id: "a", name: "Dita", status: "in", points: 5, canBank: true, cards: hand(5) }, { id: "b", name: "Bimo", status: "in", points: 0, cards: [] }] };
  assert.equal(headline(state).title, "Your turn");
  assert.equal(headline({ ...state, turn: "b" }).title, "Bimo’s turn");
  const pick = { id: 1, card: "swap", by: "a", kind: "swap", cards: [] };
  assert.deepEqual([headline({ ...state, turn: null, pick }).title, headline({ ...state, turn: null, pick }).detail], ["You drew Swap", "Tap the first card."]);
  assert.match(headline({ ...state, turn: null, pick }, { v: 9 }).detail, /Trade the 9/);
  assert.equal(headline({ ...state, turn: null, pick: { ...pick, by: "b" } }).title, "Bimo drew Swap");
  for (const card of [...DRAINS, ...ACTION_IDS]) assert.ok(askFor(card), String(card));
});

test("a target shows what the card would do to it", () => {
  assert.equal(preview("-8", { now: 33, then: 25 }, []).text, "33 → 25");
  assert.equal(preview("lock", { now: 14, then: 14 }, hand(5, 9)).text, "2 lamps, 14");
  assert.equal(preview("lock", { now: 5, then: 5 }, hand(5, "+2")).text, "1 lamp, 5");
});

test("lamps, pills and faces follow the hand", () => {
  const p = { id: "a", status: "in", points: 20, cards: hand("u7", "l13", "z0", "+4", "fuse") };
  assert.equal(lampsOf(p.cards), 3);
  assert.deepEqual(pillOf(p, null), { text: "3 of 7", tail: " or zero", tone: "z0" });
  assert.equal(pillOf({ ...p, status: "banked", locked: true }, null).text, "Locked 20");
  assert.equal(pillOf(p, { player: "a", card: "over", left: 2 }).text, "Overload, 2 to go");
  assert.equal(moodOf({ ...p, cards: hand(13, 12, 11) }), "nervous");
  assert.equal(moodOf({ ...p, cards: hand(13, 12, 11, "fuse") }), "calm");
});

test("the practice hand draws from what is left of the deck", () => {
  // Always the last card: the thirteens run out, and thirteen of them were all there were.
  let drawn = [];
  for (let i = 0; i < 13; i++) drawn = practiceDraw(drawn, () => 0.999999);
  assert.deepEqual(drawn, Array(13).fill(13));
  assert.equal(practiceDraw(drawn, () => 0.999999).at(-1), 12);
  assert.equal(practiceDraw([], () => 0).at(-1), 0);
});

test("the practice hand is blown by a repeat and ends at seven lamps", () => {
  assert.equal(practiceStatus([3, 9]), "playing");
  assert.equal(practiceStatus([3, 9, 3]), "blown");
  assert.equal(practiceStatus([0, 1, 2, 3, 4, 5, 6]), "seven");
  assert.equal(practiceRisk([0]), 0); // the only plain 0 is in the hand
  assert.equal(practiceRisk([12]), 11 / 91); // 92 number cards, one of them held
});
