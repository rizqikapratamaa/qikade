# ADR-0009: ROM and BIOS serving

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0005, ADR-0008, ADR-0012

## Context

EmulatorJS downloads the ROM and an optional BIOS by URL, detects the file type from the URL's
extension, caches ROMs in IndexedDB, and uses HEAD requests to validate that cache. The files must
never be reachable without a session.

## Decision

**Endpoints** (all session-required, all `GET` with automatic `HEAD`):

- `GET /api/library`: ROMs of enabled systems, plus per-user `hasSram`, `stateSlots[]`,
  `lastPlayedAt` and `fileUrl`.
- `GET /api/roms/:id`: player metadata. Same fields, plus `bios: {file, url} | null`,
  `biosRequired`, `threads`, `autosaveStateSeconds`.
- `GET /api/roms/:id/file/:filename`: the ROM bytes.
- `POST /api/roms/:id/played`: records `play_log.last_played_at` (called on game start).
- `GET /api/bios/:system`: `{system, required, files[]}` (known names first, in preference order).
- `GET /api/bios/:system/:filename`: the BIOS bytes.

**The ROM URL's last segment is `<sha1>.<ext>`**, for example
`/api/roms/4ce3…/file/4ce3….gba`, not the real filename. EmulatorJS uses that segment as (a) the key
of its IndexedDB ROM cache, checked only by Content-Length, so two equal-size ROMs with the same name
would collide, and (b) the content name RetroArch derives the save filename from (ADR-0012). The
server serves by id and ignores the segment, except that it rejects `/` and `\`.

**Range support** (`sendFileWithRange`): one range per request, of the forms `bytes=a-b`, `bytes=a-`
or `bytes=-n`. The response is 206 with `Content-Range`, or 416 with `Content-Range: bytes */size`.
Responses also carry `Accept-Ranges: bytes`, `Content-Type: application/octet-stream`,
`Cache-Control: private, max-age=3600` and `Last-Modified`. HEAD responses send an empty stream so
that Fastify keeps the real `Content-Length` (an `undefined` payload would be rewritten to 0).

**BIOS** filenames are served only if the exact name appears in a listing of
`data/bios/<system>/` filtered by `SAFE_NAME_RE`. No path joining with user input.

**Never expose `data/` through the static handler.** The static root is `frontend/`.

## Consequences

- Anonymous requests to ROM URLs get 401 (acceptance test 7).
- The browser keeps a cached copy (HTTP cache and EmulatorJS' IndexedDB). That is inherent to
  client-side emulation (ADR-0002).

## Where it lives

`backend/src/library.ts`: `sendFileWithRange`, `registerLibraryRoutes`, `Library.listBios`.

## How to verify

`backend/test/library.test.ts`: "ROM download: full, ranges, HEAD, 416", "anonymous ROM request is
401", "BIOS: optional…", "path traversal attempts are rejected".

## Changelog

- 2026-11-30: created.
- 2026-11-30: added `GET /api/roms/:id/cover` (session required, so it is in the anonymous-access test). It serves `data/covers/<system>/<ROM basename>.<ext>` found through a directory listing (no path joining with request input). The content type comes from the **magic bytes** (JPEG, PNG or WebP only; anything else, e.g. SVG, is a 404). `Cache-Control: private, max-age=86400`; `/api/library` returns `coverUrl` with `?v=<mtime>` for cache busting, or `null`.
