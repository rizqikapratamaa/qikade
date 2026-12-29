# ADR-0036: Computer players in every arcade game

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** ADR-0027, ADR-0029, ADR-0030, ADR-0031, ADR-0032, ADR-0033, ADR-0034, ADR-0035

## Context

Every arcade game needs two to five people. The owner wants to be able to play each of them alone.

## Decision

**A computer player is an ordinary seat** with `bot: true`, on the server. It has a name and a buddy, but nobody can
sit down as it: its token is thrown away and `enter` skips bot seats. The rules of a game never learn which seats are bots.

**Two ways in.** "Play vs computer" (`POST /api/arcade/rooms` with `solo: true`) opens a room with the seats filled: three
rivals, seven in Wolf Moon. The host can add or remove them in any lobby (action `bots`, the number wanted). In
Ludo each clan's banner has its own key instead (action `bot`, a colour; ADR-0038). Friends
can still join with the code.

**People come first.** Somebody who joins a full table takes the seat of a computer player, and its name if they want it. A
computer player is never the host. A room without people is dropped as before.

**The table waits.** While no person is at it (closed or in the background, ADR-0034), a room with computer players
stops: no clock runs and nobody moves.

**They play fair.** `backend/src/bots.ts` decides from what that seat may know: never another hand, the order of the
deck, or somebody's hidden role. In Wolf Moon a bot knows its own role, what it saw and what was said by bots.

**One timer per room**, with a pause a person would take. It is counted from what the page still has to show, so the
cards of the last move have landed first. A move that the table has overtaken is refused by the rules and thought over again.

**World Tycoon: Grand Tour** (ADR-0039) ends after fifteen rounds whatever anybody does. Its computer players answer
offers by the same sum the page shows a person (`judge`), bid up to a limit of their own, and now and then offer a
trade that would open a landmark for them.

## Alternatives considered

- **Play in the browser alone:** a second copy of every rule, and no way for a friend to join.
- **A language model:** a third party, slow and costly for a card game.
- **Difficulty levels:** nobody asked for them yet.

## Consequences

- A new game needs a case in `think`, a number in `RIVALS`, and a place in the lobby.
- The bots are casual opponents. They do not bluff, and in Wolf Moon they do not understand what people type.
- A solo room counts against the limits of ADR-0027 (five open rooms for each address).

## Where it lives

- `backend/src/bots.ts` (choices and timing), `poker-plan.ts` (Candlewick Poker)
- `backend/src/arcade.ts`: `seatBots`, `armBots`, `paused`, `solo`, `seatBot`, the actions `bots` and `bot`
- `frontend/pages/arcade.html`, `frontend/js/arcade.js`: the button, the stepper, "Computer" on a seat

## How to verify

- `backend/test/bots.test.ts`: a room for every game, seats and names, waiting, and every game played to its end.
- `e2e/arcade.spec.js`: every game started alone; a round of Candlewick Poker.

## Changelog

- 2026-12-29: created, together with the implementation.
- 2026-12-29: deployed; "Play vs computer" and a friend taking a computer player's seat were checked in production, in Candlewick Poker only.
- 2026-12-29: Ludo's lobby seats a computer player at a clan of the host's choice, and Ludo's computer players wait for the effects of the last
  move (`ludoTime`, ADR-0038).
- 2026-12-30: World Tycoon's computer players rewritten for Grand Tour (ADR-0039).
