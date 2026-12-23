# ADR-0026: Kept saves: the save you did not pick stays on this device

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** ADR-0010, ADR-0012, ADR-0013

## Context

When two devices disagree about an in-game save, the player picks one (ADR-0013). Until now, picking
the cloud save dropped this device's unsynced save for good: it had never reached the server, so no
`.bak` existed either. The only way to keep it was to remember "Download both". Picking this device's
save was safer, because the server keeps the replaced one, but only the server owner can reach that
file.

## Decision

- **Both outcomes keep the other save on this device.** Before a choice takes effect, `sync.js` puts
  the save that was not picked aside: `keepOther(choice, server)` → `keep()`.
- **Storage:** the existing IndexedDB database `qikade`, store `sram`, key `<userId>:<romId>:kept`,
  value `[{bytes, savedAt, from}]`, newest first, without duplicates, **at most 5 per game** (like the
  server's backups). The sixth pushes out the oldest. There is no schema change and no server call.
- **A choice must not go through if the copy failed.** `idbUpdate()` reads, changes and writes in one
  transaction and, unlike the other helpers, reports failure. The dialog then asks the player to use
  "Download both" first. After that download the choice is allowed, so a browser with storage switched
  off is never stuck.
- **All-`0xFF` or all-`0x00` saves are not kept** (the same blank test as ADR-0013).
- **Playing a kept save** (Pause → Saves, `playKept()` in `player.js`): keep the current in-game save
  first, by the same rule, then load the kept one, restart the game and hand it to `noteLocal()`. It
  uploads with `If-Match` like any other in-game save. The kept entry stays in the list.
- **Loading a save state** that changes the in-game save keeps the earlier one by the same rule (ADR-0014).
- The save-sync protocol and the save API are unchanged.

## Alternatives considered

- Listing and restoring the server's `.bak` files: needs new endpoints, and does not cover a save that
  never reached the server.
- One kept save per game: a second conflict would silently replace the first.

## Consequences

- Up to 5 MiB per game in the worst case (5 × the 1 MiB SRAM limit); 640 KiB for a 128 KiB save.
- Kept saves are per browser. Clearing site data removes them, and iOS may clear storage of a site that
  was not opened for a while. "Download both" is still in the dialog for that reason.
- "Newer" in the dialog compares this device's clock with the server's. A wrong clock can mark the
  wrong card, but nothing is lost either way.

## Where it lives

- `frontend/js/sync.js`: `keep`, `keepOther`, `listKept`, `addKept`
- `frontend/js/idb.js`: `idbUpdate`
- `frontend/js/player.js`: `resolveConflict`, `keepCurrent`, `playKept`, `applyState`
- `frontend/js/pause.js`: the list (`#kept-list`)

## How to verify

- `frontend/test/sync.test.js`: order, duplicates, the limit, which save is kept, and the failure result.
- `e2e/app.spec.js`: "two saves: …" goes through a real conflict, plays the kept save and checks that
  it reaches the server.

## Changelog

- 2026-12-24: created.
- 2026-12-24 (shelf and shell): the list moved to Pause → Saves, each entry can also be downloaded, and loading a state uses the same rule.
