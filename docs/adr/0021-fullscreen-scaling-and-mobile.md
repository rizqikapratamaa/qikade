# ADR-0021: Fullscreen, scaling, HUD and mobile/PWA

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0007, ADR-0012, ADR-0013, ADR-0020, ADR-0022, ADR-0023; supersedes the player
  parts of ADR-0018

## Context

Games must be truly fullscreen on desktop, Android Chrome and iOS Safari, with correct scaling and no
browser UI fighting the game. iPhone Safari has no Fullscreen API for arbitrary elements (iPad does on
recent versions). EmulatorJS 4.2.3 has its own fullscreen button, which fullscreens its inner
`.ejs_parent` and locks orientation (`emulator.js` near `toggleFullscreen`).

## Decision

### The stage

`#stage` is **always** `position: fixed; inset: 0` at `100dvw × 100dvh`, with
`env(safe-area-inset-*)` padding. The insets are exposed as `--safe-*` and read back by
`player.js: safeInsets()`. The player page has `overscroll-behavior: none`, `touch-action: none`,
no text selection, `-webkit-touch-callout: none`, and a viewport of
`maximum-scale=1, user-scalable=no, viewport-fit=cover`. That blocks pull-to-refresh, rubber-banding,
long-press menus. Double-tap and pinch zoom are blocked by `frontend/js/zoom-guard.js` as well (see Changelog), because iOS Safari ignores those two settings for them. The stage children are `#game` (EmulatorJS), `#ds-touch`
(ADR-0022), `#controls`, the HUD and its handle, the boot overlay and the iOS hint.

### `frontend/js/fullscreen.js`: the only fullscreen state machine

`init(el, {orientationFor})`, `enter()`, `exit()`, `toggle()`, `isActive()`, `mode()` →
`"native" | "pseudo" | null`, `relockOrientation()`, and `on("change", e)` with
`e.detail = {active, mode}`. It toggles `html.is-fullscreen` and `html.is-pseudo-fullscreen`.

- **Native:** `requestFullscreen({navigationUI: "hide"})` (or the webkit prefix) on **`#stage`**, so
  the HUD, controls and DS overlay come along. `fullscreenchange` keeps the UI in sync; `Esc` is the
  browser default. After entering, it attempts `screen.orientation.lock()`: landscape for non-DS
  systems, and for DS portrait (stacked layouts) or landscape (side/large). Every call is wrapped in
  `try/catch`.
- **Pseudo:** used when the native API is missing or rejects (iPhone). The stage is already
  full-viewport; pseudo mode sets the class and scrolls to the top.
- **EmulatorJS' fullscreen button is hidden** (`EJS_Buttons.fullscreen = false`), so there is one
  state machine.
- **Triggers:** the HUD button, the `F` key (ignored while typing in inputs or dialogs), and a
  double-click on the game (non-touch only). **Auto-enter on start** (setting, on by default) runs in
  EmulatorJS' `start-clicked` event, which fires synchronously inside the "Power on" click, so it
  counts as a user gesture.

### PWA

`manifest.webmanifest`: `display: "fullscreen"`, `display_override: ["fullscreen", "standalone"]`,
`orientation: "any"`, `id`, `theme_color` and `background_color` `#121016`, and SVG, 192, 512 and
maskable-512 icons. Every page has the Apple tags (`apple-mobile-web-app-capable`,
`black-translucent` status bar, title, touch icon). **No service worker.** A one-time, dismissible
**iOS hint** ("Share → Add to Home Screen") appears on iPhone and iPad Safari when not running
standalone. Dismissal is stored as `hint.ios` (ADR-0023).

### Wake lock and backgrounding

- `frontend/js/wakelock.js: keepAwake(true)` on game start requests a Screen Wake Lock. It is
  released when the page is hidden and re-acquired when visible. Best effort.
- `visibilitychange → hidden`: first the **unchanged SRAM flush** (ADR-0013), then `emulator.pause()`,
  remembering that we paused. On visible, `emulator.play()` runs only if we paused it and there is no
  open conflict.

### Scaling (`frontend/js/layout.js`, pure and unit-tested)

- Modes are a setting **per system** (`scaling.<system>`): `fit` (the default, aspect preserved),
  `integer` (the largest whole multiple of **device** pixels, letterboxed, falling back to fit below
  1×), and `stretch` (the fit box scaled non-uniformly with a CSS transform to fill the area).
  **DS never stretches**: touch mapping relies on the native aspect, so the HUD cycles only fit and
  integer for DS.
- Canvas `image-rendering: pixelated` is on for integer and stretch (RetroArch already renders with
  `video_smooth = false`).
- Native geometry (`systems.js: SYSTEMS_UI`): GBA 160 px high, 3:2; GB/GBC 144, 10:9; NES 240, 4:3;
  SNES and Genesis 224, 4:3; N64 and PS 240, 4:3; DS from the melonDS output (ADR-0022).
- `computeStageLayout()` returns the screen box, an optional stretch transform, and where the
  controls go:
  - **desktop (no touch):** screen in the safe area;
  - **touch, portrait:** screen top-aligned and controls **below** (at least 236 px × control scale);
  - **touch, landscape:** D-pad column left and buttons column right (176 px × scale each), screen in
    the middle. Non-DS systems switch to **overlay** columns over the screen edges when the middle
    would be shorter than 72 % of the height. DS never does.
  - `reserveTop` keeps the HUD corner off a DS touch screen that reaches the top edge.
- Relayout on stage `ResizeObserver`, `orientationchange`, `visualViewport` resize and setting
  changes, coalesced into one rAF. It is CSS sizing only; **the game is never restarted.**
- **EmulatorJS' `.ejs_parent` (`#game`) scrolls itself** when focus moves into its hidden UI, which
  shifts the canvas by a few pixels. `player.js` pins `scrollTop`/`scrollLeft` to 0, found while
  verifying DS touch.

### HUD (`frontend/js/hud.js`)

A compact top-right toolbar with: power/exit, the **sync LED chip**, save state and load state (to
the current cloud slot), mute, **fast-forward** (a toggle at the `speed.ff` ratio; always off when a
game starts), scaling (Fit/1:1/Fill), the DS layout (Stack/Side/Big) and swap
buttons, fullscreen, and "More" (the menu with the slot select, resume last session, sync now,
settings, and back to the shelf).

- It **auto-hides after 2.5 s** of inactivity once the game runs. It comes back on mouse movement or
  press, a Tab key or focus inside it, or a tap on the edge handle (top-right in landscape, top-centre
  in portrait, because EmulatorJS' own menu toggle sits in the game box's top-right corner).
- It stays visible while the menu or a dialog is open, and whenever the chip shows a conflict or
  error.
- When hidden, the mouse cursor is hidden too (`.stage.is-idle`), except over the DS touch screen.
- **Sync LED** (memory-card light): `synced` steady green, `saving` pulsing, `offline` amber,
  `conflict` and `error` red. The text stays in the chip (`role="status"`, `aria-live="polite"`).
  States and protocol are unchanged (ADR-0013).

### Pre-start

`EJS_backgroundColor` is transparent and `.ejs_parent` is transparent until `.stage.is-running`, so
the title card (boot overlay, now behind the game box) shows around EmulatorJS' restyled
**"Power on"** button (`EJS_startButtonName`).

## Consequences

- `player.js` keeps the EmulatorJS boot, the save plumbing and the state actions. Layout, fullscreen,
  HUD, controls and DS touch live in their own modules. `player.js` is still the largest module
  (about 690 lines). A future split could move the cloud-state helpers into `states.js`.
- iPhone users get the best experience as a Home Screen web app; the hint explains this.

## Where it lives

`frontend/js/fullscreen.js`, `layout.js`, `hud.js`, `wakelock.js`, `player.js` (relayout,
backgrounding, HUD wiring), `frontend/css/player.css`, `frontend/pages/play.html`,
`frontend/manifest.webmanifest`.

## How to verify

- `npm test`: `frontend/test/layout.test.js` (fit/integer/stretch, safe areas, portrait/landscape,
  overlay fallback, DS never stretches, reserveTop).
- `npm run test:e2e`: the stage fills the viewport on desktop, iPhone-sized WebKit and Pixel-sized
  Chromium; safe-area variables are wired; the fullscreen toggle and the `F` key work.
- Manual checklist items 1-4 in `docs/TESTING.md` on real devices.

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Auto-fullscreen hooked on `start-clicked`; DS excluded from
  stretch; EmulatorJS scroll pin; pre-start title card; HUD handle placement by orientation.
- 2026-11-30: added the fast-forward HUD toggle and graphics upscaling. Upscaling uses EmulatorJS' `shader` setting; while a shader is on, the canvas uses `image-rendering: auto` (`.stage[data-upscale="on"]`) so the browser does not re-pixelate the filtered image.
- 2026-11-30: **Safari: native fullscreen targets `document.documentElement`, not `#stage`.** On real Safari (macOS 27.2) the game went white right after "Power on" (which auto-enters fullscreen), while Chrome and Playwright's WebKit (where fullscreen is emulated) were fine. The stage already covers the viewport, so fullscreening the document looks identical and keeps the WebGL canvas out of the top layer. Other browsers still fullscreen the stage. The stage's `view-transition-name` is also dropped after `pagereveal` (or after 1.5 s), so it is only present while a transition can use it. Not yet confirmed on real Safari at the time of writing; if it recurs, check this first.
- 2026-11-30: **iOS Safari double-tap zoom fix.** Safari ignores `user-scalable=no` and did not honour `touch-action: none` for double-tap zoom, so a double tap anywhere (even on a button) zoomed the page. Added `frontend/js/zoom-guard.js` (imported by the player, library and login modules): it cancels a `touchend` that follows another within 350 ms (so the second tap's synthesized click is dropped too) and cancels the Safari `gesturestart/change/end` pinch events. `base.css` also sets `touch-action: manipulation` on every element, since the effective value stops at scroll containers such as the EmulatorJS parent. Inputs, textareas and selects are exempt. Native fullscreen is unavailable on iPhone Safari; the supported route is Add to Home Screen (the existing `ios-hint`).
- 2026-11-30: the zoom guard listens in the capture phase and has unit tests (`frontend/test/zoom-guard.test.js`); it relies on touch events, which every touch browser fires, so it is not Safari-specific.
- 2026-11-30: **iPhone landscape: HUD above the controls.** `--z-hud` is now 24 (above `--z-controls` 22). In landscape the side control zones span the full height and sat on top of the HUD corner, so the fullscreen, menu, fast-forward and scaling buttons and the edge handle could not be tapped (found with a WebKit hit test at 844x390). The zoom guard now cancels a second tap only when it is within 350 ms **and** 40 px of the first, so tapping a HUD button right after a game button is not swallowed.
- 2026-11-30: **iPhone sound: `frontend/js/audio-unlock.js`** (imported by the player). WebAudio is muted by the ringer switch unless `navigator.audioSession.type = "playback"` (Safari 16.4+); older Safari gets a looping silent `<audio>` (`frontend/audio/silence.wav`, generated). EmulatorJS' OpenAL `AudioContext` (`EJS_emulator.Module.AL.currentCtx.audioCtx`) is created outside the click and starts suspended, so it is resumed on every `touchend`, `click`, `keydown`, on "Power on" and when the tab becomes visible again. Not verified on a real iPhone at the time of writing.
