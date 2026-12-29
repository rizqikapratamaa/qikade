/**
 * World Tycoon: Grand Tour, the rules of the arcade's city board game (ADR-0039). No I/O and no timers: the
 * room (arcade.ts) asks what the game is waiting for and calls auto() when the time is up. The server owns
 * the only copy of a match and rolls every die.
 *
 * A match is one generator that runs fifteen rounds and stops at every decision (`ask`). Bidding, buying a
 * share and trading happen beside it: they never hold up the turn that is being played.
 */
import crypto from "node:crypto";
import { RuleError } from "./lamps.js";

export const TYCOON_SEATS = 6;
export const TOUR_ROUNDS = 15;
export const SHARE_MAX = 2;
/** Trade offers one player may send while one turn is being played. */
export const OFFERS_PER_TURN = 3;

/** Every number of the game. Money is in thousands. `tycoon-board.js` prints the same ones. */
export const RULES = {
  start: 1200,
  /** By the number of players: how much more each later seat starts with, and how many cities are dealt. */
  seatBonus: [0, 0, 30, 80, 80, 110, 140],
  deal: [0, 0, 4, 3, 3, 2, 2],
  /** Turns each player has in a round, by the number of players. Three players get a second in rounds 5, 10, 15. */
  trips: [0, 0, 2, 1, 1, 1, 1],
  salary: 200,
  price: [150, 160, 170, 180, 190, 200, 210, 220],
  step: 10,
  up: [0.5, 0.7, 0.9],
  rent: [0.35, 0.9, 1.7, 2.8],
  cap: 500,
  share: 0.1,
  shareCost: 0.15,
  festival: 2,
  boom: 2,
  storm: 0.5,
  fuel: 10,
  fair: 0.75,
  build: 0.7,
  wind: 2,
  fly: 40,
  customs: 0.1,
  grant: 300,
  penalty: 200,
  sell: 0.5,
  floor: 0.5,
  grantCard: 100,
  toll: 20,
  nights: [2, 7],
  // The eight landmark powers, in the order of the regions.
  carnival: 30,
  cheaper: 0.8,
  theatre: 0.6,
  pays: 3,
  gate: 50,
  reserve: 40,
};

/** Region by region: the board spaces its cities stand on. */
export const REGIONS = [[1, 2], [3, 4, 5], [7, 8], [9, 10, 11], [13, 14], [15, 16, 17], [19, 20], [21, 22, 23]] as const;
export const CARNIVAL = 0, SKY = 1, AURORA = 2, THEATRE = 3, TERMINAL = 4, MARKET = 5, LIGHT = 6, RESERVE = 7;

export type Space = { kind: "city"; region: number; price: number } | { kind: "station" | "airport" | "festival" | "customs" };

export const BOARD = 24;
function board(): Space[] {
  const spaces: Space[] = Array.from({ length: BOARD }, () => ({ kind: "station" }));
  spaces[6] = { kind: "airport" };
  spaces[12] = { kind: "festival" };
  spaces[18] = { kind: "customs" };
  REGIONS.forEach((spots, region) => spots.forEach((at, k) => (spaces[at] = { kind: "city", region, price: RULES.price[region] + RULES.step * k })));
  return spaces;
}
export const SPACES: readonly Space[] = board();
export const CITIES: readonly number[] = REGIONS.flat();
const city = (at: number) => SPACES[at] as Extract<Space, { kind: "city" }>;

export const CARDS = ["grant", "halfbuild", "firstclass", "freepass", "craze", "handshake"] as const;
export type CardId = (typeof CARDS)[number];
export const EVENTS = ["boom", "storm", "fuel", "fair", "build", "wind"] as const;
export interface WorldEvent {
  kind: (typeof EVENTS)[number];
  /** The region a boom or a storm falls on; -1 for one that is everywhere. */
  region: number;
}

export interface TycoonPlayer {
  id: string;
  cash: number;
  at: number;
  /** Bonus cards kept for later: first class and free stay. */
  cards: CardId[];
  /** Times the bank had to start them again. */
  busts: number;
  /** The city with double rent this round, or -1. */
  craze: number;
  /** The next upgrade costs half. */
  half: boolean;
  /** The next city costs 30% less. */
  hand: boolean;
  /** Left the room. */
  gone: boolean;
}

export interface Deed {
  owner: string;
  /** 0 is a ticket office, then a stall, a hotel and the region's landmark. */
  level: number;
  /** Who holds a tenth of the rent. */
  shares: string[];
}

export interface Trade {
  id: number;
  from: string;
  to: string;
  give: number[];
  get: number[];
  /** Positive: `from` pays `to`. Negative: `to` pays `from`. */
  cash: number;
  /** The offer lapses once this many turns have started. */
  until: number;
}

export interface Auction {
  space: number;
  min: number;
  bid: number;
  bidder: string | null;
  who: string[];
  passed: string[];
}

/** A city that was just bought, and who has said whether they want a share of it. */
export interface Share {
  space: number;
  by: string;
  who: string[];
  yes: string[];
  no: string[];
}

/** What the game is waiting for. */
export type Ask =
  | { kind: "bonus"; player: string; cards: CardId[] }
  | { kind: "first" | "roll" | "reroll" | "fly" | "festival" | "upgrade" | "shares"; player: string }
  | { kind: "die"; player: string; options: number[] }
  | { kind: "buy"; player: string; space: number; cost: number }
  | { kind: "free"; player: string; space: number; rent: number }
  | { kind: "sell"; player: string; owed: number }
  | { kind: "auction" };

export type TycoonNote =
  | { kind: "round"; round: number; now: WorldEvent | null; next: WorldEvent | null }
  | { kind: "turn"; player: string }
  | { kind: "roll"; player: string; dice: [number, number] }
  | { kind: "move"; player: string; from: number; to: number; steps: number }
  | { kind: "fly"; player: string; from: number; to: number }
  | { kind: "bank"; player: string; amount: number; why: "station" | "carnival" | "reserve" | "grant" }
  | { kind: "fuel" | "customs"; player: string; amount: number }
  | { kind: "toll" | "sell"; player: string; to?: string; space: number; amount: number }
  | { kind: "card" | "played"; player: string; card: CardId }
  | { kind: "festival"; player: string; space: number }
  | { kind: "buy" | "won"; player: string; space: number; amount: number }
  | { kind: "auction" | "nobid"; space: number }
  | { kind: "bid"; player: string; space: number; amount: number }
  | { kind: "upgrade"; player: string; space: number; level: number; amount: number }
  | { kind: "rent"; player: string; to: string; space: number; amount: number; shares: string[] }
  | { kind: "invest"; player: string; to: string; space: number; amount: number }
  | { kind: "bust"; player: string; amount: number }
  | { kind: "offer" | "declined"; player: string; to: string }
  | { kind: "trade"; player: string; to: string; give: number[]; get: number[]; cash: number }
  | { kind: "over"; player: string };

/** The chance in the game, so that tests can rig it. */
export interface Dice {
  die: () => number;
  pick: <T>(list: readonly T[]) => T;
}
const fair: Dice = { die: () => crypto.randomInt(1, 7), pick: (list) => list[crypto.randomInt(list.length)] };

const r10 = (v: number) => Math.round(v / 10) * 10;
/** One die, the other, or both together. A double offers the number and its double. */
const options = (a: number, b: number) => (a === b ? [a, a * 2] : [Math.min(a, b), Math.max(a, b), a + b]);
const best = <T>(list: readonly T[], value: (x: T) => number): T => list.reduce((x, y) => (value(y) > value(x) ? y : x));

type Play = Generator<Ask, void, unknown>;

export class Tycoon {
  players: TycoonPlayer[];
  deeds = new Map<number, Deed>();
  /** Who built the landmark of each region. */
  marks: (string | null)[] = REGIONS.map(() => null);
  /** The city under the festival flag, or -1. */
  flag = -1;
  now: WorldEvent | null = null;
  next: WorldEvent | null = null;
  phase: "playing" | "gameOver" = "playing";
  winner: string | null = null;
  round = 1;
  turn: string;
  /** Turns started since the game began. */
  turns = 0;
  dice: [number, number] | null = null;
  ask: Ask | null = null;
  /** Grows with every decision taken, so that the room knows when to start its clock again. */
  asked = 0;
  auction: Auction | null = null;
  share: Share | null = null;
  trades: Trade[] = [];
  notes: (TycoonNote & { seq: number })[] = [];
  /** Net worth of every player, in seat order, at the start and after each round. */
  history: number[][] = [];
  /** What the last decision set in motion: the pages take a while to show it. */
  shown: TycoonNote[] = [];
  private seq = 0;
  private tradeId = 0;
  private sent = new Map<string, number>();
  private readonly play: Play;

  constructor(
    ids: string[],
    private readonly luck: Dice = fair,
  ) {
    if (ids.length < 2) throw new RuleError("need_players");
    if (ids.length > TYCOON_SEATS) throw new RuleError("too_many_players");
    const n = ids.length;
    this.players = ids.map((id, i) => ({ id, cash: RULES.start + RULES.seatBonus[n] * i, at: 0, cards: [], busts: 0, craze: -1, half: false, hand: false, gone: false }));
    this.turn = ids[0];
    this.opening();
    this.history.push(this.players.map((p) => this.worth(p.id)));
    this.play = this.match();
    this.step();
  }

  /** The same number of cities each, never two of one region, paid for out of the starting money. */
  private opening() {
    const n = this.players.length;
    for (let k = 0; k < RULES.deal[n]; k++) {
      for (let i = 0; i < n; i++) {
        const p = this.players[k % 2 ? n - 1 - i : i];
        const free = CITIES.filter((at) => !this.deeds.has(at));
        const elsewhere = free.filter((at) => !REGIONS[city(at).region].some((a) => this.deeds.get(a)?.owner === p.id));
        const at = this.luck.pick(elsewhere.length ? elsewhere : free);
        this.deeds.set(at, { owner: p.id, level: 0, shares: [] });
        p.cash -= city(at).price;
      }
    }
  }

  // ---------- what can be read off the table ----------

  player(id: string): TycoonPlayer {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("no_player");
    return p;
  }

  has(id: string, region: number) {
    return this.marks[region] === id;
  }

  cities(id: string): number[] {
    return CITIES.filter((at) => this.deeds.get(at)?.owner === id);
  }

  private mineIn(id: string, region: number) {
    return REGIONS[region].filter((at) => this.deeds.get(at)?.owner === id).length;
  }

  /** What a city costs today, for this player. */
  priceNow(at: number, id?: string) {
    const off = id !== undefined && this.player(id).hand ? 0.7 : 1;
    return r10(city(at).price * (this.now?.kind === "fair" ? RULES.fair : 1) * off);
  }

  /** What a visitor pays, under the event given (today's by default). */
  rent(at: number, event: WorldEvent | null = this.now) {
    const d = this.deeds.get(at);
    if (!d) return 0;
    const s = city(at);
    let rent = s.price * RULES.rent[d.level];
    if (event && event.region === s.region) {
      if (event.kind === "boom") rent *= RULES.boom;
      if (event.kind === "storm" && !this.has(d.owner, LIGHT)) rent *= RULES.storm;
    }
    if (this.flag === at) rent *= RULES.festival;
    if (this.player(d.owner).craze === at) rent *= 2;
    return Math.min(RULES.cap, r10(rent));
  }

  upCost(at: number, id: string) {
    let cost = city(at).price * RULES.up[this.deeds.get(at)!.level];
    if (this.now?.kind === "build") cost *= RULES.build;
    if (this.has(id, SKY)) cost *= RULES.cheaper;
    if (this.player(id).half) cost *= 0.5;
    return r10(cost);
  }

  canUpgrade(at: number, id: string) {
    const d = this.deeds.get(at);
    if (!d || d.owner !== id || d.level >= 3) return false;
    const { region } = city(at);
    if (this.now?.kind === "storm" && this.now.region === region && !this.has(id, LIGHT)) return false;
    // One landmark a region, for somebody with two cities of it.
    return d.level < 2 || (this.marks[region] === null && this.mineIn(id, region) >= 2);
  }

  /** The upgrades this player could pay for now. */
  builds(id: string) {
    const { cash } = this.player(id);
    return this.cities(id).filter((at) => this.canUpgrade(at, id) && this.upCost(at, id) <= cash);
  }

  /** What was paid for a city and all that stands on it. */
  spent(at: number) {
    const { price } = city(at);
    let total = price;
    for (let l = 0; l < this.deeds.get(at)!.level; l++) total += price * RULES.up[l];
    return total;
  }

  private shareValue(at: number) {
    return this.spent(at) * RULES.share;
  }

  /** What the bank pays for the top step of a city, or for the city once nothing stands on it. */
  sellValue(at: number) {
    const { level } = this.deeds.get(at)!;
    return r10(city(at).price * (level ? RULES.up[level - 1] : 1) * RULES.sell);
  }

  shareCost(at: number, id: string) {
    return r10(city(at).price * RULES.shareCost * (this.has(id, MARKET) ? 0.5 : 1));
  }

  worth(id: string) {
    const p = this.player(id);
    let total = p.cash - p.busts * RULES.penalty;
    for (const [at, d] of this.deeds) {
      if (d.owner === id) total += this.spent(at) - this.shareValue(at) * d.shares.length;
      total += d.shares.filter((x) => x === id).length * this.shareValue(at);
    }
    return Math.round(total);
  }

  /** Richest first; who sits earlier wins a tie. Those who left come last. */
  ranking(): string[] {
    const worth = new Map(this.players.map((p) => [p.id, this.worth(p.id)]));
    return [...this.players].sort((a, b) => Number(a.gone) - Number(b.gone) || worth.get(b.id)! - worth.get(a.id)!).map((p) => p.id);
  }

  /** What a city is worth to a player: its price, and more when it opens a landmark. Only open information. */
  cityWorth(id: string, at: number) {
    const { region, price } = city(at);
    const d = this.deeds.get(at);
    const mine = this.mineIn(id, region) - (d?.owner === id ? 1 : 0);
    const left = (TOUR_ROUNDS - this.round + 1) / TOUR_ROUNDS;
    return Math.round(price * (1 + 0.35 * left + (mine === 1 && this.marks[region] === null ? 0.45 * left : 0)) + (d ? this.spent(at) - price : 0));
  }

  /** How good an offer is for the player it is made to; 0 and up is a yes. The page shows the same sum. */
  judge(t: Pick<Trade, "to" | "give" | "get" | "cash">) {
    const sum = (list: number[]) => list.reduce((n, at) => n + this.cityWorth(t.to, at), 0);
    return r10(sum(t.give) + t.cash - sum(t.get) * 1.1);
  }

  /** The player the game is waiting for. Nobody in particular while several may answer. */
  get waitingFor(): string | null {
    const a = this.ask;
    return !a || a.kind === "auction" || a.kind === "shares" ? null : a.player;
  }

  /** Changes whenever the room's clock has to start again. `kind` says how long it runs. */
  get clock(): { key: string; kind: "turn" | "buy" | "share" | "auction" } | null {
    const a = this.ask;
    if (!a) return null;
    if (this.auction) return { key: `auction:${this.asked}:${this.auction.bid}`, kind: "auction" };
    if (a.kind === "shares") return { key: `shares:${this.asked}`, kind: "share" };
    return { key: `${a.kind}:${this.asked}`, kind: a.kind === "buy" ? "buy" : "turn" };
  }

  // ---------- the decisions ----------

  private step(answer?: unknown) {
    const before = this.seq;
    const { value, done } = this.play.next(answer);
    this.ask = done ? null : value;
    this.asked++;
    this.shown = this.notes.filter((n) => n.seq > before);
  }

  private note(n: TycoonNote) {
    this.notes.push({ ...n, seq: ++this.seq });
    if (this.notes.length > 80) this.notes.shift();
  }

  /** The pending decision, if it is this one and this player's. */
  private mine<K extends Ask["kind"]>(id: string, kind: K) {
    const a = this.ask;
    if (!a || a.kind !== kind) throw new RuleError("not_now");
    if ("player" in a && a.player !== id) throw new RuleError("not_your_turn");
    return a as Extract<Ask, { kind: K }>;
  }

  private yesNo(value: unknown) {
    if (typeof value !== "boolean") throw new RuleError("bad_value");
    return value;
  }

  bonus(id: string, value: unknown) {
    this.mine(id, "bonus");
    if (value !== 0 && value !== 1) throw new RuleError("bad_value");
    this.step(value);
  }

  /** First class: a number from 1 to 12 instead of a roll, or 0 to roll. */
  first(id: string, value: unknown) {
    this.mine(id, "first");
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 12) throw new RuleError("bad_value");
    this.step(value);
  }

  roll(id: string) {
    this.mine(id, "roll");
    this.step();
  }

  reroll(id: string, value: unknown) {
    this.mine(id, "reroll");
    this.step(this.yesNo(value));
  }

  choose(id: string, value: unknown) {
    if (!this.mine(id, "die").options.includes(value as number)) throw new RuleError("bad_value");
    this.step(value);
  }

  buy(id: string, value: unknown) {
    const a = this.mine(id, "buy");
    const yes = this.yesNo(value);
    if (yes && this.player(id).cash < a.cost) throw new RuleError("no_money");
    this.step(yes);
  }

  freeStay(id: string, value: unknown) {
    this.mine(id, "free");
    this.step(this.yesNo(value));
  }

  sell(id: string, value: unknown) {
    this.mine(id, "sell");
    if (this.deeds.get(value as number)?.owner !== id) throw new RuleError("not_yours");
    this.step(value);
  }

  fly(id: string, value: unknown) {
    this.mine(id, "fly");
    if (value !== -1 && !(Number.isInteger(value) && (value as number) >= 0 && (value as number) < BOARD && value !== this.player(id).at)) throw new RuleError("bad_value");
    this.step(value);
  }

  festival(id: string, value: unknown) {
    this.mine(id, "festival");
    if (this.deeds.get(value as number)?.owner !== id) throw new RuleError("not_yours");
    this.step(value);
  }

  upgrade(id: string, value: unknown) {
    this.mine(id, "upgrade");
    if (value !== -1 && !this.builds(id).includes(value as number)) throw new RuleError("cannot_build");
    this.step(value);
  }

  bid(id: string, value: unknown) {
    const a = this.auction;
    if (!a) throw new RuleError("not_now");
    if (!a.who.includes(id) || a.passed.includes(id) || a.bidder === id) throw new RuleError("not_now");
    if (!Number.isInteger(value)) throw new RuleError("bad_value");
    const amount = value as number;
    if (amount < (a.bidder ? a.bid + 10 : a.min)) throw new RuleError("bid_too_low");
    if (amount > this.player(id).cash) throw new RuleError("no_money");
    a.bid = amount;
    a.bidder = id;
    this.note({ kind: "bid", player: id, space: a.space, amount });
    this.shown = [];
    this.settleAuction();
  }

  fold(id: string) {
    const a = this.auction;
    if (!a || !a.who.includes(id) || a.passed.includes(id) || a.bidder === id) throw new RuleError("not_now");
    a.passed.push(id);
    this.settleAuction();
  }

  /** The hammer falls as soon as nobody is left who could raise the bid. */
  private settleAuction() {
    const a = this.auction!;
    if (a.who.every((id) => id === a.bidder || a.passed.includes(id))) this.step();
  }

  /** Yes or no to a share of the city that was just bought. It never holds up the turn. */
  invest(id: string, value: unknown) {
    const s = this.share;
    const yes = this.yesNo(value);
    if (!s || !s.who.includes(id) || s.yes.includes(id) || s.no.includes(id)) throw new RuleError("not_now");
    if (yes && this.player(id).cash < this.shareCost(s.space, id)) throw new RuleError("no_money");
    (yes ? s.yes : s.no).push(id);
    if (this.ask?.kind === "shares" && s.who.every((x) => s.yes.includes(x) || s.no.includes(x))) this.step();
  }

  // ---------- trading, at any time ----------

  private checkTrade(from: string, to: string, give: unknown, get: unknown, cash: unknown) {
    const a = this.player(from);
    const b = this.player(to);
    const list = (value: unknown, owner: string): number[] => {
      if (!Array.isArray(value) || value.length > 3 || new Set(value).size !== value.length || !value.every((at) => this.deeds.get(at as number)?.owner === owner)) throw new RuleError("bad_trade");
      return value as number[];
    };
    const out = { give: list(give, from), get: list(get, to), cash: cash as number };
    if (from === to || a.gone || b.gone || !Number.isInteger(cash) || out.give.length + out.get.length === 0) throw new RuleError("bad_trade");
    if (out.cash > a.cash || -out.cash > b.cash) throw new RuleError("bad_trade");
    // Money promised to an auction stays put.
    const lead = this.auction;
    if (lead?.bidder && ((lead.bidder === from && a.cash - out.cash < lead.bid) || (lead.bidder === to && b.cash + out.cash < lead.bid))) throw new RuleError("bad_trade");
    return out;
  }

  /** One open offer a player: a new one takes the place of the old. */
  offer(from: string, value: unknown) {
    if (this.phase !== "playing") throw new RuleError("game_over");
    const v = (value ?? {}) as Record<string, unknown>;
    if (typeof v.to !== "string") throw new RuleError("bad_trade");
    const terms = this.checkTrade(from, v.to, v.give, v.get, v.cash);
    const key = `${this.turns}:${from}`;
    const sent = this.sent.get(key) ?? 0;
    if (sent >= OFFERS_PER_TURN) throw new RuleError("too_many_offers");
    this.sent.set(key, sent + 1);
    this.trades = this.trades.filter((t) => t.from !== from);
    this.trades.push({ id: ++this.tradeId, from, to: v.to, ...terms, until: this.turns + this.players.length });
    this.note({ kind: "offer", player: from, to: v.to });
    this.shown = [];
  }

  withdraw(from: string) {
    this.trades = this.trades.filter((t) => t.from !== from);
  }

  answer(id: string, value: unknown) {
    const v = (value ?? {}) as { id?: unknown; yes?: unknown };
    const t = this.trades.find((x) => x.id === v.id);
    if (!t || t.to !== id) throw new RuleError("not_your_offer");
    const yes = this.yesNo(v.yes);
    this.trades = this.trades.filter((x) => x !== t);
    this.shown = [];
    if (!yes) return this.note({ kind: "declined", player: id, to: t.from });
    this.checkTrade(t.from, t.to, t.give, t.get, t.cash);
    this.player(t.from).cash -= t.cash;
    this.player(t.to).cash += t.cash;
    const hand = (at: number, owner: string) => {
      const d = this.deeds.get(at)!;
      d.owner = owner;
      d.shares = d.shares.filter((s) => s !== owner);
      if (d.level === 3) this.marks[city(at).region] = owner;
      if (this.share?.space === at) this.share = null;
    };
    t.give.forEach((at) => hand(at, t.to));
    t.get.forEach((at) => hand(at, t.from));
    this.note({ kind: "trade", player: t.from, to: t.to, give: t.give, get: t.get, cash: t.cash });
    // Somebody who is raising money may have enough now.
    if (this.ask?.kind === "sell" && (this.ask.player === t.from || this.ask.player === t.to)) this.step(null);
    else if (this.ask?.kind === "shares" && !this.share) this.step();
  }

  // ---------- time, and people who leave ----------

  /** What happens to a decision nobody took. */
  auto() {
    const a = this.ask;
    if (!a) return;
    if (a.kind === "auction" || a.kind === "shares") return this.step();
    switch (a.kind) {
      case "bonus":
        return this.step(0);
      case "first":
        return this.step(0);
      case "die":
        return this.step(a.options.at(-1));
      case "buy":
        return this.step(false);
      case "free":
        return this.step(true);
      case "sell":
        // The least of what there is, and buildings before bare land.
        return this.step(best(this.cities(a.player), (at) => (this.deeds.get(at)!.level ? 10_000 : 0) - this.spent(at)));
      case "fly":
      case "upgrade":
        return this.step(-1);
      case "festival":
        return this.step(best(this.cities(a.player), (at) => this.rent(at)));
      default:
        return this.step();
    }
  }

  /** A player who leaves gives their cities back. One left alone has won. */
  remove(id: string) {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.gone || this.phase !== "playing") return;
    p.gone = true;
    for (const at of this.cities(id)) this.release(at);
    for (const d of this.deeds.values()) d.shares = d.shares.filter((x) => x !== id);
    p.cards = [];
    this.trades = this.trades.filter((t) => t.from !== id && t.to !== id);
    this.shown = [];
    const rest = this.players.filter((x) => !x.gone);
    if (rest.length < 2) {
      this.end(rest[0]?.id ?? id);
      return;
    }
    const s = this.share;
    if (s) {
      if (s.by === id || !this.deeds.has(s.space)) this.share = null;
      else for (const list of [s.who, s.yes, s.no]) if (list.includes(id)) list.splice(list.indexOf(id), 1);
    }
    const a = this.auction;
    if (a) {
      a.who = a.who.filter((x) => x !== id);
      a.passed = a.passed.filter((x) => x !== id);
      if (a.bidder === id) [a.bidder, a.bid] = [null, 0];
      this.settleAuction();
    } else if (this.ask && "player" in this.ask && this.ask.player === id) this.step(null);
    else if (this.ask?.kind === "shares" && (!this.share || this.share.who.every((x) => this.share!.yes.includes(x) || this.share!.no.includes(x)))) this.step();
  }

  private release(at: number) {
    const d = this.deeds.get(at)!;
    if (d.level === 3) this.marks[city(at).region] = null;
    if (this.flag === at) this.flag = -1;
    if (this.share?.space === at) this.share = null;
    this.deeds.delete(at);
  }

  private end(winner: string) {
    this.phase = "gameOver";
    this.winner = winner;
    this.ask = null;
    this.auction = null;
    this.share = null;
    this.trades = [];
    this.note({ kind: "over", player: winner });
  }

  // ---------- the match ----------

  private *match(): Play {
    const n = this.players.length;
    for (this.round = 1; this.round <= TOUR_ROUNDS; this.round++) {
      const before = this.now;
      this.now = this.next;
      // The next round's event is always known one round ahead.
      this.next = this.round < TOUR_ROUNDS ? this.event(this.now ?? before) : null;
      for (const p of this.players) p.craze = -1;
      this.note({ kind: "round", round: this.round, now: this.now, next: this.next });
      for (const p of this.players) if (!p.gone && this.has(p.id, RESERVE)) this.pay_(p, RULES.reserve, "reserve");
      if (this.round > 1) yield* this.lastPicks();
      // Auction night: a city nobody owns goes under the hammer before the round starts.
      const free = CITIES.filter((at) => !this.deeds.has(at));
      if (this.round >= RULES.nights[0] && this.round <= RULES.nights[1] && free.length) yield* this.sellByAuction(this.luck.pick(free));
      const each = n === 3 && this.round % 5 === 0 ? 2 : RULES.trips[n];
      for (let k = 0; k < n * each; k++) {
        const p = this.players[k % n];
        if (p.gone) continue;
        this.turn = p.id;
        this.turns++;
        this.trades = this.trades.filter((t) => t.until >= this.turns);
        yield* this.oneTurn(p);
        if (!p.gone) yield* this.settleShares(p);
        this.share = null;
      }
      this.history.push(this.players.map((p) => this.worth(p.id)));
    }
    this.round = TOUR_ROUNDS;
    this.end(this.ranking()[0]);
  }

  private event(last: WorldEvent | null): WorldEvent {
    const kind = this.luck.pick(EVENTS.filter((k) => k !== last?.kind));
    return { kind, region: kind === "boom" || kind === "storm" ? this.luck.pick(REGIONS.map((_, i) => i)) : -1 };
  }

  private pay_(p: TycoonPlayer, amount: number, why: "station" | "carnival" | "reserve" | "grant") {
    p.cash += amount;
    this.note({ kind: "bank", player: p.id, amount, why });
  }

  /** The player in last place picks one of two bonus cards; the next to last gets the other. */
  private *lastPicks(): Play {
    const order = this.ranking()
      .filter((id) => !this.player(id).gone)
      .reverse();
    const first = this.luck.pick(CARDS);
    const cards = [first, this.luck.pick(CARDS.filter((c) => c !== first))];
    const picked = (yield { kind: "bonus", player: order[0], cards }) as number | null;
    const i = picked === 1 ? 1 : 0;
    if (!this.player(order[0]).gone) this.gain(order[0], cards[i]);
    if (order.length > 2 && !this.player(order[1]).gone) this.gain(order[1], cards[1 - i]);
  }

  private gain(id: string, card: CardId) {
    const p = this.player(id);
    this.note({ kind: "card", player: id, card });
    if (card === "grant") this.pay_(p, RULES.grantCard, "grant");
    else if (card === "halfbuild") p.half = true;
    else if (card === "handshake") p.hand = true;
    else if (card === "craze") {
      const own = this.cities(id);
      if (own.length) p.craze = best(own, (at) => this.rent(at));
    } else if (p.cards.length < 3) p.cards.push(card);
  }

  private use(p: TycoonPlayer, card: CardId) {
    p.cards.splice(p.cards.indexOf(card), 1);
    this.note({ kind: "played", player: p.id, card });
  }

  private *oneTurn(p: TycoonPlayer): Play {
    const id = p.id;
    this.note({ kind: "turn", player: id });
    let steps = 0;
    let declined = false;
    if (p.cards.includes("firstclass")) {
      const chosen = (yield { kind: "first", player: id }) as number | null;
      if (p.gone) return;
      if (chosen) {
        this.use(p, "firstclass");
        steps = chosen;
      } else declined = true;
    }
    if (!steps) {
      if (!declined) {
        yield { kind: "roll", player: id };
        if (p.gone) return;
      }
      let dice = this.throwDice(id);
      if (this.has(id, AURORA)) {
        const again = yield { kind: "reroll", player: id };
        if (p.gone) return;
        if (again === true) dice = this.throwDice(id);
      }
      let open = options(...dice);
      if (this.has(id, TERMINAL)) open = [...new Set(open.flatMap((x) => [x, x + 1]))].sort((x, y) => x - y);
      const chosen = (yield { kind: "die", player: id, options: open }) as number | null;
      if (p.gone) return;
      steps = chosen ?? dice[0] + dice[1];
    }
    this.go(p, steps);
    yield* this.land(p, false);
    if (p.gone) return;
    if (this.builds(id).length) {
      const at = (yield { kind: "upgrade", player: id }) as number | null;
      if (p.gone) return;
      // A trade may have taken the city away while the player was choosing.
      if (at !== null && at >= 0 && this.builds(id).includes(at)) this.raise(p, at);
    }
  }

  private throwDice(id: string): [number, number] {
    const dice: [number, number] = [this.luck.die(), this.luck.die()];
    this.dice = dice;
    this.note({ kind: "roll", player: id, dice });
    return dice;
  }

  private go(p: TycoonPlayer, steps: number) {
    const from = p.at;
    const to = (from + steps) % BOARD;
    if (this.now?.kind === "fuel") {
      const cost = Math.min(p.cash, RULES.fuel * steps);
      p.cash -= cost;
      if (cost) this.note({ kind: "fuel", player: p.id, amount: cost });
    }
    const passed: number[] = [];
    for (let s = 1; s < steps; s++) {
      const d = this.deeds.get((from + s) % BOARD);
      if (d && d.level === 3 && d.owner !== p.id) passed.push((from + s) % BOARD);
    }
    p.at = to;
    this.note({ kind: "move", player: p.id, from, to, steps });
    for (const at of passed) {
      const cost = Math.min(RULES.toll, p.cash);
      const owner = this.player(this.deeds.get(at)!.owner);
      p.cash -= cost;
      owner.cash += cost;
      if (cost) this.note({ kind: "toll", player: p.id, to: owner.id, space: at, amount: cost });
    }
    if (from + steps >= BOARD) this.pay_(p, RULES.salary * (this.now?.kind === "wind" ? RULES.wind : 1) + (this.has(p.id, LIGHT) ? RULES.gate : 0), "station");
  }

  private *land(p: TycoonPlayer, flown: boolean): Play {
    const at = p.at;
    const space = SPACES[at];
    if (space.kind === "city") {
      const d = this.deeds.get(at);
      if (!d) yield* this.offerCity(p, at);
      else if (d.owner !== p.id) {
        const rent = this.rent(at);
        if (p.cards.includes("freepass")) {
          const use = yield { kind: "free", player: p.id, space: at, rent };
          if (p.gone) return;
          if (use === true) return this.use(p, "freepass");
        }
        // The city may have changed hands while the player was thinking.
        const owner = this.deeds.get(at)?.owner;
        if (owner && owner !== p.id) yield* this.payRent(p, at, this.has(p.id, THEATRE) ? r10(this.rent(at) * RULES.theatre) : this.rent(at));
      } else if (this.has(p.id, CARNIVAL)) this.pay_(p, RULES.carnival, "carnival");
    } else if (space.kind === "airport" && !flown && p.cash >= RULES.fly) {
      const to = (yield { kind: "fly", player: p.id }) as number | null;
      if (p.gone) return;
      if (to !== null && to >= 0 && p.cash >= RULES.fly) {
        p.cash -= RULES.fly;
        p.at = to;
        this.note({ kind: "fly", player: p.id, from: at, to });
        yield* this.land(p, true);
      }
    } else if (space.kind === "festival" && this.cities(p.id).length) {
      const chosen = (yield { kind: "festival", player: p.id }) as number | null;
      if (p.gone) return;
      if (chosen !== null && this.deeds.get(chosen)?.owner === p.id) {
        this.flag = chosen;
        this.note({ kind: "festival", player: p.id, space: chosen });
      }
    } else if (space.kind === "customs") {
      const cost = r10(p.cash * RULES.customs);
      p.cash -= cost;
      this.note({ kind: "customs", player: p.id, amount: cost });
    }
  }

  private *offerCity(p: TycoonPlayer, at: number): Play {
    const cost = this.priceNow(at, p.id);
    let yes = false;
    if (cost <= p.cash) {
      yes = (yield { kind: "buy", player: p.id, space: at, cost }) === true;
      if (p.gone) return;
    }
    if (!yes || cost > p.cash) return yield* this.sellByAuction(at);
    p.cash -= cost;
    p.hand = false;
    this.deeds.set(at, { owner: p.id, level: 0, shares: [] });
    this.note({ kind: "buy", player: p.id, space: at, amount: cost });
    const who = this.players.filter((x) => !x.gone && x.id !== p.id && x.cash >= this.shareCost(at, x.id)).map((x) => x.id);
    if (who.length) this.share = { space: at, by: p.id, who, yes: [], no: [] };
  }

  private *sellByAuction(at: number): Play {
    const min = r10(city(at).price * RULES.floor);
    const who = this.players.filter((p) => !p.gone && p.cash >= min).map((p) => p.id);
    if (!who.length) return this.note({ kind: "nobid", space: at });
    this.auction = { space: at, min, bid: 0, bidder: null, who, passed: [] };
    this.note({ kind: "auction", space: at });
    yield { kind: "auction" };
    const a = this.auction!;
    this.auction = null;
    const winner = a.bidder ? this.player(a.bidder) : null;
    if (!winner || winner.cash < a.bid) return this.note({ kind: "nobid", space: at });
    winner.cash -= a.bid;
    this.deeds.set(at, { owner: winner.id, level: 0, shares: [] });
    this.note({ kind: "won", player: winner.id, space: at, amount: a.bid });
  }

  private raise(p: TycoonPlayer, at: number) {
    const cost = this.upCost(at, p.id);
    p.cash -= cost;
    p.half = false;
    const d = this.deeds.get(at)!;
    d.level++;
    if (d.level === 3) this.marks[city(at).region] = p.id;
    this.note({ kind: "upgrade", player: p.id, space: at, level: d.level, amount: cost });
  }

  private *payRent(p: TycoonPlayer, at: number, amount: number): Play {
    // Short of money: sell to the bank at half, one step or one city at a time. A trade can help too.
    while (p.cash < amount && this.cities(p.id).length) {
      const chosen = (yield { kind: "sell", player: p.id, owed: amount - p.cash }) as number | null;
      if (p.gone) return;
      const d = chosen === null ? undefined : this.deeds.get(chosen);
      if (chosen === null || !d || d.owner !== p.id) continue;
      const value = this.sellValue(chosen);
      if (d.level) {
        if (d.level === 3) this.marks[city(chosen).region] = null;
        d.level--;
      } else this.release(chosen);
      p.cash += value;
      this.note({ kind: "sell", player: p.id, space: chosen, amount: value });
    }
    const d = this.deeds.get(at);
    if (!d || d.owner === p.id) return;
    const paid = Math.min(amount, p.cash);
    p.cash -= paid;
    const tenth = paid ? Math.max(10, r10(paid * RULES.share)) : 0;
    let left = paid;
    for (const id of d.shares) {
      const part = Math.min(left, tenth * (this.has(id, MARKET) ? RULES.pays : 1));
      this.player(id).cash += part;
      left -= part;
    }
    this.player(d.owner).cash += left;
    this.note({ kind: "rent", player: p.id, to: d.owner, space: at, amount: paid, shares: [...d.shares] });
    if (paid >= amount) return;
    // Nobody is out: the bank starts them again, and the score pays for it.
    p.busts++;
    p.cash = RULES.grant;
    p.at = 0;
    p.cards = [];
    for (const deed of this.deeds.values()) deed.shares = deed.shares.filter((x) => x !== p.id);
    this.note({ kind: "bust", player: p.id, amount: RULES.grant });
  }

  /** At the end of the turn: of those who asked for a share, the two with the least get in. */
  private *settleShares(p: TycoonPlayer): Play {
    const s = this.share;
    if (!s) return;
    if (!s.who.every((id) => s.yes.includes(id) || s.no.includes(id))) yield { kind: "shares", player: p.id };
    const open = this.share;
    const d = open && this.deeds.get(open.space);
    if (!open || !d || d.owner !== p.id || p.gone) return;
    const wanted = this.ranking()
      .reverse()
      .filter((id) => open.yes.includes(id) && this.player(id).cash >= this.shareCost(open.space, id));
    for (const id of wanted.slice(0, SHARE_MAX - d.shares.length)) {
      const cost = this.shareCost(open.space, id);
      this.player(id).cash -= cost;
      p.cash += cost;
      d.shares.push(id);
      this.note({ kind: "invest", player: id, to: p.id, space: open.space, amount: cost });
    }
  }
}
