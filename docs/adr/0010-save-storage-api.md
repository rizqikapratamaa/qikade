# ADR-0010: Save storage API, ETags and write safety

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0004, ADR-0013, ADR-0014

## Context

Saves are the only irreplaceable data. Several devices may write the same save, sometimes after
being offline. A crash or a dropped connection must never leave a half-written save, and one user must
never touch another's.

## Decision

### Endpoints (session-required; mutating ones are CSRF-protected, see ADR-0006)

| Method & path | Body / result |
| --- | --- |
| `GET /api/saves/:romId` | `{saves: [{kind, slot, etag, size, updatedAt, deviceLabel}]}` |
| `GET /api/saves/:romId/sram` | raw bytes, `ETag`, `X-Updated-At`, `X-Device-Label`; 404 if none; 304 on matching `If-None-Match` |
| `PUT /api/saves/:romId/sram` | raw bytes (`application/octet-stream`), max **1 MiB** |
| `GET\|PUT\|DELETE /api/saves/:romId/state/:slot` | slot `0`-`9` or `auto`, max **32 MiB** |
| `GET\|PUT /api/saves/:romId/state/:slot/thumb` | `image/png`, max 512 KiB, only while the state exists; deleted with it |

The user is always taken from the session, never from the URL, so cross-user access is impossible by
construction. `:romId` must be a known ROM of an enabled system (else 404). `:slot` must match
`^[0-9]$|^auto$` (else 400).

### Conditional writes

- `ETag` = `"<sha256 hex of the bytes>"`. `If-Match` accepts `"sha"`, `W/"sha"`, a bare `sha`, or `*`.
- **`If-Match` is required on PUT** (missing → `428`).
- **`If-Match: *` means "I believe there is no save yet."** It succeeds only when none exists, and
  returns 412 otherwise. That is the case where two devices both make a first save while offline.
- **Stale ETag → `412`** with the server's `ETag` and `X-Updated-At` headers and a body
  `{error, current: {etag, updatedAt, deviceLabel, …} | null}`. `current` is null when the client sent
  an ETag but the server has no save (deleted elsewhere).
- **Identical bytes are never a conflict:** if the body's sha equals the current one, return 200 with
  the current row, whatever `If-Match` says.
- Empty body → `400`. Over the limit → `413` (Fastify `bodyLimit` per route, plus an explicit check).
- `X-Device-Label` (≤ 64 printable ASCII characters) is stored with the save and shown in conflict
  dialogs.

### Write safety

- **Atomic write** (`fsutil.atomicWrite`): write to `<target>.tmp-<random>` in the same directory
  (mode 0600, exclusive create), `fsync` it, `rename` it over the target, then `fsync` the directory.
  If anything fails, including the data source throwing mid-stream, the temp file is removed and the
  target is untouched. `sweepTmpFiles` removes leftover temp files at startup.
- **SRAM backups:** before overwriting `sram.sav`, copy it to `sram-<15-digit ms>-<4 hex>.bak` and keep
  the newest **5**. States have no backups.
- **Per-save in-process lock:** writers to the same `(user, rom, kind, slot)` are chained on a promise,
  so check-then-write cannot interleave. Two simultaneous `If-Match: *` uploads give one 200 and one
  412. This works because there is a single Node process; a multi-process deployment would need a DB
  transaction or file lock instead.

## Alternatives considered

- **Last-writer-wins without ETags:** silently loses saves across devices.
- **Server-side merging:** SRAM is an opaque binary blob; it cannot be merged.
- **Storing saves as DB blobs:** files are simpler to back up, inspect and restore individually.

## Consequences

- Clients must track the server ETag they last agreed with (ADR-0013).
- The `.bak` files give a manual recovery path for "I chose the wrong side in the conflict dialog".

## Where it lives

- `backend/src/saves.ts`: `SaveStore` (put, lock, backupSram, remove), `registerSaveRoutes`,
  `parseSlot`
- `backend/src/fsutil.ts`: `atomicWrite`, `sweepTmpFiles`, `sha256`
- `backend/src/app.ts`: `sweepTmpFiles` at startup

## How to verify

`backend/test/saves.test.ts`: SRAM put/get/ETag/304, 428/412/`*`/identical bytes, size limits,
backup rotation keeps exactly 5, user isolation, states/thumb/delete, atomic write interrupted, the
concurrent PUT race.

## Changelog

- 2026-11-30: created.
- 2026-11-30: `importSram()` (used by the CLI `save:import`) writes through the same `SaveStore.put` path with device label `Imported`. Tested in `backend/test/saves.test.ts`.
