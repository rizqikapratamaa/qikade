/**
 * Candlewick Poker (ADR-0035): capsa banting, the rules and nothing about the network. The server deals
 * and holds every hand; a browser is sent its own cards only.
 *
 * A card is suit * 13 + rank: suits are hearts, diamonds, clubs, spades and rank 0 is the Two. In this
 * game 3 is low and 2 is high, and diamonds < clubs < hearts < spades.
 */
import crypto from "node:crypto";
import { RuleError } from "./lamps.js";

export const POKER_SEATS = 4;
export const HAND = 13;
export const PRICES = [5, 10, 20];
export const ROUNDS = [5, 10, 15];
export const CHIPS = 1000;
const NOTES_KEPT = 40;

/** What a throw is, weakest first. A hand of five beats any hand of five of a weaker kind. */
export const KINDS = ["single", "pair", "three", "straight", "flush", "house", "four", "straightflush", "royal"] as const;
const FLUSH = 4;
const FOUR = 6;
const TWO = 12; // the highest strength()

const SUIT_ORDER = [2, 0, 1, 3];
const suitOf = (c: number) => Math.floor(c / 13);
/** 0 for a Three, up to 11 for an Ace and 12 for a Two. */
export const strength = (c: number) => ((c % 13) + 12) % 13;
const power = (c: number) => strength(c) * 4 + SUIT_ORDER[suitOf(c)];
export const byPower = (a: number, b: number) => power(a) - power(b);

export interface Throw {
  /** Index in KINDS. */
  kind: number;
  /** Decides between two throws of the same kind. */
  value: number;
  /** Low to high. */
  cards: number[];
}

/** What these cards are together, or null when they are nothing. */
export function read(list: readonly number[]): Throw | null {
  const cards = [...list].sort(byPower);
  const n = cards.length;
  const r = cards.map(strength);
  const top = power(cards[n - 1] ?? 0);
  const is = (kind: number, value: number): Throw => ({ kind, value, cards });
  if (n === 1) return is(0, top);
  if (n === 2) return r[0] === r[1] ? is(1, top) : null;
  if (n === 3) return r[0] === r[2] ? is(2, r[0]) : null;
  if (n !== 5) return null;
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  // Three to Ace. A Two never belongs to a straight.
  const run = r[4] < TWO && r.every((x, k) => x === r[0] + k);
  if (run && flush) return is(r[4] === TWO - 1 ? 8 : 7, top);
  if (r[0] === r[3] || r[1] === r[4]) return is(FOUR, r[1]);
  if (r[0] === r[1] && r[3] === r[4] && (r[2] === r[1] || r[2] === r[3])) return is(5, r[2]);
  if (flush) return is(FLUSH, top);
  return run ? is(3, top) : null;
}

/** Four of a kind or better, thrown on one, two or three Twos. */
export const isBomb = (t: Throw, on: Throw | null) => !!on && on.cards.length < 5 && strength(on.cards[0]) === TWO && t.kind >= FOUR;
export const beats = (t: Throw, on: Throw | null, bombs: boolean) =>
  !on || (bombs && isBomb(t, on)) || (t.cards.length === on.cards.length && (t.kind > on.kind || (t.kind === on.kind && t.value > on.value)));

/** Every throw these cards can make. */
export function throwsOf(hand: readonly number[]): Throw[] {
  const h = [...hand].sort(byPower);
  const n = h.length;
  const out = h.map((c) => read([c])!);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n && strength(h[b]) === strength(h[a]); b++) {
      out.push(read([h[a], h[b]])!);
      for (let c = b + 1; c < n && strength(h[c]) === strength(h[a]); c++) out.push(read([h[a], h[b], h[c]])!);
    }
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const t = read([h[a], h[b], h[c], h[d], h[e]]);
            if (t) out.push(t);
          }
  return out;
}

/** Ten cards left cost double, all thirteen triple. */
export const rate = (left: number) => (left > 12 ? 3 : left > 9 ? 2 : 1);

export type PokerNote = { seq: number } & (
  | { kind: "deal"; round: number; player: string; must: number | null }
  | { kind: "throw"; player: string; cards: number[]; what: number; bomb: boolean; left: number }
  | { kind: "pass"; player: string }
  | { kind: "clear"; player: string }
  | { kind: "out"; player: string }
);
type Told = PokerNote extends infer N ? (N extends PokerNote ? Omit<N, "seq"> : never) : never;

export interface PokerPlayer {
  id: string;
  chips: number;
  hand: number[];
  /** Passed: out until the next trick. */
  passed: boolean;
  /** Rounds won, for the results. */
  won: number;
  /** Turns in a row that the candle burned down on. */
  idle: number;
  gone: boolean;
}

/** What a finished round cost, for everyone to see: the hands are open now. */
export interface Bill {
  winner: string;
  sum: number;
  rows: { id: string; cards: number[]; rate: number; pay: number }[];
}

const shuffled = () => {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
};

export class Poker {
  readonly players: PokerPlayer[];
  phase: "playing" | "roundEnd" | "gameOver" = "playing";
  round = 0;
  turn = "";
  /** The throw to beat and who made it. */
  pile: (Throw & { by: string }) | null = null;
  /** The two throws under it, newest first. */
  under: number[][] = [];
  /** Who won the last trick: the jerboa sits with them. */
  lead = "";
  /** The card the round has to open with, in the first round only. */
  must: number | null = null;
  bill: Bill | null = null;
  /** For the results: the finest throw of the game and the round that paid the most. */
  best: { id: string; what: number; cards: number[]; value: number } | null = null;
  biggest: { id: string; sum: number } | null = null;
  notes: PokerNote[] = [];
  private seq = 0;

  constructor(
    ids: string[],
    readonly options: { price: number; rounds: number; bombs: boolean } = { price: 10, rounds: 10, bombs: true },
    private readonly newDeck: () => number[] = shuffled,
  ) {
    if (ids.length < 2) throw new RuleError("need_players");
    if (ids.length > POKER_SEATS) throw new RuleError("too_many_players");
    this.players = ids.map((id) => ({ id, chips: CHIPS, hand: [], passed: false, won: 0, idle: 0, gone: false }));
    this.deal();
  }

  get waitingFor() {
    return this.phase === "playing" ? this.turn : null;
  }

  private player(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("not_playing");
    return p;
  }

  private note(note: Told) {
    this.notes.push({ seq: ++this.seq, ...note } as PokerNote);
    if (this.notes.length > NOTES_KEPT) this.notes.shift();
  }

  private get here() {
    return this.players.filter((p) => !p.gone);
  }

  startRound() {
    if (this.phase !== "roundEnd") throw new RuleError("not_now");
    this.deal();
  }

  private deal() {
    const deck = this.newDeck();
    const last = this.bill?.winner;
    this.round++;
    this.phase = "playing";
    this.bill = null;
    this.pile = null;
    this.under = [];
    this.here.forEach((p, i) => {
      p.hand = deck.slice(i * HAND, (i + 1) * HAND).sort(byPower);
      p.passed = false;
    });
    // The last winner starts. In the first round it is whoever holds the lowest card dealt.
    if (last && this.here.some((p) => p.id === last)) {
      this.must = null;
      this.turn = last;
    } else this.openLow();
    this.lead = this.turn;
    this.note({ kind: "deal", round: this.round, player: this.turn, must: this.must });
  }

  private openLow() {
    this.must = this.here.flatMap((p) => p.hand).sort(byPower)[0];
    this.turn = this.here.find((p) => p.hand.includes(this.must!))!.id;
  }

  /** Whether these cards may be thrown now by whoever is to move. */
  private allowed(t: Throw | null): t is Throw {
    return !!t && (this.must === null || t.cards.includes(this.must)) && beats(t, this.pile, this.options.bombs);
  }

  /** Everything the player to move may throw. */
  legal(): Throw[] {
    return this.phase === "playing" ? throwsOf(this.player(this.turn).hand).filter((t) => this.allowed(t)) : [];
  }

  private mine(id: string) {
    if (this.phase !== "playing") throw new RuleError("not_now");
    if (this.turn !== id) throw new RuleError("not_your_turn");
    return this.player(id);
  }

  /** The next seat that is still in this trick. */
  private after(id: string) {
    const from = this.players.findIndex((p) => p.id === id);
    for (let step = 1; step <= this.players.length; step++) {
      const p = this.players[(from + step) % this.players.length];
      if (!p.gone && !p.passed) return p.id;
    }
    return id;
  }

  throw(id: string, cards: unknown) {
    const p = this.mine(id);
    if (!Array.isArray(cards) || cards.length > 5 || new Set(cards).size !== cards.length || !cards.every((c) => p.hand.includes(c))) throw new RuleError("not_your_cards");
    const t = read(cards);
    if (!this.allowed(t)) throw new RuleError("cannot_throw");
    p.idle = 0;
    this.lay(p, t);
  }

  private lay(p: PokerPlayer, t: Throw) {
    const bomb = this.options.bombs && isBomb(t, this.pile);
    p.hand = p.hand.filter((c) => !t.cards.includes(c));
    if (this.pile) this.under = [this.pile.cards, ...this.under].slice(0, 2);
    this.pile = { ...t, by: p.id };
    this.must = null;
    if (!this.best || t.kind > this.best.what || (t.kind === this.best.what && t.value > this.best.value)) this.best = { id: p.id, what: t.kind, cards: t.cards, value: t.value };
    this.note({ kind: "throw", player: p.id, cards: t.cards, what: t.kind, bomb, left: p.hand.length });
    if (p.hand.length) this.turn = this.after(p.id);
    else this.settle(p);
  }

  pass(id: string) {
    const p = this.mine(id);
    if (!this.pile) throw new RuleError("must_throw");
    p.idle = 0;
    this.sitOut(p);
  }

  private sitOut(p: PokerPlayer) {
    p.passed = true;
    this.note({ kind: "pass", player: p.id });
    this.turn = this.after(p.id);
    if (this.turn === this.pile!.by) this.clear(this.turn);
  }

  /** The trick is over: the table is empty and `id` throws what they like. */
  private clear(id: string) {
    this.pile = null;
    this.under = [];
    for (const p of this.players) p.passed = false;
    this.turn = this.lead = id;
    this.note({ kind: "clear", player: id });
  }

  private settle(winner: PokerPlayer) {
    const rows = this.here
      .filter((p) => p !== winner)
      .map((p) => {
        const times = rate(p.hand.length);
        // Nobody pays more than they have.
        const pay = Math.min(p.chips, p.hand.length * this.options.price * times);
        p.chips -= pay;
        return { id: p.id, cards: p.hand, rate: times, pay };
      })
      .sort((a, b) => a.cards.length - b.cards.length);
    const sum = rows.reduce((s, r) => s + r.pay, 0);
    winner.chips += sum;
    winner.won++;
    if (sum > (this.biggest?.sum ?? 0)) this.biggest = { id: winner.id, sum };
    this.bill = { winner: winner.id, sum, rows };
    this.lead = winner.id;
    this.note({ kind: "out", player: winner.id });
    this.phase = this.round >= this.options.rounds || this.here.some((p) => p.chips < 1) ? "gameOver" : "roundEnd";
  }

  /** The candle burned down: pass, or throw the lowest card when there is nothing to pass on. */
  auto() {
    if (this.phase !== "playing") return;
    const p = this.player(this.turn);
    p.idle++;
    if (this.pile) return this.sitOut(p);
    this.lay(p, read([this.must ?? p.hand[0]])!);
  }

  /** They are back at the table: their candle burns at its full length again. */
  back(id: string) {
    this.player(id).idle = 0;
  }

  /** A player left with their cards and chips. The last one at the table wins. */
  remove(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.gone) return;
    p.gone = true;
    p.hand = [];
    if (this.phase === "gameOver") return;
    if (this.here.length < 2) {
      this.phase = "gameOver";
      return;
    }
    if (this.phase !== "playing") return;
    if (this.must !== null) {
      this.openLow(); // the card to open with may have left with them
      this.lead = this.turn;
    } else if (this.pile?.by === id || (!this.pile && this.turn === id)) this.clear(this.after(id));
    else if (this.turn === id) {
      this.turn = this.after(id);
      if (this.turn === this.pile!.by) this.clear(this.turn);
    }
  }

  /** Most chips first. */
  places(): string[] {
    return this.here.sort((a, b) => b.chips - a.chips || b.won - a.won).map((p) => p.id);
  }
}
