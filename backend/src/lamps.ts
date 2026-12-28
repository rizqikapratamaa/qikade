/**
 * Seven Lamps: the rules of the arcade card game (ADR-0027, ADR-0033). Pure: no I/O, no timers, no clock.
 * The server owns the only copy of a match, so the order of the deck never reaches a browser.
 */
import crypto from "node:crypto";

/** Cards that count as a number and do something more. */
export type Odd = "u7" | "l13" | "z0";
export type Boost = "+2" | "+4" | "+6" | "+8" | "+10" | "x2";
export type Drain = "-2" | "-4" | "-6" | "-8" | "-10" | "d2";
export type Action = "lock" | "surge" | "fuse" | "more" | "swap" | "steal" | "toss" | "over";
export type Card = number | Odd | Boost | Drain | Action;

export const BOOSTS: Boost[] = ["+2", "+4", "+6", "+8", "+10", "x2"];
export const DRAINS: Drain[] = ["-2", "-4", "-6", "-8", "-10", "d2"];
export const ODDS: Record<Odd, number> = { u7: 7, l13: 13, z0: 0 };
/** How many of each action card. */
export const ACTIONS: Record<Action, number> = { lock: 3, surge: 3, fuse: 3, more: 2, swap: 2, steal: 2, toss: 2, over: 2 };
export const TARGETS = [100, 200, 300];
export const LAMPS = 7;
export const LAMP_BONUS = 15;
export const SURGE_DRAWS = 3;
export const OVERLOAD_DRAWS = 4;
/** From this chance of a repeat on, the table turns the card over slowly. */
const RISKY = 1 / 3;

/** The number a card counts as, or undefined when it is not a number card. */
export const numberOf = (c: Card): number | undefined => (typeof c === "number" ? c : ODDS[c as Odd]);
const isNumber = (c: Card) => numberOf(c) !== undefined;
const isBoost = (c: Card): c is Boost => BOOSTS.includes(c as Boost);
const isDrain = (c: Card): c is Drain => DRAINS.includes(c as Drain);

/** 125 cards. One of the seven 7s is the unlucky one; the lucky 13 and the blackout 0 come on top. */
export function fullDeck(): Card[] {
  const deck: Card[] = [0, "u7", "l13", "z0", ...BOOSTS, ...DRAINS];
  for (let n = 1; n <= 13; n++) for (let i = n === 7 ? 1 : 0; i < n; i++) deck.push(n);
  for (const [card, copies] of Object.entries(ACTIONS)) for (let i = 0; i < copies; i++) deck.push(card as Action);
  return deck;
}

export function shuffle(cards: Card[]): Card[] {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Two cards that may not lie in one hand: the place of the first and of the one that repeats it, or null.
 * Lucky 13 allows one pair of 13s, itself included.
 */
export function twins(cards: Card[]): [number, number] | null {
  for (let b = 1; b < cards.length; b++) {
    const n = numberOf(cards[b]);
    if (n === undefined) continue;
    const same = cards.slice(0, b).flatMap((c, i) => (numberOf(c) === n ? [i] : []));
    if (same.length > (n === 13 && cards.includes("l13") ? 1 : 0)) return [same[0], b];
  }
  return null;
}

const lampsOf = (cards: Card[]) => cards.filter(isNumber).length;

/** Numbers, then x2, then half rounded down, then plus, then minus, never below zero. Seven lamps add 15. */
export function worth(cards: Card[]): number {
  const seven = lampsOf(cards) >= LAMPS;
  if (cards.includes("z0") && !seven) return 0;
  let points = cards.reduce<number>((sum, c) => sum + (numberOf(c) ?? 0), 0);
  if (cards.includes("x2")) points *= 2;
  if (cards.includes("d2")) points = Math.floor(points / 2);
  for (const c of cards) if ((isBoost(c) && c !== "x2") || (isDrain(c) && c !== "d2")) points += Number(c);
  return Math.max(0, points) + (seven ? LAMP_BONUS : 0);
}

export type Status = "in" | "banked" | "blown" | "out";

/** A card on the table. `k` names it for as long as the match lasts, whoever holds it. */
export interface Held {
  k: number;
  v: Card;
}

export interface Player {
  id: string;
  total: number;
  status: Status;
  /** Face up, in the order they came. */
  cards: Held[];
  /** Points scored in the round that just ended. */
  gain: number;
  /** Left the room: never dealt in again. */
  gone: boolean;
}

/** Why a card is drawn. */
export type Why = "deal" | "turn" | "surge" | "over" | "more";
type Spot = { player: string; k: number };
type Seen = Spot & { v: Card };

/** Everything that changes on the table, so that a browser can show it step by step. */
export type Note =
  | { kind: "round"; player: string }
  | { kind: "shuffle"; deck: number }
  /** `k` is missing when the card did not go into the hand; `left` is how many this draw still has to go. */
  | { kind: "draw"; player: string; card: Card; k?: number; why: Why; left: number; deck: number; slow: boolean }
  | { kind: "wait"; player: string; card: Card }
  | { kind: "blown"; player: string; card: number; keys: [number, number] }
  | { kind: "saved"; player: string; card: number; keys: [number, number]; fuse: number }
  | { kind: "wipe"; player: string; keys: number[] }
  | { kind: "bank"; player: string; points: number; why: "turn" | "lock" | "more" | "late" }
  /** An action or a drain that reached a player. `k`: it stays in their hand. */
  | { kind: "use"; player: string; target: string; card: Card; k?: number; was: number }
  | { kind: "swap"; player: string; a: Seen; b: Seen }
  | { kind: "steal"; player: string; from: Seen }
  | { kind: "toss"; player: string; from: Seen }
  | { kind: "discard"; player: string; card: Card; why: "nobody" | "late" | "left" }
  | { kind: "seven"; player: string };

type Task =
  | { type: "draw"; player: string; left: number; why: Why; held: Card[] }
  | { type: "pick"; id: number; card: Card; by: string }
  | { type: "bank"; player: string };
type DrawTask = Extract<Task, { type: "draw" }>;

/** A card that somebody has to aim: at a player, at a card, or at two cards of different players. */
export type Pick = { id: number; card: Card; by: string } & (
  | { kind: "player"; targets: { id: string; now: number; then: number }[] }
  | { kind: "card" | "swap"; cards: Spot[] }
);

export type Phase = "playing" | "roundEnd" | "gameOver";

const values = (p: Player) => p.cards.map((c) => c.v);
const holds = (p: Player, card: Card) => p.cards.some((c) => c.v === card);
/** Still has something to win or lose this round. */
const alive = (p: Player) => p.status === "in" || p.status === "banked";

export function score(p: Player): number {
  return alive(p) ? worth(values(p)) : 0;
}

/** Banking needs a number or a boost, and no Blackout. */
export function canBank(p: Player): boolean {
  return p.status === "in" && !holds(p, "z0") && p.cards.some((c) => isNumber(c.v) || isBoost(c.v));
}

export class RuleError extends Error {}

export class Match {
  players: Player[];
  round = 0;
  phase: Phase = "playing";
  winner: string | null = null;
  /** Whose turn it is, once the deal and any pending card are settled. */
  turn: string | null = null;
  /** Events of the current round, oldest first. `seq` grows for the whole match. */
  notes: (Note & { seq: number; now?: Record<string, number> })[] = [];
  private seq = 0;
  private keys = 0;
  private picks = 0;
  private deck: Card[] = [];
  private discards: Card[] = [];
  private queue: Task[] = [];
  private dealer = -1;
  private cursor = 0;
  private dealing = false;

  constructor(
    ids: string[],
    readonly target: number,
    private readonly newDeck: () => Card[] = () => shuffle(fullDeck()),
    private readonly reshuffle: (cards: Card[]) => Card[] = shuffle,
  ) {
    if (ids.length < 2) throw new RuleError("need_players");
    this.players = ids.map((id) => ({ id, total: 0, status: "in", cards: [], gain: 0, gone: false }));
    this.deck = this.newDeck();
    this.startRound();
  }

  get deckCount() {
    return this.deck.length;
  }

  /** The card someone has to aim before the game can go on. */
  get pick(): Pick | null {
    const t = this.queue[0];
    return this.phase === "playing" && t?.type === "pick" ? this.pickFor(t) : null;
  }

  /** The Surge or Overload that is running. */
  get storm(): { player: string; card: "surge" | "over"; left: number } | null {
    const t = this.queue.find((x): x is DrawTask => x.type === "draw" && (x.why === "surge" || x.why === "over"));
    return t && this.phase === "playing" ? { player: t.player, card: t.why as "surge" | "over", left: t.left } : null;
  }

  /** The player the game is waiting for. */
  get waitingFor(): string | null {
    const t = this.queue[0];
    return this.phase !== "playing" ? null : t?.type === "pick" ? t.by : this.turn;
  }

  player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("no_player");
    return p;
  }

  /** How a hand ended this round: banked by a Lock, or blown by these two cards. */
  ending(p: Player): { locked: boolean; twins: number[] } {
    const last = this.notes.findLast((n) => (n.kind === "bank" || n.kind === "blown") && n.player === p.id);
    return {
      locked: p.status === "banked" && last?.kind === "bank" && last.why === "lock",
      twins: p.status === "blown" && last?.kind === "blown" ? last.keys : [],
    };
  }

  startRound() {
    if (this.phase === "gameOver") throw new RuleError("game_over");
    if (this.round > 0 && this.phase !== "roundEnd") throw new RuleError("round_running");
    for (const p of this.players) {
      this.discards.push(...values(p));
      Object.assign(p, { cards: [], gain: 0, status: p.gone ? "out" : "in" });
    }
    this.round++;
    this.phase = "playing";
    this.notes = [];
    this.turn = null;
    const n = this.players.length;
    do this.dealer = (this.dealer + 1) % n;
    while (this.players[this.dealer].gone && this.players.some((p) => !p.gone));
    this.cursor = this.dealer;
    this.dealing = true;
    this.queue = [];
    this.note({ kind: "round", player: this.players[this.dealer].id });
    for (let i = 1; i <= n; i++) {
      const p = this.players[(this.dealer + i) % n];
      if (p.status === "in") this.queue.push({ type: "draw", player: p.id, left: 1, why: "deal", held: [] });
    }
    this.advance();
  }

  draw(id: string) {
    this.expectTurn(id);
    this.queue.push({ type: "draw", player: id, left: 1, why: "turn", held: [] });
    this.turn = null;
    this.advance();
  }

  bank(id: string) {
    this.expectTurn(id);
    const p = this.player(id);
    if (!canBank(p)) throw new RuleError("cannot_bank");
    this.stand(p, "turn");
    this.turn = null;
    this.advance();
  }

  /**
   * Aim the pending card. `choice` comes straight from a browser: `{id, to}` for a player, `{id, cards: [k]}`
   * for a card, `{id, cards: [k, k]}` for a swap. `id` is the pick it answers, so that a second tap can
   * never land on the next card.
   */
  choose(by: string, choice: unknown) {
    const pick = this.pick;
    if (!pick || pick.by !== by) throw new RuleError("not_your_pick");
    const { id, to, cards } = (choice ?? {}) as { id?: unknown; to?: unknown; cards?: unknown };
    if (id !== pick.id) throw new RuleError("not_your_pick");
    let aim: string | Spot[];
    if (pick.kind === "player") {
      if (!pick.targets.some((t) => t.id === to)) throw new RuleError("bad_target");
      aim = to as string;
    } else {
      if (!Array.isArray(cards) || cards.length !== (pick.kind === "swap" ? 2 : 1)) throw new RuleError("bad_target");
      aim = cards.map((k) => {
        const spot = pick.cards.find((c) => c.k === k);
        if (!spot) throw new RuleError("bad_target");
        return spot;
      });
      if (pick.kind === "swap" && aim[0].player === aim[1].player) throw new RuleError("bad_target");
    }
    this.queue.shift();
    this.apply(pick.card, by, aim);
    this.advance();
  }

  /**
   * Time ran out, or the player is away. A card they had to aim is thrown away, so being slow never hurts
   * anyone. On their turn they bank; with nothing they may bank (no cards, or Blackout) they sit the rest
   * of the round out for what the hand is worth.
   */
  auto() {
    const t = this.queue[0];
    if (this.phase !== "playing") return;
    if (t?.type === "pick") {
      this.queue.shift();
      this.toss(t.card, t.by, "late");
    } else if (this.turn) {
      this.stand(this.player(this.turn), "late");
      this.turn = null;
    }
    this.advance();
  }

  /** A player leaves the room: their hand stops counting and they are not dealt in again. */
  remove(id: string) {
    const p = this.player(id);
    p.gone = true;
    if (this.phase !== "playing") return;
    p.status = "out";
    this.queue = this.queue.filter((t) => {
      if ((t.type === "pick" ? t.by : t.player) !== id) return true;
      if (t.type === "pick") this.toss(t.card, id, "left");
      if (t.type === "draw") this.discards.push(...t.held);
      return false;
    });
    if (this.turn === id) this.turn = null;
    this.advance();
  }

  private expectTurn(id: string) {
    if (this.phase !== "playing" || this.turn !== id || this.queue.length) throw new RuleError("not_your_turn");
  }

  /** `changed`: players whose hands are worth something else `now`. */
  private note(n: Note, ...changed: Player[]) {
    this.notes.push({ ...n, seq: ++this.seq, ...(changed.length && { now: Object.fromEntries(changed.map((p) => [p.id, score(p)])) }) });
    if (this.notes.length > 500) this.notes.shift();
  }

  private stand(p: Player, why: "turn" | "lock" | "more" | "late") {
    p.status = "banked";
    this.note({ kind: "bank", player: p.id, points: score(p), why }, p);
  }

  private toss(card: Card, player: string, why: "nobody" | "late" | "left") {
    this.discards.push(card);
    this.note({ kind: "discard", player, card, why });
  }

  // ---- who and what a card may be aimed at ----

  private pickFor({ id, card, by }: { id: number; card: Card; by: string }): Pick {
    const me = this.player(by);
    const base = { id, card, by };
    if (card === "swap" || card === "steal" || card === "toss") {
      const mayTake = (p: Player, c: Held) => {
        if (card === "swap") return c.v !== "fuse";
        if (card === "steal") return p !== me && !(c.v === "fuse" && holds(me, "fuse"));
        return true;
      };
      const cards = alive(me) ? this.players.filter(alive).flatMap((p) => p.cards.filter((c) => mayTake(p, c)).map((c) => ({ player: p.id, k: c.k }))) : [];
      const hands = new Set(cards.map((c) => c.player));
      return { ...base, kind: card === "swap" ? "swap" : "card", cards: card === "swap" && hands.size < 2 ? [] : cards };
    }
    const may = (p: Player) => {
      if (card === "fuse") return p.status === "in" && p !== me && !holds(p, "fuse");
      if (card === "lock" || card === "surge") return p.status === "in";
      return alive(p); // Overload, One more and the drains
    };
    const targets = alive(me) ? this.players.filter(may) : [];
    return { ...base, kind: "player", targets: targets.map((p) => ({ id: p.id, now: score(p), then: isDrain(card) ? worth([...values(p), card]) : score(p) })) };
  }

  /** The only way to use the card, `null` when there is none, `undefined` when it is a real choice. */
  private forced(pick: Pick): string | Spot[] | null | undefined {
    if (pick.kind === "player") return pick.targets.length > 1 ? undefined : (pick.targets[0]?.id ?? null);
    if (!pick.cards.length) return null;
    return pick.cards.length === (pick.kind === "swap" ? 2 : 1) ? pick.cards : undefined;
  }

  private apply(card: Card, by: string, aim: string | Spot[]) {
    if (typeof aim !== "string") return this.trade(card, by, aim);
    const to = this.player(aim);
    const was = score(to);
    if (card === "fuse" || isDrain(card)) {
      const k = this.give(to, card);
      return this.note({ kind: "use", player: by, target: aim, card, k, was }, to);
    }
    this.discards.push(card);
    this.note({ kind: "use", player: by, target: aim, card, was }, to);
    if (card === "lock") this.stand(to, "lock");
    else if (card === "more") this.queue.unshift({ type: "draw", player: aim, left: 1, why: "more", held: [] }, { type: "bank", player: aim });
    else this.queue.unshift({ type: "draw", player: aim, left: card === "over" ? OVERLOAD_DRAWS : SURGE_DRAWS, why: card as "surge" | "over", held: [] });
  }

  /** Swap, Steal and Discard work on cards that lie face up. */
  private trade(card: Card, by: string, spots: Spot[]) {
    this.discards.push(card);
    const me = this.player(by);
    const seen = spots.map((s) => {
      const p = this.player(s.player);
      const at = p.cards.findIndex((c) => c.k === s.k);
      return { p, at, held: p.cards[at] };
    });
    const [a, b] = seen;
    const told = ({ p, held }: (typeof seen)[number]): Seen => ({ player: p.id, ...held });
    if (card === "swap") {
      a.p.cards[a.at] = b.held;
      b.p.cards[b.at] = a.held;
      this.note({ kind: "swap", player: by, a: told(a), b: told(b) }, a.p, b.p);
      return this.settle(a.p === me ? [a.p, b.p] : b.p === me ? [b.p, a.p] : [a.p, b.p]);
    }
    a.p.cards.splice(a.at, 1);
    if (card === "toss") {
      this.discards.push(a.held.v);
      return this.note({ kind: "toss", player: by, from: told(a) }, a.p);
    }
    me.cards.push(a.held);
    this.note({ kind: "steal", player: by, from: told(a) }, me, a.p);
    this.settle([me, a.p]);
  }

  /** Hands that changed without a draw: a repeat blows a fuse here too, and a seventh number counts. */
  private settle(touched: Player[]) {
    for (const p of touched) this.checkRepeat(p);
    for (const p of touched) if (alive(p) && lampsOf(values(p)) >= LAMPS) return this.light(p);
  }

  // ---- drawing ----

  private give(p: Player, v: Card): number {
    const k = ++this.keys;
    p.cards.push({ k, v });
    return k;
  }

  private take(): Card {
    const card = this.deck.shift();
    if (card === undefined) throw new RuleError("deck_empty");
    return card;
  }

  private checkRepeat(p: Player) {
    const pair = alive(p) && twins(values(p));
    if (!pair) return;
    const [first, second] = pair.map((i) => p.cards[i]);
    const n = numberOf(second.v)!;
    const fuse = p.cards.find((c) => c.v === "fuse");
    if (fuse) {
      p.cards = p.cards.filter((c) => c !== second && c !== fuse);
      this.discards.push(second.v, "fuse");
      this.note({ kind: "saved", player: p.id, card: n, keys: [first.k, second.k], fuse: fuse.k }, p);
    } else {
      p.status = "blown"; // the cards stay in the hand, so everyone sees what blew it
      this.note({ kind: "blown", player: p.id, card: n, keys: [first.k, second.k] }, p);
    }
  }

  private light(p: Player) {
    this.note({ kind: "seven", player: p.id }, p);
    this.endRound();
  }

  /** One card for the player of a draw task. */
  private deal(task: DrawTask) {
    const p = this.player(task.player);
    if (!this.deck.length) {
      this.deck = this.reshuffle(this.discards);
      this.discards = [];
      this.note({ kind: "shuffle", deck: this.deck.length });
    }
    const hand = values(p);
    const repeats = (c: Card) => c !== "u7" && isNumber(c) && twins([...hand, c]) !== null;
    const fused = hand.includes("fuse");
    const slow = task.why === "turn" && !fused && this.deck.filter(repeats).length / this.deck.length >= RISKY;
    const card = this.take();
    const drew = { kind: "draw" as const, player: p.id, card, why: task.why, left: task.left, deck: this.deck.length, slow };

    const aimed = isDrain(card) || (card in ACTIONS && (card !== "fuse" || fused));
    if (aimed) {
      this.note(drew);
      // During a surge everything but a second fuse waits until the draws are over.
      if ((task.why === "surge" || task.why === "over") && card !== "fuse") {
        task.held.push(card);
        this.note({ kind: "wait", player: p.id, card });
      } else this.queue.unshift({ type: "pick", id: ++this.picks, card, by: p.id });
      return;
    }
    const blows = repeats(card);
    const k = this.give(p, card);
    if (blows) {
      this.note({ ...drew, k }); // its points are told once it is known whether the fuse holds
      return this.checkRepeat(p);
    }
    this.note({ ...drew, k }, p);
    if (card === "u7") {
      const gone = p.cards.filter((c) => c.k !== k && c.v !== "fuse");
      p.cards = p.cards.filter((c) => !gone.includes(c));
      this.discards.push(...gone.map((c) => c.v));
      this.note({ kind: "wipe", player: p.id, keys: gone.map((c) => c.k) }, p);
    }
    if (lampsOf(values(p)) >= LAMPS) this.light(p);
  }

  /** Run queued tasks until someone has to decide something. */
  private advance() {
    while (this.phase === "playing") {
      const task = this.queue[0];
      if (!task) break;
      if (task.type === "pick") {
        const aim = this.forced(this.pickFor(task));
        if (aim === undefined) return; // a real choice
        this.queue.shift();
        if (aim === null) this.toss(task.card, task.by, "nobody");
        else this.apply(task.card, task.by, aim);
        continue;
      }
      const p = this.player(task.player);
      if (task.type === "bank") {
        this.queue.shift();
        if (p.status === "in") this.stand(p, "more");
        continue;
      }
      // A banked player can still be made to draw, but is not dealt to and has no turn.
      const goes = () => (task.why === "deal" || task.why === "turn" ? p.status === "in" : alive(p));
      if (task.left > 0 && goes()) {
        task.left--;
        this.deal(task);
        if (this.phase !== "playing") return;
        if (task.left > 0 && goes()) continue;
      }
      // A pick this card put in front goes first; what was held back follows it.
      const held = task.held.splice(0);
      const next = alive(p) ? held.map((card): Task => ({ type: "pick", id: ++this.picks, card, by: p.id })) : [];
      if (!next.length) this.discards.push(...held);
      this.queue.splice(this.queue.indexOf(task), 1, ...next);
    }
    if (this.phase !== "playing") return;
    if (!this.players.some((p) => p.status === "in")) return this.endRound();
    if (!this.turn) this.nextTurn();
  }

  private nextTurn() {
    const n = this.players.length;
    if (this.dealing) {
      this.dealing = false;
      this.cursor = this.dealer;
    }
    for (let i = 1; i <= n; i++) {
      const at = (this.cursor + i) % n;
      if (this.players[at].status === "in") {
        this.cursor = at;
        this.turn = this.players[at].id;
        return;
      }
    }
  }

  private endRound() {
    for (const p of this.players) {
      p.gain = score(p);
      p.total += p.gain;
    }
    // Cards that were never aimed go back with the discards.
    for (const t of this.queue) this.discards.push(...(t.type === "pick" ? [t.card] : t.type === "draw" ? t.held : []));
    this.queue = [];
    this.turn = null;
    const playing = this.players.filter((p) => !p.gone);
    const best = Math.max(0, ...playing.map((p) => p.total));
    const leaders = playing.filter((p) => p.total === best);
    if (best >= this.target && leaders.length === 1) {
      this.phase = "gameOver";
      this.winner = leaders[0].id;
    } else this.phase = "roundEnd";
  }
}
