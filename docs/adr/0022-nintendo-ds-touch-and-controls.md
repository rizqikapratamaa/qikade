# ADR-0022: Nintendo DS: touch screen, layouts, controls

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0008, ADR-0011, ADR-0012, ADR-0021, ADR-0023, ADR-0024

## Context

The DS has two screens, and the bottom one is a touch screen. It must respond to touch on phones and
tablets and to mouse click-and-drag on desktop, with accurate coordinates, layouts that adapt to
orientation, and virtual controls that never cover the touch screen.

## Verified facts (EmulatorJS 4.2.3 + vendored melonDS, 2026-11-30)

All of this was verified with an original homebrew **DS touch test cartridge**
(`scripts/testrom/ds/`). Its ARM7 reads the touch controller over SPI and publishes
`{x, y, pen-down}` in main RAM; its ARM9 draws a dot where touched and turns the top screen green
while A is held. The tests read that RAM straight out of the emulator heap.

- `getCores()` maps `nds` → melonds / desmume / desmume2015. **Only melonDS is vendored**, so melonDS
  is the core. `core.json`: `save: "sav"`, `supportsMouse: true`, `defaultWebGL2: true`.
- **It boots without any BIOS or firmware file** (melonDS built-in fallback, direct boot). This was
  shown with the homebrew cart; a commercial ROM still needs confirming.
- Core options (from `gameManager.getCoreOptions()`):
  - `melonds_touch_mode`: `Mouse` (default) | `Touch` | `Joystick` | `disabled`
  - `melonds_screen_layout`: `Top/Bottom` | `Bottom/Top` | `Left/Right` | `Right/Left` | `Top Only` |
    `Bottom Only` | `Hybrid Top` | `Hybrid Bottom`
  - `melonds_swapscreen_mode`: `Toggle` | `Hold`
  - `melonds_screen_gap`: 0-126
  - `melonds_hybrid_small_screen`: `Bottom` | `Top` | `Duplicate`
  - also `melonds_boot_directly` and `melonds_console_mode`
- **`Mouse` mode is a relative cursor** (mouse deltas), which is wrong for a stylus. **`Touch` mode
  reads RetroArch's absolute pointer**, which the web input driver takes from
  `touchstart/touchmove/touchend` listeners on the canvas, registered by the core's Emscripten glue.
  Mouse events do not drive the pointer in `Touch` mode.
- The core maps canvas coordinates to the bottom screen itself, including RetroArch's letterboxing,
  and **ignores touches on the top screen**.
- Output sizes (`getVideoDimensions`, gap 0): stacked 256×384, side by side 512×192, Hybrid Bottom
  **772×384**. In the hybrid layout the big screen is 2× on the left, at x = 2 (772 = 2 + 512 + 2 +
  256), followed by the small-screen column.
- **Changing `melonds_screen_layout` at runtime (`changeSettingOption`) takes effect immediately
  without restarting the game**, including on device rotation.
- RetroArch computes pointer coordinates as `targetX × devicePixelRatio ÷ canvas.width` (same for y),
  i.e. it assumes the canvas backing store is exactly CSS size × DPR. In headless Chromium with an
  emulated DPR the backing store stayed at CSS size, so every touch landed off-screen. On real
  devices the sizes match. The fix is below.
- With `supportsMouse`, EmulatorJS requests pointer lock on canvas clicks (`enableMouseLock`). The
  `lockMouse` setting turns that off.
- Emscripten's touch handler only reads `touches`, `changedTouches`, `targetTouches` and each touch's
  `identifier` and client/page/screen coordinates. **A plain `Event` carrying those properties works
  in every browser**, no `Touch` constructor needed (Firefox desktop has none).
- `EJS_defaultOptions` alone is not enough on a fresh browser: `getCoreSettings()` writes nothing to
  the core options file when EmulatorJS has no saved settings. The defaults are applied at startup
  via `changeSettingOption` → `menuOptionChanged` → `gameManager.setVariable`, which does reach the
  core. Qikade re-applies its DS options on game start anyway.

## Decision

- **`nds` is enabled by default** (`ENABLED_SYSTEMS` default and `.env.example`).
- **Boot options** (`EJS_defaultOptions`), re-applied on game start: `melonds_touch_mode: "Touch"`,
  `melonds_screen_layout: <layout>`, `melonds_screen_gap: "0"`,
  `melonds_hybrid_small_screen: "Top"`, `lockMouse: "disabled"`, `virtual-gamepad: "disabled"`.
- **Layouts:** *stacked* (`Top/Bottom`, the portrait default), *side by side* (`Left/Right`, the
  landscape default), and *large touch screen* (`Hybrid Bottom` with the top screen small on the
  right). **Swap** gives `Bottom/Top` / `Right/Left`; it is not offered for the large layout.
  Setting `ds.layout` is `auto | stacked | side | bigBottom` (auto follows orientation), plus
  `ds.swap`. Pause → Screen changes the layout and swap at runtime, and changes apply live. The stage
  is laid out for the real output size (`getVideoDimensions` is re-checked 400 ms after a change).
  Orientation lock in native fullscreen follows the layout (ADR-0021).
- **Touch layer (`frontend/js/ds-touch.js`):** a transparent `#ds-touch` element positioned over the
  bottom screen, **outside EmulatorJS' DOM** (so taps do not toggle EmulatorJS' menu bar), with
  `touch-action: none` and Pointer Events for touch, pen and mouse.
  - The first pointer down becomes the stylus, with pointer capture. Other pointers on the overlay
    are ignored.
  - Each event is mapped with **`mapPointerToDsTouch(rect, layout, x, y, {clamp})`** (pure,
    unit-tested): client point → DS pixel (0-255, 0-191) or `null` for anything not on the touch
    screen. Drags are clamped to the edge.
  - The point is converted back to the client position of that pixel's centre
    (`dsTouchToClient`), then corrected for a lagging canvas backing store
    (**`coreClientPoint`**, the identity when backing = CSS × DPR), and finally dispatched to the
    canvas as a synthetic `touchstart` / `touchmove` / `touchend`.
  - The overlay is re-placed on relayout, on canvas resize, and after the power-on move (measured during
    that move, it was 5×4 px; ADR-0020). The mouse cursor is a crosshair there.
- **Virtual controls (`frontend/js/controls.js`), on touch devices for every system:** EmulatorJS'
  own virtual gamepad is turned off (setting plus a CSS hide). Our controls:
  - two zones from `layout.js`: below the screens in portrait; left and right columns in landscape,
    clear of the screens;
  - below a tall picture the keys get smaller (`is-tight`) before they would touch each other;
  - shoulder buttons on top, D-pad or face buttons in the middle, and Select/Start (Mode/Start for
    MD) at the bottom;
  - the face layout per system from `systems.js: CONTROL_SETS`, using RetroPad ids as in
    EmulatorJS' own control schemes (A=8, B=0, X=9, Y=1, L=10, R=11, Select=2, Start=3, D-pad 4-7;
    MD A=1, B=0, C=8, Mode=2);
  - the D-pad is one element whose direction comes from the touch position, with 8-way diagonals
    and a dead zone;
  - **multi-touch:** every pointer is tracked by `pointerId` and captured on its zone, the union of
    held inputs is diffed against what was sent, and inputs go through
    `gameManager.simulateInput(0, id, 0|1)`. A thumb on the D-pad and a finger on the touch screen
    work together;
  - settings `controls.size` (0.8-1.2), `controls.opacity` (only where the keys lie over the picture), `controls.leftHanded` (swaps the zones),
    and `haptics` (`navigator.vibrate(10)` on a new press). Everything is released on blur or hide.
- **BIOS/firmware:** optional. If `data/bios/nds/` has files, the first one in preference order
  (`bios7.bin`, `bios9.bin`, `firmware.bin`) is passed as `EJS_biosUrl`. **Limitation:** EmulatorJS
  takes a single BIOS URL, so a full real-BIOS setup (all three files) is not wired up. It is not
  needed for DS-mode games under melonDS.

## Consequences

- A future EmulatorJS or melonDS upgrade must re-run the DS e2e tests and the unit tests. The pointer
  formula and the hybrid geometry are empirical.
- Not yet verified on a commercial DS ROM: in-game saves (`.sav` in melonDS' own save folder; the
  learned-folder logic of ADR-0012 should cover it) and booting without BIOS.

## Where it lives

`frontend/js/ds-touch.js`, `controls.js`, `systems.js`, `layout.js`, `player.js` (DS options,
overlay placement), `frontend/css/player.css`, `backend/src/config.ts` (default `ENABLED_SYSTEMS`),
`.env.example`, `scripts/testrom/ds/`.

## How to verify

- `npm test`: `frontend/test/ds-touch.test.js` covers every layout, swap, edge clamping, top-screen
  rejection, scaled and letterboxed containers, the measured browser values, and DPR compensation.
- `npm run test:e2e`: "DS: pressing the bottom screen reaches the core" (desktop mouse, Pixel touch
  via CDP) and "DS multi-touch".
- Manual checklist item 5 in `docs/TESTING.md` on real phones and tablets.

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Replaced every "verify" item with what was measured using the
  DS test cartridge (touch mode, geometry, runtime layout changes, DPR formula, BIOS-free boot).
- 2026-12-24 (shelf and shell): the controls are drawn as keys on the shell (ADR-0021). The three Genesis buttons stand on a diagonal
  instead of in a row, A on the left (they were drawn C, B, A). Input ids, zones and multi-touch are unchanged.
