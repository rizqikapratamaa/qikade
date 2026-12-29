# ADR-0031: Wolf Moon, a hidden-role game in the arcade

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** ADR-0005, ADR-0006, ADR-0019, ADR-0020, ADR-0027, ADR-0029

## Context

The owner designed a fourth arcade game: a werewolf game for 5 to 12. Unlike the other three, players
must not see each other's state: roles, night choices and the pack's talk are secrets. Guests are
anonymous (ADR-0027), so the server can trust nothing a browser says about itself except its seat
token.

## Decision

**Secrets never leave the server for a browser that has no right to them.** Hiding them in the page is
not enough. `Arcade.wolfSnapshot()` builds one snapshot per seat:

- a role is sent only to its owner, to fellow wolves (for wolves), when the card has been turned over
  (voted out, Hunter, shot, left) and to everyone when the game is over;
- `picks` go to living and dead wolves at night, `seen` to the Seer, `guarding` and `guarded` to the
  Guard, and to nobody else;
- the night's victim keeps their card face down until the end.

**The traffic must not leak either.** For Wolf Moon a seat is sent a snapshot only when what it may
know has changed, so a villager gets nothing while others act in the night.

**Chat has channels** (`all`, `pack`, `dead`), decided by the server from the sender's state, never by
the sender:

| Sender | While | Channel | Heard by |
| --- | --- | --- | --- |
| living | day, vote result, Hunter's shot, lobby, after the game | `all` | everyone |
| living wolf | night | `pack` | wolves |
| living, not a wolf | night or the deal | refused (`night_quiet`) | |
| out of the game | any time until the end | `dead` | those who are out |

The history sent on reconnect is filtered the same way. Whispers are removed when the room goes back
to the lobby or deals again. Nothing is stored or logged, as for all arcade chat (ADR-0027).

**The rules.** 1 wolf for 5-6 players, 2 for 7-9, 3 for 10-12. The Seer is dealt by default, the Guard
from 7 and the Hunter from 10; the host may switch each on or off. Deal, night, day, vote result, and
(if a Hunter falls) one shot. The most picked player is taken, chance between equals; a pack that
picks nobody still takes somebody, so that a game cannot stand still. The Guard may not guard the same
player two nights running. Votes are public; a tie spares everyone; the count closes when all living
players have voted. The village wins when no wolf lives; the wolves when they are at least as many as
everyone else.

**Time.** Phases have fixed lengths whoever is connected: deal 30 s, night 45 s, day 120 s, result
8 s, Hunter 20 s. A night ends early when everyone who wakes has chosen.

**A leaver is out, their card turned over**, and the game goes on.

## Alternatives considered

- **One snapshot for all, hidden by the page:** anyone could read the roles in the network log.
- **A separate chat endpoint per channel:** the sender would choose who hears them.
- **A host-run game master:** the host would see every role, and could not play.
- **Voice over WebRTC:** shows addresses and needs a relay. (Voice relayed by our server came later,
  ADR-0032.)

## Consequences

- One person with two tabs (or two friends on a call) can share what they know. Guest rooms cannot
  prevent it; play with people you trust.
- The last 50 messages are shared by all channels, so much whispering pushes older village talk out of
  what a reconnecting player gets back.
- A night that ends early tells the village roughly how fast the others chose.
- Changing who may see what is a security change: update this ADR and `backend/test/wolf.test.ts`.

## Where it lives

- `backend/src/wolf.ts`: the rules; `backend/src/arcade.ts`: `wolfSnapshot`, `channel`, `hears`,
  `publish`
- `frontend/js/wolf.js` (screens), `wolf-text.js` (words and places), `wolf-art.js` (drawings),
  `art-node.js`, `frontend/css/wolf.css`
- `frontend/js/arcade.js` (lobby, chat), `how-to-play.js` (rules), `game-audio.js` (two tunes, effects)

## How to verify

- `backend/test/wolf.test.ts`: the rules, and a full room where every seat's stream is checked for
  roles, choices and whispers it must not get.
- By hand: a room of five or more, one full game; the network log of a villager shows no roles.

## Changelog

- 2026-12-26: created, together with the implementation. Tried in a browser with one real page and
  scripted players. The sound has not been checked by ear, and `e2e/arcade.spec.js` has no case.
- 2026-12-26: voice chat was added (ADR-0032). It follows the chat channels above, decided by the server.
- 2026-12-29: computer players can take seats (ADR-0036). The rules are unchanged.
- 2026-12-29: "is typing" follows the chat channels above (ADR-0037), so the night does not show who is awake.
