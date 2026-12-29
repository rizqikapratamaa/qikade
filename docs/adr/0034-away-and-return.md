# ADR-0034: Away and return: Back button, Home button and the way back to a game

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** ADR-0005, ADR-0014, ADR-0021, ADR-0027, ADR-0028

## Context

On a phone it is easy to press Home or Back by accident. Back left the page at once. A seat lived only
in the tab's `sessionStorage`, so after the tab or the installed app was closed the player could not
return: a started game refuses a new join. A console game saved its place (`auto`) once a minute, so a
phone that closed the background tab lost up to that much.

## Decision

**Back stays in the game.** `back-guard.js` keeps one extra history entry while a game is held. Back
steps off it, the entry is put back and the page decides what Back means:

| Page | Held | Back does |
| --- | --- | --- |
| Arcade | while seated | closes a dialog, then the chat drawer, else asks "Leave the table?" |
| Player | from game start until "Back to the shelf" | closes a dialog, else opens Pause (so Back again resumes). The two-saves dialog stays |

The arcade's **Leave** button asks the same question while a game is running.

**Home shows as Away.** A hidden arcade page sends the `away` action (`true`; `keepalive`); a dropped
stream sets it too. Snapshots then say `connected: false, away: true`, which every table already shows.
The seat, the turn clock and the rules do not change: a player whose line is still open keeps the full
turn time, one whose line dropped has `awayMs` as before. Coming back opens a new stream at once
(a phone can cut the old one without an error), which clears `away`. A lobby seat is now kept for
**5 minutes** without a connection, up from 2, long enough to send the invite code from another app.

**The way back.** The arcade keeps the last seat's code and token in `localStorage`
(`qikade:arcade:seat`) as well as in `sessionStorage`. `GET /api/arcade/rooms/:code/seat` (seat token in
the header; 60/min; public like the rest of `/api/arcade/`) answers `{code, game, connected}`, or the
usual 401.

- `/arcade` without a seat in this tab goes straight back, unless someone is connected on that seat.
  A link to another room wins.
- The home page and the shelf show a card, "Your … table is still open", under the same condition.
- Leaving, or a 401, forgets the seat. "Opened in another tab" does not.

**Console games.**

- On `visibilitychange → hidden`, after the SRAM flush (ADR-0013, unchanged), the state is taken at once
  and written to `auto` with the newest picture the page has (the picture is left alone if it has none:
  a hidden canvas cannot be read). The in-game save is uploaded first, as when leaving (ADR-0014).
- Not in the first 30 s of a game, so that a glance at the title screen does not replace `auto`; not
  while "Continue" is loading; not twice without the game having run; not with autosave off.
- Coming back on a touch screen opens **Pause** instead of resuming into the action. With a mouse the
  game resumes by itself as before.

### The security relaxation

The seat token now outlives the tab on that device. Anyone who uses the same browser profile can take
the seat until the room is dropped. A seat holds a nickname and a place in a casual game, no account and
no personal data; the token is random, stored hashed on the server, sent only in a header, and useless
once the room is gone (10 minutes with nobody connected, or a restart). The CSP (ADR-0007) keeps other
origins' scripts away from storage.

## Alternatives considered

- **`beforeunload` "are you sure":** phones mostly ignore it for Home and Back.
- **A cookie for the seat:** would travel with every request and needs its own CSRF thought.
- **Rejoin by nickname:** anyone with the code could take another player's seat.
- **Longer turn timers for absent players:** slows every table for a few seconds of accident.
- **A service worker:** ADR-0021 has none, and it could not keep a game running in the background.

## Consequences

- Back no longer leaves a running game. The way out is Leave, or Pause → Back to the shelf.
- A player away past the turn clock still has that turn played for them.
- An abandoned lobby holds one of an address's 5 rooms for longer.
- The upload on hiding is best effort: a phone may freeze the page before it ends (a state is too big for
  `keepalive`). Not yet tried on a real Android phone or iPhone.
- One history entry per page: after a discarded tab reloads, the first Back may seem to do nothing.

## Where it lives

- `frontend/js/back-guard.js`, `frontend/js/way-back.js`
- `frontend/js/arcade.js` (leave question, away, arrival), `home.js`, `library.js` (the card)
- `frontend/js/player.js`: the guard, `saveAway`, return to Pause; `states.js: write()`
- `backend/src/arcade.ts`: `away`, `presence`, the `seat` route, `lobbyMs`
- `.way-back` and `.sheet.leave` in `frontend/css/base.css`

## How to verify

- `backend/test/arcade.test.ts`: "away: …"; `frontend/test/back-guard.test.js`.
- `e2e/arcade.spec.js`: "away: …" (three browsers); `e2e/app.spec.js`: "away from a console game: …"
  (desktop and Pixel). Both fake the Home button by making the page report itself hidden.
- Real phones: the steps in `docs/TESTING.md`, "Away and return".

## Changelog

- 2026-12-29: created with the implementation. Not tried on a real phone.
- 2026-12-29: deployed. Not tried by hand in production yet.
