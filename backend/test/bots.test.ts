import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import { Arcade, GAMES, TIMINGS, type Game } from "../src/arcade.js";
import { BOT_NAMES, ludoTime, repeatRisk, think, type Claims } from "../src/bots.js";
import { Match, type Card } from "../src/lamps.js";
import { Ludo } from "../src/ludo.js";
import { Poker } from "../src/poker.js";
import { Tycoon } from "../src/tycoon.js";
import { Wolf } from "../src/wolf.js";

/** A page that is connected, and everything it was sent. */
function page() {
  const events: any[] = [];
  const res = Object.assign(new EventEmitter(), {
    writableLength: 0,
    write: (text: string) => (text.startsWith("data: ") && events.push(JSON.parse(text.slice(6))), true),
    end: () => {},
    destroy: () => {},
  });
  return { res: res as unknown as ServerResponse, events };
}
const fast = { ...TIMINGS, beatMs: 0.01, turnMs: 60_000, candleMs: 60_000 };

function open(game: Game, timings = fast) {
  const arcade = new Arcade(timings);
  const me = arcade.create("Raka", 0, "ip", game, true);
  const { room, seat } = arcade.enter(me.code, me.token);
  const line = page();
  arcade.attach(room, seat, line.res);
  const act = (type: string, value?: unknown) => arcade.act(room, seat, type, value);
  return { arcade, room, seat, line, act, me };
}
const until = async (ok: () => boolean, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("never happened");
    await new Promise((r) => setTimeout(r, 2));
  }
};

test("a room against the computer is ready to start in every game", () => {
  for (const game of GAMES) {
    const { arcade, room, act, line } = open(game);
    assert.ok(room.seats.length > 2, game);
    assert.equal(room.seats.filter((s) => !s.bot).length, 1);
    assert.equal(new Set(room.seats.map((s) => s.name)).size, room.seats.length);
    act("start");
    assert.notEqual(room.match, null);
    const shown = line.events.at(-1).players;
    assert.equal(shown.filter((p: any) => p.bot && p.connected).length, room.seats.length - 1);
    arcade.close();
  }
});

test("the host seats computer players and sends them away; people always find a chair", () => {
  const { arcade, room, seat, act, me } = open("ludo");
  act("bots", 1);
  assert.equal(room.seats.length, 2);
  act("bots", 4);
  assert.equal(room.seats.length, 4, "never more than the table holds");
  for (const bad of [-1, 9, 1.5, "2", null]) assert.throws(() => act("bots", bad), /bad_value/);
  // The computer moves to another colour when a person wants its own.
  act("colour", 2);
  assert.deepEqual(room.seats.map((s) => s.color).sort(), [0, 1, 2, 3]);

  const dita = arcade.join(me.code, "Dita", 1);
  assert.equal(room.seats.length, 4);
  assert.equal(room.seats.filter((s) => s.bot).length, 2);
  const at = arcade.enter(me.code, dita.token);
  assert.throws(() => arcade.act(at.room, at.seat, "bots", 0), /host_only/);
  // A name the computer uses is free for a person.
  const taken = room.seats.find((s) => s.bot)!.name;
  arcade.join(me.code, taken.toUpperCase(), 1);
  assert.equal(new Set(room.seats.map((s) => s.name.toLowerCase())).size, 4);
  assert.equal(room.seats.filter((s) => s.bot).length, 1);
  arcade.join(me.code, "Bimo", 1);
  assert.throws(() => arcade.join(me.code, "Sari", 1), /room_full/);
  assert.equal(room.host, seat.id);
  arcade.close();
});

test("nobody can sit down as the computer, and it never becomes the host", () => {
  const { arcade, room, seat, me } = open("poker");
  const bot = room.seats.find((s) => s.bot)!;
  assert.throws(() => arcade.enter(me.code, ""), /not_seated/);
  assert.throws(() => arcade.enter(me.code, bot.id), /not_seated/);
  const dita = arcade.join(me.code, "Dita", 1);
  arcade.act(room, seat, "leave", undefined);
  assert.equal(room.host, dita.seat);
  const at = arcade.enter(me.code, dita.token);
  arcade.act(at.room, at.seat, "leave", undefined);
  assert.equal(arcade.rooms.size, 0, "the last person took the room with them");
  arcade.close();
});

test("every game is played to its end against the computer", async () => {
  // The person at the table plays as the clock would.
  await Promise.all(
    GAMES.map(async (game) => {
      const { arcade, room, seat, act, line } = open(game);
      if (game === "ludo") act("mode", "quick");
      if (game === "poker") act("rounds", 5);
      act("start");
      const m = room.match!;
      const mine = () => {
        if (m instanceof Wolf) {
          const me = m.player(seat.id);
          if (m.phase === "verdict" || m.phase === "night" || m.phase === "hunter") return true;
          return m.phase === "deal" ? !me.ready : m.phase === "day" && me.alive && !m.votes.has(me.id);
        }
        if (m instanceof Tycoon) {
          if (m.share?.who.includes(seat.id) && !m.share.yes.includes(seat.id) && !m.share.no.includes(seat.id)) return true;
          if (m.trades.some((t) => t.to === seat.id)) return true;
          if (m.auction) return m.auction.who.includes(seat.id) && !m.auction.passed.includes(seat.id) && m.auction.bidder !== seat.id;
        }
        return m.waitingFor === seat.id;
      };
      await until(() => {
        if (m.phase === "gameOver") return true;
        if (m.phase === "roundEnd") act("next");
        else if (mine()) {
          const offer = m instanceof Tycoon ? m.trades.find((t) => t.to === seat.id) : undefined;
          if (offer) act("answer", { id: offer.id, yes: false });
          else if (m instanceof Tycoon && m.share?.who.includes(seat.id) && !m.share.yes.includes(seat.id) && !m.share.no.includes(seat.id)) act("share", false);
          else if (m instanceof Tycoon && m.auction) act("fold");
          else if (m instanceof Wolf && m.phase === "deal") act("ready");
          else if (m instanceof Wolf && m.phase === "day") act("vote", null);
          else {
            m.auto();
            arcade.act(room, seat, "away", false); // sends the table round again
          }
        }
        return false;
      }, 60_000);
      assert.equal(line.events.at(-1).phase, "gameOver", game);
      arcade.close();
    }),
  );
});

test("the table waits while the only person is away, and goes on when they are back", async () => {
  const { arcade, room, seat, act } = open("ludo", { ...fast, beatMs: 5, awayMs: 5, turnMs: 5 });
  act("start");
  act("away", true);
  const m = room.match as Ludo;
  const before = m.rolls;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(m.rolls, before);
  assert.equal(room.deadline, 0);
  act("away", false);
  await until(() => m.rolls > before + 3);
  // With a second person at the table the game does not stop for one of them.
  seat.stream = null;
  arcade.close();
});

test("Ludo: the server waits as long as the table needs to show the last throw or move", () => {
  const seats = [{ id: "a", color: 0 }, { id: "b", color: 2 }];
  const time = (die: number, set: (m: Ludo) => void, move = true) => {
    const m = new Ludo(seats, "classic", () => die);
    set(m);
    m.roll("a");
    if (move) m.move("a", 0);
    return ludoTime(m);
  };
  const out = (at: number) => (m: Ludo) => void (m.players[0].pawns[0] = at);
  assert.equal(ludoTime(new Ludo(seats)), 0);
  const step = time(2, out(1));
  assert.ok(time(5, out(1)) > step, "more squares take longer");
  assert.ok(time(3, () => {}, false) < time(6, () => {}, false), "a six is shouted");
  const capture = time(2, (m) => { out(18)(m); m.players[1].pawns[0] = 46; });
  assert.ok(capture > step + 3000, "a capture is the longest");
});

test("Seven Lamps: it banks a good hand in danger and draws on a small one", () => {
  const table = (cards: Card[]) => {
    const m = new Match(["a", "b"], 200, () => [1, 2, ...cards, 3, 4, 5, 6]);
    m.players[0].cards = cards.map((v, k) => ({ k: 100 + k, v }));
    m.turn = "a";
    return m;
  };
  const play = (m: Match) => {
    const before = m.notes.length;
    think({ match: m, bots: new Set(["a"]), fresh: [], claims: [], nameOf: String })!.act();
    return m.notes[before].kind;
  };
  assert.equal(play(table([12, 11, 10])), "bank");
  assert.equal(play(table([2, 4])), "draw");
  assert.equal(play(table([12, 11, 10, "fuse"])), "draw");
  const m = table([13, 12]);
  assert.ok(repeatRisk(m, m.players[0]) > 0.18);
});

test("World Tycoon: it takes a good trade and refuses a bad one", () => {
  const deal = (give: number[], get: number[], cash: number) => {
    const m = new Tycoon(["a", "b", "c"]);
    m.deeds.clear();
    for (const p of m.players) p.cash = 1200;
    for (const [at, owner] of [[1, "a"], [2, "b"], [3, "a"], [4, "b"]] as const) m.deeds.set(at, { owner, level: 0, shares: [] });
    m.offer("a", { to: "b", give, get, cash });
    think({ match: m, bots: new Set(["b"]), fresh: [], claims: [], nameOf: String })!.act();
    return m.notes.at(-1)!.kind;
  };
  assert.equal(deal([3], [], 0), "trade");
  assert.equal(deal([], [4], 10), "declined", "a city is not for sale for almost nothing");
});

test("Wolf Moon: a computer player decides on what its seat may know", () => {
  // The same table with every other role shuffled: a villager's vote may not depend on them.
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const m = new Wolf(ids);
  while (m.phase !== "day") m.auto();
  const voter = m.players.find((p) => p.alive && p.role === "villager")!;
  const counts = new Map<string, number>();
  const rounds = 1400;
  for (let i = 0; i < rounds; i++) {
    m.votes.clear();
    for (const p of m.players) if (p.id !== voter.id) m.votes.set(p.id, null);
    // Kept from closing the day: one other seat has not voted.
    const open = m.players.find((p) => p.alive && p.id !== voter.id)!;
    m.votes.delete(open.id);
    think({ match: m, bots: new Set([voter.id]), fresh: [], claims: [], nameOf: String })!.act();
    const target = m.votes.get(voter.id)!;
    counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  const fair = rounds / (m.players.filter((p) => p.alive).length - 1);
  for (const p of m.players) if (p.alive && p !== voter) assert.ok(Math.abs((counts.get(p.id) ?? 0) - fair) < fair * 0.4, "wolves are suspected no more than others");

  // The Seer speaks up, and the village listens.
  const claims: Claims = [];
  const seer = m.players.find((p) => p.role === "seer")!;
  const wolf = m.players.find((p) => p.role === "werewolf")!;
  if (seer.alive) {
    m.votes.clear();
    m.seen = [{ day: 1, target: wolf.id, wolf: true }];
    const move = think({ match: m, bots: new Set([seer.id, voter.id]), fresh: [], claims, nameOf: () => "Nina" })!;
    assert.match(move.say!, /Nina/);
    move.act();
    assert.deepEqual(claims, [{ by: seer.id, target: wolf.id }]);
    think({ match: m, bots: new Set([voter.id]), fresh: [], claims, nameOf: String })!.act();
    assert.equal(m.votes.get(voter.id), wolf.id);
  }
});

test("there is a name for every computer player a table can hold", () => {
  assert.ok(new Set(BOT_NAMES).size >= 12);
  assert.ok(new Poker(["a", "b"]).waitingFor);
});
