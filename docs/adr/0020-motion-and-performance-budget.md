# ADR-0020: Motion, transitions and the performance budget

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0019, ADR-0021, ADR-0023, ADR-0007

## Context

The revamp asked for a lot of tasteful animation. But the emulator runs on the main thread, and on a
phone every dropped frame shows. Accessibility requires respecting reduced-motion preferences.

## Decision

### Performance budget (hard rules)

- **On the player page, once a game is running:** no continuous animations, no `backdrop-filter`,
  no animated gradients or canvases, no `requestAnimationFrame` loop of ours, and no per-frame
  layout reads. There are three exceptions, all one-shot or short-lived:
  - showing or hiding the HUD is a single opacity transition;
  - the sync LED pulses **only while the chip is in the `saving` state** (under a second);
  - the boot LED animates **only before the game starts**: `onGameStart` removes the whole boot
    overlay.

  Layout recalculation happens only on resize, orientation or setting changes (`ResizeObserver` and
  events, coalesced into one rAF).
- **Everywhere else:** animate only `transform` and `opacity`. The cartridge tilt follows the pointer
  but writes CSS variables at most once per animation frame, only for hover-capable mouse or pen
  pointers, and resets on leave.
- **No layout shift on the library** (static skeleton shelves). All scripts are `type="module"`, so
  deferred and never blocking.
- Use CSS transitions and keyframes, the **Web Animations API**, and the **View Transitions API**.
  No animation library.

### Motion design (`frontend/js/transitions.js` and CSS)

- **Library entrance:** a staggered rise and fade of cartridges (`--i` index, 40 ms steps, capped).
  It runs once per page load, not on search.
- **Hover/focus:** the cartridge lifts 14 px and tilts up to ±8° (pointer-driven); keyboard focus
  lifts without tilting. Press makes it shrink slightly. The shadow fades through opacity.
- **Launch sequence (≈1.3 s, skippable by any key or pointer press):** a scrim fades in and a generic
  top-loading console (an original shape, no brand marks, ADR-0019) rises from below the centre of the
  screen. The cartridge is **cloned into a fixed `.launch-rig` layer** (the shelf row has
  `overflow-x: auto`, which clips overflow on both axes, so animating the original got it cut off) and the
  original is hidden with `visibility`. The clone flies from its shelf position to just above the
  console's slot and scales up (≈510 ms), holds a beat, then drops into the slot (≈250 ms) and goes
  behind the console's front panel, which is what makes it look inserted (28 % of it stays above the
  slot). The insert sound plays at that moment, the console settles 4 px, the power LED takes the
  system accent and a power-on flash (radial accent burst, 340 ms) covers the screen before navigation.
  The console is sized from the viewport (≤ 460 px wide, ≤ 84 % of the height), so it also fits an
  iPhone in landscape. At the moment of navigation the **flash element** gets
  `view-transition-name: game-stage` and the player stage has the same name, so browsers with
  **cross-document view transitions** (`@view-transition { navigation: auto; }`, in Chrome and Safari
  18+) cross-fade the flash into the stage. Other browsers just navigate. It has finished, or been
  skipped, before EmulatorJS loads. A back/forward cache restore removes the scrim, the rig and
  `is-launching`.
- **Exit:** the HUD power button flushes the SRAM (as before), leaves fullscreen, runs a 380 ms
  CRT-style "power-off" collapse of the stage, and navigates to `/?from=<romId>`. The library then
  scrolls that cartridge into view, plays a short "return to shelf" drop and focuses it.
- **Cross-document view transitions need a shared browsing context group**, so every page sends
  COOP/COEP (ADR-0007 changelog).
- **Micro-interactions:** buttons nudge down on press, toasts slide in and out, the menu and dialogs
  pop in once.

### Reduced motion

- `@media (prefers-reduced-motion: reduce)` and the settings override "Motion: Reduce" (applied as
  `html[data-motion="reduce"]`) both shrink every animation and transition to ~1 ms with a single
  iteration. Nothing loops, the login scene is static, and the skeleton does not pulse.
- `launchCartridge()` navigates immediately, and `powerOff()` and `returnToShelf()` skip movement.
- Cross-document view transitions are disabled by the media query, and for the settings override by
  `pageswap`/`pagereveal` handlers calling `skipTransition()`.

## Consequences

- The player module never animates. It calls `powerOff()` and nothing else from `transitions.js`.
- An e2e test asserts `document.getAnimations()` has no running animations once the GBA test cart is
  running (ADR-0024).

## Where it lives

`frontend/js/transitions.js`, `frontend/css/base.css` (view transitions, reduced motion),
`library.css`, `login.css`, `player.css`, and `tokens.css` (durations and easings).

## How to verify

- `npm run test:e2e`: "reduced motion disables the launch sequence", "full motion runs the launch
  sequence", and the GBA test's "no running animations while playing" check.
- Manual checklist items 7 and 8 in `docs/TESTING.md`: a DevTools Performance recording during play
  shows no Qikade animation frames.

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Exact timings recorded. COOP/COEP moved to all pages so
  view transitions can run; the boot-only and saving-only LED exceptions documented.
- 2026-12-06: launch sequence redesigned. The cartridge used to fly inside the shelf row, where it was
  clipped, and "inserted" into empty space. It is now cloned into a fixed layer and inserted into a
  generated console slot; the view-transition name moved from the cartridge body to `.launch-flash`.
  No new assets: the console is CSS only.
