# ADR-0029: World Tycoon, particle effects and game sound in the arcade

- **Status:** Accepted for sparks and sound; its World Tycoon game is superseded by ADR-0039
- **Date:** 2026-12-26
- **Related:** ADR-0003, ADR-0007, ADR-0019, ADR-0020, ADR-0023, ADR-0027, ADR-0028, ADR-0033

## Context

The owner wants a second arcade game, a property-trading board game on a 3D city board, and wants the
arcade to feel livelier: more particle effects, sound effects and background music. The arcade's rules
of ADR-0027 still hold: guests, invite codes, nothing stored.

The genre (roll, buy, charge rent, build, go bankrupt) is shared by many board games. A well-known
one's name, board text, card text, mascot and art are trademarks or copyrighted, so none of them may
be in the repo (ADR-0002, ADR-0019). **World Tycoon** has its own name, cities, card wording and
drawings.

## Decision

### The game

> Superseded on 2026-12-30: World Tycoon is now Grand Tour (ADR-0039). The rest of this section
> records the first version. "Sparks" and "Sound" below still hold.

**The server is the referee**, as for Seven Lamps. `backend/src/tycoon.ts` rolls the dice
(`crypto.randomInt`), holds money and deeds and applies every rule; it has no network code and takes
its dice and clock as parameters so that tests can rig them. The browser sends intents
(`roll`, `buy`, `pass`, `bid`, `fold`, `build`, `sell`, `mortgage`, `redeem`, `trade`, `answer`,
`jailfee`, `giveup`, `end`, and the host's `mode`) on the same action route. It never sends an amount
of money the server has not checked.

**Rooms** are the same rooms, routes, seats, limits and chat as ADR-0027. `POST /api/arcade/rooms`
takes an optional `game` (`lamps`, the default, or `tycoon`); a room keeps its game for life. A
snapshot says which game it is (`state.game`). Joining needs only the code.

**The rules.** 2 to 6 players, 40 spaces, 1,500K each and 200K for passing Start. A city not bought is
auctioned (lowest bid 10K). A full colour set doubles the plain rent and allows building, evenly, up
to four houses and then a hotel. Buildings sell for half; a mortgage pays half the price and costs 10%
more to lift. Three doubles in a row, or "Go to jail", jails a player; a double, 50K or a third failed
roll frees them. At most 3 trade offers a turn. "Classic" goes on until one player is left; "Quick"
ends at the first bankruptcy. **Both are counted up at the end of a turn after 90 minutes**, so that a
room cannot play for ever.

**Nobody can stall a table.** A connected player has 45 s for a turn, 20 s to buy (then auction) and
30 s to answer a trade (then it is declined); one who is not connected has 15 s. An auction closes 20 s
after it opens with no bid, or 12 s after the last bid. A player in debt who runs out of time has
buildings sold and cities mortgaged for them, and is bankrupt if that is not enough. A leaver's land
goes back to the bank; the last one left wins.

**The board** is drawn with CSS 3D transforms and inline SVG: no canvas library, image file or model.
The landmark drawings (`tycoon-art.js`) are our own. `tycoon-board.js` holds the printed names, prices
and card texts; a test checks them against the server's table.

### Sparks

`fx.js` is a small particle engine on one canvas over the arcade page (`pointer-events: none`,
`aria-hidden`). Its `requestAnimationFrame` loop **runs only while particles are alive**, holds at most
700 of them, and does nothing when motion is reduced or the page is hidden. Particles are cleared when
a player leaves a room or a new game opens. Both games use it.

### Sound

`game-audio.js` synthesizes every effect and both music loops with WebAudio: **no audio file**, nothing
downloaded and no CSP change. Music and effects are **on by default, only inside a room**, with their
own switches ("Sound" in the room's top bar) remembered as `arcade.music` and `arcade.sfx` (ADR-0023).
The shelf and the home page stay silent. The context is suspended while the page is hidden.

**The player page never imports `fx.js` or `game-audio.js`** (ADR-0020).

## Alternatives considered

- **WebGL or a 3D library for the board:** a large dependency for a flat board with boxes on it.
- **A particle library:** the effects need about 250 lines.
- **Recorded music and samples:** files to license, ship and cache.
- **Sound off by default, like the library's UI sounds:** the owner asked for sound in the games. A
  game room is opened on purpose, and both switches are one press away.
- **The browser rolls the dice:** any player could cheat.

## Consequences

- The server holds more state per room (deeds, offers, auctions), still in memory only.
- Prices, rents and card texts exist in two places; the test keeps the numbers and card ids together,
  not the wording of each card's effect.
- A classic game can be cut off by the 90-minute limit.
- Trades are offered only by the player whose turn it is.
- 3D transforms over many elements may be slow on a weak phone; "Top view" flattens the board.
- The music loop uses a timer while a room is open and music is on.

## Where it lives

- `backend/src/tycoon.ts`: the rules; `backend/src/arcade.ts`: actions, snapshots and timers
- `frontend/js/tycoon.js` (the table), `tycoon-view.js` (3D board, dice, deeds),
  `tycoon-board.js` (printed board and wording), `tycoon-art.js` (drawings), `frontend/css/tycoon.css`
- `frontend/js/arcade.js` (shelf, lobby, results), `how-to-play.js` (rules)
- `frontend/js/fx.js`, `frontend/js/game-audio.js`

## How to verify

- `backend/test/tycoon.test.ts`: the rules with rigged dice, 40 self-played games that never get
  stuck, and the room timers.
- `frontend/test/tycoon-board.test.js`: the printed board matches the server.
- By hand: two tabs create and join a World Tycoon room, buy, auction, trade and build; the player
  page's network log shows neither `fx.js` nor `game-audio.js`.

## Changelog

- 2026-12-26: created, together with the implementation. `e2e/arcade.spec.js` has no World Tycoon case
  yet and has not been run; the sound has not been checked by ear.
- 2026-12-26: `game-audio.js` gained tunes and effects for Ludo and Wolf Moon; `fx.js` serves them too (ADR-0030, ADR-0031).
- 2026-12-26: the music ducks while somebody talks (ADR-0032).
- 2026-12-28: `fx.js` gained lightning and streams, and `game-audio.js` fourteen effects, for the new cards of Seven Lamps. Its effects moved from `arcade.js` to `lamps-fx.js` (ADR-0033).
- 2026-12-29: computer players can sit at the board (ADR-0036); `game-audio.js` gained effects and a tune for Candlewick Poker (ADR-0035).
- 2026-12-29: `game-audio.js` has new effects for Ludo: Shadow Village, which does not use `fx.js` (ADR-0038).
- 2026-12-30: the game, its board and its page are replaced by Grand Tour (ADR-0039); `fx.js` and `game-audio.js` serve it.
