/**
 * What to throw in Candlewick Poker (ADR-0035): how the computer players choose, and the suggestions a
 * player gets on their own turn. Both look at one hand and at what lies open on the table, never at
 * another hand.
 */
import { byPower, strength, throwsOf, type Poker, type Throw } from "./poker.js";

const TWO = 12;

/** Counts the throws a hand still needs, a little less for cards that win a trick by themselves. */
function planner(hand: readonly number[]) {
  const h = [...hand].sort(byPower);
  const bit = new Map(h.map((c, i) => [c, 1 << i]));
  const mask = (cards: readonly number[]) => cards.reduce((m, c) => m | bit.get(c)!, 0);
  const all = throwsOf(h);
  const fives = all
    .filter((t) => t.cards.length === 5)
    .sort((a, b) => a.kind - b.kind || a.value - b.value)
    .map((t) => ({ m: mask(t.cards), hold: t.kind > 5 ? 0.8 : t.kind > 4 ? 0.5 : t.kind > 3 ? 0.35 : 0.15 }));
  // A hand of one suit has over a thousand flushes: an even sample is enough to plan with.
  const some = fives.length > 60 ? fives.filter((_, i) => i % Math.ceil(fives.length / 60) === 0) : fives;

  /** Singles, pairs and threes: one throw for each rank that is left. */
  const loose = (m: number) => {
    const count = new Map<number, number>();
    h.forEach((c, i) => (m >> i) & 1 && count.set(strength(c), (count.get(strength(c)) ?? 0) + 1));
    let throws = 0;
    for (const [rank, n] of count) throws += (n === 4 ? 2 : 1) - (rank === TWO ? 0.85 : rank === TWO - 1 ? 0.45 : rank === TWO - 2 ? 0.2 : 0);
    return throws;
  };
  const memo = new Map<number, number>();
  const cost = (m: number, deep: number): number => {
    if (!m) return -3;
    const key = m * 4 + deep;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best = loose(m);
    if (deep)
      for (const f of some)
        if ((f.m & m) === f.m) {
          const left = m & ~f.m;
          best = Math.min(best, 1 - f.hold + (left ? cost(left, deep - 1) : 0));
        }
    memo.set(key, best);
    return best;
  };
  const full = (1 << h.length) - 1;
  return { now: cost(full, 2), after: (t: Throw) => cost(full & ~mask(t.cards), 2) };
}

/** The throw of a computer player whose turn it is, or null to pass. */
export function chooseThrow(game: Poker): number[] | null {
  const me = game.players.find((p) => p.id === game.turn)!;
  const can = game.legal();
  if (!can.length) return null;
  const plan = planner(me.hand);
  const rivals = game.players.filter((p) => !p.gone && p !== me);
  const nearest = Math.min(...rivals.map((p) => p.hand.length));
  let pick = can[0];
  let low = Infinity;
  for (const t of can) {
    if (t.cards.length === me.hand.length) return t.cards;
    let s = plan.after(t) + t.value * (t.cards.length === 5 ? 0.001 : 0.012) - (game.pile ? 0 : t.cards.length * 0.16);
    // Somebody has one card left: only a high single may stop them.
    if (t.cards.length === 1 && nearest === 1) s += (52 - t.value) * 0.08;
    if (s < low) [low, pick] = [s, t];
  }
  if (!game.pile) return pick.cards;
  const eager = nearest < 3 ? 1.6 : nearest < 6 ? 0.8 : 0.3;
  const thrifty = strength(pick.cards[0]) === TWO && nearest > 5 && me.hand.length > 6 ? 0.5 : 0;
  return low <= plan.now + eager - thrifty ? pick.cards : null;
}

/**
 * What the player to move can throw, by kind and low to high. Of throws that are worth the same only the
 * one that breaks up the least of the hand is named; `usable` holds every card that fits in any of them.
 */
export function suggest(game: Poker): { ideas: { kind: number; throws: number[][] }[]; usable: number[] } {
  const me = game.players.find((p) => p.id === game.turn)!;
  const can = game.legal();
  if (!can.length) return { ideas: [], usable: [] };
  const plan = planner(me.hand);
  const best = new Map<number, { t: Throw; s: number }>();
  for (const t of can) {
    const key = t.kind * 100 + t.value;
    const s = plan.after(t);
    const known = best.get(key);
    if (!known || known.s > s) best.set(key, { t, s });
  }
  const kinds = [...new Set(can.map((t) => t.kind))].sort((a, b) => a - b);
  const of = (kind: number) => [...best.values()].filter(({ t }) => t.kind === kind).sort((a, b) => a.t.value - b.t.value).map(({ t }) => t.cards);
  return { ideas: kinds.map((kind) => ({ kind, throws: of(kind) })), usable: [...new Set(can.flatMap((t) => t.cards))] };
}
