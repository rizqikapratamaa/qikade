import { test } from "node:test";
import assert from "node:assert/strict";
import { Arcade, TIMINGS } from "../src/arcade.js";
import { DECKS, LIMIT_MS, SPACES, START_CASH, Tycoon, type CardId, type Dice, type Mode } from "../src/tycoon.js";

/** Dice that fall as written, two at a time, and cards in a chosen order. */
function rigged(rolls: number[], cards: CardId[] = []): Dice {
  const faces = [...rolls];
  return {
    die: () => {
      const face = faces.shift();
      assert.ok(face, "the test ran out of dice");
      return face;
    },
    cards: (ids) => [...cards.filter((c) => ids.includes(c)), ...ids],
  };
}
const game = (rolls: number[], { ids = ["a", "b"], mode = "classic" as Mode, cards = [] as CardId[], now = () => 0 } = {}) => new Tycoon(ids, mode, rigged(rolls, cards), now);
const own = (m: Tycoon, owner: string, ...spots: number[]) => spots.forEach((at) => m.deeds.set(at, { owner, level: 0, mortgaged: false }));

test("the board has 40 spaces, 22 cities in eight colours, and each deck six cards", () => {
  assert.equal(SPACES.length, 40);
  assert.equal(SPACES.filter((s) => s.kind === "city").length, 22);
  assert.equal(SPACES.filter((s) => s.kind === "transport").length, 4);
  assert.equal(SPACES.filter((s) => s.kind === "utility").length, 2);
  assert.equal(DECKS.chance.length, 6);
  assert.equal(DECKS.fund.length, 6);
});

test("landing on a free city offers it; buying ends the turn, and the next visitor pays rent", () => {
  const m = game([1, 2, 1, 2]);
  assert.throws(() => m.roll("b"), /not_your_turn/);
  m.roll("a");
  assert.equal(m.stage, "buy");
  assert.throws(() => m.end("a"), /not_now/);
  m.buy("a");
  assert.equal(m.player("a").cash, START_CASH - 100);
  assert.equal(m.stage, "end");
  m.end("a");
  m.roll("b");
  assert.equal(m.player("b").cash, START_CASH - 8);
  assert.equal(m.player("a").cash, START_CASH - 100 + 8);
  assert.equal(m.stage, "end");
});

test("a full colour set doubles plain rent, houses go up evenly and are sold evenly", () => {
  const m = game([]);
  own(m, "a", 1);
  assert.equal(m.rent(1, 0), 6);
  assert.equal(m.cannotBuild("a", 1), "need_colour_set");
  own(m, "a", 3);
  assert.equal(m.rent(1, 0), 12);
  m.build("a", 1);
  assert.equal(m.rent(1, 0), 30);
  assert.throws(() => m.build("a", 1), /build_evenly/);
  m.build("a", 3);
  m.build("a", 1);
  assert.throws(() => m.sell("a", 3), /build_evenly/);
  assert.throws(() => m.mortgage("a", 3), /sell_houses_first/);
  assert.equal(m.player("a").cash, START_CASH - 150);
  m.sell("a", 1);
  assert.equal(m.player("a").cash, START_CASH - 125);
});

test("a double rolls again, a third one goes to jail, and a double gets out", () => {
  const m = game([3, 3, 4, 4, 1, 1, 1, 2, 2, 2]);
  own(m, "a", 6, 14);
  m.roll("a");
  assert.equal(m.stage, "roll");
  m.roll("a");
  assert.equal(m.player("a").at, 14);
  m.roll("a");
  assert.equal(m.player("a").jail, 1);
  assert.equal(m.player("a").at, 10);
  m.end("a");
  m.roll("b");
  m.buy("b");
  m.end("b");
  m.roll("a");
  assert.equal(m.player("a").jail, 0);
  assert.equal(m.player("a").at, 14);
  assert.equal(m.stage, "end", "leaving jail by a double does not roll again");
});

test("the third miss in jail pays the fee and moves", () => {
  const m = game([1, 2]);
  Object.assign(m.player("a"), { at: 10, jail: 3 });
  own(m, "a", 13);
  m.roll("a");
  assert.equal(m.player("a").jail, 0);
  assert.equal(m.player("a").at, 13);
  assert.equal(m.player("a").cash, START_CASH - 50);
});

test("passing Start pays 200, and the airport card collects it on the way round", () => {
  const m = game([1, 2, 3, 4], { cards: ["flight"] });
  m.player("a").at = 39;
  m.roll("a");
  assert.equal(m.player("a").cash, START_CASH + 200 + 150, "39 to City Fund passes Start, and the card is a bank error");
  const chance = game([3, 4], { cards: ["flight"] });
  chance.player("a").at = 29;
  chance.roll("a");
  assert.equal(chance.player("a").at, 35);
  assert.equal(chance.player("a").cash, START_CASH + 200);
  assert.equal(chance.stage, "buy");
});

test("an auction goes to the highest bid once everyone else is out", () => {
  const m = game([1, 2], { ids: ["a", "b", "c"] });
  m.roll("a");
  m.pass("a");
  assert.equal(m.stage, "auction");
  assert.equal(m.waitingFor, null);
  assert.throws(() => m.bid("b", 5), /bid_too_low/);
  assert.throws(() => m.bid("b", START_CASH + 1), /no_money/);
  m.bid("b", 40);
  assert.throws(() => m.bid("b", 50), /already_highest/);
  m.bid("c", 60);
  m.fold("a");
  m.fold("b");
  assert.equal(m.auction, null);
  assert.deepEqual(m.deeds.get(3), { owner: "c", level: 0, mortgaged: false });
  assert.equal(m.player("c").cash, START_CASH - 60);
  assert.equal(m.turn, "a");
  assert.equal(m.stage, "end");
});

test("an auction nobody bids in leaves the city free", () => {
  const m = game([1, 2]);
  m.roll("a");
  m.pass("a");
  m.auto();
  assert.equal(m.deeds.size, 0);
  assert.equal(m.stage, "end");
});

test("a debt waits until the money is raised, then pays itself", () => {
  const m = game([1, 3]);
  m.player("a").cash = 50;
  own(m, "a", 39);
  m.roll("a"); // income tax, 200
  assert.equal(m.stage, "debt");
  assert.throws(() => m.end("a"), /not_now/);
  m.mortgage("a", 39);
  assert.equal(m.debt, null);
  assert.equal(m.player("a").cash, 50 + 225 - 200);
  assert.equal(m.stage, "end");
});

test("a silent debtor has land mortgaged for them, and goes bankrupt only when that is not enough", () => {
  const rich = game([1, 3]);
  rich.player("a").cash = 0;
  own(rich, "a", 39);
  rich.roll("a");
  rich.auto();
  assert.equal(rich.player("a").bankrupt, false);
  assert.equal(rich.deeds.get(39)!.mortgaged, true);

  const poor = game([1, 3], { ids: ["a", "b", "c"] });
  poor.player("a").cash = 10;
  own(poor, "a", 1);
  poor.roll("a");
  poor.auto();
  assert.equal(poor.player("a").bankrupt, true);
  assert.equal(poor.deeds.size, 0);
  assert.equal(poor.turn, "b");
  assert.equal(poor.phase, "playing");
});

test("going bankrupt to a player hands them everything; a quick game is counted there", () => {
  const m = game([1, 2], { ids: ["a", "b", "c"], mode: "quick" });
  own(m, "b", 3);
  own(m, "a", 5);
  m.deeds.set(3, { owner: "b", level: 5, mortgaged: false });
  m.player("a").cash = 20;
  m.roll("a");
  assert.equal(m.stage, "debt");
  m.giveUp("a");
  assert.equal(m.deeds.get(5)!.owner, "b");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");
});

test("a classic game goes on until one is left; any game is counted when the time is up", () => {
  const m = game([1, 3]);
  m.player("a").cash = 0;
  m.roll("a");
  m.giveUp("a");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");

  let at = 0;
  const timed = game([1, 2], { now: () => at });
  timed.roll("a");
  timed.buy("a");
  at = LIMIT_MS;
  timed.end("a");
  assert.equal(timed.phase, "gameOver");
  assert.equal(timed.winner, "a");
});

test("trades change hands only when the other side says yes", () => {
  const m = game([]);
  own(m, "a", 1);
  own(m, "b", 6);
  assert.throws(() => m.trade("a", { to: "b", give: [6], get: [], cash: 0 }), /bad_trade/);
  assert.throws(() => m.trade("a", { to: "a", give: [1], get: [], cash: 0 }), /bad_trade/);
  assert.throws(() => m.trade("a", { to: "b", give: [1], get: [6], cash: START_CASH + 1 }), /bad_trade/);
  assert.throws(() => m.trade("a", { to: "b", give: "1", get: [6], cash: 0 }), /bad_trade/);
  m.trade("a", { to: "b", give: [1], get: [6], cash: 100 });
  assert.equal(m.waitingFor, "b");
  assert.throws(() => m.roll("a"), /not_now/);
  assert.throws(() => m.answer("a", true), /not_your_offer/);
  m.answer("b", true);
  assert.equal(m.deeds.get(1)!.owner, "b");
  assert.equal(m.deeds.get(6)!.owner, "a");
  assert.equal(m.player("a").cash, START_CASH - 100);
  m.trade("a", { to: "b", give: [6], get: [], cash: 0 });
  m.auto();
  assert.equal(m.deeds.get(6)!.owner, "a", "no answer is a no");
});

test("a player who leaves gives their land back, and the last one left wins", () => {
  const m = game([1, 2], { ids: ["a", "b", "c"] });
  m.roll("a");
  m.buy("a");
  m.remove("a");
  assert.equal(m.deeds.size, 0);
  assert.equal(m.turn, "b");
  assert.equal(m.phase, "playing");
  m.remove("c");
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "b");
});

test("a table left alone plays itself to the end without getting stuck", () => {
  for (let run = 0; run < 40; run++) {
    let at = 0;
    const m = new Tycoon(["a", "b", "c", "d"], run % 2 ? "quick" : "classic", undefined, () => at);
    let steps = 0;
    while (m.phase === "playing") {
      if (m.stage === "buy" && steps % 3) m.player(m.turn).cash >= 100 ? (m.auction ?? tryBuy(m)) : m.auto();
      else m.auto();
      at += 5000;
      assert.ok(++steps < 5000, "stuck");
      for (const p of m.players) assert.ok(Number.isInteger(p.cash) && p.cash >= 0, `cash ${p.cash}`);
    }
    assert.ok(m.winner);
  }
});
function tryBuy(m: Tycoon) {
  const price = (SPACES[m.player(m.turn).at] as { price: number }).price;
  if (m.player(m.turn).cash >= price) m.buy(m.turn);
  else m.auto();
}

test("a room plays the game it was opened for, and its clock moves on for silent players", async () => {
  const arcade = new Arcade({ ...TIMINGS, awayMs: 10, auctionOpenMs: 10, unusedMs: 5000 }, undefined, rigged([1, 2, 1, 2, 2, 3]));
  const host = arcade.create("a", 0, "", "tycoon");
  assert.equal(host.game, "tycoon");
  const guest = arcade.join(host.code, "b", 1);
  const { room, seat } = arcade.enter(host.code, host.token);
  assert.throws(() => arcade.act(room, seat, "draw", undefined), /bad_action|not_started/);
  arcade.act(room, seat, "mode", "quick");
  assert.throws(() => arcade.act(room, arcade.enter(host.code, guest.token).seat, "mode", "classic"), /host_only/);
  arcade.act(room, seat, "start", undefined);
  await new Promise((r) => setTimeout(r, 70));
  const view = arcade.snapshot(room, seat) as { game: string; mode: string; players: { at: number }[]; notes: { kind: string }[] };
  assert.equal(view.game, "tycoon");
  assert.equal(view.mode, "quick");
  assert.ok(view.notes.some((n) => n.kind === "auction"));
  arcade.close();
});

test("a World Tycoon room seats six", () => {
  const arcade = new Arcade();
  const host = arcade.create("p1", 0, "", "tycoon");
  for (let i = 2; i <= 6; i++) arcade.join(host.code, `p${i}`, 0);
  assert.throws(() => arcade.join(host.code, "p7", 0), /room_full/);
  arcade.close();
});
