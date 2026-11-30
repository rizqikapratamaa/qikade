# ADR-0008: ROM library, system table and scanning

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0004, ADR-0009, ADR-0011, ADR-0022, ADR-0025

## Context

The owner copies ROM files into `data/roms/<system>/` with `scp`. The library must find them, survive
renames, avoid re-hashing big files on every start, and expose only the systems that are switched on.

## Decision

**One system table, `SYSTEMS` in `backend/src/config.ts`,** is the only place a console is defined:

| id | label | EJS core id | extensions | BIOS (preference order) | BIOS required |
| --- | --- | --- | --- | --- | --- |
| gba | Game Boy Advance | `gba` | gba | gba_bios.bin | no (mGBA HLE BIOS) |
| gb | Game Boy | `gb` | gb | | no |
| gbc | Game Boy Color | `gb` | gbc | | no |
| nes | NES | `nes` | nes | | no |
| snes | SNES | `snes` | sfc, smc | | no |
| genesis | Genesis / Mega Drive | `segaMD` | md, gen, smd, bin | | no |
| nds | Nintendo DS | `nds` | nds | bios7.bin, bios9.bin, firmware.bin | no |
| n64 | Nintendo 64 | `n64` | z64, n64, v64 | | no |
| psx | PlayStation | `psx` | chd, pbp | scph5501.bin, scph5500.bin, scph5502.bin, scph1001.bin | **yes** |

Each entry also has `threads: boolean`, which says whether the core needs `SharedArrayBuffer`.

These `label` values are internal plain-text labels shown in the library. ADR-0019 (Proposed) will
switch the UI to neutral short tags ("GBA", "DS") and drop console brand names from branding.

**`ENABLED_SYSTEMS`** (env, default `gba,gb,gbc,nes,snes,genesis`) decides what is exposed. Unknown ids
fail startup. **All mapped systems are scanned, but only enabled ones are listed or served:** ROMs,
BIOS and saves of disabled systems return 404. Enabling a Phase 2 system is a config change plus a
restart.

PS1 lists only single-file `.chd` and `.pbp`, because `.cue` + `.bin` sets need several files per game.

**Scan algorithm** (`Library.scan()`, serialized so concurrent callers share one run):

1. For each system dir, consider regular files whose extension matches and whose name matches
   `SAFE_NAME_RE` (one path segment, no leading dot, a conservative charset). Skip empty files.
2. If the row for (system, filename) has the same `size` and `mtime_ms`, it is unchanged: skip.
3. Otherwise stream-hash the file with SHA-1 (1 MiB chunks, never loaded fully into memory) to get the
   **id**.
4. If that id already exists under another path that still exists on disk, it is a duplicate: log it
   and ignore. If it exists under a path that is gone, it was renamed or moved: update `system`,
   `filename`, `size` and `mtime`, and **keep the id and title**. Otherwise insert it with a derived
   title.
5. Delete rows whose file was not seen in this scan. Their saves remain (ADR-0004).

**Titles** are derived once: strip the extension, turn `_` into spaces, remove `(…)` and `[…]` tags,
and collapse whitespace (`Pokemon - Emerald Version (USA, Europe).gba` → `Pokemon - Emerald Version`).
Rescans never overwrite a title, so manual edits stick. There is no UI to edit titles yet:
`UPDATE roms SET title=…`.

**Scan triggers:** on startup (after `listen`, so a large library does not delay boot), from a
recursive `fs.watch` on `data/roms` with a 5 s debounce (best effort; on failure it logs and relies on
manual rescans), from `POST /api/admin/rescan` (the admin-only **Rescan** button), and from the CLI
`rescan`.

## Consequences

- Copying a large file triggers several watch events. The debounce plus the size/mtime check means at
  most a couple of hashes of a partial file, and the final scan corrects the row.
- Adding a console = add a `SYSTEMS` row, make sure its core is vendored (ADR-0011), and add UI
  assets (ADR-0019). For DS see ADR-0022.

## Where it lives

- `backend/src/config.ts`: `SYSTEMS`, `ENABLED_SYSTEMS` parsing
- `backend/src/library.ts`: `Library` (scan, watch, get, listBios), `titleFromFilename`, `/api/library`
- `backend/src/server.ts`: startup scan and watch

## How to verify

`backend/test/library.test.ts`: title derivation, hashing, enabled-only listing, incremental rescan,
rename, removal.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): `nds` is enabled by default (`ENABLED_SYSTEMS=gba,gb,gbc,nes,snes,genesis,nds`; ADR-0022). The UI no longer shows `SYSTEMS[*].label`; it shows neutral tags from `frontend/js/systems.js` (ADR-0019).
