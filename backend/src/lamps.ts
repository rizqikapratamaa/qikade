/**
 * Seven Lamps: the rules of the arcade card game (ADR-0027). Pure: no I/O, no timers, no clock. The
 * server owns the only copy of a match, so the order of the deck never reaches a browser.
 */
import crypto from "node:crypto";

export type Action = "lock" | "surge" | "fuse";
export type Boost = "+2" | "+4" | "+6" | "+8" | "+10" | "x2";
export type Card = number | Boost | Action;

export const BOOSTS: Boost[] = ["+2", "+4", "+6", "+8", "+10", "x2"];
export const ACTIONS: Action[] = ["lock", "surge", "fuse"];
export const TARGETS = [100, 200, 300];
export const LAMPS = 7;
export const LAMP_BONUS = 15;
export const SURGE_DRAWS = 3;

/** 94 cards: n copies of each number n (one 0), one of each boost, three of each action. */
export function fullDeck(): Card[] {
  const deck: Card[] = [0];
  for (let n = 1; n <= 12; n++) for (let i = 0; i < n; i++) deck.push(n);
  deck.push(...BOOSTS);
  for (const a of ACTIONS) deck.push(a, a, a);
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

export type Status = "in" | "banked" | "blown" | "out";

export interface Player {
  id: string;
  total: number;
  status: Status;
  numbers: number[];
  boosts: Boost[];
  fuse: boolean;
  /** Points scored in the round that just ended. */
  gain: number;
  /** Left the room: never dealt in again. */
  gone: boolean;
}

export type Note =
  | { kind: "draw"; player: string; card: Card }
  | { kind: "blown"; player: string; card: number }
  | { kind: "saved"; player: string; card: number }
  | { kind: "bank"; player: string; points: number }
  | { kind: "action"; player: string; target: string; card: Action }
  | { kind: "discard"; player: string; card: Action }
  | { kind: "seven"; player: string };

type Task = { type: "draw"; player: string; left: number; surge: boolean; held: Action[] } | { type: "pick"; card: Action; by: string };

export type Phase = "playing" | "roundEnd" | "gameOver";

export function score(p: Pick<Player, "numbers" | "boosts" | "status">): number {
  if (p.status === "blown" || p.status === "out") return 0;
  let points = p.numbers.reduce((a, b) => a + b, 0);
  if (p.boosts.includes("x2")) points *= 2;
  for (const b of p.boosts) if (b !== "x2") points += Number(b);
  if (new Set(p.numbers).size >= LAMPS) points += LAMP_BONUS;
  return points;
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
  notes: (Note & { seq: number })[] = [];
  private seq = 0;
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
    this.players = ids.map((id) => ({ id, total: 0, status: "in", numbers: [], boosts: [], fuse: false, gain: 0, gone: false }));
    this.deck = this.newDeck();
    this.startRound();
  }

  get deckCount() {
    return this.deck.length;
  }

  /** The card someone has to aim before the game can go on. */
  get pick(): { card: Action; by: string; targets: string[] } | null {
    const t = this.queue[0];
    return this.phase === "playing" && t?.type === "pick" ? { card: t.card, by: t.by, targets: this.targetsFor(t.card, t.by) } : null;
  }

  /** The player the game is waiting for. */
  get waitingFor(): string | null {
    return this.phase !== "playing" ? null : (this.pick?.by ?? this.turn);
  }

  player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("no_player");
    return p;
  }

  startRound() {
    if (this.phase === "gameOver") throw new RuleError("game_over");
    if (this.round > 0 && this.phase !== "roundEnd") throw new RuleError("round_running");
    for (const p of this.players) {
      this.discards.push(...p.numbers, ...p.boosts, ...(p.fuse ? (["fuse"] as Card[]) : []));
      Object.assign(p, { numbers: [], boosts: [], fuse: false, gain: 0, status: p.gone ? "out" : "in" });
    }
    this.round++;
    this.phase = "playing";
    this.notes = [];
    this.turn = null;
    this.dealer = (this.dealer + 1) % this.players.length;
    this.cursor = this.dealer;
    this.dealing = true;
    this.queue = [];
    for (let i = 1; i <= this.players.length; i++) {
      const p = this.players[(this.dealer + i) % this.players.length];
      if (p.status === "in") this.queue.push({ type: "draw", player: p.id, left: 1, surge: false, held: [] });
    }
    this.advance();
  }

  draw(id: string) {
    this.expectTurn(id);
    this.queue.push({ type: "draw", player: id, left: 1, surge: false, held: [] });
    this.turn = null;
    this.advance();
  }

  bank(id: string) {
    this.expectTurn(id);
    this.stand(this.player(id));
    this.turn = null;
    this.advance();
  }

  choose(by: string, target: string) {
    const pick = this.pick;
    if (!pick || pick.by !== by) throw new RuleError("not_your_pick");
    if (!pick.targets.includes(target)) throw new RuleError("bad_target");
    this.queue.shift();
    this.apply(pick.card, by, target);
    this.advance();
  }

  /** Time ran out, or the player is away: the choice that loses them nothing. */
  auto() {
    const pick = this.pick;
    if (pick) this.choose(pick.by, pick.targets.includes(pick.by) ? pick.by : pick.targets[0]);
    else if (this.turn) this.bank(this.turn);
  }

  /** A player leaves the room: their hand stops counting and they are not dealt in again. */
  remove(id: string) {
    const p = this.player(id);
    p.gone = true;
    if (this.phase !== "playing") return;
    p.status = "out";
    this.queue = this.queue.filter((t) => (t.type === "draw" ? t.player !== id : t.by !== id));
    if (this.turn === id) this.turn = null;
    this.advance();
  }

  private expectTurn(id: string) {
    if (this.phase !== "playing" || this.turn !== id || this.queue.length) throw new RuleError("not_your_turn");
  }

  private note(n: Note) {
    this.notes.push({ ...n, seq: ++this.seq });
    if (this.notes.length > 40) this.notes.shift();
  }

  private active() {
    return this.players.filter((p) => p.status === "in");
  }

  private stand(p: Player) {
    p.status = "banked";
    this.note({ kind: "bank", player: p.id, points: score(p) });
  }

  private targetsFor(card: Action, by: string): string[] {
    const active = this.active();
    return (card === "fuse" ? active.filter((p) => p.id !== by && !p.fuse) : active).map((p) => p.id);
  }

  private apply(card: Action, by: string, target: string) {
    const to = this.player(target);
    this.note({ kind: "action", player: by, target, card });
    if (card === "fuse") {
      to.fuse = true;
      return;
    }
    this.discards.push(card);
    if (card === "lock") this.stand(to);
    else this.queue.unshift({ type: "draw", player: target, left: SURGE_DRAWS, surge: true, held: [] });
  }

  private take(): Card {
    if (!this.deck.length) {
      this.deck = this.reshuffle(this.discards);
      this.discards = [];
    }
    const card = this.deck.shift();
    if (card === undefined) throw new RuleError("deck_empty");
    return card;
  }

  /** One card for the player of a draw task. Returns true when it lit the seventh lamp. */
  private deal(task: Extract<Task, { type: "draw" }>): boolean {
    const p = this.player(task.player);
    const card = this.take();
    this.note({ kind: "draw", player: p.id, card });
    if (typeof card === "number") {
      if (p.numbers.includes(card)) {
        if (p.fuse) {
          p.fuse = false;
          this.discards.push(card, "fuse");
          this.note({ kind: "saved", player: p.id, card });
        } else {
          p.numbers.push(card); // kept in the hand so everyone sees what blew it
          p.status = "blown";
          this.note({ kind: "blown", player: p.id, card });
        }
        return false;
      }
      p.numbers.push(card);
      if (p.numbers.length < LAMPS) return false;
      this.note({ kind: "seven", player: p.id });
      return true;
    }
    if (card === "lock" || card === "surge" || card === "fuse") {
      if (card === "fuse" && !p.fuse) p.fuse = true;
      else if (task.surge) task.held.push(card); // aimed after the surge is over
      else this.queue.unshift({ type: "pick", card, by: p.id });
      return false;
    }
    p.boosts.push(card);
    return false;
  }

  /** Run queued draws until someone has to decide something. */
  private advance() {
    while (this.phase === "playing") {
      const task = this.queue[0];
      if (!task) break;
      if (task.type === "pick") {
        const targets = this.player(task.by).status === "in" ? this.targetsFor(task.card, task.by) : [];
        if (targets.length > 1) return; // a real choice
        this.queue.shift();
        if (targets.length === 1) this.apply(task.card, task.by, targets[0]);
        else {
          this.discards.push(task.card);
          this.note({ kind: "discard", player: task.by, card: task.card });
        }
        continue;
      }
      const p = this.player(task.player);
      if (task.left > 0 && p.status === "in") {
        task.left--;
        const i = this.queue.indexOf(task);
        const lit = this.deal(task);
        if (lit) return this.endRound();
        // A pick pushed in front by this card goes first; a finished draw task leaves the queue.
        if (task.left === 0 || p.status !== "in") this.finish(task, this.queue.indexOf(task, i));
        continue;
      }
      this.finish(task, 0);
    }
    if (this.phase !== "playing") return;
    if (!this.active().length) return this.endRound();
    if (!this.turn) this.nextTurn();
  }

  private finish(task: Extract<Task, { type: "draw" }>, at: number) {
    this.queue.splice(at, 1);
    const p = this.player(task.player);
    const held = task.held.splice(0);
    if (p.status === "in") this.queue.splice(at, 0, ...held.map((card): Task => ({ type: "pick", card, by: p.id })));
    else this.discards.push(...held);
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
    for (const t of this.queue) this.discards.push(...(t.type === "pick" ? [t.card] : t.held));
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
