# ADR-0028: The front door: a public home page, Arcade and Console sections

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** ADR-0005, ADR-0007, ADR-0019, ADR-0020, ADR-0027, ADR-0033

## Context

The owner wants a visitor to be met by games, not by a sign-in form: a moving front page with one
"Explore games" button, a Log in button in the top right, the guest arcade on its own page, and the
console shelves only after signing in. Arcade and console are separate tabs. Each arcade game has
rules that can be read in the game.

## Decision

**What each address shows.**

| Address | Guest | Signed in |
| --- | --- | --- |
| `/` | home page (`home.html`) | the console library (`index.html`) |
| `/arcade` | arcade shelf, Log in button | arcade shelf, Arcade and Console tabs, account menu |
| `/play/:id` | redirect to `/login` | the player |
| `/login` | sign-in page | redirect to `/` |

`/` stays the library for users so that the player's way back and the installed web app's start URL
do not change. Guests see no tabs: there is one section they can open.

**The home page must show nothing from the shelf.** Its cartridges are invented titles, as on the
sign-in page. It calls no API, with one exception: a device that remembers an arcade seat asks whether
that seat still exists, to offer the way back (ADR-0034).

**`data-member` is presentation only.** For a valid session the server adds `data-member` to `<body>`
of `/arcade`, so that the page can show tabs without asking `/api/auth/me` (which answers a guest with
401). It grants nothing: the auth gate (ADR-0005) still decides every API call. No other per-user data
may be written into page HTML. Pages are sent with `Cache-Control: no-cache, no-transform`.

**Signing in.** `Log in` is a real link to `/login`. On the home page and the arcade a plain click
opens the same form in a dialog instead. Signing out goes to `/`; a 401 from an API call still goes to
`/login`.

**How to play** is, for Seven Lamps, an eight-step dialog with a practice hand, and for World Tycoon
six steps without one (ADR-0039). The practice hand is a small copy, in the
browser, of drawing number cards, repeats and the sum (`practiceDraw` and friends in `lamps-cards.js`). It touches no room and no
score; the server stays the only referee (ADR-0027). If the rules in `lamps.ts` change, change the
dialog and these functions with them.

**Motion.** The home page loops while it is open (drifting lanes, sign bulbs, a pulse, sparks), as do
the pictures in the rules dialog. All of it moves `transform` (including `translate`, `scale`,
`rotate`) and `opacity` only, and reduced motion stops it (ADR-0020). Nothing here is loaded by the
player page.

No new dependency, no third-party origin, and no change to the CSP.

## Alternatives considered

- **Redirect guests from `/` to `/arcade`:** the owner asked for a home page first.
- **Move the library to `/console`:** breaks the player's back links and installed web apps for no gain.
- **Always show the Console tab, locked, to guests:** the owner wants console games to appear only
  after signing in.

## Consequences

- `/` answers differently by session, so it must never become publicly cacheable.
- The site now shows its name and that it has an arcade to anyone, instead of a sign-in form.
- The home page animates many elements; on a weak phone it may cost battery while open.
- The rules exist in two places (server and dialog), kept in step by hand.

## Where it lives

- `backend/src/app.ts`: `page()` and the `/`, `/arcade` routes
- `frontend/pages/home.html`, `frontend/css/home.css`, `frontend/js/home.js`
- `frontend/js/login-form.js` (form and dialog), `frontend/js/how-to-play.js`, `frontend/js/arcade-art.js`
- `.sections` (the tabs) in `frontend/css/base.css`; `frontend/pages/index.html`, `arcade.html`

## How to verify

- `backend/test/auth.test.ts`: a guest gets the home page at `/`, a user gets the library, and only a
  valid session gets `data-member`.
- `frontend/test/lamps-cards.test.js`: the practice hand.
- `e2e/arcade.spec.js`: "the front door"; `e2e/app.spec.js`: the library's tabs.

## Changelog

- 2026-12-26: created, together with the implementation. The browser tests have not been run yet.
- 2026-12-26: "How to play" also covers World Tycoon (ADR-0029). The home page is unchanged.
- 2026-12-26: the shelf has four boxes and "How to play" covers Ludo and Wolf Moon. The home page is unchanged.
- 2026-12-28: the Seven Lamps rules have eight steps and the practice deck goes up to 13 (ADR-0033); on a phone they have a title row above the picture. The home page and the box show the new cards. The "front door" browser test runs now and passes in all three browser projects.
- 2026-12-29: the home page and the shelf offer the way back to an arcade table (ADR-0034).
- 2026-12-29: the shelf has five boxes and wraps below 1481 px; "How to play" covers Candlewick Poker (ADR-0035), and the game dialog has "Play vs computer" (ADR-0036).
- 2026-12-29: Ludo's box, card and rules show Ludo: Shadow Village (ADR-0038).
- 2026-12-30: World Tycoon's "How to play" rewritten for Grand Tour (ADR-0039).
