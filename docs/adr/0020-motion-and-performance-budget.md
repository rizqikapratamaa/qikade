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
  layout reads. There are two exceptions, both one-shot:
  - showing or hiding the desktop bar is a single opacity transition;
  - the picture opens from a line on power-on (`powerOn`, 220 ms). Toasts and the pause panel also slide in
    once, at the player's own action.

  The boot screen, with its LED and download meter, is removed by `onGameStart`. The sync light does not
  pulse. Anything placed from the picture's position must be measured after `powerOn` has finished: the DS
  touch layer once ended up 5×4 px because it was measured mid-move.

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
- **Launch sequence (620 ms, skippable by any key or pointer press):** a dark wall fades in over the library
  and the boot screen (`boot.js`: a generic top-loading console, an original shape, no brand marks,
  ADR-0019) rises. The cartridge is drawn again in a fixed `.launch` layer (the shelf row clips overflow, so
  the original can't fly) and the original is hidden with `visibility`. It flies from its place on the
  shelf to just above the slot, waits a beat and drops in, behind the console's front panel. The insert
  sound plays then. The player page draws **the same boot screen in the same state**, from what the
  library put in `sessionStorage["qikade:launch"]`, so the page change does not show. There is no flash.
  A back/forward cache restore removes the layer.
- **Power on:** the picture opens from a horizontal line, 220 ms.
- **Exit:** after "Saving your place" (ADR-0014) the page leaves fullscreen, folds the picture to a line and a
  dot (320 ms) and navigates to `/?from=<romId>`. The library scrolls that cartridge into view, plays a
  short drop onto the shelf and focuses it.
- **Login:** the belt moves with one 80 s linear `transform` loop.
- **Home and "How to play" (ADR-0028):** these loop while open, with `transform` and `opacity` only.
- **Arcade rooms (ADR-0029):** particles are drawn on one canvas by a `requestAnimationFrame` loop
  that runs only while some are alive; the 3D board, its dice and pawns move with transforms and
  opacity. Reduced motion stops all of it.
- **Cross-document view transitions need a shared browsing context group**, so every page sends
  COOP/COEP (ADR-0007 changelog).
- **Micro-interactions:** buttons nudge down on press, toasts slide in and out, the menu and dialogs
  pop in once.

### Reduced motion

- `@media (prefers-reduced-motion: reduce)` and the settings override "Motion: Reduce" (applied as
  `html[data-motion="reduce"]`) both switch every animation and transition off (not "1 ms": a
  transition that starts on a theme change could flash the old colours). Nothing loops, the login belt
  stands still, and the skeleton does not pulse.
- `launchCartridge()` navigates immediately, and `powerOn()`, `powerOff()` and `returnToShelf()` skip
  movement.
- Cross-document view transitions are disabled by the media query, and for the settings override by
  `pageswap`/`pagereveal` handlers calling `skipTransition()`.

## Consequences

- The player module never animates by itself. It calls `powerOn()` and `powerOff()` from `transitions.js`.
- An e2e test asserts that `document.getAnimations()` ends up with no running animations while the GBA test
  cart runs (ADR-0024).

## Where it lives

`frontend/js/transitions.js`, `boot.js`, `frontend/css/base.css` (view transitions, reduced motion),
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
- 2026-12-24 (shelf and shell): the launch is 620 ms instead of about 1.3 s and ends on the boot screen that the player page continues with; the power-on flash and the `game-stage` view-transition name are gone. The picture opens and folds as a line. The saving pulse on the light was removed.
- 2026-12-26: the arcade's front page has one looping animation, the marquee bulbs (ADR-0027), stopped by reduced motion. The player page is unchanged.
- 2026-12-26: the arcade's marquee is gone; the guest home page and the rules dialog loop instead (ADR-0028). The player page is unchanged.
- 2026-12-26: the arcade gained a particle canvas and a 3D board (ADR-0029). The player page is unchanged and imports neither.
- 2026-12-26: Ludo and Wolf Moon (ADR-0030, ADR-0031): one-off hops, card turns and a sky fade; no new loop. The player page is unchanged.
- 2026-12-28: the Seven Lamps table plays one effect per card, all of them finite, with `transform` and `opacity` only; reduced motion shows the result at once (ADR-0033). No new loop. The player page is unchanged.
- 2026-12-29: Candlewick Poker (ADR-0035) has small loops while its table waits: four lanterns bob and flames flicker, with `transform` only and off with reduced motion. The player page is unchanged.
- 2026-12-29: the arcade chat has one more loop, three small dots while somebody types (ADR-0037), off with reduced motion. The player page is unchanged.
- 2026-12-29: Ludo: Shadow Village (ADR-0038): larger effects, all finite, with `transform` and `opacity` only. The incense smoke ends with the turn. Reduced motion shows short fades. The player page is unchanged.
- 2026-12-29: Wolf Moon: Pine Hollow (ADR-0031): one-off full-screen scenes in SVG that move only transform and opacity, with
  rain that repeats only as long as its scene. They can be skipped, and reduced motion shows the finished picture. The player page is unchanged.
