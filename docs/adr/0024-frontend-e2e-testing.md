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
modules directly: `ds-touch.js` (mapping, clamping, layouts, DPR compensation), `layout.js`
(scaling and control placement), `states.js` (slots and undo, against a fake server), `sync.js`,
`art.js` and `zoom-guard.js`. Such modules must not touch the DOM at import time. They run as part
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
- Both Chromium projects run with `--disable-audio-output`. The core waits for the audio clock, and that
  clock stands still while the machine's sound device sleeps: the game then stops at frame 5.
- **Specs** (`e2e/app.spec.js`):
  - the login page renders, a wrong password says so, and signing in works;
  - the library renders and cartridges are focusable;
  - the player route has no console errors (allow-list: the CSP-blocked EmulatorJS update check,
    reported as "Failed to fetch" or "Load failed" depending on the engine, the by-design 404 for "no
    cloud save", and wake-lock denials); the stage fills the viewport; safe-area variables are
    wired; `crossOriginIsolated`;
  - the fullscreen toggle and the `F` key;
  - reduced motion skips the launch, and full motion runs it (desktop only);
  - **GBA save sync** after the revamp: boot, press A through `simulateInput`, see `Saved`, check the
    server bytes, and assert no running animations (desktop only);
  - **save states**, **back to the shelf and Continue**, **two saves** and **phone keys** (ADR-0014, 0021,
    0026), favourites, and the pages for a server that is away;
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

`npm test` and `npm run test:e2e`. Some specs skip on some projects by design (see above).

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Added global sign-in (rate limit), the DS heap-reading
  technique, CDP touch, and the skip matrix.
- 2026-12-24: added e2e tests for a real save conflict and the kept save (ADR-0026), the short phone bar with Pause, and the library's offline and no-results pages; added `frontend/test/sync.test.js`.
- 2026-12-24 (shelf and shell): specs rewritten for the new screens, and new ones for slots with Undo, Continue, favourites, a failed game download and overlapping phone keys. The audio flag was added.
- 2026-12-26: added `e2e/arcade.spec.js` (two guests create, join, chat and play a round) and `frontend/test/arcade-cards.test.js`. The new spec has not been run yet.
- 2026-12-26: `e2e/arcade.spec.js` follows the shelf and game dialog and covers the guest front door; `app.spec.js` checks the library tabs (ADR-0028). Not run yet.
- 2026-12-26: added `frontend/test/tycoon-board.test.js` (the printed board matches the server's, ADR-0029).
- 2026-12-26: added `frontend/test/ludo-wolf.test.js` (ADR-0030, ADR-0031).
- 2026-12-26: added `frontend/test/voice-codec.test.js` (ADR-0032).
- 2026-12-28: `e2e/arcade.spec.js` answers the choices of the new Seven Lamps deck (ADR-0033) and was run for the first time. `frontend/test/lamps-cards.test.js` is new. The arcade spec passes in all three projects. A full run still has two failures in `iphone-webkit`, both in `app.spec.js` and both there before this change: the full-screen toggle (only after the desktop project has left saves behind) and the focus going back to a cartridge after it is turned over.
- 2026-12-29: `e2e/arcade.spec.js` has a Ludo case and `frontend/test/ludo-layout.test.js` is new (ADR-0038). Run with an installed Chrome for the desktop and Pixel projects; the iPhone (WebKit) project was not run for this change.
- 2026-12-30: `tycoon-board.test.js` rewritten for the board of Grand Tour (ADR-0039).
- 2026-12-30: `arcade.spec.js` now rolls once and reads a city card in World Tycoon: Grand Tour.
