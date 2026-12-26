# ADR-0023: Per-device settings and optional UI sounds

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0019, ADR-0020, ADR-0021, ADR-0022

## Context

The revamp adds several preferences that belong to the device rather than the account: a phone and a
desktop want different layouts and control sizes.

## Decision

- **`frontend/js/settings.js`** is the only module that stores these preferences. Its API is
  `get(key)`, `set(key, value)`, `subscribe(key | "*", fn)`, `DEFAULTS`, `reducedMotion()` and
  `applyDocumentPrefs()`. Storage is **one JSON blob in `localStorage["qikade:settings:v1"]`**. Every
  access is in `try/catch`, and on failure it keeps working in memory with the defaults.
- **No backend endpoints for settings.**
- Keys and defaults:

| Key | Default | Values |
| --- | --- | --- |
| `theme` | `dark` | dark, light, system |
| `motion` | `system` | system, reduce |
| `sounds` | `false` | bool |
| `autoFullscreen` | `true` | bool |
| `haptics` | `true` | bool (only shown where `navigator.vibrate` exists) |
| `controls.size` | `1` | 0.8-1.2 |
| `controls.opacity` | `0.85` | 0.3-1 |
| `controls.leftHanded` | `false` | bool |
| `ds.layout` | `auto` | auto, stacked, side, bigBottom |
| `ds.swap` | `false` | bool |
| `shell` | `theme` | theme, coral, cart: the handheld body on touch (ADR-0021) |
| `library.sort` | `az` | az, recent |
| `library.view` | `shelf` | shelf, stack |
| `arcade.name` | `""` | the nickname offered again (ADR-0027) |
| `arcade.buddy` | `0` | 0-7 |
| `arcade.music` | `true` | bool: music in an arcade room (ADR-0029) |
| `arcade.sfx` | `true` | bool: sound effects in an arcade room (ADR-0029) |
| `favourites` | `[]` | ROM ids, in the order they were added |
| `speed.ff` | `"2.0"` | `2.0`, `3.0`, `4.0`: the fast-forward ratio |
| `video.upscale` | `disabled` | `disabled` (sharp pixels), `2xScaleHQ.glslp`, `4xScaleHQ.glslp`, `crt-easymode.glslp`, `crt-aperture.glslp` |
| `scaling.<system>` | `fit` | fit, integer, stretch (DS: fit, integer) |
| `hint.ios` | `false` | the iOS hint was dismissed |
| `hint.manual` | `false` | the manual was shown before the first game |

- These stay separate: `qikade:savedir:<core>` (ADR-0012), the SRAM safety net in IndexedDB
  (ADR-0013), and EmulatorJS' own `ejs-*` localStorage keys.
- **Arcade sound is separate** (`game-audio.js`, ADR-0029): on by default, heard only in a room, with
  its two switches in the room itself. `sounds` does not affect it.
- **Settings UI:** four groups (Look, Play, Screen, Touch) built by `frontend/js/settings-panel.js`. The
  library shows them in a `<dialog>` from the account menu; the player shows Screen and Touch inside Pause
  (ADR-0021). In the library, "Picture size" sets every system at once. Every control is bound to a key and applies live (theme and motion
  immediately; controls and DS layout through `subscribe` → relayout).
- **Favourites are a per-device setting**, like the sort order. That needs no endpoint or table. The price is
  that they do not follow the user; moving them to the server is a later decision.
- **The manual (`frontend/js/manual.js`):** three short pages, shown once before the first game on a touch
  screen, and always available from the account menu and Pause → More.
- **UI sounds (`frontend/js/sounds.js`):** very short tones synthesized with WebAudio (oscillator +
  gain, no audio files). **Off by default.** Used for the cartridge tick, insert and power-on during
  the launch, and the login chime. **The player page never imports `sounds.js`**, so nothing plays
  while a game runs. The `AudioContext` is created lazily on the first sound, which follows a user
  gesture.

## Consequences

- Preferences do not follow the user to another device. This is intended.
- A schema change bumps the key (`…:v2`) and migrates or ignores the old one.

## Where it lives

`frontend/js/settings.js`, `settings-panel.js`, `manual.js`, `sounds.js`; the consumers are `library.js`,
`login.js`, `player.js`, `controls.js` and `transitions.js`.

## How to verify

- Open the site with storage blocked: everything works with the defaults.
- The player imports no `sounds.js` (`grep -n sounds frontend/js/player.js` prints nothing).

## Changelog

- 2026-11-30: proposed.
- 2026-11-30: implemented and accepted. Added `state.slot` and `hint.ios`; motion uses
  `system | reduce`.
- 2026-11-30: added `speed.ff` (fast-forward 2×/3×/4×) and `video.upscale` (graphics upscaling via EmulatorJS' bundled shaders) to the settings dialog.
- 2026-11-30: `frontend/audio/silence.wav` (generated silence, no game audio) is the one audio file, used only by `audio-unlock.js` on old iOS Safari (ADR-0021). UI sounds stay synthesized.
- 2026-12-24 (shelf and shell): settings in four groups, the manual, and the keys `shell`, `library.sort`, `library.view`, `favourites` and `hint.manual`. `state.slot` is no longer used (ADR-0014); an old value in storage is ignored.
- 2026-12-26: added `arcade.name` and `arcade.buddy`, the nickname and character offered again on the arcade page (ADR-0027).
- 2026-12-26: added `arcade.music` and `arcade.sfx`, on by default, unlike the library's UI sounds (ADR-0029).
- 2026-12-26: `arcade.music` and `arcade.sfx` also cover Ludo and Wolf Moon (ADR-0030, ADR-0031).
- 2026-12-26: added `arcade.voice` (hear other players, on by default; the microphone itself is never remembered) (ADR-0032).
