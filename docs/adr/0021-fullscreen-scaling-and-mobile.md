# ADR-0021: Fullscreen, scaling and mobile/PWA

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0007, ADR-0012, ADR-0013, ADR-0020, ADR-0022, ADR-0023

## Context

Games must be truly fullscreen on desktop, Android Chrome and iOS Safari, with correct scaling and no
browser UI fighting the game. iPhone Safari does not support the Fullscreen API on arbitrary elements
(iPad does on recent versions). EmulatorJS has its own fullscreen button and, in 4.2.3, calls
`screen.orientation.lock(nds ? "portrait" : "landscape")` when entering fullscreen
(`emulator.js` around the fullscreen toggle).

## Decision

### `frontend/js/fullscreen.js`: one API, used everywhere

`enter()`, `exit()`, `toggle()`, `isActive()`, and events (`EventTarget`: `change` with
`{active, mode: "native" | "pseudo"}`). No other module calls `requestFullscreen` directly.

- **Desktop:** the Fullscreen API on the **player container** (not `document.documentElement`),
  triggered by a user gesture: the HUD button, the `F` key, or optionally a double-click on the game.
  `Esc` exits (browser default). The UI stays in sync via `fullscreenchange`. A setting "auto-enter
  fullscreen on launch" defaults to on (it is allowed because the launch is itself a click or tap).
- **Android Chrome:** the Fullscreen API, plus `screen.orientation.lock()` when available: landscape
  for GBA, GB(C), NES, SNES and Genesis; portrait or landscape for DS depending on its layout
  (ADR-0022). Always in `try/catch`, because it only works in fullscreen and can reject.
- **Pseudo-fullscreen (all platforms, the only option on iPhone):** the container becomes
  `position: fixed; inset: 0` with `100dvh`/`100dvw`, `viewport-fit=cover` and
  `env(safe-area-inset-*)` padding, so the notch and home indicator never cover controls. Body scroll
  is locked; `overscroll-behavior: none`; `touch-action: none` on the game area; no text selection;
  `-webkit-touch-callout: none`; and double-tap zoom is blocked.
- **EmulatorJS' own fullscreen button** must route to `fullscreen.js`, or be hidden through
  `EJS_Buttons` (`fullscreen: false`), so there is exactly one fullscreen state machine. Verify the
  chosen approach against the 4.2.3 source and record it here.

### PWA

`manifest.webmanifest`: `display: "fullscreen"`, `display_override: ["fullscreen", "standalone"]`,
`orientation: "any"`, `theme_color`, `background_color`, and icons including maskable. Apple meta
tags: `apple-mobile-web-app-capable`, status bar style, touch icons. A **one-time, dismissible hint on
iOS Safari** (not in standalone mode) explains Share → "Add to Home Screen". **Still no service
worker.**

### Wake lock and visibility

- Request a **Screen Wake Lock** while a game runs. Release it on pause or hidden, and re-acquire it
  when visible again. Always in `try/catch`.
- On `visibilitychange → hidden`: **pause emulation** (`emulator.pause()`). The existing SRAM flush
  (ADR-0013) must still run first and be unchanged. Resume on visible only if we paused it.

### Scaling

- Modes (a setting **remembered per system**): `fit` (keep aspect ratio, the default), `integer`
  (the largest integer multiple that fits, crisp, letterboxed) and `stretch`. Use
  `image-rendering: pixelated` for `integer` (and optionally for `fit`).
- Native aspect ratios: GBA 3:2 (240×160); GB/GBC 10:9 (160×144); NES 4:3 display (256×240 with
  pixel aspect correction); SNES and Genesis 4:3; DS two stacked 4:3 screens (256×192 each, so 256×384
  stacked or 512×192 side by side).
- Layout is recomputed on `resize` and `orientationchange` (and `visualViewport` resize) **without
  restarting the game**: CSS sizing of the canvas container only.

### Fullscreen HUD (`frontend/js/hud.js`)

A minimal overlay that **auto-hides after ~2.5 s of inactivity** and reappears on pointer move, on a
tap on a small edge handle, or on keyboard focus. Contents: menu (the existing cloud state actions,
ADR-0014), save state, load state, mute, scaling, exit fullscreen, and the **sync LED**. It must
never cover the virtual controls or the DS touch area. Showing or hiding it is a one-shot opacity
transition (ADR-0020).

**Sync LED:** the chip from ADR-0013 gets a small LED. It pulses only while `saving`, is steady
green-ish when `synced`, amber when `offline`, and red when `conflict` or `error`, with text still
available for screen readers. The states and the protocol are unchanged.

## Consequences

- `player.js` is split: EmulatorJS boot and sync stay, while layout, fullscreen and HUD move to their
  own modules. The conflict dialog, chip states and save behavior must keep working exactly as
  before.
- iPhone users get the best experience as a Home Screen web app; the hint explains this.

## Where it will live

`frontend/js/fullscreen.js`, `frontend/js/hud.js`, `frontend/js/scaling.js` (or inside `hud.js`),
`frontend/css/player.css`, `frontend/manifest.webmanifest`, `frontend/pages/play.html`.

## How to verify (once implemented)

- Playwright (ADR-0024): the pseudo-fullscreen container fills the viewport and applies safe-area
  variables on desktop, iPhone-sized WebKit and Pixel-sized Chromium.
- Manual checklist (`docs/TESTING.md`, items 1-4 of the revamp section): desktop `F`/`Esc`, Android
  orientation lock and wake lock, iPhone pseudo-fullscreen and Home Screen app, iPad.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
