# ADR-0022: Nintendo DS: touch screen, layouts, controls

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0008, ADR-0011, ADR-0012, ADR-0021, ADR-0023

## Context

The DS has two screens, and the bottom one is a touch screen. Playing on phones requires accurate
touch mapping, layouts that adapt to orientation, and virtual controls that never cover the touch
screen. The owner wants `nds` enabled by default.

### Facts from the pinned EmulatorJS 4.2.3 (verified in source and core metadata on 2026-11-30)

- `getCores()` maps `nds` → `["melonds", "desmume", "desmume2015"]`. **Only `melonds` is vendored**
  (ADR-0011), so melonDS is the core.
- melonDS `core.json`: `extensions: ["nds"]`, `save: "sav"`,
  `options: {defaultWebGL2: true, supportsMouse: true}`.
- `supportsMouse: true` sets `emulator.enableMouseLock`. EmulatorJS then calls
  `canvas.requestPointerLock()` on click (in `emulator.js` near the canvas click handler). **Pointer
  lock gives relative mouse motion, which is wrong for absolute touch-screen taps on desktop.** It must
  be checked and probably disabled via the "lockMouse" setting (`changeSettingOption`), or overridden.
- The melonDS libretro core exposes these options (from strings in `melonds_libretro.wasm`):
  `melonds_screen_layout` (values include `Top/Bottom`, `Bottom/Top`, `Left/Right`, `Right/Left`,
  `Top Only`, `Bottom Only`, and a hybrid mode), `melonds_swapscreen_mode`, `melonds_touch_mode`
  (values include `Joystick` and `Disabled`; the mouse/touch value still needs confirming),
  `melonds_hybrid_small_screen`, `melonds_screen_gap`, `melonds_boot_directly`,
  `melonds_use_fw_settings`, `melonds_console_mode`.
- EmulatorJS has an `nds` control scheme (`getControlScheme() === "nds"`) and, when entering its
  fullscreen, locks orientation to **portrait** for `nds`.
- melonDS can boot DS games without BIOS/firmware dumps (built-in FreeBIOS / generated firmware). This
  is **believed, and must be verified** on a real ROM. The strings also reference `dsi_bios7.bin`, but
  DSi mode is out of scope.

## Decision

- **Enable `nds` by default:** `ENABLED_SYSTEMS` default and `.env.example` become
  `gba,gb,gbc,nes,snes,genesis,nds` (update ADR-0008 and ADR-0015 when this is done).
- **Layout is driven by core options where possible.** Set `melonds_screen_layout` and
  `melonds_swapscreen_mode` through EmulatorJS' documented core-options mechanism
  (`EJS_defaultOptions` before boot, `changeSettingOption`/`gameManager.setVariable` at runtime), and
  size the single canvas in CSS for the resulting aspect: stacked 256×384, side by side 512×192, or the
  large-bottom/hybrid variant. **The implementer must confirm** that changing the layout at runtime
  takes effect without restarting the game. If it does not, apply it on next boot and say so in the UI.
- **Layouts:** *stacked* (portrait default), *side by side* (landscape default), and *large bottom
  screen*, plus a **swap screens** toggle. They can be switched at runtime and are remembered per
  device (ADR-0023). Orientation lock follows the layout (portrait for stacked) via `fullscreen.js`
  (ADR-0021).
- **Touch input: verify built-in handling first.** If EmulatorJS and melonDS map canvas
  pointer/touch events to the DS touch screen correctly (tap, drag, hold; mouse and touch), use them.
  Otherwise add a thin layer of our own:
  - a transparent overlay over the **bottom screen only**, with `touch-action: none` and Pointer
    Events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `setPointerCapture`) for touch,
    pen and mouse;
  - a **pure function** `mapPointerToDsTouch(rect, layout, x, y) -> {x, y} | null` in
    `frontend/js/ds-touch.js` that maps a client point to DS coordinates (0-255, 0-191), clamps to the
    screen, returns `null` for the top screen or gaps, and handles every layout, swap, orientation and
    scaled container. It must be unit-tested;
  - delivers the mapped coordinates through whatever mechanism 4.2.3 actually exposes: the libretro
    pointer/mouse device via `gameManager.simulateInput` or `Module` calls, or synthetic events on the
    canvas. **Do not invent an API. Read `emulator.js`/`GameManager.js` and record the mechanism and
    its source location here.**
- **Desktop mouse:** click and drag on the bottom screen acts as the stylus; the cursor is visible
  only over the bottom screen while playing and hidden elsewhere after inactivity. No pointer lock.
- **Virtual controls (`frontend/js/controls.js`), touch devices only:** D-pad, A B X Y, L R, Start,
  Select. **They never cover the bottom screen:** in portrait they sit below the screens; in landscape
  the D-pad is on the left, buttons on the right, and the screens in the middle. Size, opacity and
  left-handed mode are configurable, with optional haptics via `navigator.vibrate` (ADR-0023).
  **Multi-touch:** holding a D-pad direction while tapping the touch screen with another finger must
  work. Track pointers by `pointerId`; never use one global "is touching" flag. Decide whether this
  replaces EmulatorJS' built-in virtual gamepad for DS (likely yes, through `EJS_VirtualGamepadSettings`
  or by hiding it) and record the choice. Other systems keep landscape-first controls.
- **BIOS/firmware:** optional if melonDS boots without them. `bios7.bin`, `bios9.bin` and
  `firmware.bin` in `data/bios/nds/` are used when present (they are already in the `SYSTEMS`
  preference list). Note: the generic plumbing passes only **one** `EJS_biosUrl`. Supplying all three
  files probably needs `EJS_externalFiles` or a zip, which must be **verified** and then recorded here
  and in ADR-0008.
- **Save path:** melonDS saves `.sav` into its own `/data/saves/<library name>/` folder. ADR-0012's
  learned-folder logic covers this, but it must be verified on a real DS ROM.

## Consequences

- DS adds the most complex input code in the app. Keep it isolated in `ds-touch.js` and `controls.js`.
- Facts marked "verify" are assumptions until someone tests them on a DS ROM the owner owns.

## Where it will live

`frontend/js/ds-touch.js`, `frontend/js/controls.js`, `frontend/css/player.css`,
`backend/src/config.ts` (default `ENABLED_SYSTEMS`), `.env.example`, `docs/TESTING.md`.

## How to verify (once implemented)

- Unit tests for `mapPointerToDsTouch`: every layout and orientation, swap, edge clamping, top-screen
  rejection, scaled and rotated containers.
- Manual checklist item 5 (revamp section): tap, drag and hold on phone, tablet and desktop;
  multi-touch; layouts and swap; rotation does not reset the game; the in-game save syncs.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief, with facts checked against the
  vendored 4.2.3 source and the melonDS core metadata.
