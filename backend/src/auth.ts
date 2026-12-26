import crypto from "node:crypto";
import argon2 from "argon2";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Config } from "./config.js";
import type { DB, UserRow } from "./db.js";

export const SESSION_COOKIE = "qikade_session";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Only touch the DB to slide the expiry when the last refresh is older than this. */
const SLIDE_EVERY_MS = 5 * 60 * 1000;

export interface SessionUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export const USERNAME_RE = /^[A-Za-z0-9_.-]{1,32}$/;
export const MIN_PASSWORD = 8;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

// A real argon2id hash of a random password, verified against for unknown usernames so
// "no such user" and "wrong password" take about the same time.
let dummyHash: Promise<string> | null = null;
function getDummyHash() {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString("hex"));
  return dummyHash;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// ---- users (used by the CLI and tests) ----

export async function createUser(db: DB, username: string, password: string, isAdmin = false): Promise<number> {
  if (!USERNAME_RE.test(username)) throw new Error("Username must be 1-32 chars of A-Z a-z 0-9 _ . -");
  if (password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters`);
  const hash = await hashPassword(password);
  const info = db
    .prepare("INSERT INTO users (username, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?)")
    .run(username, hash, isAdmin ? 1 : 0, Date.now());
  return Number(info.lastInsertRowid);
}

export async function setPassword(db: DB, username: string, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters`);
  const user = db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number } | undefined;
  if (!user) throw new Error(`No such user: ${username}`);
  const hash = await hashPassword(password);
  db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
    // A password change signs the user out everywhere.
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  })();
}

// ---- sessions ----

export function createSession(db: DB, userId: number, userAgent: string | undefined, days: number): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + days * DAY_MS;
  db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen, user_agent) VALUES (?, ?, ?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    now,
    expiresAt,
    now,
    (userAgent ?? "").slice(0, 200),
  );
  return { token, expiresAt };
}

function setSessionCookie(reply: FastifyReply, config: Config, token: string, expiresAt: number) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

/** Resolve the session cookie to a user, sliding the expiry. Returns null when absent/invalid/expired. */
export function authenticate(db: DB, config: Config, request: FastifyRequest, reply: FastifyReply): SessionUser | null {
  const token = request.cookies[SESSION_COOKIE];
  if (!token || token.length > 100) return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT s.expires_at, s.last_seen, u.id, u.username, u.is_admin
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as { expires_at: number; last_seen: number; id: number; username: string; is_admin: number } | undefined;
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at <= now) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  if (now - row.last_seen > SLIDE_EVERY_MS) {
    const expiresAt = now + config.sessionDays * DAY_MS;
    db.prepare("UPDATE sessions SET last_seen = ?, expires_at = ? WHERE token_hash = ?").run(now, expiresAt, tokenHash);
    setSessionCookie(reply, config, token, expiresAt);
  }
  return { id: row.id, username: row.username, isAdmin: row.is_admin === 1 };
}

// ---- per-username exponential backoff (in memory; single process) ----

interface Backoff {
  failures: number;
  lockedUntil: number;
}
const FREE_FAILURES = 3;
const MAX_LOCK_MS = 15 * 60 * 1000;

export class LoginBackoff {
  private map = new Map<string, Backoff>();
  retryAfterMs(username: string): number {
    const b = this.map.get(username.toLowerCase());
    return b ? Math.max(0, b.lockedUntil - Date.now()) : 0;
  }
  fail(username: string) {
    const key = username.toLowerCase();
    const b = this.map.get(key) ?? { failures: 0, lockedUntil: 0 };
    b.failures++;
    if (b.failures >= FREE_FAILURES) {
      b.lockedUntil = Date.now() + Math.min(MAX_LOCK_MS, 1000 * 2 ** (b.failures - FREE_FAILURES));
    }
    this.map.set(key, b);
    if (this.map.size > 10_000) this.map.clear(); // bound memory against username spraying
  }
  succeed(username: string) {
    this.map.delete(username.toLowerCase());
  }
}

// ---- routes + hooks ----

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PUBLIC_API = new Set(["POST /api/auth/login"]);
/** Guest routes: they check their own per-seat token (arcade.ts). CSRF still applies. */
const PUBLIC_PREFIX = "/api/arcade/";

export function registerAuth(app: FastifyInstance, db: DB, config: Config) {
  const backoff = new LoginBackoff();
  app.decorateRequest("user", null);

  // CSRF: custom header + exact Origin on every mutating request (including login).
  app.addHook("onRequest", async (request, reply) => {
    if (!MUTATING.has(request.method)) return;
    if (request.headers["x-qikade"] !== "1" || request.headers.origin !== config.origin) {
      return reply.code(403).send({ error: "csrf" });
    }
  });

  // Every /api route requires a session, except login and the guest arcade (ADR-0027). Decide on the
  // route the router matched, not on the raw URL: the router decodes %xx, so "/%61pi/library" runs the
  // /api/library handler. The raw prefix still covers unknown /api paths, which match no route.
  app.addHook("onRequest", async (request, reply) => {
    request.user = authenticate(db, config, request, reply);
    const route = request.routeOptions.url;
    if (!route?.startsWith("/api/") && !request.url.startsWith("/api/")) return;
    if (route && (PUBLIC_API.has(`${request.method} ${route}`) || route.startsWith(PUBLIC_PREFIX))) return;
    if (!request.user) return reply.code(401).send({ error: "unauthorized" });
  });

  app.post(
    "/api/auth/login",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        body: {
          type: "object",
          required: ["username", "password"],
          properties: { username: { type: "string", maxLength: 64 }, password: { type: "string", maxLength: 1024 } },
        },
      },
    },
    async (request, reply) => {
      const { username, password } = request.body as { username: string; password: string };
      const wait = backoff.retryAfterMs(username);
      if (wait > 0) {
        reply.header("Retry-After", Math.ceil(wait / 1000));
        return reply.code(429).send({ error: "too_many_attempts", retryAfter: Math.ceil(wait / 1000) });
      }
      const user = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as UserRow | undefined;
      let ok = false;
      if (user) {
        ok = await argon2.verify(user.password_hash, password).catch(() => false);
      } else {
        await argon2.verify(await getDummyHash(), password).catch(() => false);
      }
      if (!user || !ok) {
        backoff.fail(username);
        request.log.info({ event: "login_failed" }, "login failed");
        return reply.code(401).send({ error: "invalid_credentials" });
      }
      backoff.succeed(username);
      // Always issue a fresh token on login (no session fixation); drop the one sent, if any.
      const old = request.cookies[SESSION_COOKIE];
      if (old) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(old));
      const { token, expiresAt } = createSession(db, user.id, request.headers["user-agent"], config.sessionDays);
      setSessionCookie(reply, config, token, expiresAt);
      return { id: user.id, username: user.username, isAdmin: user.is_admin === 1 };
    },
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    reply.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true, secure: config.cookieSecure, sameSite: "lax" });
    return { ok: true };
  });

  app.get("/api/auth/me", async (request) => request.user);
}

export function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user?.isAdmin) {
    reply.code(403).send({ error: "forbidden" });
    return false;
  }
  return true;
}
