# ADR-0005: Invite-only authentication and sessions

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0006, ADR-0007, ADR-0025 (TOTP)

## Context

Only the owner and one or two invited people use the app. The internet-facing login must resist
password guessing, and nothing sensitive may leak into logs or the database.

## Decision

**Accounts are created only on the server by CLI.** There is no signup endpoint, and none may be
added.

```
docker compose exec app node dist/cli.js user:create <username> [--admin] [--password-stdin]
                                         user:passwd <username> [--password-stdin]
                                         user:delete <username>
                                         user:list
                                         rescan
                                         save:import <username> <rom-filename-or-id> [--force] < file.sav
```

Passwords are prompted twice without echo (raw-mode TTY), or read as the first line of stdin with
`--password-stdin`. Usernames match `^[A-Za-z0-9_.-]{1,32}$` and are case-insensitive. Passwords
must be at least 8 characters.

**Password hashing:** argon2id with the `argon2` package's default parameters.

**Login:** `POST /api/auth/login` with `{username, password}` (JSON schema-validated).

- **Unknown usernames** are verified against a real argon2id hash of a random password (created once,
  lazily), so they take about as long as a wrong password.
- **Per-IP rate limit:** 5 attempts per minute (`@fastify/rate-limit`, route-level config), then 429.
- **Per-username backoff, in memory:** 3 free failures, then a lock of 1 s, 2 s, 4 s … capped at
  15 min. While locked: 429 with `Retry-After`. A success clears it. The map is cleared if it exceeds
  10 000 entries. It resets on restart, and the per-IP limit still applies.
- Failed logins log `{event: "login_failed"}` only: never the username, password or token.

**Sessions:**

- The token is 32 random bytes, base64url. The DB stores only `SHA-256(token)` (`sessions.token_hash`).
- The cookie `qikade_session` is `HttpOnly; Secure; SameSite=Lax; Path=/`, with `Max-Age` up to 30
  days.
- **Sliding expiry:** each authenticated request extends `expires_at` to now + 30 days, writing to the
  DB and re-setting the cookie at most once every 5 minutes per session.
- **"Rotatable" means:** every login issues a new token and deletes the one presented (no session
  fixation), logout deletes the session, and `user:passwd` deletes all of that user's sessions.
  There is **no** time-based rotation: concurrent in-flight requests would race a rotated token and
  sign users out.
- Expired sessions are deleted when they are presented.

**Auth gate:** an `onRequest` hook resolves the session for every request. A request whose **matched
route** (`request.routeOptions.url`) or raw URL starts with `/api/` requires a user, except
`POST /api/auth/login` and the routes under `/api/arcade/` (ADR-0027); that includes unknown `/api`
paths, which get 401 rather than 404. The gate must decide on the matched route, never on the raw URL
alone: the router decodes `%xx`, so `/%61pi/...` reaches an `/api/...` handler. `/healthz`,
`/arcade` and `/` are public; a guest at `/` gets the home page, never the library (ADR-0028).
`/play/:id` redirects anonymous users to `/login`; `/login` redirects signed-in users to `/`.

**Admin:** `is_admin` only gates `POST /api/admin/rescan` (`requireAdmin`).

## Alternatives considered

- **Signup with an invite code:** more attack surface for no benefit at this size.
- **JWT:** cannot be revoked without server state; DB sessions are simpler and revocable.
- **Persisting backoff state in SQLite:** not needed for one process.

## Consequences

- Losing the admin password means running `user:passwd` on the server; there is no email reset.
- `COOKIE_SECURE=false` is allowed only for local http development (ADR-0006).

## Where it lives

- `backend/src/auth.ts`: hashing, `createSession`, `authenticate`, `LoginBackoff`, `registerAuth`
- `backend/src/cli.ts`: user management
- `frontend/js/login.js`, `frontend/pages/login.html`

## How to verify

`backend/test/auth.test.ts`: login success (cookie flags, hash-only storage), failures, rate limit,
backoff, logout, expiry, sliding expiry, the anonymous-access sweep, admin-only rescan.

## Changelog

- 2026-11-30: created.
- 2026-11-30: added `save:import` to the CLI. It imports a battery save from another emulator for a user, through `SaveStore.put` (atomic write, ETag, backup of a replaced save). It refuses to replace an existing cloud save without `--force`. See ADR-0010.
- 2026-12-26: **security fix.** The gate compared the raw URL with `/api/`, but the router decodes percent-escapes, so anonymous requests such as `/%61pi/roms/:id/file/…` reached the handler and were served ROM and BIOS files. It now decides on the matched route; `auth.test.ts` retries every route with encoded prefixes. Also added the public `/api/arcade/` prefix (ADR-0027).
- 2026-12-26: `/` no longer redirects guests to `/login`; it serves them a public home page with nothing from the shelf (ADR-0028). No API rule changed.
