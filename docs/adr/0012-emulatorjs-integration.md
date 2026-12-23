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
| `EJS_Buttons` | every button `false` | Qikade's own menu replaces the bar. Netplay uses a third-party server; "Exit Emulation" fires `exit`, which unmounts `/data/saves` mid-session; "Import Save File" replaces the in-game save without asking |
| `EJS_color`, `EJS_backgroundColor` | theme | |
| `EJS_ready` | resolves `loadEmulator()`; `hookEmulator()` then registers `emulator.on("saveDatabaseLoaded", …)` | earliest hook, before the user can press Power on |
| `EJS_onGameStart` | `onGameStart` | save-path check, played log, timers |
| `EJS_onSaveState` / `EJS_onLoadState` | save to the next empty cloud slot / open Pause at Saves | ADR-0014 |

4. `preload()` downloads the game and the core while the boot screen (`frontend/js/boot.js`) shows the
   progress. Then the boot screen offers **Power on**, or **Continue** and "Start at the title screen"
   (ADR-0014).

EmulatorJS' Start button is kept (no `EJS_startOnLoaded`) but hidden in `player.css`. Qikade's button
clicks it synchronously (`start()`), so the first interaction is still a user gesture, which lets audio
and fullscreen start.

### The download before "Power on"

EmulatorJS downloads the game and core only after its start click (`startButtonClicked` →
`downloadGameCore` → `downloadRom`, `data/src/emulator.js`), when it is too late to say "can't reach the
server" next to a usable button. Qikade therefore wraps two methods of the instance in
`hookEmulator()`:

- `emulator.downloadFile(path, progressCB, notWithPath, opts)`: only for `rom.fileUrl`. `downloadRom`
  asks with `HEAD` first and compares `content-length` with its own copy in `EmulatorJS-roms`; the
  wrapper answers that from `rom.size`, and answers the `GET` with the bytes already in memory, once.
  Every other path, and a second request, goes to the original method. If EmulatorJS already has the
  game in IndexedDB with the right size, `preload()` does not download it again.
  The download goes into one buffer of `rom.size` (`fetchGame`), because PlayStation discs reach 500 MB and
  a phone can't hold two copies.
- `emulator.startGameError(message)`: also shows Qikade's own error page with "Try again".

The core is fetched by the name `downloadGameCore` works out (`coreUrl()`: the core report's
`defaultWebGL2`, threads, `-legacy`). This only warms the HTTP cache. If the guess is wrong or fails,
EmulatorJS downloads the core itself.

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
- **EmulatorJS' menu bar is switched off.** `buildButtonOptions` (`data/src/emulator.js`) skips
  `contextMenu`, so `EJS_Buttons` alone leaves an almost empty bar. `player.css` therefore hides
  `.ejs_menu_bar`, `.ejs_start_button`, `.ejs_loading_text` and every `.ejs_virtualGamepad*` element at
  all times; loading and failures are shown by the boot screen. The bar is still built, so `pause()`,
  `play()` and `setVolume()` work.
- `emulator.controlMenu` (key mapping) and `emulator.cheatMenu` are opened from Qikade's Pause panel by clearing
  `style.display`, which is what EmulatorJS' own buttons do. Its Settings popup (core options), Cache
  Manager, Disks and Import Save File are no longer reachable. The CLI `save:import` covers importing.
- `emulator.changeSettingOption(id, value)` exists only after `setupSettingsMenu()`; always guard it.
- **`EJS_Buttons` custom buttons do not work in 4.2.3.** `buildButtonOptions` `continue`s on any key
  that is not a default button before it reaches the custom-button branch. Qikade's extra actions
  therefore live in its own Pause panel (ADR-0018, later ADR-0021).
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

`frontend/js/player.js`: `loadEmulator`, `hookEmulator`, `preload`, `coreUrl`, `start`,
`onSaveDatabaseLoaded`, `savePathCandidates`, `writeFsFile`, `onGameStart`, `readSram`, `applyCloud`;
`frontend/js/boot.js` (the boot screen).

## How to verify

Manual checklist `docs/TESTING.md`, steps 1-3, and the homebrew test-ROM smoke test: wipe site data,
reload, and the cloud save loads. `e2e/app.spec.js`: "the game that can't be downloaded says so" and the
player route test, which checks that EmulatorJS' own button stays hidden.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): new integration points: `EJS_defaultOptions` (`virtual-gamepad` and `lockMouse` disabled; melonDS touch mode, layout, gap and hybrid small screen), `EJS_startButtonName: "Power on"`, `EJS_Buttons.fullscreen = false` (`fullscreen.js` is the single state machine), a transparent `EJS_backgroundColor`, `emulator.on("start-clicked")` (auto-fullscreen within the user gesture), `changeSettingOption` on game start to re-apply those options, `gameManager.simulateInput` for our virtual controls, and `getVideoDimensions` for DS geometry. `#game` (`.ejs_parent`) scroll is pinned to 0, because EmulatorJS scrolls it when focus moves into its hidden UI. Note: on a fresh browser `getCoreSettings()` writes no `EJS_defaultOptions` into the core options file; they reach the core at startup through `changeSettingOption`. See ADR-0021 and ADR-0022.
- 2026-11-30: fast-forward and upscaling use EmulatorJS settings through `changeSettingOption`: `ff-ratio` ("2.0" / "3.0" / "4.0", values from its own menu), `fastForward` ("enabled" / "disabled", which calls `gameManager.toggleFastForward`), and `shader` (keys from `window.EJS_SHADERS` in `data/src/shaders.js`: `2xScaleHQ.glslp`, `4xScaleHQ.glslp`, `crt-*.glslp`). Verified in Chrome: 2× = 120 and 4× = 240 core frames/s; the shader file is written to `/shader/shader.glslp`. Analog sticks: EmulatorJS' N64 scheme uses inputs 16-19 (left stick) and 20-23 (C buttons); no enabled system needs them, and Qikade's controls have no stick (see ADR-0025).
- 2026-11-30: `EJS_pathtodata` and the `loader.js` URL come from `rom.ejsPath` (`GET /api/roms/:id`), the versioned EmulatorJS path (ADR-0011), instead of the hard-coded `/vendor/emulatorjs/data/`.
- 2026-12-24: every EmulatorJS menu button is off and its bar is hidden while a game runs. Volume, Change keys, Cheats, Restart and Download in-game save moved to Qikade's menu (ADR-0021). The volume slider overrides in `player.css` were removed with it.
- 2026-12-24 (shelf and shell): the game and core download before "Power on", behind Qikade's boot screen; `downloadFile` and `startGameError` are wrapped for it. `EJS_startButtonName` is gone (the button is hidden), and `EJS_backgroundColor` is black.
