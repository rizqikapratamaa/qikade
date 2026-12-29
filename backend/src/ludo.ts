/**
 * Ludo (ADR-0030): the rules, and nothing about the network. The server rolls the die; the browser only
 * says which pawn moves.
 *
 * A pawn's place is how far it has walked: -1 in the yard, 0 to 50 on the ring, 51 to 55 up its own
 * colour, 56 home.
 */
import crypto from "node:crypto";
import { RuleError } from "./lamps.js";

export const LUDO_SEATS = 4;
/** The ring square each colour starts on: red, green, blue, yellow, clockwise round the board. */
export const START = [39, 0, 13, 26];
/** Start squares and lantern squares: nobody is sent home from these. */
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
export const YARD = -1;
export const HOME = 56;
const RING = 52;
const LAST_ON_RING = 50;
const NOTES_KEPT = 40;

export type LudoNote = { seq: number } & (
  | { kind: "roll"; player: string; die: number }
  | { kind: "move"; player: string; pawn: number; from: number; to: number }
  | { kind: "capture"; player: string; victim: string }
  | { kind: "home"; player: string }
  | { kind: "pass"; player: string; why: "none" | "sixes" }
  | { kind: "win"; player: string }
);
type Told = LudoNote extends infer N ? (N extends LudoNote ? Omit<N, "seq"> : never) : never;

export interface LudoPlayer {
  id: string;
  color: number;
  pawns: number[];
  /** Rival pawns sent home, for the results. */
  captures: number;
  gone: boolean;
}

export const cellOf = (color: number, place: number) => (START[color] + place) % RING;
const fair = () => 1 + crypto.randomInt(6);

/** How long a game is: all four pawns, or two with one of them already out. */
export const MODES = ["classic", "quick"] as const;
export type Mode = (typeof MODES)[number];

export class Ludo {
  readonly players: LudoPlayer[];
  phase: "playing" | "gameOver" = "playing";
  turn: string;
  stage: "roll" | "move" = "roll";
  die = 0;
  /** Counts the throws, so that the browser can tell two sixes apart. */
  rolls = 0;
  winner: string | null = null;
  notes: LudoNote[] = [];
  private seq = 0;
  private sixes = 0;

  constructor(
    seats: { id: string; color: number }[],
    mode: Mode = "classic",
    private readonly luck: () => number = fair,
  ) {
    if (seats.length < 2) throw new RuleError("need_players");
    if (seats.length > LUDO_SEATS || new Set(seats.map((s) => s.color)).size !== seats.length) throw new RuleError("too_many_players");
    this.players = [...seats]
      .sort((a, b) => a.color - b.color)
      // Quick: two pawns, one of them already out.
      .map((s) => ({ id: s.id, color: s.color, pawns: mode === "quick" ? [0, YARD] : [YARD, YARD, YARD, YARD], captures: 0, gone: false }));
    this.turn = this.players[0].id;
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
    this.notes.push({ seq: ++this.seq, ...note } as LudoNote);
    if (this.notes.length > NOTES_KEPT) this.notes.shift();
  }

  private mine(id: string, stage: "roll" | "move") {
    if (this.phase !== "playing") throw new RuleError("not_now");
    if (this.turn !== id) throw new RuleError("not_your_turn");
    if (this.stage !== stage) throw new RuleError("not_now");
    return this.player(id);
  }

  /** The pawns of the player to move that the die lets walk. */
  movable(): number[] {
    if (this.phase !== "playing" || this.stage !== "move") return [];
    return this.fits(this.player(this.turn));
  }

  private fits(p: LudoPlayer) {
    return p.pawns.flatMap((place, i) => (place === YARD ? (this.die === 6 ? [i] : []) : place < HOME && place + this.die <= HOME ? [i] : []));
  }

  /** Rival pawns that a pawn of `color` would send home by stopping at `place`. */
  private victims(color: number, place: number) {
    if (place > LAST_ON_RING) return [];
    const at = cellOf(color, place);
    if (SAFE.includes(at)) return [];
    return this.players
      .filter((o) => o.color !== color && !o.gone)
      .flatMap((o) => o.pawns.flatMap((q, i) => (q >= 0 && q <= LAST_ON_RING && cellOf(o.color, q) === at ? [{ player: o, pawn: i }] : [])));
  }

  private pass() {
    const from = this.players.findIndex((p) => p.id === this.turn);
    for (let step = 1; step <= this.players.length; step++) {
      const next = this.players[(from + step) % this.players.length];
      if (next.gone) continue;
      this.turn = next.id;
      break;
    }
    this.stage = "roll";
    this.sixes = 0;
  }

  roll(id: string) {
    const p = this.mine(id, "roll");
    this.die = this.luck();
    this.rolls++;
    this.sixes = this.die === 6 ? this.sixes + 1 : 0;
    this.note({ kind: "roll", player: id, die: this.die });
    if (this.sixes === 3) {
      this.note({ kind: "pass", player: id, why: "sixes" });
      return this.pass();
    }
    if (!this.fits(p).length) {
      this.note({ kind: "pass", player: id, why: "none" });
      return this.pass();
    }
    this.stage = "move";
  }

  move(id: string, pawn: number) {
    const p = this.mine(id, "move");
    if (!this.fits(p).includes(pawn)) throw new RuleError("cannot_move");
    const from = p.pawns[pawn];
    const to = from === YARD ? 0 : from + this.die;
    const hit = this.victims(p.color, to);
    p.pawns[pawn] = to;
    this.note({ kind: "move", player: id, pawn, from, to });
    for (const { player, pawn: theirs } of hit) {
      player.pawns[theirs] = YARD;
      p.captures++;
      this.note({ kind: "capture", player: id, victim: player.id });
    }
    if (to === HOME) this.note({ kind: "home", player: id });
    if (p.pawns.every((q) => q === HOME)) return this.win(id);
    // A six, a rival sent home or a pawn brought home earns another throw.
    if (this.die === 6 || hit.length || to === HOME) this.stage = "roll";
    else this.pass();
  }

  private win(id: string) {
    this.phase = "gameOver";
    this.winner = id;
    this.note({ kind: "win", player: id });
  }

  /** The clock ran out: throw, or move the pawn a sensible player would. */
  auto() {
    if (this.phase !== "playing") return;
    if (this.stage === "roll") return this.roll(this.turn);
    const p = this.player(this.turn);
    const worth = (i: number) => {
      const from = p.pawns[i];
      const to = from === YARD ? 0 : from + this.die;
      return this.victims(p.color, to).length ? 400 : to === HOME ? 300 : from === YARD ? 200 : to;
    };
    this.move(this.turn, this.fits(p).sort((a, b) => worth(b) - worth(a))[0]);
  }

  /** A player left: their pawns come off the board. The last one at the table wins. */
  remove(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.gone) return;
    p.gone = true;
    if (this.phase !== "playing") return;
    const here = this.players.filter((x) => !x.gone);
    if (here.length === 1) return this.win(here[0].id);
    if (this.turn === id) this.pass();
  }

  /** Winner first, then by how far the pawns got. */
  places(): string[] {
    const walked = (p: LudoPlayer) => p.pawns.reduce((sum, q) => sum + q + 1, 0);
    return this.players
      .filter((p) => !p.gone)
      .sort((a, b) => Number(b.id === this.winner) - Number(a.id === this.winner) || walked(b) - walked(a))
      .map((p) => p.id);
  }
}
