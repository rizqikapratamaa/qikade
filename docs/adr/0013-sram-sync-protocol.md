# ADR-0013: Battery save (SRAM) sync protocol

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0010, ADR-0012, ADR-0014, ADR-0026

## Context

In-game saves (what a game's own "Save" menu writes) are the most valuable data. They must follow
the user across devices, survive refreshes and offline play, and never be lost silently when two
devices diverge. EmulatorJS has no "SRAM changed" event.

## Decision

**State kept by `SramSync`** (one instance per player page):

- `etag`: the server version this device last agreed with (`null` = the server has none)
- `syncedSha` / `syncedBytes`: the bytes matching that ETag
- `pending`: `{bytes, sha, savedAt}`, the newest local SRAM not yet accepted by the server
- `conflict`, `inflight`, retry timer

**IndexedDB safety net:** database `qikade`, store `sram`, key `<userId>:<romId>`, value
`{syncedEtag, syncedSha, syncedBytes, pending}`. It is written before every upload attempt. All
IndexedDB calls are best effort: on failure they resolve to `undefined`, and play continues.

**Before boot, `prepare()`:**

| Situation | Boot with | Then |
| --- | --- | --- |
| offline (GET fails) | `pending` ?? `syncedBytes` from IndexedDB | status "offline", retry later |
| no pending (or pending sha == cloud sha) | cloud bytes (or none) | status synced/idle |
| pending, and its base ETag == current cloud ETag | pending | upload it |
| pending, base ≠ cloud (diverged) | **conflict dialog before boot** | "device" → pending + upload; "cloud" → cloud bytes |

**Change detection while playing:** every **10 s** (and on `visibilitychange → hidden`, and on the
menu's "Sync in-game save now"), call `readSram()` → SHA-256. If it differs from both `syncedSha` and
`pending.sha`, it becomes the new `pending`: persist it, then upload. **Blank-save guard:** while the
server has no save and there is no pending one, an all-`0xFF` or all-`0x00` file is ignored, because a
fresh game flushes a blank save before the player has saved anything. `noteLocal` calls are
serialized on a promise chain.

**Upload:** `PUT` with `If-Match: <etag>` or `*`, plus `X-Device-Label` ("Chrome on macOS" and
similar).

- **200:** adopt the new ETag; drop `pending` if it is the one that was sent; status
  `synced`.
- **412:** conflict. Pause the emulator, fetch the cloud bytes (retrying until reachable), and show
  the dialog *"Two saves. Which one do you want to play?"*. It shows both as radio cards with device,
  time and size. The newer one is marked and already picked, a line says what happens next, and the
  button names the choice. SRAM is read once more just before the dialog, so an in-game save made while
  the cloud copy was loading is included.
  - **The save that is not picked is kept on this device** before the choice takes effect (ADR-0026).
  - **Download both:** saves `<title> (this device).sav` and `<title> (cloud).sav`; the dialog stays
    open. The dialog cannot be dismissed with Escape or Back: the user must choose.
  - **Play this device's save:** set `etag` to the server's and re-upload. The server keeps the replaced
    SRAM as a `.bak` (ADR-0010).
  - **Play the cloud save:** write the cloud bytes into the core's save file, `loadSaveFiles()` and
    `restart()` (games read SRAM at boot), then resume.
- **Network error, 5xx, 408 or 429:** status `offline`, with backoff 2 s → 4 s → … → 60 s,
  restarted on the window `online` event.
- **Other 4xx (400, 413):** status error; keep `pending` in IndexedDB and do not retry the same bytes.

**Leaving the page:** `visibilitychange → hidden` runs a normal sync, since the page is still alive.
On `pagehide` / `beforeunload`, `flushOnUnload()` reads SRAM synchronously, records it as pending
(IndexedDB write started, may not finish), and fires `fetch(…, {keepalive: true})` **only if the
body is ≤ 60 KiB**, because browsers cap keepalive bodies at 64 KiB. **Known limit:** Pokemon
Emerald's flash save is 128 KiB, so closing the tab within the 10 s window after an in-game save is
best effort. Users should wait for `Saved`; this is documented in `docs/TESTING.md`.

**Status chip states and words:** `idle` "No save", `synced` "Saved" (the time is in the tooltip),
`saving` "Saving", `offline` "Offline", `conflict` "Two saves", `error` "Not saved". A longer sentence
is in the tooltip. ADR-0021 describes the LED.

## Alternatives considered

- **Hooking the core's SRAM write:** EmulatorJS does not expose one; polling a flush is cheap (hashing
  128 KiB takes under a millisecond).
- **`navigator.sendBeacon`:** cannot set the CSRF header and has the same 64 KiB limit.
- **Compressing the body for keepalive:** `CompressionStream` is async, and the page may already be
  gone. Rejected.

## Consequences

- The worst case for silent loss is "in-game save, then the tab is killed within 10 s, before the
  IndexedDB write commits". Everything else ends in either `Saved` or a visible conflict.
- **Any UI revamp must keep this module's behavior identical.** Change the presentation, not the
  protocol. Protocol changes need a new ADR.

## Where it lives

- `frontend/js/sync.js`: `SramSync`, `sha256Hex`, `isBlank`
- `frontend/js/idb.js`: the IndexedDB wrapper
- `frontend/js/player.js`: the poll timer, `resolveConflict` dialog, `applyCloud`, leave handlers,
  `setChip`
- `frontend/pages/play.html`: `#conflict` dialog markup, `#sync-chip`; `frontend/js/pause.js`: "Sync in-game
  save now" and the sentence behind the light

## How to verify

Manual checklist `docs/TESTING.md`, steps 2, 3 and 5. In the browser with the test ROM: change, wait
10 s, see `Saved`; force a PUT failure to see `Offline` and then recovery; edit the server save from
another session to get the 412 dialog.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): the protocol and all behaviour are unchanged. Presentation only: the chip is now an LED plus a `.sync-text` span in the HUD (ADR-0021). On `visibilitychange → hidden` the SRAM flush still runs first, exactly as before, and the emulator is then paused (resumed on visible if we paused it and no conflict is open). Verified by the e2e test "GBA: in-game save still syncs".
- 2026-12-24: new conflict dialog (true wording, sizes, newer one picked, named button) and plain words on the chip. The save that is not picked is now kept on this device (ADR-0026). Fixed: a second Escape could close the dialog without a choice, and an in-game save made between the refused upload and the dialog could be lost. Requests, ETags and retries are unchanged.
- 2026-12-24 (shelf and shell): presentation only: the conflict dialog shows two memory cards, and the light opens Pause, where one sentence explains it. Requests, ETags and retries are unchanged.
