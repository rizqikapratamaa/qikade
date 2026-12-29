# Architecture Decision Records

This folder is the **single source of truth for how Qikade is designed and why**. Every human or AI
agent working on this repo reads the relevant ADRs before changing code, and updates them in the same
change when the design moves.

An ADR records one decision: the context, what was decided, the consequences, where it lives in the
code, and how to check that it still holds.

## Rules (read before changing code)

1. **Read first.** Before you touch an area, read the ADRs that list it under "Where it lives". The
   index below maps areas to ADRs.
2. **Code and ADR change together.** If your change makes any statement in an ADR untrue, update
   that ADR **in the same commit or PR**. A change that leaves an ADR wrong is incomplete.
3. **Small change to an accepted decision** (a renamed file, a new constant value, an extra
   endpoint that follows the same pattern): edit the ADR in place and add a line to its **Changelog**
   section (`YYYY-MM-DD: what changed and why`).
4. **Reversing or replacing a decision**: do not rewrite history. Write a new ADR, set the old one's
   status to `Superseded by ADR-NNNN`, and link both ways.
5. **New significant decision** (new dependency, new endpoint family, new storage, new security
   relaxation, new page, new emulator integration point): add a new ADR from
   [`0000-template.md`](0000-template.md) with the next free number, and add it to the index.
6. **Proposed ADRs** describe agreed designs that are not built yet. When you implement one, set it
   to `Accepted`, fill in "Where it lives" with real paths, record every place the implementation
   differs from the proposal, and add a Changelog line. If you discover the proposal cannot work as
   written (for example, an EmulatorJS API behaves differently), change the ADR first, then the code.
7. **Never weaken a security or data-safety decision silently.** ADR-0006, 0007, 0010 and 0013 cover
   auth, CSRF, CSP and save integrity. Any relaxation needs its own ADR or Changelog entry that
   explains the risk.
8. **Facts about EmulatorJS come from the pinned source**, not from memory or blog posts. Cite the
   file and function (for example `data/src/GameManager.js: getSaveFile()`). If you bump the
   EmulatorJS version, re-check every ADR that cites it (0011, 0012, 0013, 0014, 0022).

Statuses: `Proposed` → `Accepted` → (`Deprecated` | `Superseded by ADR-NNNN`).

## Index

### Foundations

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | `docs/adr`, `AGENTS.md`, `CLAUDE.md` |
| [0002](0002-system-architecture.md) | System architecture: client-side emulation, thin server | Accepted | everything |
| [0003](0003-tech-stack-and-repo-layout.md) | Tech stack and repo layout | Accepted | `package.json`, `tsconfig.json`, folders |

### Backend

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0004](0004-data-model-and-storage.md) | Data model and on-disk storage | Accepted | `backend/src/db.ts`, `data/` |
| [0005](0005-authentication-and-sessions.md) | Invite-only authentication and sessions | Accepted | `backend/src/auth.ts`, `backend/src/cli.ts` |
| [0006](0006-csrf-and-proxy-trust.md) | CSRF protection and proxy trust | Accepted | `backend/src/auth.ts`, `backend/src/config.ts` |
| [0007](0007-security-headers-and-csp.md) | Security headers, CSP and cross-origin isolation | Accepted | `backend/src/app.ts` |
| [0008](0008-rom-library-and-scanning.md) | ROM library, system table and scanning | Accepted | `backend/src/config.ts`, `backend/src/library.ts` |
| [0009](0009-rom-and-bios-serving.md) | ROM and BIOS serving | Accepted | `backend/src/library.ts` |
| [0010](0010-save-storage-api.md) | Save storage API, ETags and write safety | Accepted | `backend/src/saves.ts`, `backend/src/fsutil.ts` |

### Emulator and client

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0011](0011-emulatorjs-vendoring.md) | Vendoring a pinned EmulatorJS | Accepted | `scripts/fetch-emulatorjs.sh`, `Dockerfile` |
| [0012](0012-emulatorjs-integration.md) | EmulatorJS integration points | Accepted | `frontend/js/player.js`, `boot.js` |
| [0013](0013-sram-sync-protocol.md) | Battery save (SRAM) sync protocol | Accepted | `frontend/js/sync.js`, `frontend/js/idb.js`, `frontend/js/player.js` |
| [0014](0014-save-states-and-autosave.md) | Save states and autosave | Accepted | `frontend/js/states.js`, `pause.js`, `player.js`, `backend/src/saves.ts` |
| [0026](0026-kept-saves.md) | Kept saves: the save you did not pick stays on this device | Accepted | `frontend/js/sync.js`, `idb.js`, `player.js` |
| [0018](0018-frontend-structure-phase-1.md) | Frontend structure and UI (Phase 1) | Superseded by 0019-0021 (its rules still apply) | `frontend/` |

### Operations and quality

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0015](0015-deployment.md) | Deployment: Docker, Caddy, hardening | Accepted | `Dockerfile`, `deploy/`, `.env.example` |
| [0016](0016-backups.md) | Backups | Accepted | `deploy/backup.sh` |
| [0017](0017-testing-strategy.md) | Testing strategy | Accepted | `backend/test/`, `scripts/testrom/`, `docs/TESTING.md` |

### Frontend revamp (Accepted) and Phase 2 (Proposed)

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0019](0019-visual-identity-cartridge-shelf.md) | Visual identity: the cartridge shelf | Accepted | `frontend/css/tokens.css`, `frontend/js/art.js`, `carts.js`, `ui.js`, library, login |
| [0020](0020-motion-and-performance-budget.md) | Motion, transitions and the performance budget | Accepted | `frontend/js/transitions.js`, all CSS |
| [0021](0021-fullscreen-scaling-and-mobile.md) | Fullscreen, scaling, HUD and mobile/PWA | Accepted | `frontend/js/fullscreen.js`, `layout.js`, `hud.js`, `pause.js`, `boot.js`, `wakelock.js`, `player.css`, manifest |
| [0022](0022-nintendo-ds-touch-and-controls.md) | Nintendo DS: touch screen, layouts, controls | Accepted | `frontend/js/ds-touch.js`, `controls.js`, `systems.js`, `scripts/testrom/ds/` |
| [0023](0023-device-settings-and-ui-sounds.md) | Per-device settings and optional UI sounds | Accepted | `frontend/js/settings.js`, `settings-panel.js`, `manual.js`, `sounds.js` |
| [0024](0024-frontend-e2e-testing.md) | Frontend testing: unit tests and Playwright e2e | Accepted | `e2e/`, `frontend/test/`, `playwright.config.js` |
| [0025](0025-phase-2-extension-points.md) | Phase 2 extension points: TOTP, streaming | Proposed | `backend/src/auth.ts`, `SYSTEMS` |

### Arcade

| ADR | Title | Status | Areas |
| --- | --- | --- | --- |
| [0027](0027-arcade-guest-card-games.md) | The arcade: guest card games with invite codes and unsaved chat | Accepted | `backend/src/arcade.ts`, `lamps.ts`, `frontend/js/arcade*.js`, `arcade.css` |
| [0028](0028-front-door-home-and-sections.md) | The front door: a public home page, Arcade and Console sections | Accepted | `frontend/pages/home.html`, `home.js`, `login-form.js`, `how-to-play.js`, `app.ts` |
| [0029](0029-world-tycoon-sparks-and-game-sound.md) | World Tycoon, particle effects and game sound | Accepted (its game is superseded by 0039) | `frontend/js/fx.js`, `game-audio.js` |
| [0030](0030-ludo.md) | Ludo in the arcade: the rules and the server | Accepted (its look is superseded by 0038) | `backend/src/ludo.ts`, `frontend/js/ludo-board.js` |
| [0031](0031-wolf-moon-hidden-roles.md) | Wolf Moon: a hidden-role game, per-seat secrets and whispers | Accepted | `backend/src/wolf.ts`, `arcade.ts`, `frontend/js/wolf*.js`, `wolf.css` |
| [0032](0032-voice-chat.md) | Voice chat in arcade rooms, relayed by the server | Accepted | `backend/src/arcade.ts`, `frontend/js/voice*.js` |
| [0033](0033-seven-lamps-second-deck.md) | Seven Lamps, second deck: 125 cards, aimed cards and a table that plays each step | Accepted | `backend/src/lamps.ts`, `frontend/js/lamps*.js`, `arcade.css` |
| [0034](0034-away-and-return.md) | Away and return: Back button, Home button and the way back to a game | Accepted | `frontend/js/back-guard.js`, `way-back.js`, `arcade.js`, `player.js`, `backend/src/arcade.ts` |
| [0035](0035-candlewick-poker.md) | Candlewick Poker: capsa banting on one scaled stage | Accepted | `backend/src/poker*.ts`, `frontend/js/poker*.js`, `poker.css` |
| [0036](0036-computer-players.md) | Computer players in every arcade game | Accepted | `backend/src/bots.ts`, `arcade.ts`, `frontend/js/arcade.js` |
| [0037](0037-typing-in-the-arcade-chat.md) | Who is typing in the arcade chat | Accepted | `backend/src/arcade.ts`, `frontend/js/typing.js`, `arcade.js` |
| [0038](0038-ludo-shadow-village.md) | Ludo: Shadow Village, a new look on one scaled stage | Accepted | `frontend/js/ludo*.js`, `ludo.css`, `backend/src/bots.ts`, `arcade.ts` |
| [0039](0039-world-tycoon-grand-tour.md) | World Tycoon: Grand Tour, fifteen rounds on a square board | Accepted | `backend/src/tycoon.ts`, `bots.ts`, `arcade.ts`, `frontend/js/tycoon*.js`, `tycoon.css` |

## Quick map: "I want to change X, which ADRs apply?"

- **Login, sessions, users, CLI:** 0005, 0006, 0007
- **Any new API route:** 0006 (CSRF and auth are global hooks), 0007, 0010 if it writes files
- **Anything about saves:** 0010 (server), 0013 (SRAM client), 0014 (states), 0026 (kept saves)
- **The player page or EmulatorJS options:** 0007 (CSP/COEP), 0011, 0012, 0013, 0020, 0021, 0022
- **Adding a console:** 0008, 0011, 0012, and 0022 for DS
- **Styling, animation, layout:** 0019, 0020, 0021 (and the rules kept from 0018)
- **Docker, Caddy, env vars, backups:** 0015, 0016
- **Tests:** 0017, 0024
- **Settings, sounds:** 0023
- **The arcade, or anything anonymous visitors can reach:** 0027, 0028, 0029, 0030, 0031, 0032, 0033, 0034, 0035, 0036, 0037, 0038, 0039, 0005, 0006
- **Leaving, backgrounding or coming back to a game:** 0034, 0014, 0021
