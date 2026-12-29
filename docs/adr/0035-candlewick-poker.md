# ADR-0035: Candlewick Poker: capsa banting on one scaled stage

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** ADR-0002, ADR-0003, ADR-0007, ADR-0019, ADR-0020, ADR-0027, ADR-0028, ADR-0029, ADR-0032, ADR-0033, ADR-0036

## Context

The owner wanted a fifth arcade game: the card game they know as capsa banting (Big Two), for friends with an
invite code, with chat and voice, for play chips only. The look, a magic academy's library at midnight, was
approved on a canvas first, for a wide screen and for a phone. On a phone the cards must stay whole, pictures
included.

Big Two is a traditional game. As in ADR-0002 and ADR-0019, no name, character, crest, house or object from any
film, book or other game may be added. The four animal orders, the faces and Snuff the jerboa are ours.

## Decision

### The rules (`backend/src/poker.ts`)

Two to four players get 13 cards each. Three is the lowest rank and Two the highest; suits go up from Diamonds,
Clubs, Hearts to Spades.

- **The first throw** of the first round must hold the lowest card dealt (the 3 of Diamonds when four play).
  Later rounds are opened by the last winner, with anything.
- **A throw** is one card, a pair, three of a kind or five cards, and is beaten by the same number of cards.
  Five-card kinds rank: straight, flush, full house, four of a kind (with any fifth card), straight flush, royal flush.
- **Passing** sits a player out until the pile is cleared, which happens when everyone else has passed.
- **Bombs** (host's choice, on by default): four of a kind or better also beats Twos.
- **Paying:** when a hand is empty everyone else pays 5, 10 or 20 chips a card; ten cards or more cost double and all
  thirteen triple, never more than a player has. Everyone starts with 1,000 chips.
- **The end:** after 5, 10 or 15 rounds, when somebody has no chips, or when one player is left. Most chips win.

**Play chips only.** They exist for one game in memory. They must never be bought, kept, or exchanged.

**The server decides.** A seat's snapshot holds only its own hand and how many cards the others have. For the player
to move it also holds what can be thrown (`ideas`) and which cards can be used (`usable`). Hands are open once
a round is over. The browser has a copy of `read` and `beats` (`poker-cards.js`) for the words on its button and
nothing else; a test compares it with the server's.

**The candle** is the turn clock: 30 s, and the time the page needs to show the last event is added first
(`showTime` in `bots.ts`). When it burns down the player passes, or throws their lowest card if they lead. After two in a row the
seat is marked idle and gets the short clock until its player presses "I am back".

### The page

**A stage in its own pixels.** `poker-layout.js` places everything for one of three layouts (wide, phone upright,
phone on its side) and stretches it to the shape of the screen; `poker-view.js` builds it and scales it as one
piece, so an effect can fly from anywhere to anywhere. Another shape of screen builds the table again.

**Notes, then the snapshot**, as in ADR-0033: `poker.js` plays what happened one event at a time and then takes over
the snapshot. After a reload, a gap, a hidden page or a failed effect it shows the snapshot at once. More than five
waiting events are skipped through, and "Skip" does the same by hand. The last bill stays 9 s before the results.

**Art in code.** Card faces, room, table and pieces are SVG data URIs, which the CSP already allows. An image cannot
use the page's fonts, so its letters are outlines (`poker-glyphs.js`). Cards are the same whole
face at every size and on every screen.

**One more font.** Titles use Grenze ExtraBold (SIL OFL), self-hosted, loaded only where `poker.css` names it.

**Motion** uses `transform` and `opacity` only. Unlike the other tables, this one has small loops while it waits: the
lanterns bob and the flames flicker. They are CSS animations and never run on the player page.
Reduced motion stops them and shows every result at once.

## Alternatives considered

- **Texas Hold'em:** drawn first; it is not the game the owner plays.
- **A compact card for phones:** drawn first and rejected; two rows of whole cards fit.
- **A responsive layout in CSS:** effects would have to measure the page before every flight.
- **Rules in the browser:** faster hints, but a second referee to keep right.

## Consequences

- A change to the rules touches `poker.ts`, `poker-plan.ts`, `poker-cards.js` and "How to play".
- A longer or shorter effect must be followed by `THROW_MS` and `showTime` in `bots.ts`, or computer players move too
  early and the candle burns while cards still fly.
- On a very small phone the whole stage shrinks, and the text with it.

## Where it lives

- `backend/src/poker.ts` (rules), `poker-plan.ts` (what can be thrown, and choosing), `arcade.ts` (room and snapshot)
- `frontend/js/poker.js` (the queue of events and the keys), `poker-view.js`, `poker-layout.js`, `poker-fx.js`
- `frontend/js/poker-cards.js` (words), `poker-art.js`, `poker-scene.js`, `poker-glyphs.js`
- `frontend/css/poker.css`, `frontend/fonts/grenze-800.ttf` and `OFL-Grenze.txt`
- `frontend/js/arcade.js` (shelf, lobby, results), `how-to-play.js`, `game-audio.js`

## How to verify

- `backend/test/poker.test.ts`: the rules, whole games, and that no seat is sent another hand.
- `frontend/test/poker-cards.test.js`: the browser's copy of the rules, and every layout on eleven screens.
- `e2e/arcade.spec.js`: a round against the computer, to the bill, and a reload.
- By hand: `docs/TESTING.md`.

## Changelog

- 2026-12-29: created, together with the implementation.
- 2026-12-29: deployed; a table of two guests and two computer players was dealt and began in production. No full game there, no real phone, and the sound has not been checked by ear.
