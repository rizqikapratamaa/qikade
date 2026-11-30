# ADR-0018: Frontend structure and UI (Phase 1)

- **Status:** Superseded by ADR-0019 (visual identity), ADR-0020 (motion), ADR-0021 (player
  layout, fullscreen, HUD). **The rules in the "Rules" list below still apply** (pages only through
  routes, one module entry per page, no `innerHTML` with data, all network calls through `api.js`,
  `sync.js` UI-agnostic).
- **Date:** 2026-11-30
- **Related:** ADR-0003, ADR-0007, ADR-0012, ADR-0013

## Context

Three pages (login, library, player), no framework, no bundler, a strict CSP, and a player page that
must stay cross-origin isolated.

## Decision

**Pages** (`frontend/pages/*.html`) are served only by routes in `app.ts`: `/login`, `/` and
`/play/:romId`. Each page loads its CSS and **one** `<script type="module">` entry. There are no
inline scripts and no inline event handlers. HTML is never served by the static handler.

**Modules** (`frontend/js/`):

| Module | Role |
| --- | --- |
| `api.js` | `request()` (adds `X-Qikade`, redirects to `/login` on 401), `getJson`, `postJson`, `logout`, `el()` DOM helper, `timeAgo` |
| `login.js` | login form, error messages for 401 and 429 |
| `library.js` | loads `/api/auth/me` and `/api/library`; "Continue" shelf (up to 6 most recently played); grouping by system; search (`/` focuses it); admin Rescan button; empty state |
| `player.js` | EmulatorJS boot and integration (ADR-0012), state slots (ADR-0014), HUD menu, conflict dialog, chip |
| `sync.js` | the SRAM sync protocol (ADR-0013); no DOM access except through callbacks |
| `idb.js` | IndexedDB wrapper; never throws |

Rules:

- Build DOM with `el()` and `textContent`, **never with `innerHTML` holding data**: titles and
  filenames come from disk.
- Every network call goes through `api.js` (CSRF header, 401 handling). The one exception is the
  keepalive unload flush in `sync.js`.
- `sync.js` must stay UI-agnostic: it reports through `onStatus`, `resolveConflict` and `applyCloud`.

**Current visual design (Phase 1):** a dark palette in `:root` custom properties in `css/app.css`
(`--bg #0b0d12`, `--accent #8b7bff`, `--accent-2 #4fd1c5`); system fonts; cards with a
CSS-generated gradient "art" and initials (no cover art); a sticky top bar. In the player, a top-right
HUD holds the menu button and the sync chip. The HUD is top-right because EmulatorJS shows its toasts
top-left. The conflict dialog is a `<dialog>` that cannot be dismissed with Escape.

**PWA basics:** `manifest.webmanifest` (`display: standalone`, SVG + 192/512 PNG + maskable icons),
`apple-touch-icon`, `viewport-fit=cover`, `theme-color`. No service worker.

**Icons:** an original SVG mark (two triangles and a dot); the PNGs are rendered from it.

## Consequences

- No layout or animation system yet, and no fullscreen handling beyond EmulatorJS' own button. NDS has
  no special handling. These are covered by the Proposed ADRs 0019-0024.

## Where it lives

`frontend/pages/`, `frontend/js/`, `frontend/css/app.css`, `frontend/css/player.css`,
`frontend/icons/`, `frontend/manifest.webmanifest`.

## How to verify

`docs/TESTING.md` "Already verified in a real browser" section, and the manual checklist.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): superseded. `css/app.css` was removed; see ADR-0019 to ADR-0021 for the current structure.
