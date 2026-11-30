# ADR-0004: Data model and on-disk storage

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0008, ADR-0010, ADR-0016

## Context

The app has a few users, a few dozen ROMs and small save files. Data must survive ROM renames, be
easy to back up, and never let user input choose a filesystem path.

## Decision

**SQLite** (`data/qikade.db`) through `better-sqlite3`, opened with `journal_mode=WAL`,
`synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`.

**Migrations** are an ordered array in `db.ts`, applied in a transaction each and tracked with
`PRAGMA user_version`. Never edit an applied migration; always append a new one.

Schema (migration 1):

| Table | Columns | Notes |
| --- | --- | --- |
| `users` | `id` PK autoinc, `username` UNIQUE COLLATE NOCASE, `password_hash`, `is_admin`, `created_at` | ADR-0005 |
| `sessions` | `token_hash` PK, `user_id` → users ON DELETE CASCADE, `created_at`, `expires_at`, `last_seen`, `user_agent` | only SHA-256 of the token |
| `roms` | `id` PK = sha1 of file content, `system`, `title`, `filename`, `size`, `mtime_ms`, `added_at`, UNIQUE(`system`,`filename`) | ADR-0008 |
| `saves` | PK(`user_id`,`rom_id`,`kind`,`slot`), `kind` ∈ {sram,state}, `sha256`, `size`, `updated_at`, `device_label` | ADR-0010 |
| `play_log` | PK(`user_id`,`rom_id`), `last_played_at` | |

- `mtime_ms` and the `UNIQUE(system, filename)` constraint go beyond the original brief: they make
  rescans incremental and renames safe (ADR-0008).
- SRAM uses `slot = 0`. The reserved `auto` state slot is stored as `slot = -1`.
- `saves.rom_id` and `play_log.rom_id` deliberately have **no** foreign key to `roms`. A ROM that
  disappears from disk drops out of the library, but its saves stay and reattach if the same content
  comes back.
- Times are milliseconds since the epoch (`Date.now()`).

**Files** live in `DATA_DIR` (default `./data`; `/data` in the container):

```
data/roms/<system>/<filename>          copied in by the owner (scp)
data/bios/<system>/<filename>          optional BIOS / firmware
data/saves/<user_id>/<rom_id>/sram.sav
data/saves/<user_id>/<rom_id>/sram-<15-digit ms>-<4 hex>.bak   (newest 5 kept)
data/saves/<user_id>/<rom_id>/state-<0-9|auto>.state
data/saves/<user_id>/<rom_id>/state-<0-9|auto>.png             optional thumbnail
data/qikade.db (+ -wal, -shm)
```

**Rule: every filesystem path is built from server-generated ids** (integer user id, 40-hex ROM id,
validated slot) or from names returned by a directory listing (BIOS). Never from raw request input.
`SaveStore.dir()` throws if the ids are malformed.

## Consequences

- Renaming a ROM file never orphans saves: they are keyed by content hash.
- Patching a ROM changes its hash, and therefore its saves. This is expected; patched ROMs are
  different games.
- Deleting a user cascades in SQL, and the CLI also removes `data/saves/<id>/`.

## Where it lives

- `backend/src/db.ts`: schema, pragmas, migrations, row types
- `backend/src/saves.ts`: `SaveStore` path construction
- `backend/src/config.ts`: `dataDir`, `romsDir`, `biosDir`, `savesDir`, `dbPath`

## How to verify

- `backend/test/saves.test.ts`: "unknown rom ids are 404", the isolation and path traversal tests
  (also in `library.test.ts`).
- `sqlite3 data/qikade.db 'PRAGMA user_version; PRAGMA journal_mode;'` prints `1` and `wal`.

## Changelog

- 2026-11-30: created.
- 2026-11-30: new runtime folder `data/covers/<system>/` for optional owner-supplied cover art (ADR-0019, ADR-0009). Created at startup; not in the database; excluded from backups unless `--include-roms` is passed (it is not in `saves/`).
