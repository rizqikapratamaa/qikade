# ADR-0017: Testing strategy

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0024 (frontend e2e, Proposed)

## Context

The risky parts are security (auth, CSRF, path handling), save integrity, and the browser-side
EmulatorJS integration. The first two can be tested headlessly; the last needs a real browser and a
real core. No copyrighted ROM may be used in automated tests or committed.

## Decision

**Backend: `node:test` through `tsx`** (`npm test` =
`node --import tsx --test --test-concurrency=1 backend/test/*.test.ts`).

- Each test file builds a real app with `buildApp()` on a fresh temp `DATA_DIR`
  (`backend/test/helpers.ts: setup()`) and drives it with `app.inject()`. No network, no mocks of our
  own code.
- The config is production-like: `ORIGIN=https://qikade.test`, `COOKIE_SECURE=true`.
- Login tests use a unique `remoteAddress` per call (`freshIp()`), so the per-IP limit does not leak
  between tests.
- ROMs in tests are random bytes with real extensions.

**Mandatory coverage, which must keep passing and must be extended when the area changes:** login
success/failure/rate limit/backoff; session expiry and sliding; CSRF header and Origin; every `/api`
route rejecting anonymous access (**add every new route to that list**); ROM Range; library
scan/hash/rename; SRAM ETag/412/428/`*`; backup rotation keeps exactly 5; user isolation; path
traversal; atomic write interruption; the concurrent PUT race; security headers; the player-only
`'unsafe-eval'`.

**Emulator integration: the homebrew test cartridge.** `scripts/testrom/` builds a ~400-byte
original GBA program (C, compiled with clang `--target=arm-none-eabi -mcpu=arm7tdmi`, `.text`
extracted by a Python ELF reader, no linker). It stores a counter in SRAM that A increments and shows
it as colour and squares. It makes boot, SRAM injection, upload, conflict and states testable in a real
browser without any commercial ROM. Its output `*.gba` is gitignored.

**Manual acceptance:** `docs/TESTING.md` holds the Pokemon Emerald checklist (7 steps), run by the
owner on real devices, and a list of what was already verified in a browser.

**Static checks:** `npm run typecheck`, and
`docker compose config -q` for both compose files.

## Consequences

- Frontend behavior has no automated test yet. ADR-0024 (Proposed) adds Playwright.
- `--test-concurrency=1` keeps each file's temp dir and rate-limit state independent.

## Where it lives

`backend/test/*.ts`, `scripts/testrom/`, `docs/TESTING.md`, `package.json` scripts.

## How to verify

`npm test` passes: 32 tests on 2026-11-30.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): `npm test` now also runs frontend unit tests (`frontend/test/*.test.js`). Added the DS touch test cartridge (`scripts/testrom/ds/`: ARM9 + ARM7 C, built with clang and a hand-written NDS header) and the Playwright suite (ADR-0024).
