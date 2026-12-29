# ADR-0014: Save states and autosave

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0010, ADR-0012

## Context

Save states (snapshots of the whole machine) complement in-game saves. Users want named slots that
follow them across devices and a "resume where I left off" that needs no action.

## Decision

- **Slots 1-9** are user slots (0 is accepted by the API but unused by the UI). **`auto`** is reserved
  for autosave.
- **Save** (the Save key) goes to the **first empty slot** (`nextFree`). There is no "current slot". When
  all nine are full, Pause opens at Saves and asks which one to save over. The slot picker in Pause can
  also save into, replace, load or delete one slot; replacing asks once, with both pictures
  side by side; deleting is immediate and has an Undo.
- **Every change has an Undo**, for 10 s in the toast. `StateSlots.save()` and `clear()` first fetch what is
  in the slot (state and picture) and resolve to a function that writes it back. If it can't be fetched,
  nothing is overwritten or deleted. The old bytes are only in this page's memory.
- **Requests:** `gameManager.getState()` → `PUT` with the slot's current ETag (or `*`). On 412 over a slot
  the player chose to replace, retry once with the returned ETag. On 412 for a slot shown as empty,
  another device filled it: fail, and leave it alone.
- **Picture:** a PNG from `emulator.takeScreenshot()` (ADR-0012), best effort, taken together with the
  state and shrunk to 480 px wide (320 or 160 if it is still over 500 KB). If there is no picture, a
  transparent 1×1 PNG replaces the slot's old one, so a slot never shows a stale picture. If that upload
  fails too (offline), the old picture stays until the next save.
- **Load:** `GET` the slot → `gameManager.loadState(bytes)`. The state from before the load is kept in
  memory, so Undo also works here.
- **Loading a state never loses an in-game save.** Some cores put the SRAM into the state; loading then
  changes the in-game save, which would sync. `applyState()` compares the SRAM before and after, and when
  they differ keeps the earlier one on this device by the rule of ADR-0026. Measured with the homebrew
  cartridge: **mGBA leaves the SRAM out of its states** (the save file is unchanged after a load). The
  other cores were not measured.
- **Autosave:** every `AUTOSAVE_STATE_SECONDS` (env, default 60; `0` turns it off; sent to the client
  in `/api/roms/:id`). Only while the game is started, **not paused, the tab is visible, and there is
  no SRAM conflict**. `PUT` to `auto`, with its picture, with the last known auto ETag. On 412, adopt the
  server's ETag and overwrite: last-writer-wins applies to `auto` only.
- **Back to the shelf** ("Saving your place", `park()`): the in-game save is uploaded first, then `auto`, so
  `auto` is never older than the save next to it. "Leave anyway" appears after 2.5 s and the page leaves by
  itself after 20 s. With autosave off, only the in-game save is uploaded.
- **Continue:** the shelf's first cartridge and the boot screen show the picture of `auto`. On the boot
  screen, **Continue** starts the game and loads `auto`; "Start at the title screen" does not. Continue is
  not offered when this device's in-game save is more than 5 s newer than `auto`, since going back would
  hide newer progress, or while offline. If `auto` does not load, the game stays at its title screen and
  says so.
- EmulatorJS' quick-save hotkeys (in-memory `N-quick.state`) stay local and are not synced.

## Consequences

- States are large (about 430 KB for GBA), so autosave costs a few hundred KB per minute of upload.
  That is acceptable for a private server.
- Save states are core-version specific. Bumping EmulatorJS or a core may make old states unloadable,
  while SRAM saves are unaffected.

## Where it lives

- `frontend/js/states.js`: `SLOTS`, `nextFree`, `StateSlots` (all slot requests and the undo closures)
- `frontend/js/player.js`: `saveState`, `loadState`, `undoLastLoad`, `applyState`, `removeState`,
  `statePicture`, `savePlace`, `autosaveState`, `park`, `exitToShelf`, `showReady`, `start`
- `frontend/js/pause.js`: the slot picker; `frontend/js/library.js`: the Continue shelf
- `backend/src/saves.ts` (ADR-0010), `backend/src/config.ts` (`autosaveStateSeconds`)

## How to verify

- `backend/test/saves.test.ts`: "states: slots 0-9 and auto, ETag semantics, thumbnail, delete".
- `frontend/test/states.test.js`: next empty slot, undo of save, replace and delete, and no overwrite when the
  old state can't be fetched.
- `e2e/app.spec.js`: "save states: …" and "back to the shelf keeps your place, …".
- Manual checklist step 4. Autosave: play more than 60 s in a visible tab, then
  `GET /api/saves/:romId` lists `state:auto`.

## Changelog

- 2026-11-30: created. Autosave not yet observed in a real browser (the dev pane was hidden, and
  autosave skips hidden tabs by design).
- 2026-11-30 (frontend revamp): the HUD has one-tap save-state and load-state buttons for the current cloud slot. The slot is remembered per device (`state.slot`, ADR-0023). The endpoints and semantics are unchanged.
- 2026-12-24: thumbnails are shrunk before upload (a full-size canvas was often over the limit and skipped) and an old picture is cleared when there is no new one.
- 2026-12-24 (shelf and shell): saving goes to the next empty slot instead of a remembered one (`state.slot` is gone), every change has Undo, leaving saves your place, and Continue replaces "Resume last session". Setting EmulatorJS' own slot (`save-state-slot`) was removed with the slot select. Endpoints and ETag rules are unchanged.
- 2026-12-29: `auto` is also written when the page is hidden (ADR-0034), with the newest picture the page
  already has; if it has none, the old picture is kept rather than blanked.
