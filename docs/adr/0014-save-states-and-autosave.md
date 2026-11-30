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
- **Explicit save** (Qikade menu "Save state to cloud (slot N)", or EmulatorJS' own Save State button
  through `EJS_onSaveState`): `gameManager.getState()` → read the slot's current ETag from
  `GET /api/saves/:romId` → `PUT` with that ETag (or `*`). On 412, retry once with the returned ETag.
  An explicit save is a deliberate overwrite, but it still goes through the server's If-Match check.
  Then upload a PNG thumbnail from `emulator.takeScreenshot()` (ADR-0012), best effort.
- **Load** (menu or `EJS_onLoadState`): `GET` the slot → `gameManager.loadState(bytes)`. A 404 shows
  "No cloud state in slot N".
- **Slot selection:** the Qikade menu has its own slot select. Changing it also calls
  `emulator.changeSettingOption("save-state-slot", N)` when that is available, so both UIs agree.
  EmulatorJS' buttons use `getSettingValue("save-state-slot")`.
- **Autosave:** every `AUTOSAVE_STATE_SECONDS` (env, default 60; `0` turns it off; sent to the client
  in `/api/roms/:id`). Only while the game is started, **not paused, the tab is visible, and there is
  no SRAM conflict**. `PUT` to `auto` with the last known auto ETag. On 412, adopt the server's ETag and
  overwrite: last-writer-wins applies to `auto` only.
- **"Resume last session"** loads `auto`.
- EmulatorJS' quick-save hotkeys (in-memory `N-quick.state`) stay local and are not synced.

## Consequences

- States are large (about 430 KB for GBA), so autosave costs a few hundred KB per minute of upload.
  That is acceptable for a private server.
- Save states are core-version specific. Bumping EmulatorJS or a core may make old states unloadable,
  while SRAM saves are unaffected.

## Where it lives

- `frontend/js/player.js`: `saveStateToCloud`, `loadStateFromCloud`, `uploadState`, `putState`,
  `uploadThumb`, `autosaveState`, `emuSlot`, `updateMenu`
- `backend/src/saves.ts` (ADR-0010), `backend/src/config.ts` (`autosaveStateSeconds`)

## How to verify

- `backend/test/saves.test.ts`: "states: slots 0-9 and auto, ETag semantics, thumbnail, delete".
- Manual checklist step 4. Autosave: play more than 60 s in a visible tab, then
  `GET /api/saves/:romId` lists `state:auto`.

## Changelog

- 2026-11-30: created. Autosave not yet observed in a real browser (the dev pane was hidden, and
  autosave skips hidden tabs by design).
- 2026-11-30 (frontend revamp): the HUD has one-tap save-state and load-state buttons for the current cloud slot. The slot is remembered per device (`state.slot`, ADR-0023). The endpoints and semantics are unchanged.
