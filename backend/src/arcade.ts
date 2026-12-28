/**
 * Arcade rooms (ADR-0027): guest access by invite code, a live stream per seat and in-room chat.
 * A room plays one game for as long as it lives: Seven Lamps, World Tycoon (ADR-0029), Ludo (ADR-0030)
 * or Wolf Moon (ADR-0031). If its host allows it, players talk by voice through the server (ADR-0032).
 *
 * Everything here lives in memory. Nothing is written to SQLite or to disk, and chat text and names are
 * never logged. Voice is passed on as it arrives and kept nowhere. A room is gone when its last player leaves, when nobody has been connected for a
 * while, or when the server restarts.
 */
import crypto from "node:crypto";
import type { ServerResponse } from "node:http";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Match, RuleError, TARGETS, canBank, score, type Card } from "./lamps.js";
import { LUDO_SEATS, Ludo } from "./ludo.js";
import { MODES, TYCOON_SEATS, Tycoon, type Dice, type Mode } from "./tycoon.js";
import { SPECIALS, WOLF_SEATS, Wolf, specialsFor, wolvesFor, type Chance, type Special } from "./wolf.js";

/** No 0/O, 1/I/L: codes are read out loud and typed on phones. 31^6 codes. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
export const MAX_SEATS = 8;
export const GAMES = ["lamps", "tycoon", "ludo", "wolf"] as const;
export type Game = (typeof GAMES)[number];
const SEATS: Record<Game, number> = { lamps: MAX_SEATS, tycoon: TYCOON_SEATS, ludo: LUDO_SEATS, wolf: WOLF_SEATS };
export const MAX_ROOMS = 200;
export const MAX_ROOMS_PER_IP = 5;
export const CHAT_KEPT = 50;
export const CHAT_MAX = 200;
export const NAME_MAX = 16;
export const BUDDIES = 8;
/** Chat messages one seat may send within CHAT_WINDOW_MS. */
const CHAT_BURST = 5;
const CHAT_WINDOW_MS = 5000;

// Voice (ADR-0032). Sizes are base64 characters; 16 kHz ADPCM is about 10,700 of them a second.
export const VOICE_CHUNK_MAX = 12_000;
const VOICE_RATE = 14_000; // what one seat may send a second...
const VOICE_BURST = 28_000; // ... and save up
const VOICE_CHUNKS = 15; // requests one seat may make a second
/** How many may be heard at once in one room, and how long a pause keeps the place. */
export const VOICE_SPEAKERS = 4;
const VOICE_HOLD_MS = 800;
const VOICE_TOTAL = 1_500_000; // what the whole server passes on a second

export interface ArcadeTimings {
  turnMs: number; // then the server moves on for a player who is connected
  awayMs: number; // ... and for one who is not
  buyMs: number; // World Tycoon: then a city nobody answered for goes to auction
  offerMs: number; // ... a trade offer is declined
  auctionOpenMs: number; // ... an auction with no bid closes
  auctionMs: number; // ... and this long after the last bid, it is sold
  dealMs: number; // Wolf Moon: time to read your card
  nightMs: number;
  dayMs: number; // talk and vote
  verdictMs: number; // the vote's result stays on screen
  huntMs: number; // the Hunter's last shot
  unusedMs: number; // a room nobody ever connected to
  idleMs: number; // a room with nobody connected
  lobbyMs: number; // a lobby seat that stopped connecting
  sweepMs: number;
  pingMs: number; // keeps proxies from closing a quiet stream (Cloudflare: 100 s)
}
export const TIMINGS: ArcadeTimings = { turnMs: 45_000, awayMs: 15_000, buyMs: 20_000, offerMs: 30_000, auctionOpenMs: 20_000, auctionMs: 12_000, dealMs: 30_000, nightMs: 45_000, dayMs: 120_000, verdictMs: 8_000, huntMs: 20_000, unusedMs: 120_000, idleMs: 600_000, lobbyMs: 120_000, sweepMs: 30_000, pingMs: 20_000 };

interface Seat {
  id: string;
  name: string;
  buddy: number;
  tokenHash: Buffer;
  stream: ServerResponse | null;
  lastSeen: number;
  sent: number[];
  /** Ludo: the colour they sit at, 0-3; -1 when a room of another game has more seats than colours. */
  color: number;
  /** Voice: what this seat may still send. */
  meter?: { at: number; left: number; second: number; chunks: number };
}

/** Who a message is for. Wolf Moon whispers: the pack at night, and those who are out among themselves. */
export type Channel = "all" | "pack" | "dead";

export interface ChatMessage {
  id: number;
  from: string;
  name: string;
  buddy: number;
  text: string;
  channel: Channel;
}

interface Room {
  code: string;
  /** Only to cap how many rooms one address can hold open. */
  creator: string;
  seats: Seat[];
  host: string;
  game: Game;
  /** Set by the host in the lobby: may players use their microphone. */
  voice: boolean;
  /** Who is talking now, and when they were last heard from. */
  speaking: Map<string, number>;
  /** Seven Lamps: the score to reach. */
  target: number;
  /** World Tycoon and Ludo: how long the game is. */
  mode: Mode;
  /** Wolf Moon: the host's changes to the special roles. */
  specials: Partial<Record<Special, boolean>>;
  /** Everyone who has sat here, so that a game can still name a player who left. */
  roster: Map<string, { name: string; buddy: number }>;
  match: Match | Tycoon | Ludo | Wolf | null;
  chat: ChatMessage[];
  chatSeq: number;
  seatSeq: number;
  connectedOnce: boolean;
  lastActive: number;
  timer: NodeJS.Timeout | null;
  deadline: number;
}

class ArcadeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/** Visible text only: no control characters or bidi overrides, single spaces. */
export function clean(text: string, max: number): string {
  const plain = text
    .normalize("NFC")
    .replace(/[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...plain].slice(0, max).join("");
}

/** "k7q-4md" and "K7Q4MD" are the same code. */
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

const hash = (token: string) => crypto.createHash("sha256").update(token).digest();

export class Arcade {
  readonly rooms = new Map<string, Room>();
  private sweeper: NodeJS.Timeout;
  private pinger: NodeJS.Timeout;

  constructor(
    private readonly timings: ArcadeTimings = TIMINGS,
    private readonly newDeck?: () => Card[],
    private readonly luck?: Dice,
    private readonly chance?: Chance,
  ) {
    this.sweeper = setInterval(() => this.sweep(), timings.sweepMs);
    this.pinger = setInterval(() => this.ping(), timings.pingMs);
    this.sweeper.unref();
    this.pinger.unref();
  }

  close() {
    clearInterval(this.sweeper);
    clearInterval(this.pinger);
    for (const room of this.rooms.values()) this.drop(room);
  }

  // ---- rooms and seats ----

  create(name: string, buddy: number, ip = "", game: Game = "lamps") {
    if ([...this.rooms.values()].filter((r) => r.creator === ip).length >= MAX_ROOMS_PER_IP) {
      this.sweep();
      if ([...this.rooms.values()].filter((r) => r.creator === ip).length >= MAX_ROOMS_PER_IP) throw new ArcadeError(429, "too_many_rooms");
    }
    if (this.rooms.size >= MAX_ROOMS) {
      this.sweep();
      if (this.rooms.size >= MAX_ROOMS) throw new ArcadeError(503, "arcade_full");
    }
    let code: string;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
    } while (this.rooms.has(code));
    const room: Room = { code, creator: ip, seats: [], host: "", game, voice: false, speaking: new Map(), target: 200, mode: "classic", specials: {}, roster: new Map(), match: null, chat: [], chatSeq: 0, seatSeq: 0, connectedOnce: false, lastActive: Date.now(), timer: null, deadline: 0 };
    const joined = this.seat(room, name, buddy);
    room.host = joined.seat;
    this.rooms.set(code, room);
    return joined;
  }

  join(code: string, name: string, buddy: number) {
    const room = this.room(code);
    if (room.match) throw new ArcadeError(409, "already_started");
    if (room.seats.length >= SEATS[room.game]) throw new ArcadeError(409, "room_full");
    const joined = this.seat(room, name, buddy);
    this.publish(room);
    return joined;
  }

  private seat(room: Room, rawName: string, buddy: number) {
    const name = clean(rawName, NAME_MAX);
    if (!name) throw new ArcadeError(400, "bad_name");
    if (room.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new ArcadeError(409, "name_taken");
    const token = crypto.randomBytes(24).toString("base64url");
    const color = [0, 1, 2, 3].find((c) => !room.seats.some((s) => s.color === c)) ?? -1;
    const seat: Seat = { id: `p${++room.seatSeq}`, name, buddy, tokenHash: hash(token), stream: null, lastSeen: Date.now(), sent: [], color };
    room.seats.push(seat);
    room.roster.set(seat.id, { name, buddy });
    return { code: room.code, seat: seat.id, token, game: room.game };
  }

  private room(code: string): Room {
    const room = this.rooms.get(normalizeCode(code));
    if (!room) throw new ArcadeError(404, "no_room");
    return room;
  }

  /**
   * The room and the caller's seat, proven by the seat token. A missing room and a wrong token answer
   * the same, so only the tightly limited join route can tell whether a code exists.
   */
  enter(code: string, token: unknown): { room: Room; seat: Seat } {
    const room = this.rooms.get(normalizeCode(code));
    const given = typeof token === "string" && token.length <= 64 ? hash(token) : null;
    const seat = given && room?.seats.find((s) => crypto.timingSafeEqual(s.tokenHash, given));
    if (!room || !seat) throw new ArcadeError(401, "not_seated");
    room.lastActive = seat.lastSeen = Date.now();
    return { room, seat };
  }

  // ---- play ----

  act(room: Room, seat: Seat, type: string, value: unknown) {
    const host = () => {
      if (room.host !== seat.id) throw new ArcadeError(403, "host_only");
    };
    const match = () => {
      if (!room.match) throw new ArcadeError(409, "not_started");
      return room.match;
    };
    switch (type) {
      case "start": {
        host();
        if (room.match) throw new ArcadeError(409, "already_started");
        room.match = this.deal(room);
        // Whispers of an earlier game are not for this one.
        room.chat = room.chat.filter((m) => m.channel === "all");
        break;
      }
      case "again":
        // Back to the lobby after a game, so that others can join too.
        host();
        if (match().phase !== "gameOver") throw new ArcadeError(409, "round_running");
        this.toLobby(room);
        break;
      case "voice":
        host();
        // Chosen before the cards are out, so that nobody is surprised by an open microphone.
        if (room.match) throw new ArcadeError(409, "already_started");
        if (typeof value !== "boolean") throw new ArcadeError(400, "bad_value");
        room.voice = value;
        break;
      case "leave":
        this.leave(room, seat);
        return;
      default:
        if (room.game === "tycoon") this.actTycoon(room, seat, type, value);
        else if (room.game === "ludo") this.actLudo(room, seat, type, value);
        else if (room.game === "wolf") this.actWolf(room, seat, type, value);
        else this.actLamps(room, seat, type, value);
    }
    this.publish(room);
  }

  private deal(room: Room) {
    const ids = room.seats.map((s) => s.id);
    if (room.game === "tycoon") return new Tycoon(ids, room.mode, this.luck);
    if (room.game === "ludo") return new Ludo(room.seats.map((s) => ({ id: s.id, color: s.color })), room.mode, this.luck && (() => this.luck!.die()));
    if (room.game === "wolf") return new Wolf(ids, this.specials(room), this.chance);
    return new Match(ids, room.target, this.newDeck);
  }

  private specials(room: Room) {
    return { ...specialsFor(room.seats.length), ...room.specials };
  }

  private toLobby(room: Room) {
    room.match = null;
    room.chat = room.chat.filter((m) => m.channel === "all");
    // Colours of players who left are free again for whoever sat without one.
    for (const s of room.seats) if (s.color < 0) s.color = [0, 1, 2, 3].find((c) => !room.seats.some((o) => o.color === c)) ?? -1;
  }

  private actLamps(room: Room, seat: Seat, type: string, value: unknown) {
    const host = () => {
      if (room.host !== seat.id) throw new ArcadeError(403, "host_only");
    };
    const match = () => {
      if (!(room.match instanceof Match)) throw new ArcadeError(409, "not_started");
      return room.match;
    };
    switch (type) {
      case "target":
        host();
        if (room.match) throw new ArcadeError(409, "already_started");
        if (!TARGETS.includes(value as number)) throw new ArcadeError(400, "bad_target");
        room.target = value as number;
        break;
      case "draw":
        match().draw(seat.id);
        break;
      case "bank":
        match().bank(seat.id);
        break;
      case "pick":
        match().choose(seat.id, value);
        break;
      case "next":
        host();
        match().startRound();
        break;
      default:
        throw new ArcadeError(400, "bad_action");
    }
  }

  private actTycoon(room: Room, seat: Seat, type: string, value: unknown) {
    if (type === "mode") {
      if (room.host !== seat.id) throw new ArcadeError(403, "host_only");
      if (room.match) throw new ArcadeError(409, "already_started");
      if (!MODES.includes(value as Mode)) throw new ArcadeError(400, "bad_value");
      room.mode = value as Mode;
      return;
    }
    const m = room.match;
    if (!(m instanceof Tycoon)) throw new ArcadeError(409, "not_started");
    const number = () => {
      if (!Number.isInteger(value)) throw new ArcadeError(400, "bad_value");
      return value as number;
    };
    switch (type) {
      case "roll":
        return m.roll(seat.id);
      case "jailfee":
        return m.payJail(seat.id);
      case "buy":
        return m.buy(seat.id);
      case "pass":
        return m.pass(seat.id);
      case "bid":
        return m.bid(seat.id, number());
      case "fold":
        return m.fold(seat.id);
      case "build":
        return m.build(seat.id, number());
      case "sell":
        return m.sell(seat.id, number());
      case "mortgage":
        return m.mortgage(seat.id, number());
      case "redeem":
        return m.redeem(seat.id, number());
      case "trade":
        if (!value || typeof value !== "object") throw new ArcadeError(400, "bad_value");
        return m.trade(seat.id, value);
      case "answer":
        return m.answer(seat.id, value === true);
      case "giveup":
        return m.giveUp(seat.id);
      case "end":
        return m.end(seat.id);
      default:
        throw new ArcadeError(400, "bad_action");
    }
  }

  private actLudo(room: Room, seat: Seat, type: string, value: unknown) {
    if (type === "mode" || type === "colour") {
      if (room.match) throw new ArcadeError(409, "already_started");
      if (type === "mode") {
        if (room.host !== seat.id) throw new ArcadeError(403, "host_only");
        if (!MODES.includes(value as Mode)) throw new ArcadeError(400, "bad_value");
        room.mode = value as Mode;
      } else {
        if (![0, 1, 2, 3].includes(value as number)) throw new ArcadeError(400, "bad_value");
        if (room.seats.some((s) => s !== seat && s.color === value)) throw new ArcadeError(409, "colour_taken");
        seat.color = value as number;
      }
      return;
    }
    const m = room.match;
    if (!(m instanceof Ludo)) throw new ArcadeError(409, "not_started");
    if (type === "roll") return m.roll(seat.id);
    if (type !== "move") throw new ArcadeError(400, "bad_action");
    if (!Number.isInteger(value)) throw new ArcadeError(400, "bad_value");
    m.move(seat.id, value as number);
  }

  private actWolf(room: Room, seat: Seat, type: string, value: unknown) {
    if (type === "special") {
      if (room.host !== seat.id) throw new ArcadeError(403, "host_only");
      if (room.match) throw new ArcadeError(409, "already_started");
      if (!SPECIALS.includes(value as Special)) throw new ArcadeError(400, "bad_value");
      room.specials[value as Special] = !this.specials(room)[value as Special];
      return;
    }
    const m = room.match;
    if (!(m instanceof Wolf)) throw new ArcadeError(409, "not_started");
    switch (type) {
      case "ready":
        return m.ready(seat.id);
      case "pick":
        return m.pick(seat.id, value);
      case "unpick":
        return m.unpick(seat.id);
      case "vote":
        return m.vote(seat.id, value);
      case "shoot":
        return m.shoot(seat.id, value);
      default:
        throw new ArcadeError(400, "bad_action");
    }
  }

  private leave(room: Room, seat: Seat) {
    room.seats = room.seats.filter((s) => s !== seat);
    seat.stream?.end();
    seat.stream = null;
    if (!room.seats.length) return this.drop(room);
    if (room.host === seat.id) room.host = (room.seats.find((s) => s.stream) ?? room.seats[0]).id;
    if (room.match) {
      room.match.remove(seat.id);
      // One player is not a game: back to the lobby. A finished board game stays to show who won.
      if (room.seats.length < 2 && room.match instanceof Match) room.match = null;
    }
    this.publish(room);
  }

  say(room: Room, seat: Seat, raw: string) {
    const text = clean(raw, CHAT_MAX);
    if (!text) throw new ArcadeError(400, "empty");
    const channel = this.channel(room, seat);
    const now = Date.now();
    seat.sent = seat.sent.filter((t) => now - t < CHAT_WINDOW_MS);
    if (seat.sent.length >= CHAT_BURST) throw new ArcadeError(429, "slow_down");
    seat.sent.push(now);
    const message: ChatMessage = { id: ++room.chatSeq, from: seat.id, name: seat.name, buddy: seat.buddy, text, channel };
    room.chat.push(message);
    if (room.chat.length > CHAT_KEPT) room.chat.shift();
    for (const s of room.seats) if (this.hears(room, s, channel)) send(s, { type: "chat", message });
  }

  /** Where what this seat says now goes. Wolf Moon hushes the village while it sleeps. */
  private channel(room: Room, seat: Seat): Channel {
    const m = room.match;
    if (!(m instanceof Wolf) || m.phase === "gameOver") return "all";
    const me = m.player(seat.id);
    if (!me.alive) return "dead";
    if (m.phase === "night" && me.role === "werewolf") return "pack";
    if (m.phase === "night" || m.phase === "deal") throw new ArcadeError(409, "night_quiet");
    return "all";
  }

  private hears(room: Room, seat: Seat, channel: Channel) {
    if (channel === "all") return true;
    const m = room.match;
    if (!(m instanceof Wolf)) return false;
    const me = m.players.find((p) => p.id === seat.id);
    if (!me) return false;
    return channel === "pack" ? me.role === "werewolf" : !me.alive || m.phase === "gameOver";
  }

  // ---- voice ----

  private relayed = { second: 0, size: 0 };

  /**
   * Passes a moment of speech on to those who may hear it: the same people as for a chat message.
   * `meant` is the audience the speaker's page had in mind when the microphone picked it up. It can
   * only drop the sound, never widen who hears it: a whisper that arrives after dawn is thrown away.
   */
  speak(room: Room, seat: Seat, meant: Channel, audio: string) {
    if (!room.voice) throw new ArcadeError(409, "voice_off");
    const channel = this.channel(room, seat);
    if (channel !== meant) throw new ArcadeError(409, "voice_stale");
    const now = Date.now();
    const meter = (seat.meter ??= { at: now, left: VOICE_BURST, second: now, chunks: 0 });
    meter.left = Math.min(VOICE_BURST, meter.left + ((now - meter.at) / 1000) * VOICE_RATE);
    meter.at = now;
    if (now - meter.second >= 1000) Object.assign(meter, { second: now, chunks: 0 });
    if (++meter.chunks > VOICE_CHUNKS || meter.left < audio.length) throw new ArcadeError(429, "slow_down");
    meter.left -= audio.length;

    for (const [id, at] of room.speaking) if (now - at > VOICE_HOLD_MS) room.speaking.delete(id);
    if (!room.speaking.has(seat.id) && room.speaking.size >= VOICE_SPEAKERS) return;
    room.speaking.set(seat.id, now);

    const listeners = room.seats.filter((s) => s !== seat && s.stream && this.hears(room, s, channel));
    if (now - this.relayed.second >= 1000) this.relayed = { second: now, size: 0 };
    if (this.relayed.size + audio.length * listeners.length > VOICE_TOTAL) return;
    this.relayed.size += audio.length * listeners.length;
    const event = `data: ${JSON.stringify({ type: "voice", from: seat.id, audio })}\n\n`;
    // A listener on a slow line misses some sound rather than falling ever further behind.
    for (const s of listeners) if (s.stream!.writableLength < 64 * 1024) s.stream!.write(event);
  }

  /** Who this seat would be heard by now; null while it must stay quiet. */
  private talk(room: Room, seat: Seat): Channel | null {
    try {
      return this.channel(room, seat);
    } catch (err) {
      if (err instanceof ArcadeError) return null;
      throw err;
    }
  }

  // ---- live stream ----

  attach(room: Room, seat: Seat, res: ServerResponse) {
    // One live page per seat: the newest wins. The old one is told, so it does not fight back.
    send(seat, { type: "replaced" });
    seat.stream?.end();
    seat.stream = res;
    room.connectedOnce = true;
    res.on("error", () => {}); // a client that vanished; "close" follows
    res.on("close", () => {
      if (seat.stream !== res) return;
      seat.stream = null;
      seat.lastSeen = room.lastActive = Date.now();
      if (this.rooms.get(room.code) === room) this.publish(room);
    });
    send(seat, { type: "history", messages: room.chat.filter((m) => this.hears(room, seat, m.channel)) });
    this.told.delete(seat); // a new stream knows nothing yet
    this.publish(room);
  }

  /** What one seat may know. */
  snapshot(room: Room, seat: Seat) {
    return { ...this.view(room, seat), voice: room.voice, talk: this.talk(room, seat) };
  }

  /** The game as one seat sees it. The deck stays here: only its size goes out. */
  private view(room: Room, seat: Seat) {
    if (room.game === "tycoon") return this.tycoonSnapshot(room, seat);
    if (room.game === "ludo") return this.ludoSnapshot(room, seat);
    if (room.game === "wolf") return this.wolfSnapshot(room, seat);
    const m = room.match as Match | null;
    return {
      type: "state",
      game: room.game,
      code: room.code,
      you: seat.id,
      host: room.host,
      target: room.target,
      phase: m ? m.phase : "lobby",
      round: m?.round ?? 0,
      turn: m?.turn ?? null,
      pick: m?.pick ?? null, // with everyone it may be aimed at, and what a drain would do to them
      storm: m?.storm ?? null,
      winner: m?.winner ?? null,
      deck: m?.deckCount ?? 0,
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      notes: m?.notes.slice(-48) ?? [], // one press can deal a dozen cards; the page shows each of them
      players: room.seats.map((s) => {
        const p = m?.players.find((x) => x.id === s.id);
        return {
          id: s.id,
          name: s.name,
          buddy: s.buddy,
          connected: !!s.stream,
          status: p?.status ?? "in",
          cards: p?.cards ?? [],
          total: p?.total ?? 0,
          gain: p?.gain ?? 0,
          canBank: p ? canBank(p) : false,
          ...(p ? m!.ending(p) : { locked: false, twins: [] }), // `notes` may no longer reach back that far
          points: p ? score(p) : 0, // what this hand is worth now; the browser has no copy of the rules
        };
      }),
    };
  }

  private tycoonSnapshot(room: Room, seat: Seat) {
    const m = room.match as Tycoon | null;
    return {
      type: "state",
      game: room.game,
      code: room.code,
      you: seat.id,
      host: room.host,
      mode: room.mode,
      phase: m ? m.phase : "lobby",
      turn: m?.turn ?? null,
      stage: m?.stage ?? null,
      dice: m?.dice ?? null,
      winner: m?.winner ?? null,
      auction: m?.auction ?? null,
      debt: m?.debt ? { amount: m.debt.amount, to: m.debt.to } : null,
      offer: m?.offer ?? null,
      card: m?.card ?? null,
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      gameLeft: m?.gameLeft ?? null,
      // What may be done with your own land is worked out here, so the browser needs no rules.
      deeds: [...(m?.deeds ?? [])].map(([at, d]) => ({
        at,
        ...d,
        ...(d.owner === seat.id && { cannot: { build: m!.cannotBuild(seat.id, at), sell: m!.cannotSell(seat.id, at), mortgage: m!.cannotMortgage(seat.id, at) } }),
      })),
      notes: m?.notes.slice(-16) ?? [],
      players: room.seats.map((s, i) => {
        const at = m ? m.players.findIndex((x) => x.id === s.id) : i;
        const p = m?.players[at];
        return {
          id: s.id,
          name: s.name,
          buddy: s.buddy,
          connected: !!s.stream,
          color: at,
          cash: p?.cash ?? 0,
          at: p?.at ?? 0,
          jail: p?.jail ?? 0,
          bankrupt: p?.bankrupt ?? false,
          worth: p ? m!.worth(s.id) : 0,
        };
      }),
    };
  }

  private ludoSnapshot(room: Room, seat: Seat) {
    const m = room.match as Ludo | null;
    return {
      type: "state",
      game: room.game,
      code: room.code,
      you: seat.id,
      host: room.host,
      mode: room.mode,
      phase: m ? m.phase : "lobby",
      turn: m?.turn ?? null,
      stage: m?.stage ?? null,
      die: m?.die ?? 0,
      rolls: m?.rolls ?? 0,
      movable: m?.movable() ?? [],
      winner: m?.winner ?? null,
      places: m?.phase === "gameOver" ? m.places() : [],
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      notes: m?.notes.slice(-16) ?? [],
      players: room.seats.map((s) => {
        const p = m?.players.find((x) => x.id === s.id);
        return { id: s.id, name: s.name, buddy: s.buddy, connected: !!s.stream, color: p?.color ?? s.color, pawns: p?.pawns ?? [], captures: p?.captures ?? 0 };
      }),
    };
  }

  /** What one villager may know, and no more. */
  private wolfSnapshot(room: Room, seat: Seat) {
    const m = room.match as Wolf | null;
    const base = {
      type: "state",
      game: room.game,
      code: room.code,
      you: seat.id,
      host: room.host,
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
    };
    const face = (id: string) => {
      const s = room.seats.find((x) => x.id === id);
      return { id, ...(s ?? room.roster.get(id)!), connected: !!s?.stream, gone: !s };
    };
    if (!m) {
      const n = room.seats.length;
      return { ...base, phase: "lobby", specials: this.specials(room), wolves: wolvesFor(n), players: room.seats.map((s) => ({ id: s.id, name: s.name, buddy: s.buddy, connected: !!s.stream })) };
    }
    const me = m.players.find((p) => p.id === seat.id)!;
    const over = m.phase === "gameOver";
    const sees = (p: (typeof m.players)[number]) => over || p.id === me.id || p.revealed || (me.role === "werewolf" && p.role === "werewolf");
    const voting = m.phase === "day" || m.phase === "verdict";
    return {
      ...base,
      phase: m.phase,
      day: m.day,
      winner: m.winner,
      players: m.players.map((p) => {
        const { name, buddy, connected, gone } = face(p.id);
        return {
          id: p.id,
          name,
          buddy,
          connected,
          gone,
          alive: p.alive,
          out: p.out,
          ...(sees(p) && { role: p.role }),
          ...(m.phase === "deal" && { ready: p.ready }),
          ...(voting && m.votes.has(p.id) && { vote: m.votes.get(p.id) }),
        };
      }),
      me: { role: me.role, alive: me.alive },
      // Each role's own night, told to nobody else.
      ...(me.role === "werewolf" && m.phase === "night" && { picks: Object.fromEntries(m.picks) }),
      ...(me.role === "seer" && { seen: m.seen }),
      ...(me.role === "guard" && { guarding: m.guarding, guarded: m.guarded }),
      victim: m.phase === "day" ? m.victim : null,
      verdict: m.phase === "verdict" ? m.verdict : null,
      hunter: m.phase === "hunter" ? m.hunter!.id : null,
      history: over ? m.history : [],
      notes: m.notes.slice(-16),
    };
  }

  /** Wolf Moon: what each seat was last sent. */
  private told = new WeakMap<Seat, string>();

  private publish(room: Room) {
    this.arm(room);
    for (const s of room.seats) {
      if (!s.stream) continue;
      const snapshot = this.snapshot(room, s);
      // A seat that would learn nothing new is sent nothing: otherwise the traffic itself would tell
      // a villager that somebody is busy in the night.
      if (room.match instanceof Wolf) {
        const known = JSON.stringify({ ...snapshot, msLeft: 0 });
        if (this.told.get(s) === known) continue;
        this.told.set(s, known);
      }
      send(s, snapshot);
    }
  }

  // ---- time ----

  private waiting = new WeakMap<Room, string>();

  /** What the room's one timer is for: a key that changes when it must restart, and how long it runs. */
  private clock(room: Room): { key: string; ms: number } | null {
    const m = room.match;
    // Wolf Moon waits for the whole table: its phases have their own length, whoever is connected.
    if (m instanceof Wolf) {
      const c = m.clock;
      const t = this.timings;
      return c && { key: c.key, ms: { deal: t.dealMs, night: t.nightMs, day: t.dayMs, verdict: t.verdictMs, hunter: t.huntMs }[c.kind] };
    }
    const id = m?.waitingFor ?? null;
    const connected = !!room.seats.find((s) => s.id === id)?.stream;
    const patient = (ms: number) => (connected ? ms : this.timings.awayMs);
    if (m instanceof Tycoon) {
      const c = m.clock;
      if (!c) return null;
      // An auction waits for everybody, so nobody's connection changes it.
      if (c.kind === "auction") return { key: c.key, ms: m.auction!.bidder ? this.timings.auctionMs : this.timings.auctionOpenMs };
      return { key: `${c.key}:${connected}`, ms: patient(c.kind === "buy" ? this.timings.buyMs : c.kind === "offer" ? this.timings.offerMs : this.timings.turnMs) };
    }
    if (!id) return null;
    // Same decision and same connection as before: the clock keeps running.
    return { key: `${id}:${m!.notes.at(-1)?.seq ?? 0}:${connected}`, ms: patient(this.timings.turnMs) };
  }

  /** One timer per room for whoever the game is waiting on. */
  private arm(room: Room) {
    const next = this.clock(room);
    const key = next?.key ?? "";
    if (this.waiting.get(room) === key && (room.timer || !key)) return;
    this.waiting.set(room, key);
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.deadline = 0;
    if (!next) return;
    const { ms } = next;
    room.deadline = Date.now() + ms;
    room.timer = setTimeout(() => {
      room.timer = null;
      try {
        room.match?.auto();
        this.publish(room);
      } catch (err) {
        if (!(err instanceof RuleError)) throw err;
        this.drop(room); // a match that cannot go on must not take the server with it
      }
    }, ms);
    room.timer.unref();
  }

  private sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (!room.match) {
        const stale = room.seats.filter((s) => !s.stream && room.connectedOnce && now - s.lastSeen > this.timings.lobbyMs);
        for (const s of stale) this.leave(room, s);
      }
      const limit = room.connectedOnce ? this.timings.idleMs : this.timings.unusedMs;
      if (room.seats.length && !room.seats.some((s) => s.stream) && now - room.lastActive > limit) this.drop(room);
    }
  }

  private ping() {
    for (const room of this.rooms.values()) for (const s of room.seats) s.stream?.write(": ping\n\n");
  }

  private drop(room: Room) {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    for (const s of room.seats) {
      s.stream?.end();
      s.stream = null;
    }
    room.chat = [];
    this.rooms.delete(room.code);
  }
}

function send(seat: Seat, event: unknown) {
  const res = seat.stream;
  if (!res) return;
  // A client that stopped reading must not grow our memory: cut it, it can reconnect.
  if (res.writableLength > 256 * 1024) return void res.destroy();
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

// ---- routes ----

const who = {
  type: "object",
  required: ["name", "buddy"],
  additionalProperties: false,
  properties: { name: { type: "string", maxLength: 64 }, buddy: { type: "integer", minimum: 0, maximum: BUDDIES - 1 } },
} as const;

/** Per client IP. Friends often share one, so these are far above what eight players need. */
const limit = (max: number) => ({ rateLimit: { max, timeWindow: "1 minute" } });

export function registerArcadeRoutes(app: FastifyInstance, arcade: Arcade) {
  const run = <T>(reply: FastifyReply, fn: () => T) => {
    try {
      return fn();
    } catch (err) {
      if (err instanceof ArcadeError) return reply.code(err.status).send({ error: err.code });
      if (err instanceof RuleError) return reply.code(409).send({ error: err.message });
      throw err;
    }
  };
  const enter = (request: FastifyRequest) => arcade.enter((request.params as { code: string }).code, request.headers["x-arcade-token"]);

  const opening = { ...who, properties: { ...who.properties, game: { type: "string", enum: GAMES } } };
  app.post("/api/arcade/rooms", { bodyLimit: 1024, config: limit(10), schema: { body: opening } }, async (request, reply) => {
    const { name, buddy, game } = request.body as { name: string; buddy: number; game?: Game };
    return run(reply, () => arcade.create(name, buddy, request.ip, game));
  });

  // The low limit is what makes guessing a code hopeless.
  app.post("/api/arcade/rooms/:code/join", { bodyLimit: 1024, config: limit(20), schema: { body: who } }, async (request, reply) => {
    const { name, buddy } = request.body as { name: string; buddy: number };
    return run(reply, () => arcade.join((request.params as { code: string }).code, name, buddy));
  });

  app.get("/api/arcade/rooms/:code/events", { config: limit(60) }, async (request, reply) => {
    return run(reply, () => {
      const { room, seat } = enter(request);
      reply.hijack(); // onSend does not run from here on, so the headers are set by hand
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
      });
      arcade.attach(room, seat, reply.raw);
      return reply;
    });
  });

  app.post(
    "/api/arcade/rooms/:code/action",
    {
      bodyLimit: 1024,
      config: limit(600),
      schema: { body: { type: "object", required: ["type"], additionalProperties: false, properties: { type: { type: "string", maxLength: 16 }, value: {} /* a number, a trade, what a card is aimed at: act() checks it against what is allowed */ } } },
    },
    async (request, reply) => {
      const { type, value } = request.body as { type: string; value?: unknown };
      return run(reply, () => {
        const { room, seat } = enter(request);
        arcade.act(room, seat, type, value);
        return { ok: true };
      });
    },
  );

  app.post(
    "/api/arcade/rooms/:code/chat",
    {
      bodyLimit: 2048,
      config: limit(240),
      schema: { body: { type: "object", required: ["text"], additionalProperties: false, properties: { text: { type: "string", maxLength: 1000 } } } },
    },
    async (request, reply) => {
      return run(reply, () => {
        const { room, seat } = enter(request);
        arcade.say(room, seat, (request.body as { text: string }).text);
        return { ok: true };
      });
    },
  );

  // Several a second from each speaker, so the request log stays out of it. The body is never logged.
  const speech = {
    type: "object",
    required: ["channel", "audio"],
    additionalProperties: false,
    properties: { channel: { type: "string", enum: ["all", "pack", "dead"] }, audio: { type: "string", minLength: 4, maxLength: VOICE_CHUNK_MAX, pattern: "^[A-Za-z0-9+/]+={0,2}$" } },
  } as const;
  app.post("/api/arcade/rooms/:code/voice", { bodyLimit: 16 * 1024, logLevel: "warn", config: limit(4800), schema: { body: speech } }, async (request, reply) => {
    const { channel, audio } = request.body as { channel: Channel; audio: string };
    return run(reply, () => {
      const { room, seat } = enter(request);
      arcade.speak(room, seat, channel, audio);
      return { ok: true };
    });
  });

  // Open streams would otherwise keep close() waiting.
  app.addHook("preClose", async () => arcade.close());
}
