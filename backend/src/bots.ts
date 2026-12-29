/**
 * Computer players (ADR-0036), for every game in the arcade. `think` says what a computer player would
 * do now, or nothing. It is given the match, which knows everything, so each player here may read only
 * what a person in the same seat can see: its own cards or role, and what lies open on the table.
 */
import crypto from "node:crypto";
import { LAMPS, Match, canBank, numberOf, score, twins, worth, type Card, type Held, type Player } from "./lamps.js";
import { Ludo } from "./ludo.js";
import { Poker, type PokerNote } from "./poker.js";
import { chooseThrow } from "./poker-plan.js";
import { JAIL_FEE, MIN_BID, SPACES, Tycoon } from "./tycoon.js";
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
  if (m instanceof Ludo) return { id, beats: 0.9 + table.fresh.length * 0.6, act: () => m.auto() };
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

// ---------- World Tycoon ----------

const priceOf = (at: number) => (SPACES[at] as { price: number }).price;
const groupOf = (at: number) => {
  const s = SPACES[at];
  return SPACES.flatMap((x, i) => (s.kind === "city" ? (x.kind === "city" && x.group === s.group ? [i] : []) : x.kind === s.kind ? [i] : []));
};
/** Whether this space is the last one `id` needs of its group. */
const completes = (m: Tycoon, id: string, at: number) => groupOf(at).every((i) => i === at || m.deeds.get(i)?.owner === id);
/** What a space is worth to `id`: more when it completes a set, or keeps somebody else from one. */
function landValue(m: Tycoon, id: string, at: number): number {
  const rival = m.players.some((p) => p.id !== id && !p.bankrupt && completes(m, p.id, at));
  const some = groupOf(at).some((i) => i !== at && m.deeds.get(i)?.owner === id);
  return priceOf(at) * (completes(m, id, at) ? 1.7 : rival ? 1.35 : some ? 1.2 : 1);
}

function tycoon(m: Tycoon, { bots, fresh }: Table): Move | null {
  const beats = 1.1 + Math.min(4.5, fresh.length * 0.8 + (fresh.some((n) => n.kind === "roll") ? 1.4 : 0));
  if (m.auction) {
    const a = m.auction;
    const waiting = m.players.filter((p) => bots.has(p.id) && !p.bankrupt && p.id !== a.bidder && !a.passed.includes(p.id));
    if (!waiting.length) return null;
    const { id, cash } = one(waiting);
    const next = a.bid ? a.bid + (a.bid < 200 ? 10 : 20) : Math.max(MIN_BID, Math.round(priceOf(a.space) * 0.04) * 10);
    const top = Math.min(cash - 60, landValue(m, id, a.space) * (0.8 + chance(30) / 100));
    return { id, beats: 1.3 + chance(12) / 10, act: () => (next <= top ? m.bid(id, next) : m.fold(id)) };
  }
  const id = m.waitingFor;
  if (!id || !bots.has(id)) return null;
  const me = m.player(id);
  const move = (act: () => void): Move => ({ id, beats, act });
  if (m.offer) {
    const o = m.offer;
    const gain = o.give.reduce((s, at) => s + landValue(m, id, at), 0) + o.cash;
    const loss = o.get.reduce((s, at) => s + Math.max(landValue(m, id, at), landValue(m, o.from, at)) * 1.15, 0);
    return move(() => m.answer(id, gain >= loss));
  }
  switch (m.stage) {
    case "roll": {
      // Late in the game a cell is a safe place to be.
      const free = SPACES.filter((s, at) => "price" in s && !m.deeds.has(at)).length;
      return move(() => (me.jail && me.cash >= JAIL_FEE + 200 && free > 8 ? (m.payJail(id), m.roll(id)) : m.roll(id)));
    }
    case "buy": {
      const left = me.cash - priceOf(me.at);
      return move(() => (left >= (landValue(m, id, me.at) > priceOf(me.at) ? 20 : 120) ? m.buy(id) : m.pass(id)));
    }
    case "end": {
      const mine = [...m.deeds].filter(([, d]) => d.owner === id).map(([at]) => at);
      const building = mine.filter((at) => !m.cannotBuild(id, at) && me.cash - (SPACES[at] as { house: number }).house >= 200);
      if (building.length) return { ...move(() => m.build(id, best(building, priceOf))), beats: 1.2 };
      const back = mine.find((at) => m.deeds.get(at)!.mortgaged && me.cash - priceOf(at) >= 350);
      if (back !== undefined) return { ...move(() => m.redeem(id, back)), beats: 1.2 };
      const deal = wanted(m, id);
      return move(() => (deal ? m.trade(id, deal) : m.end(id)));
    }
    default:
      return move(() => m.auto()); // in debt: sell what is needed, or give up
  }
}

/**
 * Now and then: money for a city of a colour we have begun, the one that completes it first. The offer grows
 * with what we have, or a full board with every colour split would go on for ever: Start pays more than rent.
 */
function wanted(m: Tycoon, id: string) {
  const turn = m.notes.slice(m.notes.findLastIndex((n) => n.kind === "roll"));
  if (turn.some((n) => n.kind === "offer") || chance(3)) return null;
  const { cash: have } = m.player(id);
  const spare = have - 150;
  const rich = Math.max(0, have - 1200) / 1000;
  const offers = [...m.deeds].flatMap(([at, d]) => {
    if (d.owner === id || SPACES[at].kind !== "city" || groupOf(at).some((i) => m.deeds.get(i)?.level)) return [];
    const last = completes(m, id, at);
    if (!last && (!rich || !groupOf(at).some((i) => m.deeds.get(i)?.owner === id))) return [];
    const cash = Math.round((priceOf(at) * ((last ? 2 : 1.6) + Math.min(3, rich))) / 10) * 10;
    return cash <= spare ? [{ last, deal: { to: d.owner, give: [], get: [at], cash } }] : [];
  });
  const first = offers.filter((o) => o.last);
  return offers.length ? one(first.length ? first : offers).deal : null;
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
