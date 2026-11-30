# ADR-0020: Motion, transitions and the performance budget

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0019, ADR-0021, ADR-0023

## Context

The revamp asks for a lot of tasteful animation. But the emulator runs on the main thread, and on a
phone every dropped frame shows. Accessibility requires respecting reduced-motion preferences.

## Decision

### Performance budget (hard rules)

- **On the player page, while a game is running:** no continuous animations, no `backdrop-filter`,
  no animated gradients or canvases, no `requestAnimationFrame` loops of our own, and nothing that
  forces layout every frame. Overlays may fade in or out once (opacity) and then be static.
- **Everywhere else:** animate only `transform` and `opacity`. Pointer-driven effects (the cartridge
  tilt) are throttled to one update per animation frame and stop when the pointer leaves.
- **No layout shift on the library:** skeletons reserve the final size. Scripts are modules (deferred),
  never blocking.
- Prefer CSS transitions and keyframes, the **Web Animations API** and the **View Transitions API**.
  Small self-hosted libraries need an ADR (ADR-0003).

### Motion design

- **Library entrance:** staggered rise and fade of cartridges when the library loads (once, not on
  every filter keystroke).
- **Hover/focus:** the cartridge lifts and tilts slightly in 3D following the pointer (`transform`
  only); keyboard focus gives the same lift without the tilt.
- **Micro-interactions:** button press states, toasts sliding in and out.
- **Route transitions** between login, library and player use cross-document View Transitions where
  supported (`@view-transition { navigation: auto; }`), with a simple fade as the fallback.
- **Launch sequence (~1.2 s, skippable with any key, click or tap):** the chosen cartridge slides
  toward the screen, then an "insert" motion, a brief power-on flash, and the game view expands to fill
  the viewport via a View Transition (fallback: scale and fade). It must finish, or be skipped,
  **before** EmulatorJS starts heavy work. **On exit:** a short "power-off" collapse, and the
  cartridge returns to the shelf.
- **Sync LED:** see ADR-0021. Its pulse runs only while the state is `saving`, which is brief, and is
  a single opacity animation. Otherwise the LED is static.

### Reduced motion

`@media (prefers-reduced-motion: reduce)` (and a manual override in settings, ADR-0023):
- replaces movement with simple fades, or with nothing;
- **disables the launch sequence entirely**: go straight to the player;
- has no looping motion anywhere, including the login scene, which becomes static.

## Consequences

- All motion code lives in `frontend/js/transitions.js` and CSS. The player module only calls
  "start launch", "skip" and "power off" hooks there and never animates while running.
- A Performance-panel recording during play must show no animation frames or style recalculation
  from our code (manual checklist item 8, ADR-0024).

## Where it will live

`frontend/js/transitions.js`, `frontend/css/motion.css` (or inside the page CSS),
`frontend/css/tokens.css` (durations and easings).

## How to verify (once implemented)

- Playwright with `reducedMotion: 'reduce'`: the launch sequence does not run (ADR-0024).
- Manual: a DevTools Performance recording while playing shows no Qikade animation loops.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
