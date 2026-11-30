# ADR-0025: Phase 2 extension points: heavier systems, TOTP, streaming

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0005, ADR-0007, ADR-0008, ADR-0011, ADR-0022

## Context

Phase 1 was designed so that some Phase 2 features need no rewrite. This ADR records the intended
seams, so implementers extend rather than restructure.

## Decision

- **N64 / PS1 (and DS, see ADR-0022):** add the id to `ENABLED_SYSTEMS`. The cores are already
  vendored (ADR-0011). PS1 needs a BIOS in `data/bios/psx/`: `SYSTEMS.psx.bios.required = true`
  makes the player refuse to start without one, and the first preferred file present is passed as
  `EJS_biosUrl`. Only single-file `.chd`/`.pbp` games are listed. If a core needs threads, set
  `threads: true` in `SYSTEMS`. The player is already cross-origin isolated (ADR-0007), and
  `EJS_threads` follows that flag.
- **TOTP 2FA:** the login handler in `auth.ts` is the single place credentials are checked. Add a
  migration with `users.totp_secret` (encrypted or plain, decided in that ADR), a short-lived
  "password ok" ticket returned by `/api/auth/login` when TOTP is enabled, a `POST /api/auth/totp`
  that turns ticket + code into a session, and CLI commands to enroll and reset. Rate limits as for
  login. New routes must be added to the anonymous-access test list (ADR-0017).
- **Optional server-side streaming for heavy systems:** a per-system flag in `SYSTEMS` (for example
  `mode: "client" | "stream"`) would route `/play/:id` to a different player module. Library, saves
  and auth stay as they are. Needs its own ADR covering CPU budget, WebRTC, and how SRAM maps to the
  server-side core.

## Consequences

Each item above gets its own Accepted ADR when built. This one is then marked
`Superseded by ADR-NNNN` for that part.

## Changelog

- 2026-11-30: proposed; carried over from the "Phase 2 hooks" section of the old `docs/DECISIONS.md`.
- 2026-11-30 (frontend revamp): DS moved out of Phase 2: enabled by default and handled by ADR-0022. N64 and PS1 remain here.
- 2026-11-30: when N64 (or analog PS1 games) is enabled, `controls.js` needs a virtual analog stick sending RetroPad analog inputs 16-19 (as EmulatorJS' own N64 layout does), plus C buttons 20-23 for N64. Today no enabled system has an analog stick.
