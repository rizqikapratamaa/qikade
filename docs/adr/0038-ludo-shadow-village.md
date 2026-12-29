# ADR-0038: Ludo: Shadow Village, a new look on one scaled stage

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** ADR-0002, ADR-0003, ADR-0007, ADR-0019, ADR-0020, ADR-0027, ADR-0028, ADR-0029, ADR-0030, ADR-0035, ADR-0036

## Context

The first Ludo (ADR-0030) worked, but moving a pawn or sending one home felt like nothing had happened. The owner
drew a second version on the canvas, "Ludo: Shadow Village": four ninja clans on a training ground, with large
effects for a capture and for winning. They chose it to replace the first look. The rules did not change.

As in ADR-0002 and ADR-0019, the clans, masks, names and pictures are our own. Nothing may be added from any ninja
film, comic or game.

## Decision

### What replaces what

This ADR replaces the board, the pawns and the table of ADR-0030. The rules, the server as referee and picking a
colour in the lobby stay as ADR-0030 says. In the code a clan is still a colour from 0 to 3:

| Colour | Clan | Corner | Sign |
| --- | --- | --- | --- |
| 0 | Ember Crane | bottom left | feather |
| 1 | Bamboo Mantis | top left | mantis |
| 2 | Tide Koi | top right | fish |
| 3 | Thunder Ibex | bottom right | horns |

Each clan has its own mask, so colour is never the only difference, and each ninja carries its number.

### The table

**A stage in its own pixels**, as in ADR-0035. `ludo-layout.js` places everything for a wide screen, a phone
upright or a phone on its side; `ludo-view.js` builds it and scales it as one piece. Another shape of screen builds
it again. The 3D board and its "Top view" are gone; only the die is still a CSS cube.

**Notes, then the snapshot**, as in ADR-0033: `ludo.js` plays what happened one note at a time on its own copy of the
table and then takes over the snapshot. After a reload, a gap, a hidden page or a failed effect it shows the snapshot
at once. More than ten waiting notes are run through without waiting. "Skip" ends a capture or the victory by hand.

**The incense stick** on a seat is the turn clock. It burns for `wick` milliseconds, which the snapshot gives.

**The victory** comes before the results: the clan's animal is painted across the sky, then fireworks. It stays 9 s or
until "See the places". The results can play it again.

**On a phone** the ninjas can also be chosen with four large buttons under the board, which say what each would do.

### The server

- **Time to show:** `ludoTime` in `bots.ts` says how long the browser needs for the last roll or move. A computer
  player waits that long, and the turn clock adds it, so the incense never burns during an effect.
  `SHOW_MS` there and the lengths in `ludo-fx.js` must be changed together.
- **One clan for the computer:** the host action `bot` with a colour seats a computer player there, or sends that one
  away. Only before the start, and never on a colour that a person has. Ludo's lobby uses it instead of the
  stepper of ADR-0036, whose action `bots` still works.

### Pictures, letters and motion

**Art in code.** Every picture is an SVG data URI, made once and kept (`ludo-art.js`, `ludo-scene.js`). The CSP already
allows them. An image cannot use the page's fonts, so the letters of the logo are outlines.

**One more font.** Titles use Dela Gothic One (SIL OFL, from `@fontsource/dela-gothic-one` 6.0.1, Latin only, 14 KB),
self-hosted and named only in `ludo.css`.

**Motion** uses `transform` and `opacity` only, and nothing loops for ever: a ninja that can move hops six times, and the
smoke stops with the incense. With reduced motion each effect is a short fade, and the smoke is left out.

### Where it differs from the design

- **Picking a clan on the join form** is not built. It needs a public answer to "who is in room X", which ADR-0030
  rejected. The clans are picked on the lobby's banners.
- The arcade's own bar and chat stay around the table; the design drew a bar of its own.
- The voice switch stands in the invite card. The design had none.
- The last rule says "four, or two in a quick game", because Quick has two ninjas.

## Alternatives considered

- **Keep both looks and let the host choose:** two tables to keep right for one game.
- **Effects on the particle canvas (`fx.js`):** soft sparks beside flat ink shapes. The table draws its own.
- **Video or sprite sheets:** large files, and fixed to one size and one colour.

## Consequences

- A capture takes about 3 s and the victory 7 s. People who want speed have "Skip".
- A change to an effect's length touches two files, one on each side.
- On a very small phone the whole stage shrinks, and the text with it.

## Where it lives

- `frontend/js/ludo.js` (the queue of notes, the box, the banners, the results), `ludo-view.js` (the nodes),
  `ludo-layout.js` (places), `ludo-fx.js` (effects)
- `frontend/js/ludo-board.js` (clans, squares), `ludo-art.js` (figures and marks), `ludo-scene.js` (ground, village, sky, logo)
- `frontend/css/ludo.css`, `frontend/fonts/dela-gothic-one-400.woff2` and `OFL-DelaGothicOne.txt`
- `frontend/js/arcade.js` (shelf, lobby, results), `how-to-play.js` (rules), `game-audio.js` (sounds)
- `backend/src/bots.ts`: `ludoTime`; `backend/src/arcade.ts`: `actLudo`, `ludoSnapshot`, `clock`

## How to verify

- `backend/test/ludo.test.ts` (the action `bot`), `bots.test.ts` (time to show)
- `frontend/test/ludo-layout.test.js`: every layout on eleven screens; `ludo-wolf.test.js`: the squares
- `e2e/arcade.spec.js`: take a clan, add a computer player, and play until our third roll
- By hand: `docs/TESTING.md`

## Changelog

- 2026-12-29: created, together with the implementation. Every effect was looked at frame by frame in a browser on this
  machine, at desktop size; the table also upright and on its side at phone size. Not tried on a real phone or in
  Safari, and the sound has not been checked by ear.
