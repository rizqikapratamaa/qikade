/**
 * Wolf Moon (ADR-0031): a hidden-role game for 5 to 12. The rules, and nothing about the network.
 *
 * Everything here is secret until arcade.ts decides who may see it: roles, the pack's choices and what
 * the Seer learned must never reach a browser that has no right to them.
 */
import crypto from "node:crypto";
import { RuleError } from "./lamps.js";

export const WOLF_MIN = 5;
export const WOLF_SEATS = 12;
export const SPECIALS = ["seer", "guard", "hunter"] as const;
export type Special = (typeof SPECIALS)[number];
export type Role = "werewolf" | "villager" | Special;
export type Side = "village" | "wolves";
export type Phase = "deal" | "night" | "day" | "verdict" | "hunter" | "gameOver";
const NOTES_KEPT = 40;

export const wolvesFor = (players: number) => (players >= 10 ? 3 : players >= 7 ? 2 : 1);
/** Who is dealt by default: the Seer always, the Guard from 7 players, the Hunter from 10. */
export const specialsFor = (players: number): Record<Special, boolean> => ({ seer: true, guard: players >= 7, hunter: players >= 10 });

export interface Villager {
  id: string;
  role: Role;
  alive: boolean;
  out: { how: "taken" | "voted" | "shot" | "left"; day: number } | null;
  ready: boolean;
  /** The whole village may see the role. */
  revealed: boolean;
}

export type Happening = { day: number } & (
  | { kind: "taken"; player: string }
  | { kind: "saved"; player: string }
  | { kind: "quiet" }
  | { kind: "voted"; player: string }
  | { kind: "tie" }
  | { kind: "shot"; player: string; by: string }
);

/** What everybody at the table is told. Nothing secret goes in here. */
export type WolfNote = { seq: number } & (
  | { kind: "night"; day: number }
  | { kind: "dawn"; day: number; victim: string | null }
  | { kind: "vote"; player: string }
  | { kind: "verdict"; out: string | null }
  | { kind: "shot"; by: string; target: string }
  | { kind: "win"; side: Side }
);
type Told = WolfNote extends infer N ? (N extends WolfNote ? Omit<N, "seq"> : never) : never;

/** A whole number below `n`. */
export type Chance = (n: number) => number;
const fair: Chance = (n) => crypto.randomInt(n);

export class Wolf {
  readonly players: Villager[];
  phase: Phase = "deal";
  day = 1;
  /** Changes with every phase, so that the room knows to restart its clock. */
  step = 0;
  /** Tonight's choices: wolf to prey. */
  picks = new Map<string, string>();
  seen: { day: number; target: string; wolf: boolean }[] = [];
  guarding: string | null = null;
  guarded: string | null = null;
  votes = new Map<string, string | null>();
  /** Last night's victim, told at dawn. */
  victim: string | null = null;
  verdict: { out: string | null } | null = null;
  hunter: { id: string; then: "day" | "night" } | null = null;
  winner: Side | null = null;
  history: Happening[] = [];
  notes: WolfNote[] = [];
  private seq = 0;

  constructor(
    ids: string[],
    specials: Record<Special, boolean> = specialsFor(ids.length),
    private readonly chance: Chance = fair,
  ) {
    if (ids.length < WOLF_MIN) throw new RuleError("need_players");
    if (ids.length > WOLF_SEATS) throw new RuleError("too_many_players");
    const roles: Role[] = [...Array<Role>(wolvesFor(ids.length)).fill("werewolf"), ...SPECIALS.filter((s) => specials[s])];
    while (roles.length < ids.length) roles.push("villager");
    for (let i = roles.length - 1; i > 0; i--) {
      const j = chance(i + 1);
      [roles[i], roles[j]] = [roles[j], roles[i]];
    }
    this.players = ids.map((id, i) => ({ id, role: roles[i], alive: true, out: null, ready: false, revealed: false }));
  }

  get clock(): { kind: Exclude<Phase, "gameOver">; key: string } | null {
    return this.phase === "gameOver" ? null : { kind: this.phase, key: `wolf:${this.step}` };
  }

  player(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("not_playing");
    return p;
  }

  private living(role?: Role) {
    return this.players.filter((p) => p.alive && (!role || p.role === role));
  }

  private note(note: Told) {
    this.notes.push({ seq: ++this.seq, ...note } as WolfNote);
    if (this.notes.length > NOTES_KEPT) this.notes.shift();
  }

  private enter(phase: Phase) {
    this.phase = phase;
    this.step++;
  }

  private alive(id: string, phase: Phase) {
    if (this.phase !== phase) throw new RuleError("not_now");
    const p = this.player(id);
    if (!p.alive) throw new RuleError("you_are_out");
    return p;
  }

  private target(id: unknown) {
    const p = this.players.find((x) => x.id === id);
    if (!p?.alive) throw new RuleError("bad_target");
    return p;
  }

  // ---- the deal ----

  ready(id: string) {
    this.alive(id, "deal").ready = true;
    if (this.living().every((p) => p.ready)) this.dusk();
  }

  // ---- night ----

  private dusk() {
    this.picks.clear();
    this.guarding = null;
    this.votes.clear();
    this.verdict = null;
    this.victim = null;
    this.enter("night");
    this.note({ kind: "night", day: this.day });
  }

  /** The night's choice of whoever wakes: the pack's prey, the Seer's look, the Guard's watch. */
  pick(id: string, targetId: unknown) {
    const me = this.alive(id, "night");
    const target = this.target(targetId);
    if (me.role === "werewolf") {
      if (target.role === "werewolf") throw new RuleError("bad_target");
      this.picks.set(id, target.id);
    } else if (me.role === "seer") {
      if (this.seen.some((s) => s.day === this.day)) throw new RuleError("already_done");
      if (target.id === id) throw new RuleError("bad_target");
      this.seen.push({ day: this.day, target: target.id, wolf: target.role === "werewolf" });
    } else if (me.role === "guard") {
      if (this.guarding) throw new RuleError("already_done");
      if (target.id === this.guarded) throw new RuleError("twice_in_a_row");
      this.guarding = target.id;
    } else throw new RuleError("you_sleep");
    this.morningWhenDone();
  }

  /** A wolf thinks again, while the night lasts. */
  unpick(id: string) {
    this.alive(id, "night");
    this.picks.delete(id);
  }

  private morningWhenDone() {
    if (this.phase !== "night") return;
    const done = this.living().every((p) => (p.role === "werewolf" ? this.picks.has(p.id) : p.role === "seer" ? this.seen.some((s) => s.day === this.day) : p.role === "guard" ? this.guarding !== null : true));
    if (done) this.dawn();
  }

  private dawn() {
    // The pack's choice: the most picked, chance between equals. A pack that says nothing still hunts,
    // so that a game cannot stand still.
    const tally = new Map<string, number>();
    for (const prey of this.picks.values()) tally.set(prey, (tally.get(prey) ?? 0) + 1);
    const most = Math.max(0, ...tally.values());
    const choice = most ? [...tally].filter(([, n]) => n === most).map(([who]) => who) : this.living().filter((p) => p.role !== "werewolf").map((p) => p.id);
    const prey = this.player(choice[this.chance(choice.length)]);
    const saved = prey.id === this.guarding;
    this.guarded = this.guarding;
    this.history.push(saved ? { day: this.day, kind: "saved", player: prey.id } : { day: this.day, kind: "taken", player: prey.id });
    this.victim = saved ? null : prey.id;
    this.note({ kind: "dawn", day: this.day, victim: this.victim });
    if (!saved) {
      this.fall(prey, "taken");
      if (prey.role === "hunter") return this.aim(prey, "day");
    }
    this.proceed("day");
  }

  // ---- day ----

  vote(id: string, targetId: unknown) {
    this.alive(id, "day");
    const target = targetId === null || targetId === "skip" ? null : this.target(targetId).id;
    if (target === id) throw new RuleError("bad_target");
    const first = !this.votes.has(id);
    this.votes.set(id, target);
    if (first) this.note({ kind: "vote", player: id });
    this.countWhenDone();
  }

  private countWhenDone() {
    if (this.phase === "day" && this.living().every((p) => this.votes.has(p.id))) this.count();
  }

  private count() {
    const tally = new Map<string, number>();
    for (const [voter, target] of this.votes) if (target && this.player(voter).alive) tally.set(target, (tally.get(target) ?? 0) + 1);
    const most = Math.max(0, ...tally.values());
    const top = [...tally].filter(([, n]) => n === most).map(([who]) => who);
    const out = top.length === 1 ? this.player(top[0]) : null;
    if (out) {
      this.fall(out, "voted");
      out.revealed = true;
    }
    this.verdict = { out: out?.id ?? null };
    this.history.push(out ? { day: this.day, kind: "voted", player: out.id } : { day: this.day, kind: "tie" });
    this.enter("verdict");
    this.note({ kind: "verdict", out: out?.id ?? null });
  }

  private afterVerdict() {
    const out = this.verdict?.out ? this.player(this.verdict.out) : null;
    this.day++;
    if (out?.role === "hunter") return this.aim(out, "night");
    this.proceed("night");
  }

  // ---- the hunter ----

  private aim(hunter: Villager, then: "day" | "night") {
    hunter.revealed = true;
    this.hunter = { id: hunter.id, then };
    this.enter("hunter");
  }

  shoot(id: string, targetId: unknown) {
    if (this.phase !== "hunter" || this.hunter?.id !== id) throw new RuleError("not_now");
    if (targetId !== null && targetId !== "none") {
      const target = this.target(targetId);
      this.fall(target, "shot");
      target.revealed = true;
      this.history.push({ day: this.hunter.then === "night" ? this.day - 1 : this.day, kind: "shot", player: target.id, by: id });
      this.note({ kind: "shot", by: id, target: target.id });
    }
    const { then } = this.hunter;
    this.hunter = null;
    this.proceed(then);
  }

  // ---- shared ----

  private fall(p: Villager, how: "taken" | "voted" | "shot" | "left") {
    p.alive = false;
    p.out = { how, day: this.day };
  }

  /** Somebody has won when no wolf is left, or the wolves are as many as everyone else. */
  private decided() {
    const wolves = this.living("werewolf").length;
    const side: Side | null = wolves === 0 ? "village" : wolves >= this.living().length - wolves ? "wolves" : null;
    if (!side) return false;
    this.winner = side;
    this.enter("gameOver");
    this.note({ kind: "win", side });
    return true;
  }

  private proceed(to: "day" | "night") {
    if (this.decided()) return;
    if (to === "night") return this.dusk();
    this.enter("day");
  }

  /** The phase ran out of time. */
  auto() {
    if (this.phase === "deal") this.dusk();
    else if (this.phase === "night") this.dawn();
    else if (this.phase === "day") this.count();
    else if (this.phase === "verdict") this.afterVerdict();
    else if (this.phase === "hunter") this.shoot(this.hunter!.id, null);
  }

  /** A player left: out of the game, their card turned over. The game goes on without them. */
  remove(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p || this.phase === "gameOver") return;
    p.revealed = true;
    if (!p.alive) {
      if (this.phase === "hunter" && this.hunter?.id === id) this.shoot(id, null);
      return;
    }
    this.fall(p, "left");
    this.votes.delete(id);
    this.picks.delete(id);
    for (const [who, target] of this.picks) if (target === id) this.picks.delete(who);
    for (const [who, target] of this.votes) if (target === id) this.votes.delete(who);
    if (this.guarding === id) this.guarding = null;
    if (this.decided()) return;
    if (this.phase === "deal" && this.living().every((x) => x.ready)) this.dusk();
    this.morningWhenDone();
    this.countWhenDone();
  }
}
