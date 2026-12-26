/**
 * World Tycoon: the rules of the arcade's city board game (ADR-0029). No I/O and no timers: the room
 * (arcade.ts) asks what the game is waiting for and calls auto() when the time is up. The server owns
 * the only copy of a match, so the order of the cards never reaches a browser and no browser rolls dice.
 */
import crypto from "node:crypto";
import { RuleError } from "./lamps.js";

export const TYCOON_SEATS = 6;
export const START_CASH = 1500;
export const SALARY = 200;
export const JAIL_FEE = 50;
export const MIN_BID = 10;
export const OFFERS_PER_TURN = 3;
/** Any game still going is counted up at the end of the first turn after this long. */
export const LIMIT_MS = 90 * 60_000;
export const MODES = ["classic", "quick"] as const;
export type Mode = (typeof MODES)[number];

export type Space =
  | { kind: "city"; group: number; price: number; house: number; rent: number[] }
  | { kind: "transport" | "utility"; price: number }
  | { kind: "tax"; amount: number }
  | { kind: "card"; deck: DeckName }
  | { kind: "start" | "jail" | "park" | "gojail" };

export type DeckName = "chance" | "fund";
export const DECKS = {
  chance: ["flight", "speeding", "roadtrip", "headstart", "dividend", "parking"],
  fund: ["bankerror", "repairs", "birthday", "refund", "hospital", "festival"],
} as const;
export type CardId = (typeof DECKS)[DeckName][number];

export const JAIL_AT = 10;
export const AIRPORT_AT = 35;
const GROUP_AT = [[1, 3], [6, 8, 9], [11, 13, 14], [16, 18, 19], [21, 23, 24], [26, 27, 29], [31, 32, 34], [37, 39]];
const PRICES = [[80, 100], [120, 120, 140], [160, 160, 180], [200, 200, 220], [240, 240, 260], [280, 280, 300], [320, 320, 350], [400, 450]];

function board(): Space[] {
  const spaces: Space[] = Array.from({ length: 40 }, () => ({ kind: "park" }));
  GROUP_AT.forEach((spots, group) => {
    spots.forEach((at, k) => {
      const price = PRICES[group][k];
      const base = Math.round((price * 0.08) / 2) * 2;
      spaces[at] = { kind: "city", group, price, house: 50 * (Math.floor(group / 2) + 1), rent: [1, 5, 14, 30, 40, 50].map((n) => base * n) };
    });
  });
  spaces[0] = { kind: "start" };
  for (const at of [5, 15, 25, 35]) spaces[at] = { kind: "transport", price: 200 };
  for (const at of [12, 28]) spaces[at] = { kind: "utility", price: 150 };
  for (const at of [7, 22, 36]) spaces[at] = { kind: "card", deck: "chance" };
  for (const at of [2, 17, 33]) spaces[at] = { kind: "card", deck: "fund" };
  spaces[4] = { kind: "tax", amount: 200 };
  spaces[38] = { kind: "tax", amount: 100 };
  spaces[JAIL_AT] = { kind: "jail" };
  spaces[30] = { kind: "gojail" };
  return spaces;
}
export const SPACES: readonly Space[] = board();

/** Rent of a transport hub, by how many of them one player owns. */
export const TRANSPORT_RENT = [25, 50, 100, 200];
/** Rent of a utility is the dice times this, by how many utilities one player owns. */
export const UTILITY_TIMES = [4, 10];

export interface TycoonPlayer {
  id: string;
  cash: number;
  at: number;
  /** 0 when free, else 1 + the failed rolls so far. */
  jail: number;
  bankrupt: boolean;
  /** Left the room. */
  gone: boolean;
}

export interface Deed {
  owner: string;
  /** 0 is bare land, 1 to 4 are houses, 5 is a hotel. */
  level: number;
  mortgaged: boolean;
}

export interface Offer {
  id: number;
  from: string;
  to: string;
  give: number[];
  get: number[];
  /** Positive: `from` pays `to`. Negative: `to` pays `from`. */
  cash: number;
}

export type Stage = "roll" | "buy" | "auction" | "debt" | "end";

export type TycoonNote =
  | { kind: "roll"; player: string; dice: [number, number]; from: number; to: number }
  | { kind: "move"; player: string; from: number; to: number; back: boolean }
  | { kind: "salary"; player: string; amount: number }
  | { kind: "buy"; player: string; space: number; price: number }
  | { kind: "auction"; player: string; space: number }
  | { kind: "bid"; player: string; space: number; amount: number }
  | { kind: "won"; player: string | null; space: number; amount: number }
  | { kind: "rent"; player: string; to: string; space: number; amount: number }
  | { kind: "tax"; player: string; space: number; amount: number }
  | { kind: "card"; player: string; card: CardId }
  | { kind: "jail"; player: string }
  | { kind: "free"; player: string; how: "paid" | "double" }
  | { kind: "build" | "sell" | "mortgage" | "redeem"; player: string; space: number }
  | { kind: "offer" | "trade" | "declined"; player: string; to: string }
  | { kind: "owes"; player: string; amount: number }
  | { kind: "bankrupt"; player: string; to: string | null };

interface Debt {
  amount: number;
  to: string | null;
  /** Spaces still to move once a jail fee is paid. */
  move: number;
}

export interface Dice {
  die: () => number;
  cards: (ids: readonly CardId[]) => CardId[];
}
const fair: Dice = {
  die: () => crypto.randomInt(1, 7),
  cards: (ids) => {
    const out = ids.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  },
};

export class Tycoon {
  players: TycoonPlayer[];
  deeds = new Map<number, Deed>();
  phase: "playing" | "gameOver" = "playing";
  winner: string | null = null;
  turn: string;
  stage: Stage = "roll";
  dice: [number, number] | null = null;
  auction: { space: number; bid: number; bidder: string | null; passed: string[] } | null = null;
  debt: Debt | null = null;
  offer: Offer | null = null;
  /** The last Chance or City Fund card turned over. */
  card: { id: CardId; player: string; seq: number } | null = null;
  notes: (TycoonNote & { seq: number })[] = [];
  private seq = 0;
  private offers = 0;
  private doubles = 0;
  /** The roll was a double: the same player rolls again. */
  private again = false;
  private decks: Record<DeckName, CardId[]> = { chance: [], fund: [] };
  private readonly startedAt: number;

  constructor(
    ids: string[],
    readonly mode: Mode = "classic",
    private readonly luck: Dice = fair,
    private readonly now: () => number = Date.now,
  ) {
    if (ids.length < 2) throw new RuleError("need_players");
    if (ids.length > TYCOON_SEATS) throw new RuleError("too_many_players");
    this.players = ids.map((id) => ({ id, cash: START_CASH, at: 0, jail: 0, bankrupt: false, gone: false }));
    this.turn = ids[0];
    this.startedAt = now();
  }

  /** Milliseconds left before the game is counted up. */
  get gameLeft(): number {
    return Math.max(0, this.startedAt + LIMIT_MS - this.now());
  }

  /** The player the game is waiting for. Nobody in particular during an auction. */
  get waitingFor(): string | null {
    if (this.phase !== "playing" || this.stage === "auction") return null;
    return this.offer?.to ?? this.turn;
  }

  /** Changes whenever the room's clock has to start again. `kind` says how long it runs. */
  get clock(): { key: string; kind: "turn" | "buy" | "offer" | "auction" } | null {
    if (this.phase !== "playing") return null;
    if (this.auction) return { key: `auction:${this.auction.space}:${this.auction.bid}`, kind: "auction" };
    if (this.offer) return { key: `offer:${this.offer.id}`, kind: "offer" };
    if (this.stage === "buy") return { key: `buy:${this.turn}:${this.player(this.turn).at}`, kind: "buy" };
    return { key: `${this.turn}:${this.stage}:${this.seq}`, kind: "turn" };
  }

  player(id: string): TycoonPlayer {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError("no_player");
    return p;
  }

  private alive() {
    return this.players.filter((p) => !p.bankrupt);
  }

  /** Cash, land and buildings: what decides a game that is counted up. */
  worth(id: string): number {
    let total = this.player(id).cash;
    for (const [at, deed] of this.deeds) {
      if (deed.owner !== id) continue;
      const s = SPACES[at] as { price: number; house?: number };
      total += deed.mortgaged ? s.price - Math.floor(s.price / 2) : s.price + deed.level * (s.house ?? 0);
    }
    return total;
  }

  private group(at: number): number[] {
    const s = SPACES[at];
    return s.kind === "city" ? GROUP_AT[s.group] : [];
  }

  private ownsGroup(id: string, at: number) {
    const spots = this.group(at);
    return spots.length > 0 && spots.every((i) => this.deeds.get(i)?.owner === id);
  }

  /** What landing on an owned space costs with this roll. */
  rent(at: number, roll: number): number {
    const deed = this.deeds.get(at);
    const s = SPACES[at];
    if (!deed || deed.mortgaged) return 0;
    if (s.kind === "city") return deed.level === 0 && this.ownsGroup(deed.owner, at) ? s.rent[0] * 2 : s.rent[deed.level];
    const same = [...this.deeds].filter(([i, d]) => d.owner === deed.owner && SPACES[i].kind === s.kind).length;
    return s.kind === "transport" ? TRANSPORT_RENT[same - 1] : roll * UTILITY_TIMES[same - 1];
  }

  // ---- the turn ----

  roll(id: string) {
    this.expect(id, "roll");
    const p = this.player(id);
    const dice: [number, number] = [this.luck.die(), this.luck.die()];
    const double = dice[0] === dice[1];
    const sum = dice[0] + dice[1];
    this.dice = dice;
    this.again = false;
    if (p.jail > 0) {
      if (double) {
        p.jail = 0;
        this.note({ kind: "free", player: id, how: "double" });
        return this.advance(p, sum, dice);
      }
      if (p.jail < 3) {
        p.jail++;
        this.note({ kind: "roll", player: id, dice, from: p.at, to: p.at });
        this.stage = "end";
        return;
      }
      // Third miss: pay the fee and move.
      p.jail = 0;
      this.note({ kind: "free", player: id, how: "paid" });
      if (!this.charge(p, JAIL_FEE, null, sum)) return;
      return this.advance(p, sum, dice);
    }
    if (double && ++this.doubles === 3) {
      this.note({ kind: "roll", player: id, dice, from: p.at, to: p.at });
      return this.goJail(p);
    }
    this.again = double;
    this.advance(p, sum, dice);
  }

  payJail(id: string) {
    this.expect(id, "roll");
    const p = this.player(id);
    if (!p.jail) throw new RuleError("not_in_jail");
    if (p.cash < JAIL_FEE) throw new RuleError("no_money");
    p.cash -= JAIL_FEE;
    p.jail = 0;
    this.note({ kind: "free", player: id, how: "paid" });
  }

  private advance(p: TycoonPlayer, steps: number, dice: [number, number]) {
    const from = p.at;
    p.at = (from + steps) % 40;
    this.note({ kind: "roll", player: p.id, dice, from, to: p.at });
    if (from + steps >= 40) this.salary(p);
    this.land(p, steps);
  }

  private salary(p: TycoonPlayer) {
    p.cash += SALARY;
    this.note({ kind: "salary", player: p.id, amount: SALARY });
  }

  private goJail(p: TycoonPlayer) {
    p.at = JAIL_AT;
    p.jail = 1;
    this.again = false;
    this.note({ kind: "jail", player: p.id });
    this.stage = "end";
  }

  private land(p: TycoonPlayer, roll: number) {
    const s = SPACES[p.at];
    switch (s.kind) {
      case "city":
      case "transport":
      case "utility": {
        const deed = this.deeds.get(p.at);
        if (!deed) {
          this.stage = "buy";
          return;
        }
        const amount = deed.owner === p.id ? 0 : this.rent(p.at, roll);
        if (amount) {
          this.note({ kind: "rent", player: p.id, to: deed.owner, space: p.at, amount });
          if (!this.charge(p, amount, deed.owner)) return;
        }
        break;
      }
      case "tax":
        this.note({ kind: "tax", player: p.id, space: p.at, amount: s.amount });
        if (!this.charge(p, s.amount, null)) return;
        break;
      case "card":
        return this.draw(p, s.deck, roll);
      case "gojail":
        return this.goJail(p);
    }
    this.settle();
  }

  private draw(p: TycoonPlayer, deck: DeckName, roll: number) {
    if (!this.decks[deck].length) this.decks[deck] = this.luck.cards(DECKS[deck]);
    const id = this.decks[deck].shift()!;
    this.note({ kind: "card", player: p.id, card: id });
    this.card = { id, player: p.id, seq: this.seq };
    const jump = (to: number, back = false) => {
      const from = p.at;
      p.at = to;
      this.note({ kind: "move", player: p.id, from, to, back });
      if (!back && to <= from) this.salary(p);
      this.land(p, roll);
    };
    const gain = (amount: number) => {
      p.cash += amount;
      this.settle();
    };
    const pay = (amount: number) => {
      if (!amount || this.charge(p, amount, null)) this.settle();
    };
    switch (id) {
      case "flight":
        return jump(AIRPORT_AT);
      case "headstart":
        return jump(0);
      case "roadtrip":
        return jump((p.at + 37) % 40, true);
      case "speeding":
        return this.goJail(p);
      case "dividend":
        return gain(50);
      case "bankerror":
        return gain(150);
      case "refund":
        return gain(100);
      case "parking":
        return pay(50);
      case "hospital":
        return pay(100);
      case "repairs": {
        const mine = [...this.deeds.values()].filter((d) => d.owner === p.id);
        return pay(mine.reduce((sum, d) => sum + (d.level === 5 ? 100 : 40 * d.level), 0));
      }
      case "birthday":
      case "festival": {
        const amount = id === "birthday" ? 20 : 10;
        for (const other of this.alive()) if (other !== p && this.phase === "playing") this.take(other, amount, p.id);
        if (this.phase === "playing") this.settle();
        return;
      }
    }
  }

  /** The turn player owes money. False when they have to raise it first. */
  private charge(p: TycoonPlayer, amount: number, to: string | null, move = 0): boolean {
    if (p.cash >= amount) {
      this.transfer(p, amount, to);
      return true;
    }
    this.debt = { amount, to, move };
    this.stage = "debt";
    this.note({ kind: "owes", player: p.id, amount });
    return false;
  }

  /** Someone who is not on turn owes money: what they own is turned into cash for them. */
  private take(p: TycoonPlayer, amount: number, to: string) {
    this.raise(p, amount);
    if (p.cash >= amount) this.transfer(p, amount, to);
    else this.ruin(p, to);
  }

  private transfer(p: TycoonPlayer, amount: number, to: string | null) {
    p.cash -= amount;
    if (to) this.player(to).cash += amount;
  }

  /** A debt is paid the moment the money is there. */
  private payDebt() {
    const debt = this.debt;
    if (!debt || this.stage !== "debt") return;
    const p = this.player(this.turn);
    if (p.cash < debt.amount) return;
    this.transfer(p, debt.amount, debt.to);
    this.debt = null;
    if (debt.move && this.dice) return this.advance(p, debt.move, this.dice);
    this.settle();
  }

  /** What happens next, once a landing needs nothing more. */
  private settle() {
    if (this.phase !== "playing") return;
    const p = this.player(this.turn);
    if (p.bankrupt) return this.next();
    this.stage = this.again && !p.jail ? "roll" : "end";
  }

  end(id: string) {
    this.expect(id, "end");
    this.next();
  }

  private next() {
    this.auction = this.debt = this.offer = null;
    this.again = false;
    this.doubles = 0;
    this.offers = 0;
    if (this.gameLeft === 0) return this.finish();
    const at = this.players.findIndex((p) => p.id === this.turn);
    for (let i = 1; i <= this.players.length; i++) {
      const p = this.players[(at + i) % this.players.length];
      if (!p.bankrupt) {
        this.turn = p.id;
        break;
      }
    }
    this.stage = "roll";
  }

  private finish() {
    this.phase = "gameOver";
    this.auction = this.debt = this.offer = null;
    const ranked = this.alive().sort((a, b) => this.worth(b.id) - this.worth(a.id));
    this.winner = ranked[0]?.id ?? null;
  }

  // ---- buying and auctions ----

  buy(id: string) {
    this.expect(id, "buy");
    const p = this.player(id);
    const price = (SPACES[p.at] as { price: number }).price;
    if (p.cash < price) throw new RuleError("no_money");
    p.cash -= price;
    this.deeds.set(p.at, { owner: id, level: 0, mortgaged: false });
    this.note({ kind: "buy", player: id, space: p.at, price });
    this.settle();
  }

  pass(id: string) {
    this.expect(id, "buy");
    this.openAuction();
  }

  private openAuction() {
    const space = this.player(this.turn).at;
    this.offer = null;
    this.stage = "auction";
    this.auction = { space, bid: 0, bidder: null, passed: [] };
    this.note({ kind: "auction", player: this.turn, space });
  }

  bid(id: string, amount: number) {
    const a = this.auction;
    const p = this.player(id);
    if (this.phase !== "playing" || !a) throw new RuleError("no_auction");
    if (p.bankrupt || a.passed.includes(id)) throw new RuleError("out_of_auction");
    if (a.bidder === id) throw new RuleError("already_highest");
    if (!Number.isInteger(amount) || amount < Math.max(MIN_BID, a.bid + 1)) throw new RuleError("bid_too_low");
    if (amount > p.cash) throw new RuleError("no_money");
    a.bid = amount;
    a.bidder = id;
    this.note({ kind: "bid", player: id, space: a.space, amount });
    this.closeIfDecided();
  }

  fold(id: string) {
    const a = this.auction;
    const p = this.player(id);
    if (this.phase !== "playing" || !a) throw new RuleError("no_auction");
    if (p.bankrupt || a.passed.includes(id) || a.bidder === id) throw new RuleError("out_of_auction");
    a.passed.push(id);
    this.closeIfDecided();
  }

  private closeIfDecided() {
    const a = this.auction!;
    const still = this.alive().filter((p) => !a.passed.includes(p.id) && p.id !== a.bidder);
    if (!still.length) this.closeAuction();
  }

  private closeAuction() {
    const a = this.auction;
    if (!a) return;
    this.auction = null;
    if (a.bidder) {
      this.player(a.bidder).cash -= a.bid;
      this.deeds.set(a.space, { owner: a.bidder, level: 0, mortgaged: false });
    }
    this.note({ kind: "won", player: a.bidder, space: a.space, amount: a.bid });
    this.settle();
  }

  // ---- buildings and mortgages ----

  private managed(id: string, at: number): { deed: Deed; space: Space & { price: number } } {
    if (this.phase !== "playing" || this.turn !== id) throw new RuleError("not_your_turn");
    if (this.stage === "auction" || this.offer) throw new RuleError("wait");
    const deed = this.deeds.get(at);
    if (!deed || deed.owner !== id) throw new RuleError("not_yours");
    return { deed, space: SPACES[at] as Space & { price: number } };
  }

  /** Why a house cannot go on this city now, or "" when it can. */
  cannotBuild(id: string, at: number): string {
    const deed = this.deeds.get(at);
    const s = SPACES[at];
    if (!deed || deed.owner !== id || s.kind !== "city") return "not_yours";
    if (!this.ownsGroup(id, at)) return "need_colour_set";
    const set = this.group(at).map((i) => this.deeds.get(i)!);
    if (set.some((d) => d.mortgaged)) return "mortgaged";
    if (deed.level >= 5) return "full";
    if (deed.level > Math.min(...set.map((d) => d.level))) return "build_evenly";
    if (this.player(id).cash < s.house) return "no_money";
    return "";
  }

  cannotSell(id: string, at: number): string {
    const deed = this.deeds.get(at);
    if (!deed || deed.owner !== id || !deed.level) return "nothing_built";
    return deed.level < Math.max(...this.group(at).map((i) => this.deeds.get(i)?.level ?? 0)) ? "build_evenly" : "";
  }

  cannotMortgage(id: string, at: number): string {
    const deed = this.deeds.get(at);
    if (!deed || deed.owner !== id) return "not_yours";
    if (deed.mortgaged) return "mortgaged";
    return this.group(at).some((i) => (this.deeds.get(i)?.level ?? 0) > 0) ? "sell_houses_first" : "";
  }

  build(id: string, at: number) {
    const { deed, space } = this.managed(id, at);
    if (this.stage === "debt") throw new RuleError("pay_first");
    const why = this.cannotBuild(id, at);
    if (why) throw new RuleError(why);
    this.player(id).cash -= (space as { house: number }).house;
    deed.level++;
    this.note({ kind: "build", player: id, space: at });
  }

  sell(id: string, at: number) {
    this.managed(id, at);
    const why = this.cannotSell(id, at);
    if (why) throw new RuleError(why);
    this.sellOne(this.player(id), at);
    this.note({ kind: "sell", player: id, space: at });
    this.payDebt();
  }

  private sellOne(p: TycoonPlayer, at: number) {
    this.deeds.get(at)!.level--;
    p.cash += (SPACES[at] as { house: number }).house / 2;
  }

  mortgage(id: string, at: number) {
    const { deed, space } = this.managed(id, at);
    const why = this.cannotMortgage(id, at);
    if (why) throw new RuleError(why);
    deed.mortgaged = true;
    this.player(id).cash += Math.floor(space.price / 2);
    this.note({ kind: "mortgage", player: id, space: at });
    this.payDebt();
  }

  /** Lifting a mortgage costs what was paid out, plus a tenth. */
  redeem(id: string, at: number) {
    const { deed, space } = this.managed(id, at);
    if (!deed.mortgaged) throw new RuleError("not_mortgaged");
    const cost = Math.ceil(Math.floor(space.price / 2) * 1.1);
    const p = this.player(id);
    if (this.stage === "debt" || p.cash < cost) throw new RuleError("no_money");
    p.cash -= cost;
    deed.mortgaged = false;
    this.note({ kind: "redeem", player: id, space: at });
  }

  /** Sell buildings, then mortgage, cheapest first, until there is this much cash or nothing left. */
  private raise(p: TycoonPlayer, need: number) {
    while (p.cash < need) {
      const built = [...this.deeds].filter(([, d]) => d.owner === p.id && d.level > 0).sort((a, b) => b[1].level - a[1].level || a[0] - b[0]);
      if (!built.length) break;
      this.sellOne(p, built[0][0]);
    }
    const free = [...this.deeds]
      .filter(([, d]) => d.owner === p.id && !d.mortgaged && !d.level)
      .map(([at]) => at)
      .sort((a, b) => (SPACES[a] as { price: number }).price - (SPACES[b] as { price: number }).price);
    for (const at of free) {
      if (p.cash >= need) break;
      if (this.cannotMortgage(p.id, at)) continue;
      this.deeds.get(at)!.mortgaged = true;
      p.cash += Math.floor((SPACES[at] as { price: number }).price / 2);
    }
  }

  // ---- trading ----

  private tradable(owner: string, spots: unknown): spots is number[] {
    return (
      Array.isArray(spots) &&
      spots.length <= 28 &&
      new Set(spots).size === spots.length &&
      spots.every((at) => this.deeds.get(at as number)?.owner === owner && !this.group(at as number).some((i) => (this.deeds.get(i)?.level ?? 0) > 0))
    );
  }

  private fits(offer: Omit<Offer, "id">) {
    const to = this.players.find((p) => p.id === offer.to);
    return (
      !!to &&
      !to.bankrupt &&
      to.id !== offer.from &&
      this.tradable(offer.from, offer.give) &&
      this.tradable(offer.to, offer.get) &&
      Number.isInteger(offer.cash) &&
      offer.cash <= this.player(offer.from).cash &&
      -offer.cash <= to.cash &&
      (offer.give.length > 0 || offer.get.length > 0)
    );
  }

  trade(id: string, deal: { to?: unknown; give?: unknown; get?: unknown; cash?: unknown }) {
    if (this.phase !== "playing" || this.turn !== id) throw new RuleError("not_your_turn");
    if (this.stage === "auction" || this.offer) throw new RuleError("wait");
    if (this.offers >= OFFERS_PER_TURN) throw new RuleError("too_many_offers");
    const offer = { from: id, to: String(deal.to), give: deal.give as number[], get: deal.get as number[], cash: deal.cash as number };
    if (!this.fits(offer)) throw new RuleError("bad_trade");
    this.offers++;
    this.offer = { id: this.seq + 1, ...offer };
    this.note({ kind: "offer", player: id, to: offer.to });
  }

  /** The other side says yes or no; the one who offered may also take it back with a no. */
  answer(id: string, yes: boolean) {
    const offer = this.offer;
    if (!offer || this.phase !== "playing") throw new RuleError("no_offer");
    if (id !== offer.to && !(id === offer.from && !yes)) throw new RuleError("not_your_offer");
    this.offer = null;
    if (!yes || !this.fits(offer)) return this.note({ kind: "declined", player: offer.from, to: offer.to });
    for (const at of offer.give) this.deeds.get(at)!.owner = offer.to;
    for (const at of offer.get) this.deeds.get(at)!.owner = offer.from;
    this.player(offer.from).cash -= offer.cash;
    this.player(offer.to).cash += offer.cash;
    this.note({ kind: "trade", player: offer.from, to: offer.to });
    this.payDebt();
  }

  // ---- going under ----

  giveUp(id: string) {
    this.expect(id, "debt");
    this.ruin(this.player(id), this.debt!.to);
    if (this.phase === "playing") this.next();
  }

  /** Out of the game: buildings are sold, the rest goes to the player owed, or back to the bank. */
  private ruin(p: TycoonPlayer, to: string | null) {
    for (const [at, d] of this.deeds) if (d.owner === p.id) while (d.level) this.sellOne(p, at);
    const heir = to ? this.players.find((x) => x.id === to && !x.bankrupt) : undefined;
    for (const [at, d] of this.deeds) {
      if (d.owner !== p.id) continue;
      if (heir) d.owner = heir.id;
      else this.deeds.delete(at);
    }
    if (heir) heir.cash += p.cash;
    p.cash = 0;
    p.bankrupt = true;
    p.jail = 0;
    this.note({ kind: "bankrupt", player: p.id, to: heir?.id ?? null });
    if (this.alive().length < 2 || (this.mode === "quick" && !p.gone)) this.finish();
  }

  // ---- the room's side ----

  /** Time ran out, or the player is away. */
  auto() {
    if (this.phase !== "playing") return;
    if (this.auction) return this.closeAuction();
    if (this.offer) return this.answer(this.offer.to, false);
    const id = this.turn;
    if (this.stage === "roll") return this.roll(id);
    if (this.stage === "buy") return this.openAuction();
    if (this.stage === "end") return this.next();
    const p = this.player(id);
    this.raise(p, this.debt!.amount);
    if (p.cash >= this.debt!.amount) this.payDebt();
    else this.giveUp(id);
  }

  /** A player leaves the room: what they own goes back to the bank. */
  remove(id: string) {
    const p = this.player(id);
    p.gone = true;
    if (this.phase !== "playing" || p.bankrupt) return;
    if (this.offer && (this.offer.from === id || this.offer.to === id)) this.offer = null;
    if (this.debt?.to === id) this.debt.to = null;
    const wasTurn = this.turn === id;
    this.ruin(p, null);
    if (this.phase !== "playing") return;
    if (this.auction) {
      if (this.auction.bidder === id) Object.assign(this.auction, { bidder: null, bid: 0 });
      // The auction goes on for the others, even when the one who opened it is gone.
      if (!wasTurn) return this.closeIfDecided();
      this.auction = null;
    }
    if (wasTurn) this.next();
  }

  private expect(id: string, stage: Stage) {
    if (this.phase !== "playing" || this.turn !== id) throw new RuleError("not_your_turn");
    if (this.stage !== stage || this.offer) throw new RuleError("not_now");
  }

  private note(n: TycoonNote) {
    this.notes.push({ ...n, seq: ++this.seq });
    if (this.notes.length > 40) this.notes.shift();
  }
}
