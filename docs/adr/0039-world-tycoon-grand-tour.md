# ADR-0039: World Tycoon: Grand Tour, a fifteen-round game on a square board

- **Status:** Accepted
- **Date:** 2026-12-30
- **Related:** ADR-0003, ADR-0007, ADR-0019, ADR-0020, ADR-0027, ADR-0029, ADR-0036

## Context

The first World Tycoon (ADR-0029) played like the long property game it is related to: a game could
run for 90 minutes, players waited with nothing to do, the dice decided most of it, the leader
snowballed, and a bankrupt player only watched. The owner asked for a redesign with the same name,
2 to 6 players, invite codes, computer players, chat and voice, drew it first on the design canvas,
and then asked for it in the code. The board stays a classic square (the owner's choice); no name,
board, card text, mascot or art of any published game may be used (ADR-0002, ADR-0019).

## Decision

Grand Tour **replaces** the game of ADR-0029. The server stays the referee: `backend/src/tycoon.ts`
rolls the dice (`crypto.randomInt`), holds money and deeds and applies every rule, has no network code,
and takes its dice as a parameter so that tests can rig them. The page only sends intents and shows
what it is told.

### The rules

- **Fifteen rounds, highest net worth wins.** Net worth is cash, plus what was paid for one's cities
  and their upgrades (less the shares sold in them, plus the shares held in others), less 200K for
  every fresh start. There is no mode to choose and no time limit. With 2 players each has two turns a
  round; with 3, a second turn in rounds 5, 10 and 15.
- **The board** is 24 spaces: 20 cities in 8 regions, and four corners (Grand Station pays 200K for
  passing, Sky Airport flies you for 40K, Festival Square moves a double-rent flag, Customs takes 10%
  of your cash). Every player starts with the same number of cities, never two of one region, paid for
  from the starting money.
- **Roll two dice and choose** one, the other or both added.
- **A city not bought is auctioned**, from half its price. In rounds 2 to 7 an unowned city also goes
  under the hammer before the round starts.
- **One upgrade a turn:** ticket office, stall, hotel, landmark. A landmark needs two cities of its
  region, a region has only one, and each gives its owner a different power. Passing another player's
  landmark costs 20K. Rent is capped at 500K.
- **Something to do on every turn:** when a city is bought, the others may ask for a share (two at
  most, the poorest first; it pays a tenth of the rent); everybody bids in auctions; anybody may offer
  anybody a trade at any time (three offers a turn).
- **World events** (boom, storm, fuel price, trade fair, building season, tailwind) are announced one
  round ahead. From round 2 the player in last place picks one of two bonus cards first and the next to
  last gets the other.
- **Nobody is out.** Rent that cannot be paid is raised by selling to the bank at half; if that is not
  enough, the player starts again at Grand Station with 300K.

### The room

Actions on the ADR-0027 route: `roll`, `bonus`, `first`, `reroll`, `die`, `buy`, `free`, `sell`,
`fly`, `festival`, `upgrade`, `share`, `bid`, `fold`, `offer`, `answer`, `withdraw`. The snapshot's
`notes` list what happened, with a growing `seq`; `trades` holds only the offers the viewer made or
was sent, and each carries how good it is for its receiver (the sum `judge`, which the computer
players answer by). No hidden information beyond that: cash, cards and deeds are open.

**Nobody can stall a table** (ADR-0027's timers): 45 s for a turn, 20 s to buy (then auction), 8 s to
ask for a share, and an auction closes 12 s after it opens with no bid or 6 s after the last one. A
player who is not connected gets 15 s. Each clock starts after the pages have shown what the last
decision set in motion: `tourTime` in `bots.ts` adds up the same lengths `tycoon-fx.js` plays.

### The page

- One **stage with its own pixels**, scaled as one piece (`tycoon-view.js`), as for Ludo (ADR-0038):
  a desk layout, a phone layout (the board under a camera that can look closely or at all of it) and a
  phone-sideways layout. The board is a square seen at a slight tilt, drawn as SVG built in the
  browser (`tycoon-art.js`, data URIs); places come from `tycoon-board.js`, which also holds the
  printed names, prices and wording. A test checks those numbers against the server's.
- `tycoon.js` plays the notes **one at a time on its own copy of the table**, then takes over the
  server's snapshot. More than 14 waiting, a hidden page or a gap in `seq` skips straight to the
  snapshot; "Skip" ends the current sequence.
- **Motion** (`tycoon-fx.js`) animates transform and opacity only, never loops, can be skipped, and is
  off with reduced motion (then only short text cards remain).
- Fonts are the self-hosted National Park and Inter already in the repo (the canvas drew with
  Righteous and Archivo, which are not). No new dependency, asset file, request origin or CSP change.

## Alternatives considered

- **Keep the old game beside this one:** two games under one name, and twice the rules to keep true.
- **A route map instead of the square:** drawn first and rejected by the owner.
- **The CSS 3D board of ADR-0029:** slow on weak phones and hard to read at a slant; a flat drawing
  with a slight tilt keeps the depth.
- **The page works out costs and legal moves itself:** two sources of truth. It shows the server's.

## Consequences

- A game is about half an hour, and nobody sits out.
- Prices, rents, card and event wording exist on both sides; the test keeps the numbers and ids
  together, not the wording of each effect. The lengths of the effects also exist twice (`TOUR_MS` in
  `bots.ts`, `tycoon-fx.js`): change them together.
- Old World Tycoon rooms cannot be carried over; rooms live in memory, so a restart is enough.
- The game has many rules for a small screen; "How to play" carries them.

## Where it lives

- `backend/src/tycoon.ts`: the rules; `backend/src/arcade.ts`: actions, snapshot, clocks;
  `backend/src/bots.ts`: the computer players and `tourTime`
- `frontend/js/tycoon.js` (controller), `tycoon-view.js` (stage and panels), `tycoon-fx.js` (effects),
  `tycoon-board.js` (printed board and wording), `tycoon-art.js` (drawings), `frontend/css/tycoon.css`
- `frontend/js/arcade.js` (shelf, lobby, results), `how-to-play.js`

## How to verify

- `backend/test/tycoon.test.ts`: the rules with rigged dice, 60 games played to the end, the room's
  snapshot and clocks. `backend/test/bots.test.ts`: the computer players.
- `frontend/test/tycoon-board.test.js`: the printed board matches the server.
- `e2e/arcade.spec.js`, `grandTour()`, inside "every game can be started alone against the computer": the
  dice are rolled, a die chosen and a city card opened. It has no test of its own, because one more room
  would pass the limit of ten rooms a minute from one address.
- By hand: a room against computer players at 1280 × 800 and 390 × 844: choose a die, buy, auction,
  build, offer a trade, reach the results; again with reduced motion.

## Changelog

- 2026-12-30: created, together with the implementation. The browser tests ran in Chromium only (the
  installed Chrome); the WebKit project has not been run.
- 2026-12-30: deployed to production and checked there in headless Chrome, desktop and phone width: a game
  against the computer started, the dice rolled and a die chosen, no console errors. Not checked: Safari, a
  real phone, or a full game on production.
