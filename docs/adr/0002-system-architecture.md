# ADR-0002: System architecture: client-side emulation, thin server

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0003, ADR-0010, ADR-0012, ADR-0013

## Context

Qikade is a private web app for playing retro console games on the owner's own ROM dumps, with saves
synced across devices. It runs on one small CPU-only VPS (Contabo, Ubuntu, 8 GB RAM, no GPU) at
`https://qikade.itsqika.com`, for the owner plus one or two invited people.

Running emulators on the server and streaming video would need a GPU or a lot of CPU, add latency and
cost, and be far more complex. Modern browsers run libretro cores compiled to WebAssembly well.

## Decision

**The browser emulates; the server only authenticates, serves files and stores saves.**

```
Browser (per device)                                   VPS (docker compose)
┌──────────────────────────────────────────┐          ┌──────────────────────────────────┐
│ login / library / player pages (ES mods) │  HTTPS   │ Caddy :443 (TLS, Let's Encrypt)  │
│ EmulatorJS 4.2.3 + libretro core (WASM)  │◄────────►│   └─ reverse_proxy app:3000      │
│ sync.js: SRAM poll → PUT If-Match        │          │ app: Node 22 + Fastify           │
│ IndexedDB: unsynced SRAM safety net      │          │   auth · library · saves · static│
└──────────────────────────────────────────┘          │   SQLite (WAL) + files in /data  │
                                                      └──────────────────────────────────┘
```

Request flow for playing a game:

1. `GET /play/:romId` (page, session required) → `GET /api/roms/:id` (metadata, BIOS URL).
2. `GET /api/saves/:romId/sram` → the client decides which SRAM to boot with (ADR-0013).
3. EmulatorJS loads the core from `/vendor/emulatorjs/...` and the ROM from
   `/api/roms/:id/file/<id>.<ext>` (ADR-0009). The SRAM is injected before the core boots (ADR-0012).
4. While playing: SRAM changes are uploaded with ETag/If-Match (ADR-0010, ADR-0013); save states go to
   `/api/saves/:romId/state/:slot` (ADR-0014).

**Phase 1 scope:** GBA (mGBA) verified end to end; GB, GBC, NES, SNES and Genesis enabled through the
same code path; NDS, N64 and PS1 mapped but disabled (ADR-0008, ADR-0025).

**Non-goals, which must stay out unless a new ADR says otherwise:** server-side emulation or video
streaming (see ADR-0025 for how it could be added), public signup, payments, social features beyond the
arcade's table chat (ADR-0027), ROM
downloading or scraping, and bundling any ROM, BIOS, commercial cover art, console logo or brand
name. Nothing copyrighted goes into the repo.

## Alternatives considered

- **Server-side emulation with WebRTC streaming:** needs a GPU or heavy CPU per player and adds
  latency; out of scope for Phase 1.
- **Pure static site with saves in the browser only:** no cross-device sync, which is the main point.
- **Third-party save storage (S3 or Drive) from the browser:** credentials in the browser, more moving
  parts.

## Consequences

- Server load is tiny: file serving and small writes. A 16 MiB ROM is downloaded once per browser and
  then cached in EmulatorJS' IndexedDB ROM cache.
- Game performance depends on the client device. Heavy systems (N64, PS1) may be slow on old phones.
- The ROM is delivered to the browser. Access control is "signed-in users only", not DRM.
- Save consistency is a client/server protocol problem (ETags, conflicts), handled in ADR-0010 and
  ADR-0013.

## Where it lives

- `backend/src/`: the server (ADR-0003)
- `frontend/`: pages and modules; `frontend/vendor/emulatorjs` is fetched at build time (ADR-0011)
- `deploy/`: compose, Caddy, backups (ADR-0015, ADR-0016)
- `data/` (runtime, not in git): `roms/<system>/`, `bios/<system>/`, `saves/<user_id>/<rom_id>/`,
  `qikade.db`

## How to verify

- `npm test` passes; the manual checklist in `docs/TESTING.md` passes with Pokemon Emerald.
- `git ls-files | grep -iE '\.(gba|gb|gbc|nes|sfc|smc|nds|z64|bin|cue|chd)$'` prints nothing.

## Changelog

- 2026-11-30: created from `docs/DECISIONS.md` and the original Phase 1 brief.
- 2026-11-30: `.gitignore` no longer ignores `*.md`, because the Genesis ROM extension rule hid
  `docs/adr/` and `AGENTS.md`. ROMs are kept out of git by `data/` being ignored and by the other
  extension rules.
- 2026-12-26: added the arcade (ADR-0027): guests without accounts play a card game with chat, held in memory. Narrows the "social features" non-goal; nothing about ROMs or saves is open to them.
