# ADR-0024: Frontend end-to-end testing with Playwright

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0017, ADR-0020, ADR-0021, ADR-0022

## Context

Today only the backend has automated tests (ADR-0017). The revamp adds layout, fullscreen, motion and
DS input logic that can regress silently.

## Decision

- **Playwright** as a **devDependency only**. It must never be in the production image: the Dockerfile
  already prunes dev dependencies, so keep it that way. Tests live in `e2e/`; config in
  `playwright.config.ts`; run with `npm run test:e2e`. `npm test` stays backend-only and fast.
- The server under test is started by Playwright's `webServer` using `tsx backend/src/server.ts` with
  a temp `DATA_DIR`, `ORIGIN=http://localhost:<port>`, `COOKIE_SECURE=false`. A test user is created
  through the CLI with `--password-stdin` and a random password, and the homebrew test ROM from
  `scripts/testrom` (ADR-0017) is built into the temp ROM dir. No commercial ROMs.
- **Projects:** desktop Chromium; an **iPhone-sized WebKit** viewport; a **Pixel-sized Chromium**
  viewport.
- **Required specs:** the login page renders; the library renders and cartridges are focusable by
  keyboard; the player route loads **without console errors** (allow-list only the known localhost
  EmulatorJS update-check CSP error, ADR-0007); the pseudo-fullscreen container fills the viewport and
  applies `env(safe-area-inset-*)` (check computed padding against CSS variables); `reducedMotion:
  'reduce'` disables the launch sequence; the save-sync smoke flow with the test ROM: boot, simulate A
  through `gameManager.simulateInput`, wait for `Synced`, wipe storage, reload, save restored.
- **Unit tests for pure frontend functions** (for example `mapPointerToDsTouch`, scaling math) run under
  `node:test`, importing the ES modules directly. That is why such functions must not touch the DOM
  (ADR-0022).

## Consequences

- WebKit in Playwright is not real iOS Safari: fullscreen and safe-area behavior still need the manual
  device checklist.
- CI is not set up. Tests are run locally before commits that touch the frontend.

## Where it will live

`e2e/*.spec.ts`, `playwright.config.ts`, `frontend/test/*.test.js` (pure-function unit tests),
`package.json` scripts.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
