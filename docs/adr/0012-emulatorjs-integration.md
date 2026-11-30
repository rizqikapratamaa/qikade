# ADR-0012: EmulatorJS integration points

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0007, ADR-0011, ADR-0013, ADR-0014, ADR-0021, ADR-0022

## Context

EmulatorJS is configured through `window.EJS_*` globals read by `data/loader.js`, plus events on the
`EmulatorJS` instance. Several documented features behave unexpectedly in 4.2.3. Every fact below was
read from the pinned source; do not "fix" a workaround without re-reading that source.

## Decision

### Boot sequence (`frontend/js/player.js`)

1. Fetch `/api/auth/me` and `/api/roms/:id`. Refuse to start if `biosRequired && !bios`.
2. `SramSync.prepare()` decides the initial SRAM, possibly via the conflict dialog (ADR-0013).
3. Set the globals and append `<script src="/vendor/emulatorjs/data/loader.js">`:

| Global | Value | Why |
| --- | --- | --- |
| `EJS_player` | `"#game"` | container |
| `EJS_core` | `rom.core` | ADR-0011 table |
| `EJS_gameUrl` | `rom.fileUrl` (`…/file/<sha1>.<ext>`) | ADR-0009 |
| `EJS_gameName` | title | display and state names only |
| `EJS_pathtodata` | `/vendor/emulatorjs/data/` | explicit, not derived from `currentScript` |
| `EJS_biosUrl` | first BIOS in preference order, or `""` | generic BIOS plumbing (ADR-0008) |
| `EJS_threads` | `rom.threads` (false in Phase 1) | ADR-0007 |
| `EJS_language` / `EJS_disableAutoLang` | `"en-US"` / `false` | `loader.js` skips auto language detection only when the latter is exactly `false` |
| `EJS_Buttons` | `{netplay:false, exitEmulation:false}` | netplay uses a third-party server; "Exit Emulation" fires `exit`, which unmounts `/data/saves` mid-session |
| `EJS_color`, `EJS_backgroundColor` | theme | |
| `EJS_ready` | registers `emulator.on("saveDatabaseLoaded", …)` | earliest hook, before the user can press Start |
| `EJS_onGameStart` | `onGameStart` | save-path check, played log, timers |
| `EJS_onSaveState` / `EJS_onLoadState` | cloud slot from EJS' "Save State Slot" setting | ADR-0014 |

The Start button is kept (no `EJS_startOnLoaded`) so the first interaction is a user gesture, which
lets audio start.

### SRAM injection before boot

- `emulator.on("saveDatabaseLoaded", FS)` fires in `downloadFiles()` after `/data/saves` is mounted
  (IDBFS) and **before** `startGame()` → `callMain`. Writing the save file there means the core loads
  it on its first frame.
- **RetroArch saves to `/data/saves/<core library name>/<content>.<ext>`**, for example
  `/data/saves/mGBA/<sha1>.srm`. The extension comes from the core's `core.json` `save` field
  (`emulator.saveFileExt`: `srm` for mGBA, `sav` for melonDS). The folder name is only known after
  boot. So `savePathCandidates()`:
  (a) uses the folder remembered in `localStorage["qikade:savedir:<core>"]`,
  (b) overwrites any existing copy of this game's save in `/data/saves` or any subfolder, and
  (c) falls back to `/data/saves/<sha1>.<ext>`.
- **On game start**, compare `gameManager.getSaveFilePath()` with the injected path. If they differ
  (first run of a core in this browser), write the save there, call `gameManager.loadSaveFiles()` (the
  same call as EmulatorJS' own "Load save file") and then `gameManager.restart()`, and remember the
  folder. Verified in Chrome: a wiped browser boots straight into the cloud save.
- **EmulatorJS' own IndexedDB copy of `/data/saves` is never trusted.** It is overwritten at boot, or
  deleted when the user has no cloud or pending save. Otherwise a second user on the same browser
  would boot into the first user's save.

### Other API facts relied on

- `gameManager.getSaveFile()` calls `saveSaveFiles()` (`cmd_savefiles`, which flushes core SRAM to
  the file) and then reads it.
- `gameManager.getState()` and `loadState(bytes)` handle save states. `emulator.pause()` and `play()`
  exist only after the menu bar is built.
- `emulator.changeSettingOption(id, value)` exists only after `setupSettingsMenu()`; always guard it.
- **`EJS_Buttons` custom buttons do not work in 4.2.3.** `buildButtonOptions` `continue`s on any key
  that is not a default button before it reaches the custom-button branch. Qikade's extra actions
  therefore live in its own HUD menu (ADR-0018, later ADR-0021).
- **The `saveState` event passes `screenshot: undefined`** (it destructures `{screenshot}` from
  `takeScreenshot()`, which returns `{blob, format}`). Thumbnails call
  `emulator.takeScreenshot("canvas", "png", 1)` directly.
- EmulatorJS registers its own `beforeunload` → `exit` handler, which flushes, restarts the core and
  unmounts `/data/saves`. **Qikade's `pagehide`, `beforeunload` and `visibilitychange` listeners are
  registered before `loader.js` is added, so they run first.**
- EmulatorJS caches ROMs and cores in its own IndexedDB databases (`EmulatorJS-roms`,
  `EmulatorJS-core`). That is fine; Qikade does not depend on it.

## Consequences

- The first boot of a core in a new browser does one extra reset when a cloud save exists. Users may
  see the game restart once.
- Any EmulatorJS upgrade must re-verify every bullet above (ADR-0011).

## Where it lives

`frontend/js/player.js`: `bootEmulator`, `onSaveDatabaseLoaded`, `savePathCandidates`,
`writeFsFile`, `onGameStart`, `readSram`, `applyCloud`.

## How to verify

Manual checklist `docs/TESTING.md`, steps 1-3, and the homebrew test-ROM smoke test: wipe site data,
reload, and the cloud save loads.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): new integration points: `EJS_defaultOptions` (`virtual-gamepad` and `lockMouse` disabled; melonDS touch mode, layout, gap and hybrid small screen), `EJS_startButtonName: "Power on"`, `EJS_Buttons.fullscreen = false` (`fullscreen.js` is the single state machine), a transparent `EJS_backgroundColor`, `emulator.on("start-clicked")` (auto-fullscreen within the user gesture), `changeSettingOption` on game start to re-apply those options, `gameManager.simulateInput` for our virtual controls, and `getVideoDimensions` for DS geometry. `#game` (`.ejs_parent`) scroll is pinned to 0, because EmulatorJS scrolls it when focus moves into its hidden UI. Note: on a fresh browser `getCoreSettings()` writes no `EJS_defaultOptions` into the core options file; they reach the core at startup through `changeSettingOption`. See ADR-0021 and ADR-0022.
- 2026-11-30: fast-forward and upscaling use EmulatorJS settings through `changeSettingOption`: `ff-ratio` ("2.0" / "3.0" / "4.0", values from its own menu), `fastForward` ("enabled" / "disabled", which calls `gameManager.toggleFastForward`), and `shader` (keys from `window.EJS_SHADERS` in `data/src/shaders.js`: `2xScaleHQ.glslp`, `4xScaleHQ.glslp`, `crt-*.glslp`). Verified in Chrome: 2× = 120 and 4× = 240 core frames/s; the shader file is written to `/shader/shader.glslp`. Analog sticks: EmulatorJS' N64 scheme uses inputs 16-19 (left stick) and 20-23 (C buttons); no enabled system needs them, and Qikade's controls have no stick (see ADR-0025).
- 2026-11-30: `EJS_pathtodata` and the `loader.js` URL come from `rom.ejsPath` (`GET /api/roms/:id`), the versioned EmulatorJS path (ADR-0011), instead of the hard-coded `/vendor/emulatorjs/data/`.
