# ADR-0006: CSRF protection and proxy trust

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0005, ADR-0015

## Context

Session cookies are sent automatically by the browser, so state-changing requests need protection
against cross-site requests. The app runs behind exactly one reverse proxy (Caddy), and per-IP rate
limiting must see the real client IP without letting clients spoof it.

## Decision

**CSRF:** an `onRequest` hook rejects every `POST`, `PUT`, `PATCH` and `DELETE`, **including
login**, with `403 {error:"csrf"}` unless both hold:

1. header `X-Qikade: 1` is present (cross-site forms cannot set custom headers, and cross-origin fetch
   with a custom header needs a CORS preflight, which we never allow), **and**
2. the `Origin` header is exactly `ORIGIN` (a missing `Origin` is rejected too).

The CSRF hook runs **before** the auth hook, so a request without the header gets 403 whether or not
it is signed in. All frontend calls go through `frontend/js/api.js: request()`, which adds the
header. The `keepalive` unload flush in `sync.js` sets it by hand.

**`ORIGIN`** is a bare origin (`https://host[:port]`), validated at startup.

**Insecure cookies:** `COOKIE_SECURE=false` makes startup fail unless `ORIGIN` is
`http://localhost`, `127.0.0.1` or `[::1]`.

**Proxy trust:** `TRUST_PROXY=true` means **one hop**: Fastify gets a proxy-addr trust function
`(addr, hop) => hop < 1`, so `request.ip` is the right-most `X-Forwarded-For` entry, the one Caddy
appends. Integers mean that many hops, other strings are passed as IP/CIDR lists, and `false` (the
default) trusts nothing.

## Alternatives considered

- **Synchronizer tokens:** needs a token endpoint or injecting tokens into HTML; header + Origin is
  enough for a same-origin SPA-style client.
- **`trustProxy: true` in Fastify:** trusts the left-most, client-controlled XFF value. Rejected.

## Consequences

- Any new mutating route is protected automatically; do not bypass the hook.
- If Cloudflare's proxy is ever placed in front, `TRUST_PROXY` and Caddy's `trusted_proxies` must
  change together (see `docs/DEPLOY.md` and ADR-0015).

## Where it lives

- `backend/src/auth.ts: registerAuth`: the CSRF and auth hooks
- `backend/src/config.ts: loadConfig`: `ORIGIN`, `COOKIE_SECURE` and `TRUST_PROXY` parsing
- `backend/src/app.ts`: maps a numeric trustProxy to a function
- `frontend/js/api.js`, `frontend/js/sync.js: flushOnUnload`

## How to verify

`backend/test/auth.test.ts`: "CSRF: mutating requests need X-Qikade header and matching Origin" and
"config: insecure cookies only for local http origins; TRUST_PROXY=true is one hop".

## Changelog

- 2026-11-30: created.
- 2026-12-26: no rule changed. The anonymous arcade routes (ADR-0027) are under the same CSRF hook, and their per-IP limits rely on `TRUST_PROXY` giving the real client address.
