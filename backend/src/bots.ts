/**
 * Computer players (ADR-0036), for every game in the arcade. `think` says what a computer player would
 * do now, or nothing. It is given the match, which knows everything, so each player here may read only
 * what a person in the same seat can see: its own cards or role, and what lies open on the table.
 */
import crypto from "node:crypto";
import { LAMPS, Match, canBank, numberOf, score, twins, worth, type Card, type Held, type Player } from "./lamps.js";
import { Ludo, SAFE, YARD, cellOf, type LudoNote } from "./ludo.js";
import { Poker, type PokerNote } from "./poker.js";
import { chooseThrow } from "./poker-plan.js";
import { BOARD, CARNIVAL, CITIES, REGIONS, RULES, SPACES, TOUR_ROUNDS, Tycoon, type Auction, type CardId, type TycoonNote } from "./tycoon.js";
import { Wolf } from "./wolf.js";

export type Game = Match | Tycoon | Ludo | Wolf | Poker;

export interface Move {
  /** Who does it. */
  id: string;
  /** How long to think first, in beats of about a second. */
  beats: number;
  act: () => void;
  /** Said out loud in the room's chat. */
  say?: string;
}

/** What computer players have told the whole village in this game of Wolf Moon. */
export type Claims = { by: string; target: string }[];

export interface Table {
  match: Game;
  /** The seats the computer plays. */
  bots: ReadonlySet<string>;
  /** What happened since the last decision: the browsers are still showing it. */
  fresh: readonly { kind: string }[];
  claims: Claims;
  nameOf: (id: string) => string;
}

export const BOT_NAMES = ["Pip", "Juno", "Moss", "Wick", "Tilly", "Bram", "Isla", "Odo", "Fern", "Gus", "Rook", "Mabel"];

const chance = (n: number) => crypto.randomInt(n);
const one = <T>(list: readonly T[]): T => list[chance(list.length)];
const best = <T>(list: readonly T[], value: (x: T) => number): T => list.reduce((a, b) => (value(b) > value(a) ? b : a));

export function think(table: Table): Move | null {
  const m = table.match;
  if (m.phase === "gameOver") return null;
  if (m instanceof Wolf) return wolf(m, table);
  if (m instanceof Tycoon) return tycoon(m, table);
  const id = m.waitingFor;
  if (!id || !table.bots.has(id)) return null;
  if (m instanceof Poker) return { id, beats: showTime(m) / 1000 + 0.7 + chance(6) / 10, act: () => poker(m, id) };
  if (m instanceof Ludo) return { id, beats: ludoTime(m) / 1000 + 0.5 + chance(5) / 10, act: () => m.auto() };
  return { id, beats: 1 + Math.min(5, table.fresh.length * 0.55), act: () => lamps(m, id) };
}

// ---------- Candlewick Poker ----------

/** How long the browsers take over a throw, by its kind: poker-fx.js plays them. */
const THROW_MS = [1000, 1300, 2400, 3200, 3450, 4250, 4650, 4600, 9300];

/** How long the table needs to show what led to this turn. The candle is lit when it is done. */
export function showTime(m: Poker): number {
  const cost = (n: PokerNote) => {
    if (n.kind === "deal") return 8500;
    if (n.kind === "throw") return THROW_MS[n.what] + (n.left === 1 ? 1700 : 0);
    if (n.kind === "clear") return 2050;
    return n.kind === "pass" ? 700 : 0;
  };
  const last = m.notes.at(-1);
  if (!last) return 0;
  const before = m.notes.at(-2);
  return cost(last) + (last.kind === "clear" && before ? cost(before) : 0);
}

function poker(m: Poker, id: string) {
  const cards = chooseThrow(m);
  if (cards) m.throw(id, cards);
  else m.pass(id);
}

// ---------- Ludo: Shadow Village ----------

/** How long the browsers take over each part of a move: ludo-fx.js plays them. */
const SHOW_MS = { roll: 1450, six: 1250, square: 190, step: 170, leave: 1650, safe: 1520, capture: 3150, home: 2350, again: 1180, pass: 900, end: 280 };

/** How long the table needs to show what was done last: one press of a player, so one roll or one move. */
export function ludoTime(m: Ludo): number {
  const cost = (n: LudoNote, next?: LudoNote) => {
    if (n.kind === "roll") return SHOW_MS.roll + (n.die === 6 && !(next?.kind === "pass" && next.why === "sixes") ? SHOW_MS.six : 0);
    if (n.kind === "move") {
      if (n.from === YARD) return SHOW_MS.leave;
      const color = m.players.find((p) => p.id === n.player)!.color;
      return (n.to - n.from) * SHOW_MS.square + SHOW_MS.step + (n.to < 51 && SAFE.includes(cellOf(color, n.to)) ? SHOW_MS.safe : 0);
    }
    return n.kind === "capture" ? SHOW_MS.capture : n.kind === "home" ? SHOW_MS.home : n.kind === "pass" ? SHOW_MS.pass : 0;
  };
  const from = m.notes.findLastIndex((n) => n.kind === "roll" || n.kind === "move");
  if (from < 0) return 0;
  const last = m.notes.slice(from);
  const moved = last[0].kind === "move";
  const again = last.some((n) => n.kind === "capture" || n.kind === "home") || m.die === 6;
  return last.reduce((sum, n, i) => sum + cost(n, last[i + 1]), 0) + (moved ? (again ? SHOW_MS.again : SHOW_MS.end) : 0);
}

// ---------- Seven Lamps ----------

/** How many of each number the deck was printed with: as many as its value, two for 0, 14 with the Lucky 13. */
const COPIES = (n: number) => (n === 0 ? 2 : n === 13 ? 14 : n);
const CARDS = 125;

/** The chance that the next card repeats a number in this hand, going by what lies open on the table. */
export function repeatRisk(m: Match, me: Player): number {
  const open = m.players.flatMap((p) => p.cards.map((c) => numberOf(c.v)));
  const mine = new Set(me.cards.map((c) => numberOf(c.v)).filter((n) => n !== undefined));
  let bad = 0;
  for (const n of mine) bad += Math.max(0, COPIES(n) - open.filter((x) => x === n).length);
  return bad / (CARDS - open.length);
}

function lamps(m: Match, id: string) {
  const pick = m.pick;
  if (pick) return m.choose(id, { id: pick.id, ...aim(m, pick, m.player(id)) });
  const me = m.player(id);
  if (!canBank(me)) return m.draw(id);
  const now = score(me);
  const lit = me.cards.filter((c) => numberOf(c.v) !== undefined).length;
  const risk = me.cards.some((c) => c.v === "fuse") ? 0.02 : repeatRisk(m, me);
  const wins = me.total + now >= m.target && m.players.every((p) => p === me || p.gone || p.total + score(p) < me.total + now);
  const more = now + 6 + (lit === LAMPS - 1 ? 14 : 0);
  if (!wins && (1 - risk) * more > now) m.draw(id);
  else m.bank(id);
}

const valueOf = (cards: Card[]) => (twins(cards) ? 0 : worth(cards));

function aim(m: Match, pick: NonNullable<Match["pick"]>, me: Player): { to: string } | { cards: number[] } {
  const others = m.players.filter((p) => p !== me);
  if (pick.kind === "player") {
    const rivals = pick.targets.filter((t) => t.id !== me.id);
    const cost = (t: { now: number; then: number }) => t.now - t.then;
    const numbers = (who: string) => m.player(who).cards.filter((c) => numberOf(c.v) !== undefined).length;
    const total = (who: string) => m.player(who).total;
    if (pick.card === "lock") {
      // Being banked is a gift for a hand in danger; otherwise it stops the rival who has the least.
      if (pick.targets.some((t) => t.id === me.id) && score(me) >= 18) return { to: me.id };
      return { to: best(rivals.length ? rivals : pick.targets, (t) => -t.now).id };
    }
    if (pick.card === "fuse") return { to: best(pick.targets, (t) => -total(t.id)).id };
    if (pick.card === "surge" || pick.card === "over" || pick.card === "more") return { to: best(rivals.length ? rivals : pick.targets, (t) => numbers(t.id) * 10 + t.now).id };
    // A drain: where it hurts most. On yourself when nobody else has anything to lose and neither do you.
    const mine = pick.targets.find((t) => t.id === me.id);
    const worst = rivals.length ? best(rivals, (t) => cost(t) * 100 + total(t.id)) : null;
    return { to: worst && (cost(worst) > 0 || !mine || cost(mine) > 0) ? worst.id : (mine ?? worst)!.id };
  }
  // Swap, Steal and Discard: try every choice and keep the one that leaves this hand furthest ahead.
  const held = new Map(m.players.flatMap((p) => p.cards.map((c) => [c.k, { p, c }] as const)));
  const after = (changes: Map<Player, Held[]>) => {
    const points = (p: Player) => (p.status === "in" || p.status === "banked" ? valueOf((changes.get(p) ?? p.cards).map((c) => c.v)) : 0);
    return points(me) * 1.5 - Math.max(0, ...others.map((p) => points(p) + p.total * 0.1)) - others.reduce((s, p) => s + points(p), 0) * 0.3;
  };
  const without = (p: Player, c: Held) => p.cards.filter((x) => x !== c);
  if (pick.kind === "swap") {
    const pairs = pick.cards.flatMap((a, i) => pick.cards.slice(i + 1).filter((b) => b.player !== a.player).map((b) => [a.k, b.k]));
    const result = ([x, y]: number[]) => {
      const a = held.get(x)!;
      const b = held.get(y)!;
      return after(new Map([[a.p, a.p.cards.map((c) => (c === a.c ? b.c : c))], [b.p, b.p.cards.map((c) => (c === b.c ? a.c : c))]]));
    };
    return { cards: best(pairs, result) };
  }
  const result = ({ k }: { k: number }) => {
    const { p, c } = held.get(k)!;
    return after(new Map(pick.card === "steal" ? [[p, without(p, c)], [me, [...me.cards, c]]] : [[p, without(p, c)]]));
  };
  return { cards: [best(pick.cards, result).k] };
}

// ---------- World Tycoon: Grand Tour ----------

/** How long the browsers take over each thing that happens: tycoon-fx.js plays them. */
export const TOUR_MS = { round: 1800, roll: 1300, step: 180, move: 500, fly: 1500, card: 900, built: 1100, landmark: 1800, buy: 900, rent: 900, bust: 1500, short: 600, most: 9000 };

/** How long the table needs to show what the last decision set in motion. The clock starts when it is done. */
export function tourTime(m: Tycoon): number {
  const cost = (n: TycoonNote) => {
    switch (n.kind) {
      case "round":
        return n.now ? TOUR_MS.round : TOUR_MS.card;
      case "move":
        return TOUR_MS.move + TOUR_MS.step * Math.min(12, n.steps);
      case "upgrade":
        return n.level === 3 ? TOUR_MS.landmark : TOUR_MS.built;
      case "roll":
      case "fly":
      case "card":
      case "buy":
      case "rent":
      case "bust":
        return TOUR_MS[n.kind];
      case "won":
        return TOUR_MS.buy;
      case "trade":
      case "festival":
        return TOUR_MS.card;
      case "bank":
      case "toll":
      case "fuel":
      case "customs":
      case "sell":
      case "invest":
      case "nobid":
      case "played":
      case "auction":
        return TOUR_MS.short;
      default:
        return 0;
    }
  };
  return Math.min(TOUR_MS.most, m.shown.reduce((sum, n) => sum + cost(n), 0));
}

/** What landing `steps` ahead is worth to `id`: money in and out, and what could be bought there. */
function scoreStep(m: Tycoon, id: string, steps: number): number {
  const p = m.player(id);
  const to = (p.at + steps) % BOARD;
  const space = SPACES[to];
  let value = 0;
  if (p.at + steps >= BOARD) value += RULES.salary * (m.now?.kind === "wind" ? RULES.wind : 1);
  if (m.now?.kind === "fuel") value -= RULES.fuel * steps;
  if (space.kind === "city") {
    const d = m.deeds.get(to);
    if (!d) value += m.priceNow(to, id) <= p.cash - 40 ? m.cityWorth(id, to) - m.priceNow(to, id) : -10;
    else if (d.owner !== id) {
      const rent = m.rent(to);
      value -= rent * (d.shares.includes(id) ? 1 - RULES.share : 1) * (rent > p.cash ? 1.5 : 1);
    } else value += m.has(id, CARNIVAL) ? RULES.carnival : 5;
  } else if (space.kind === "airport") value += 45;
  else if (space.kind === "festival") value += m.cities(id).length ? 60 : 0;
  else if (space.kind === "customs") value -= p.cash * RULES.customs;
  return value;
}

const CARD_VALUE: Record<CardId, number> = { freepass: 80, grant: 100, halfbuild: 80, firstclass: 75, craze: 60, handshake: 70 };
/** What each computer player will go up to, decided once for each auction. */
const limits = new WeakMap<Auction, Map<string, number>>();

function bidding(m: Tycoon, a: Auction, bots: ReadonlySet<string>): Move | null {
  const waiting = a.who.filter((id) => bots.has(id) && id !== a.bidder && !a.passed.includes(id));
  if (!waiting.length) return null;
  const id = one(waiting);
  let mine = limits.get(a);
  if (!mine) limits.set(a, (mine = new Map()));
  let top = mine.get(id);
  if (top === undefined) mine.set(id, (top = Math.min(m.player(id).cash - 20, m.cityWorth(id, a.space) * (0.72 + chance(30) / 100))));
  const least = a.bidder ? a.bid + 10 : a.min;
  const amount = Math.max(least, Math.min(Math.floor(top / 10) * 10, least + 10 * chance(3)));
  return { id, beats: 0.9 + chance(12) / 10, act: () => (amount <= top ? m.bid(id, amount) : m.fold(id)) };
}

/** A city that opens a landmark, for money, or for a city the other one can use. */
function idea(m: Tycoon, id: string) {
  const mineIn = (region: number) => REGIONS[region].filter((at) => m.deeds.get(at)?.owner === id).length;
  const wants = [...m.deeds].flatMap(([at, d]) => {
    const { region } = SPACES[at] as { region: number };
    return d.owner !== id && d.level < 2 && m.marks[region] === null && mineIn(region) === 1 ? [{ at, to: d.owner, region }] : [];
  });
  if (!wants.length) return null;
  const { at, to, region } = one(wants);
  const value = m.cityWorth(id, at);
  const asked = m.cityWorth(to, at) * 1.12;
  const cash = m.player(id).cash;
  for (const x of m.cities(id)) {
    const other = (SPACES[x] as { region: number }).region;
    if (other === region || m.deeds.get(x)!.level || mineIn(other) !== 1) continue;
    const extra = Math.ceil((asked - m.cityWorth(to, x)) / 10) * 10;
    if (m.cityWorth(id, x) + extra <= value * 1.05 && cash - extra >= 100 && m.player(to).cash + extra >= 0) return { to, give: [x], get: [at], cash: extra };
  }
  const price = Math.ceil(asked / 10) * 10;
  return price <= value * 1.05 && cash - price >= 100 ? { to, give: [], get: [at], cash: price } : null;
}

function tycoon(m: Tycoon, { bots }: Table): Move | null {
  // Offers and shares wait for nobody's turn, so they come first.
  const offered = m.trades.find((t) => bots.has(t.to));
  if (offered) return { id: offered.to, beats: 1.6, act: () => m.answer(offered.to, { id: offered.id, yes: m.judge(offered) >= 0 }) };
  const s = m.share;
  const asked = s?.who.find((id) => bots.has(id) && !s.yes.includes(id) && !s.no.includes(id));
  if (s && asked) {
    const yes = m.player(asked).cash - m.shareCost(s.space, asked) >= 120 && chance(100) < 25 + (TOUR_ROUNDS - m.round) * 4;
    return { id: asked, beats: 0.7, act: () => m.invest(asked, yes) };
  }
  if (m.auction) return bidding(m, m.auction, bots);
  const a = m.ask;
  if (!a || !("player" in a) || !bots.has(a.player)) return null;
  const id = a.player;
  const me = m.player(id);
  const move = (act: () => void, think = 0.8): Move => ({ id, beats: tourTime(m) / 1000 + think + chance(4) / 10, act });
  const scores = (steps: readonly number[]) => best(steps, (x) => scoreStep(m, id, x));
  switch (a.kind) {
    case "bonus": {
      const value = (i: number) => CARD_VALUE[a.cards[i]] + chance(40);
      return move(() => m.bonus(id, value(0) >= value(1) ? 0 : 1), 1.2);
    }
    case "first": {
      const steps = scores([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      return move(() => m.first(id, scoreStep(m, id, steps) > 90 || m.round >= 13 ? steps : 0));
    }
    case "roll": {
      // Sometimes it makes an offer first: at most one a turn.
      const since = m.notes.slice(m.notes.findLastIndex((n) => n.kind === "turn"));
      const offer = m.turns % 2 === 0 && !since.some((n) => n.kind === "offer") ? idea(m, id) : null;
      return move(() => (offer ? m.offer(id, offer) : m.roll(id)), 0.6);
    }
    case "reroll": {
      const [x, y] = m.dice!;
      return move(() => m.reroll(id, Math.max(...[x, y, x + y].map((n) => scoreStep(m, id, n))) < 20));
    }
    case "die": {
      const steps = best(a.options, (x) => scoreStep(m, id, x) + chance(50) - 25);
      return move(() => m.choose(id, steps), 0.9);
    }
    case "buy":
      return move(() => m.buy(id, me.cash - a.cost >= (m.cityWorth(id, a.space) > a.cost * 1.5 ? 0 : 60)), 1);
    case "free":
      return move(() => m.freeStay(id, a.rent >= 90 || m.round >= 13));
    case "sell": {
      const own = m.cities(id);
      const built = own.filter((at) => m.deeds.get(at)!.level);
      const at = best(built.length ? built : own, (x) => -(SPACES[x] as { price: number }).price * (1 + m.deeds.get(x)!.level));
      return move(() => m.sell(id, at));
    }
    case "fly": {
      const value = (at: number) => (m.deeds.has(at) ? 0 : m.cityWorth(id, at) - m.priceNow(at, id));
      const open = CITIES.filter((at) => at !== me.at && !m.deeds.has(at) && m.priceNow(at, id) <= me.cash - RULES.fly - 40);
      const to = open.length ? best(open, value) : -1;
      return move(() => m.fly(id, to >= 0 && value(to) > RULES.fly ? to : -1), 1);
    }
    case "festival":
      return move(() => m.festival(id, best(m.cities(id), (at) => m.rent(at, m.next))));
    case "upgrade": {
      const spare = m.round >= TOUR_ROUNDS - 1 ? 0 : 90 + chance(80);
      const open = m.builds(id).filter((at) => me.cash - m.upCost(at, id) >= spare);
      const gain = (at: number) => {
        const { price, region } = SPACES[at] as { price: number; region: number };
        const { level } = m.deeds.get(at)!;
        const event = m.next?.region !== region ? 0 : m.next.kind === "boom" ? 0.5 : -0.3;
        return (price * (RULES.rent[level + 1] - RULES.rent[level])) / m.upCost(at, id) + (level === 2 ? 0.4 : 0) + event;
      };
      const at = open.length ? best(open, gain) : -1;
      return move(() => m.upgrade(id, at), 1);
    }
    default:
      return null;
  }
}

// ---------- Wolf Moon ----------

function wolf(m: Wolf, { bots, claims, nameOf }: Table): Move | null {
  const living = m.players.filter((p) => p.alive);
  const mine = living.filter((p) => bots.has(p.id));
  const people = living.filter((p) => !bots.has(p.id));
  // With everyone who could talk it over out, the village makes up its mind quickly.
  const brisk = !people.length;

  if (m.phase === "deal") {
    const id = mine.find((p) => !p.ready)?.id;
    return id ? { id, beats: 0.8, act: () => m.ready(id) } : null;
  }

  if (m.phase === "night") {
    const beats = 1.5 + chance(20) / 10;
    for (const me of mine) {
      const others = living.filter((p) => p !== me);
      if (me.role === "werewolf" && !m.picks.has(me.id)) {
        const pack = living.filter((p) => p.role === "werewolf" && p !== me);
        // A person in the pack chooses, and the others follow.
        if (pack.some((p) => !bots.has(p.id) && !m.picks.has(p.id))) continue;
        const prey = pack.map((p) => m.picks.get(p.id)).find((x) => x);
        // Whoever spoke up as the Seer is a danger to the pack.
        const seer = claims.map((c) => c.by).find((by) => others.some((p) => p.id === by && p.role !== "werewolf"));
        const target = prey ?? seer ?? one(others.filter((p) => p.role !== "werewolf")).id;
        return { id: me.id, beats, act: () => m.pick(me.id, target) };
      }
      if (me.role === "seer" && !m.seen.some((s) => s.day === m.day)) {
        const unseen = others.filter((p) => !m.seen.some((s) => s.target === p.id));
        const target = one(unseen.length ? unseen : others).id;
        return { id: me.id, beats, act: () => m.pick(me.id, target) };
      }
      if (me.role === "guard" && !m.guarding) {
        const may = living.filter((p) => p.id !== m.guarded);
        const seer = may.find((p) => claims.some((c) => c.by === p.id));
        const target = (seer ?? one(may)).id;
        return { id: me.id, beats, act: () => m.pick(me.id, target) };
      }
    }
    return null;
  }

  if (m.phase === "day") {
    // The Seer speaks before anyone votes.
    const seer = mine.find((p) => p.role === "seer");
    const found = seer && m.seen.find((s) => s.wolf && living.some((p) => p.id === s.target) && !claims.some((c) => c.target === s.target));
    if (seer && found) return { id: seer.id, beats: brisk ? 1 : 4, act: () => void claims.push({ by: seer.id, target: found.target }), say: `I am the Seer. I looked at ${nameOf(found.target)}, and I saw a wolf.` };
    const voter = mine.find((p) => !m.votes.has(p.id));
    if (!voter) return null;
    const started = mine.some((p) => m.votes.has(p.id));
    const waiting = people.some((p) => !m.votes.has(p.id));
    const beats = !waiting ? 0.9 : started ? 2 + chance(20) / 10 : 14;
    return { id: voter.id, beats, act: () => m.vote(voter.id, ballot(m, voter.id, claims)) };
  }

  if (m.phase === "hunter" && bots.has(m.hunter!.id)) {
    const id = m.hunter!.id;
    const named = claims.map((c) => c.target).find((t) => living.some((p) => p.id === t));
    return { id, beats: 3, act: () => m.shoot(id, named ?? one(living).id) };
  }
  return null;
}

/** Votes on what this seat knows: its own role, what was said out loud, and the votes so far. */
function ballot(m: Wolf, id: string, claims: Claims): string {
  const me = m.player(id);
  const knownWolf = (p: { id: string; role: string }) => me.role === "werewolf" && p.role === "werewolf";
  const open = m.players.filter((p) => p.alive && p.id !== id && !knownWolf(p));
  const has = (who: string | null | undefined) => open.some((p) => p.id === who);
  const named = claims.map((c) => c.target).find(has);
  if (named) return named;
  // A wolf whose friend was named turns on whoever named them.
  const teller = me.role === "werewolf" && claims.map((c) => c.by).find(has);
  if (teller) return teller;
  const tally = new Map<string, number>();
  for (const [voter, target] of m.votes) if (target && has(target) && m.player(voter).alive) tally.set(target, (tally.get(target) ?? 0) + 1);
  if (tally.size && chance(100) < 60) return best([...tally], ([, n]) => n)[0];
  return one(open).id;
}
