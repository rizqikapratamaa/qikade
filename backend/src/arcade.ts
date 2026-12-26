/**
 * Arcade rooms (ADR-0027): guest access by invite code, a live stream per seat and in-room chat.
 *
 * Everything here lives in memory. Nothing is written to SQLite or to disk, and chat text and names are
 * never logged. A room is gone when its last player leaves, when nobody has been connected for a
 * while, or when the server restarts.
 */
import crypto from "node:crypto";
import type { ServerResponse } from "node:http";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Match, RuleError, TARGETS, score, type Card } from "./lamps.js";

/** No 0/O, 1/I/L: codes are read out loud and typed on phones. 31^6 codes. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
export const MAX_SEATS = 8;
export const MAX_ROOMS = 200;
export const MAX_ROOMS_PER_IP = 5;
export const CHAT_KEPT = 50;
export const CHAT_MAX = 200;
export const NAME_MAX = 16;
export const BUDDIES = 8;
/** Chat messages one seat may send within CHAT_WINDOW_MS. */
const CHAT_BURST = 5;
const CHAT_WINDOW_MS = 5000;

export interface ArcadeTimings {
  turnMs: number; // then the server banks for a player who is connected
  awayMs: number; // ... and for one who is not
  unusedMs: number; // a room nobody ever connected to
  idleMs: number; // a room with nobody connected
  lobbyMs: number; // a lobby seat that stopped connecting
  sweepMs: number;
  pingMs: number; // keeps proxies from closing a quiet stream (Cloudflare: 100 s)
}
export const TIMINGS: ArcadeTimings = { turnMs: 45_000, awayMs: 15_000, unusedMs: 120_000, idleMs: 600_000, lobbyMs: 120_000, sweepMs: 30_000, pingMs: 20_000 };

interface Seat {
  id: string;
  name: string;
  buddy: number;
  tokenHash: Buffer;
  stream: ServerResponse | null;
  lastSeen: number;
  sent: number[];
}

export interface ChatMessage {
  id: number;
  from: string;
  name: string;
  buddy: number;
  text: string;
}

interface Room {
  code: string;
  /** Only to cap how many rooms one address can hold open. */
  creator: string;
  seats: Seat[];
  host: string;
  target: number;
  match: Match | null;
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

  create(name: string, buddy: number, ip = "") {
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
    const room: Room = { code, creator: ip, seats: [], host: "", target: 200, match: null, chat: [], chatSeq: 0, seatSeq: 0, connectedOnce: false, lastActive: Date.now(), timer: null, deadline: 0 };
    const joined = this.seat(room, name, buddy);
    room.host = joined.seat;
    this.rooms.set(code, room);
    return joined;
  }

  join(code: string, name: string, buddy: number) {
    const room = this.room(code);
    if (room.match) throw new ArcadeError(409, "already_started");
    if (room.seats.length >= MAX_SEATS) throw new ArcadeError(409, "room_full");
    const joined = this.seat(room, name, buddy);
    this.publish(room);
    return joined;
  }

  private seat(room: Room, rawName: string, buddy: number) {
    const name = clean(rawName, NAME_MAX);
    if (!name) throw new ArcadeError(400, "bad_name");
    if (room.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new ArcadeError(409, "name_taken");
    const token = crypto.randomBytes(24).toString("base64url");
    const seat: Seat = { id: `p${++room.seatSeq}`, name, buddy, tokenHash: hash(token), stream: null, lastSeen: Date.now(), sent: [] };
    room.seats.push(seat);
    return { code: room.code, seat: seat.id, token };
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
      case "target":
        host();
        if (room.match) throw new ArcadeError(409, "already_started");
        if (!TARGETS.includes(value as number)) throw new ArcadeError(400, "bad_target");
        room.target = value as number;
        break;
      case "start":
        host();
        if (room.match) throw new ArcadeError(409, "already_started");
        room.match = new Match(room.seats.map((s) => s.id), room.target, this.newDeck);
        break;
      case "draw":
        match().draw(seat.id);
        break;
      case "bank":
        match().bank(seat.id);
        break;
      case "pick":
        match().choose(seat.id, String(value));
        break;
      case "next":
        host();
        match().startRound();
        break;
      case "again":
        // Back to the lobby after a game, so that others can join too.
        host();
        if (match().phase !== "gameOver") throw new ArcadeError(409, "round_running");
        room.match = null;
        break;
      case "leave":
        this.leave(room, seat);
        return;
      default:
        throw new ArcadeError(400, "bad_action");
    }
    this.publish(room);
  }

  private leave(room: Room, seat: Seat) {
    room.seats = room.seats.filter((s) => s !== seat);
    seat.stream?.end();
    seat.stream = null;
    if (!room.seats.length) return this.drop(room);
    if (room.host === seat.id) room.host = (room.seats.find((s) => s.stream) ?? room.seats[0]).id;
    if (room.match) {
      room.match.remove(seat.id);
      // One player is not a game: back to the lobby.
      if (room.seats.length < 2) room.match = null;
    }
    this.publish(room);
  }

  say(room: Room, seat: Seat, raw: string) {
    const text = clean(raw, CHAT_MAX);
    if (!text) throw new ArcadeError(400, "empty");
    const now = Date.now();
    seat.sent = seat.sent.filter((t) => now - t < CHAT_WINDOW_MS);
    if (seat.sent.length >= CHAT_BURST) throw new ArcadeError(429, "slow_down");
    seat.sent.push(now);
    const message = { id: ++room.chatSeq, from: seat.id, name: seat.name, buddy: seat.buddy, text };
    room.chat.push(message);
    if (room.chat.length > CHAT_KEPT) room.chat.shift();
    for (const s of room.seats) send(s, { type: "chat", message });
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
    send(seat, { type: "history", messages: room.chat });
    this.publish(room);
  }

  /** What one seat may know. The deck stays here: only its size goes out. */
  snapshot(room: Room, seat: Seat) {
    const m = room.match;
    return {
      type: "state",
      code: room.code,
      you: seat.id,
      host: room.host,
      target: room.target,
      phase: m ? m.phase : "lobby",
      round: m?.round ?? 0,
      turn: m?.turn ?? null,
      pick: m?.pick ?? null,
      winner: m?.winner ?? null,
      deck: m?.deckCount ?? 0,
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      notes: m?.notes.slice(-12) ?? [],
      players: room.seats.map((s) => {
        const p = m?.players.find((x) => x.id === s.id);
        return {
          id: s.id,
          name: s.name,
          buddy: s.buddy,
          connected: !!s.stream,
          status: p?.status ?? "in",
          numbers: p?.numbers ?? [],
          boosts: p?.boosts ?? [],
          fuse: p?.fuse ?? false,
          total: p?.total ?? 0,
          gain: p?.gain ?? 0,
          points: p ? score(p) : 0, // what this hand is worth now; the browser has no copy of the rules
        };
      }),
    };
  }

  private publish(room: Room) {
    this.arm(room);
    for (const s of room.seats) if (s.stream) send(s, this.snapshot(room, s));
  }

  // ---- time ----

  private waiting = new WeakMap<Room, string>();

  /** One timer per room for whoever the game is waiting on. */
  private arm(room: Room) {
    const id = room.match?.waitingFor ?? null;
    const seat = room.seats.find((s) => s.id === id);
    // Same decision and same connection as before: the clock keeps running.
    const key = id ? `${id}:${room.match!.notes.at(-1)?.seq ?? 0}:${!!seat?.stream}` : "";
    if (this.waiting.get(room) === key && (room.timer || !key)) return;
    this.waiting.set(room, key);
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.deadline = 0;
    if (!key) return;
    const ms = seat?.stream ? this.timings.turnMs : this.timings.awayMs;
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

  app.post("/api/arcade/rooms", { bodyLimit: 1024, config: limit(10), schema: { body: who } }, async (request, reply) => {
    const { name, buddy } = request.body as { name: string; buddy: number };
    return run(reply, () => arcade.create(name, buddy, request.ip));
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
      schema: { body: { type: "object", required: ["type"], additionalProperties: false, properties: { type: { type: "string", maxLength: 16 }, value: {} /* a seat id or a target score: act() checks it against what is allowed */ } } },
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

  // Open streams would otherwise keep close() waiting.
  app.addHook("preClose", async () => arcade.close());
}
