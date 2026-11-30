# ADR-0023: Per-device settings and optional UI sounds

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0020, ADR-0021, ADR-0022

## Context

The revamp adds several preferences: scaling, DS layout, control size and opacity, haptics, sounds,
auto-fullscreen, left-handed mode, theme, and motion. They are about the device (a phone and a
desktop want different layouts), not the account.

## Decision

- **`frontend/js/settings.js`** is the only module that touches these preferences. It exposes
  `get(key)`, `set(key, value)`, `subscribe(key, fn)` and the defaults. Storage is **`localStorage`**
  under one key (for example `qikade:settings:v1`) holding JSON, with **every access in
  `try/catch`**; on failure it falls back to in-memory defaults.
- **No backend endpoints for settings.** They are per device by design.
- Keys (initial set): `scaling.<system>` (`fit` | `integer` | `stretch`, default `fit`),
  `ds.layout` (`stacked` | `side` | `bigBottom`, default by orientation), `ds.swap` (bool),
  `controls.size`, `controls.opacity`, `controls.leftHanded`, `haptics` (default on where
  `navigator.vibrate` exists), `sounds` (**default off**), `autoFullscreen` (default on), `theme`
  (`dark` default | `light` | `system`), `reducedMotion` (`system` default | `on`).
- Existing `localStorage` keys used by the player (`qikade:savedir:<core>`, ADR-0012) stay where they
  are. They are internal state, not settings.
- **UI sounds:** very short tones synthesized with WebAudio (no audio files), **off by default**,
  toggled in settings, and **never played while a game is running** (the player page plays none
  after boot). The `AudioContext` is created lazily on the first sound after a user gesture.

## Consequences

- Preferences do not follow the user to another device. This is intended.
- A schema change bumps the storage key version, and the old one is migrated or ignored.

## Where it will live

`frontend/js/settings.js`, `frontend/js/sounds.js` (or inside `settings.js` if tiny), the settings UI
in the library and player menus.

## How to verify (once implemented)

- With storage disabled (a private window, or blocked), the app still works with defaults.
- Sounds stay silent on the player page while a game runs.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
