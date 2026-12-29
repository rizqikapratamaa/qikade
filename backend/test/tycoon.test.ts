import { test } from "node:test";
import assert from "node:assert/strict";
import { Arcade, TIMINGS } from "../src/arcade.js";
import { think } from "../src/bots.js";
import { BOARD, CARDS, CITIES, REGIONS, RULES, SPACES, TOUR_ROUNDS, Tycoon, type CardId, type Dice, type EVENTS } from "../src/tycoon.js";

/** Dice that fall as written; everything picked at random is the first of its list unless asked for. */
function rigged(rolls: number[] = [], picks: unknown[] = []): Dice {
  const faces = [...rolls];
  const wanted = [...picks];
  return {
    die: () => {
      const face = faces.shift();
      assert.ok(face, "the test ran out of dice");
      return face;
    },
    pick: (list) => {
      const i = list.indexOf(wanted[0] as never);
      return i < 0 ? list[0] : (wanted.shift(), list[i]);
    },
  };
}

/** A table with no cities dealt and no events, so that each test sets up its own. */
function table(rolls: number[] = [], ids = ["a", "b"]) {
  const m = new Tycoon(ids, rigged(rolls));
  m.deeds.clear();
  for (const p of m.players) p.cash = 1200;
  m.now = m.next = null;
  return m;
}
const own = (m: Tycoon, owner: string, ...spots: number[]) => spots.forEach((at) => m.deeds.set(at, { owner, level: 0, shares: [] }));
const kinds = (m: Tycoon) => m.notes.map((n) => n.kind);
/** Roll, and go by the given number. */
function move(m: Tycoon, id: string, steps: number) {
  if (m.ask!.kind === "first") m.first(id, 0);
  else m.roll(id);
  m.choose(id, steps);
}

test("the board is a square of 24: four corners and twenty cities in eight regions", () => {
  assert.equal(SPACES.length, BOARD);
  assert.equal(SPACES.filter((s) => s.kind === "city").length, 20);
  assert.equal(CITIES.length, 20);
  assert.equal(REGIONS.length, 8);
  assert.deepEqual([0, 6, 12, 18].map((at) => SPACES[at].kind), ["station", "airport", "festival", "customs"]);
});

test("the opening deal: the same number of cities each, never two of one region, and paid for", () => {
  for (let run = 0; run < 50; run++) {
    const ids = ["a", "b", "c", "d", "e", "f"].slice(0, 2 + (run % 5));
    const m = new Tycoon(ids);
    ids.forEach((id, i) => {
      const mine = m.cities(id);
      assert.equal(mine.length, RULES.deal[ids.length]);
      assert.equal(new Set(mine.map((at) => (SPACES[at] as { region: number }).region)).size, mine.length);
      const paid = mine.reduce((n, at) => n + (SPACES[at] as { price: number }).price, 0);
      // The first turn may already have paid a later seat nothing more than its bonus.
      assert.equal(m.player(id).cash, RULES.start + RULES.seatBonus[ids.length] * i - paid);
      assert.equal(m.worth(id), m.player(id).cash + paid);
    });
  }
});

test("the die: one, the other, or both; a double offers the number and twice it", () => {
  const m = table([2, 5]);
  assert.throws(() => m.roll("b"), /not_your_turn/);
  m.roll("a");
  assert.deepEqual(m.ask, { kind: "die", player: "a", options: [2, 5, 7] });
  assert.throws(() => m.choose("a", 6), /bad_value/);
  m.choose("a", 7);
  assert.equal(m.player("a").at, 7);

  const d = table([3, 3]);
  d.roll("a");
  assert.deepEqual((d.ask as { options: number[] }).options, [3, 6]);
});

test("a free city may be bought; turning it down puts it up for auction for everybody", () => {
  const m = table([3, 4]);
  move(m, "a", 3);
  assert.deepEqual(m.ask, { kind: "buy", player: "a", space: 3, cost: 160 });
  m.buy("a", true);
  assert.equal(m.deeds.get(3)!.owner, "a");
  assert.equal(m.player("a").cash, 1200 - 160);

  const n = table([3, 4]);
  move(n, "a", 4);
  n.buy("a", false);
  assert.equal(n.auction!.space, 4);
  assert.equal(n.auction!.min, 90); // half of 170, to the ten
  assert.throws(() => n.bid("b", 80), /bid_too_low/);
  assert.throws(() => n.bid("b", 1300), /no_money/);
  n.bid("b", 90);
  assert.throws(() => n.bid("b", 100), /not_now/);
  assert.throws(() => n.bid("a", 90), /bid_too_low/);
  n.bid("a", 110);
  n.fold("b");
  assert.equal(n.auction, null);
  assert.equal(n.deeds.get(4)!.owner, "a");
  assert.equal(n.player("a").cash, 1200 - 110);
  assert.ok(kinds(n).includes("won"));
});

test("rent goes to the owner, a tenth to each share, and the landmark is one a region", () => {
  const m = table([3, 4], ["a", "b", "c"]);
  own(m, "b", 3, 4);
  m.deeds.get(3)!.shares = ["c"];
  move(m, "a", 3);
  const rent = 60; // 35% of 160, to the ten
  assert.equal(m.player("a").cash, 1200 - rent);
  assert.equal(m.player("c").cash, 1200 + 10);
  assert.equal(m.player("b").cash, 1200 + rent - 10);

  m.deeds.get(3)!.level = 2;
  m.deeds.get(4)!.level = 2;
  assert.ok(m.canUpgrade(3, "b"));
  m.marks[1] = "b";
  assert.ok(!m.canUpgrade(4, "b"), "one landmark a region");
  m.marks[1] = null;
  m.deeds.delete(4);
  assert.ok(!m.canUpgrade(3, "b"), "a landmark needs two cities of its region");
});

test("events, the festival flag and the cap change the rent", () => {
  const m = table();
  own(m, "a", 1);
  assert.equal(m.rent(1), 50);
  m.now = { kind: "boom", region: 0 };
  assert.equal(m.rent(1), 110);
  m.now = { kind: "storm", region: 0 };
  assert.equal(m.rent(1), 30);
  assert.ok(!m.canUpgrade(1, "a"), "nothing is built in a storm");
  m.now = null;
  m.flag = 1;
  assert.equal(m.rent(1), 110);
  m.deeds.get(1)!.level = 3;
  m.player("a").craze = 1;
  assert.equal(m.rent(1), RULES.cap);
});

test("short of money: sell at half; still short, the bank starts you again and the score pays", () => {
  const m = table([3, 4]);
  own(m, "a", 1);
  own(m, "b", 3);
  m.deeds.get(3)!.level = 2;
  m.player("a").cash = 20;
  m.player("a").cards = ["grant"];
  move(m, "a", 3);
  assert.deepEqual(m.ask, { kind: "sell", player: "a", owed: m.rent(3) - 20 });
  assert.throws(() => m.sell("a", 3), /not_yours/);
  m.sell("a", 1);
  const p = m.player("a");
  assert.equal(p.busts, 1);
  assert.equal(p.cash, RULES.grant);
  assert.equal(p.at, 0);
  assert.equal(m.cities("a").length, 0);
  assert.equal(m.worth("a"), RULES.grant - RULES.penalty);
  assert.equal(m.phase, "playing", "nobody is out");
});

test("shares are asked for without holding up the turn; the two with the least get in", () => {
  const m = table([3, 4, 1, 2], ["a", "b", "c", "d"]);
  m.player("b").cash = 2000;
  m.player("c").cash = 900;
  m.player("d").cash = 1000;
  move(m, "a", 3);
  m.buy("a", true);
  assert.equal(m.share!.space, 3);
  assert.throws(() => m.invest("a", true), /not_now/);
  m.invest("b", true);
  m.invest("c", true);
  // The turn goes on meanwhile; only its end waits for the one who has not said.
  assert.equal(m.ask!.kind, "upgrade");
  m.upgrade("a", -1);
  assert.equal(m.turn, "a");
  assert.equal(m.ask!.kind, "shares");
  assert.throws(() => m.invest("c", true), /not_now/);
  m.invest("d", true);
  assert.deepEqual(m.deeds.get(3)!.shares, ["c", "d"]);
  assert.equal(m.turn, "b");
  const cost = m.shareCost(3, "c");
  assert.equal(m.player("c").cash, 900 - cost);
  assert.equal(m.player("a").cash, 1200 - 160 + cost * 2);
});

test("a trade changes hands at any time, only when the other side says yes", () => {
  const m = table();
  own(m, "a", 1);
  own(m, "b", 3);
  const offer = { to: "b", give: [1], get: [3], cash: 100 };
  assert.throws(() => m.offer("a", { ...offer, give: [3] }), /bad_trade/);
  assert.throws(() => m.offer("a", { ...offer, cash: 5000 }), /bad_trade/);
  assert.throws(() => m.offer("a", { ...offer, give: [], get: [] }), /bad_trade/);
  assert.throws(() => m.offer("a", { ...offer, to: "a" }), /bad_trade/);
  m.offer("a", offer);
  assert.equal(m.turn, "a", "the turn goes on");
  const id = m.trades[0].id;
  assert.throws(() => m.answer("a", { id, yes: true }), /not_your_offer/);
  m.answer("b", { id, yes: true });
  assert.equal(m.deeds.get(1)!.owner, "b");
  assert.equal(m.deeds.get(3)!.owner, "a");
  assert.equal(m.player("a").cash, 1100);
  assert.equal(m.player("b").cash, 1300);
  m.offer("b", { to: "a", give: [1], get: [], cash: 0 });
  m.offer("b", { to: "a", give: [1], get: [], cash: 0 });
  m.offer("b", { to: "a", give: [1], get: [], cash: 0 });
  assert.throws(() => m.offer("b", { to: "a", give: [1], get: [], cash: 0 }), /too_many_offers/);
  assert.equal(m.trades.length, 1, "a new offer takes the place of the old");
});

test("the next world event is known one round ahead, and last place picks a bonus card", () => {
  const picks: (CardId | (typeof EVENTS)[number])[] = ["wind", "grant", "halfbuild"];
  const m = new Tycoon(["a", "b", "c"], rigged(Array(400).fill(1), picks));
  assert.equal(m.now, null);
  assert.equal(m.next!.kind, "wind");
  let bonus = null;
  while (m.round === 1) m.auto();
  for (let i = 0; i < 10 && !bonus; i++) {
    if (m.ask!.kind === "bonus") bonus = m.ask;
    else m.auto();
  }
  assert.equal(m.now!.kind, "wind");
  assert.ok(bonus);
  assert.deepEqual((bonus as { cards: CardId[] }).cards, ["grant", "halfbuild"]);
  assert.equal(bonus!.player, m.ranking().at(-1));
});

test("fifteen rounds, then the richest wins; a table left alone gets there", () => {
  for (let run = 0; run < 60; run++) {
    const ids = ["a", "b", "c", "d", "e", "f"].slice(0, 2 + (run % 5));
    const m = new Tycoon(ids);
    let steps = 0;
    while (m.phase === "playing") {
      // Half the tables are played by the computer in every seat, half are left alone.
      const next = run % 2 ? think({ match: m, bots: new Set(ids), fresh: [], claims: [], nameOf: String }) : null;
      if (next) next.act();
      else m.auto();
      assert.ok(++steps < 3000, "stuck");
      for (const p of m.players) assert.ok(Number.isInteger(p.cash) && p.cash >= 0, `cash ${p.cash}`);
      for (const [, d] of m.deeds) assert.ok(d.level >= 0 && d.level <= 3 && d.shares.length <= 2 && !d.shares.includes(d.owner));
      assert.equal(new Set(m.marks.filter((x) => x !== null)).size <= ids.length, true);
    }
    assert.equal(m.round, TOUR_ROUNDS);
    assert.equal(m.history.length, TOUR_ROUNDS + 1);
    assert.equal(m.winner, m.ranking()[0]);
    assert.equal(m.ask, null);
  }
  assert.equal(CARDS.length, 6);
});

test("a player who leaves gives their cities back, and one left alone has won", () => {
  const m = table([3, 4], ["a", "b", "c"]);
  own(m, "a", 1, 2);
  m.deeds.get(2)!.level = 3;
  m.marks[0] = "a";
  move(m, "a", 3);
  m.remove("a");
  assert.equal(m.cities("a").length, 0);
  assert.equal(m.marks[0], null);
  assert.equal(m.turn, "b");
  assert.equal(m.phase, "playing");
  m.remove("c");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");
});

test("a room plays it: its clock moves on for silent players, and offers stay between two", async () => {
  const arcade = new Arcade({ ...TIMINGS, awayMs: 5, auctionOpenMs: 5, shareMs: 5, turnMs: 5, buyMs: 5, beatMs: 0.001, unusedMs: 5000 });
  const host = arcade.create("a", 0, "", "tycoon");
  assert.equal(host.game, "tycoon");
  const guest = arcade.join(host.code, "b", 1);
  arcade.join(host.code, "c", 2);
  const { room, seat } = arcade.enter(host.code, host.token);
  const other = arcade.enter(host.code, guest.token).seat;
  assert.throws(() => arcade.act(room, seat, "roll", undefined), /not_started/);
  assert.throws(() => arcade.act(room, seat, "mode", "quick"), /not_started|bad_action/);
  arcade.act(room, seat, "start", undefined);

  const m = room.match as Tycoon;
  arcade.act(room, seat, "offer", { to: other.id, give: [m.cities(seat.id)[0]], get: [], cash: 0 });
  const third = room.seats[2];
  const trades = (s: typeof seat) => (arcade.snapshot(room, s) as unknown as { trades: unknown[] }).trades.length;
  assert.equal(trades(seat), 1);
  assert.equal(trades(other), 1);
  assert.equal(trades(third), 0);

  await new Promise((r) => setTimeout(r, 120));
  const view = arcade.snapshot(room, seat) as unknown as { game: string; round: number; players: unknown[]; prices: object };
  assert.equal(view.game, "tycoon");
  assert.equal(view.players.length, 3);
  assert.ok(m.turns > 1, "the clock moved the game on");
  arcade.close();
});

test("a World Tycoon room seats six", () => {
  const arcade = new Arcade();
  const host = arcade.create("p1", 0, "", "tycoon");
  for (let i = 2; i <= 6; i++) arcade.join(host.code, `p${i}`, 0);
  assert.throws(() => arcade.join(host.code, "p7", 0), /room_full/);
  arcade.close();
});
