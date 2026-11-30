# ADR-0024: Frontend testing: unit tests and Playwright end-to-end

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0017, ADR-0020, ADR-0021, ADR-0022

## Context

Until the revamp only the backend had automated tests (ADR-0017). The revamp added layout,
fullscreen, motion and DS input logic that can regress silently, and some of it can only be checked
in a real browser running the real core.

## Decision

**Pure frontend logic is unit-tested with `node:test`.** `frontend/test/*.test.js` import the ES
modules directly: `ds-touch.js` (mapping, clamping, layouts, DPR compensation) and `layout.js`
(scaling and control placement). Such modules must not touch the DOM at import time. They run as part
of `npm test`, together with the backend tests.

**End-to-end tests with Playwright** (`@playwright/test`, a **devDependency only**). The Dockerfile's
`npm prune --omit=dev` keeps it out of the image, and `.dockerignore` excludes `e2e/`,
`frontend/test/` and the config. Run with `npm run test:e2e`; browsers come from
`npx playwright install chromium webkit`.

- `e2e/server.mjs` (Playwright `webServer`) starts a throwaway instance on port 3100 with a fresh
  `.e2e-data/` (gitignored). It fetches EmulatorJS if missing, builds the **two homebrew test
  cartridges** (GBA SRAM counter, DS touch probe; this needs clang with the ARM target, and tests
  needing a ROM skip without it), and creates a user with a random password written to
  `.e2e-data/credentials.json`.
- `e2e/global-setup.mjs` signs in **once** through the API and saves `storageState`, because the
  login endpoint is rate-limited to 5 attempts per minute per IP by design. Only the "signed out"
  tests use the real form.
- **Projects:** `desktop-chromium` (1280×800), `iphone-webkit` (iPhone 13 profile) and
  `pixel-chromium` (Pixel 7 profile).
- **Specs** (`e2e/app.spec.js`):
  - the login page renders, and the scene is removed after signing in;
  - the library renders and cartridges are focusable;
  - the player route has no console errors (allow-list: the CSP-blocked EmulatorJS update check,
    reported as "Failed to fetch" or "Load failed" depending on the engine, the by-design 404 for "no
    cloud save", and wake-lock denials); the stage fills the viewport; safe-area variables are
    wired; `crossOriginIsolated`;
  - the fullscreen toggle and the `F` key;
  - reduced motion skips the launch, and full motion runs it (desktop only);
  - **GBA save sync** after the revamp: boot, press A through `simulateInput`, see `Synced`, check the
    server bytes, and assert no running animations (desktop only);
  - **DS touch:** desktop mouse and Pixel touch through CDP `Input.dispatchTouchEvent`, reading the
    test cart's touch RAM from the emulator heap;
  - **DS multi-touch** (Pixel): D-pad held plus a second finger on the screen.

  Emulator-heavy specs skip on WebKit, where the core runs too slowly under automation; the manual
  checklist covers it.

## Consequences

- Playwright WebKit is not iOS Safari and Pixel emulation is not a phone. Fullscreen, safe areas,
  orientation lock, wake lock and real touch latency still need the manual device checklist
  (`docs/TESTING.md`).
- **Emulated device pixel ratios in headless Chromium leave the canvas backing store at CSS size.**
  This is how the DPR-compensation bug (ADR-0022) was found; keep a non-1 DPR profile in the matrix.
- No CI is set up. Run `npm test && npm run test:e2e` before committing frontend changes.

## Where it lives

`playwright.config.js`, `e2e/server.mjs`, `e2e/global-setup.mjs`, `e2e/app.spec.js`,
`frontend/test/*.test.js`, `package.json` scripts `test` and `test:e2e`.

## How to verify

`npm test` (55 tests on 2026-11-30: 32 backend + 23 frontend unit) and `npm run test:e2e`
(23 passed, 7 skipped by design).

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Added global sign-in (rate limit), the DS heap-reading
  technique, CDP touch, and the skip matrix.
