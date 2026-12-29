# ADR-0027: The arcade: guest card games with invite codes and unsaved chat

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** ADR-0002, ADR-0003, ADR-0005, ADR-0006, ADR-0007, ADR-0019, ADR-0020, ADR-0028, ADR-0029, ADR-0030, ADR-0031, ADR-0033

## Context

The owner wants a casual arcade next to the shelf: a push-your-luck card game for friends, with chat,
that people can use **without an account**, joining another player's table with an invitation code.
Chat must not be stored in the database.

This is the first part of Qikade that anonymous people on the internet can use. ADR-0002 listed social
features as a non-goal "unless a new ADR says otherwise"; this is that ADR. It touches nothing about
ROMs, BIOS files or saves.

The game, **Seven Lamps**, is our own: own name, art, card names and code. It uses the general
push-your-luck idea (draw or bank, a repeated number loses the round), which other published games
also use. No other game's name, art or text may be added to the repo.

## Decision

**Pages and routes.** `GET /arcade` is a public page. Everything under `/api/arcade/` is public: it is
the only prefix besides `POST /api/auth/login` that the auth gate lets through (ADR-0005). The CSRF
hook (ADR-0006) still applies to every POST.

| Route | Who | Limit per IP per minute |
| --- | --- | --- |
| `POST /api/arcade/rooms` `{name, buddy, game?, solo?}` → `{code, seat, token}` | anyone | 10 |
| `POST /api/arcade/rooms/:code/join` `{name, buddy}` → `{code, seat, token}` | anyone | 20 |
| `GET /api/arcade/rooms/:code/events` (event stream) | seat | 60 |
| `POST /api/arcade/rooms/:code/action` `{type, value?}` | seat | 600 |
| `POST /api/arcade/rooms/:code/chat` `{text}` | seat | 240 |
| `POST /api/arcade/rooms/:code/typing` `{on}` (ADR-0037) | seat | 600 |
| `GET /api/arcade/rooms/:code/seat` → `{code, game, connected}` (ADR-0034) | seat | 60 |

**State lives in memory only.** Rooms, hands, scores and chat are plain objects in the server process.
They must never be written to SQLite, to a file or to a log. A room keeps its last 50 messages so that
a reload can show them; they are gone when the room is dropped or the server restarts. Request bodies
are not logged, and the logger redacts `x-arcade-token`.

**Seats, not accounts.** Creating or joining returns a random 24-byte seat token. The server keeps only
its SHA-256 and compares in constant time. The browser holds it in `sessionStorage` (one seat per tab),
keeps the last one in `localStorage` as a way back (ADR-0034, with the risk), and sends it in the
`x-arcade-token` header, never in a URL. A wrong token and a missing room get the
same 401, so only the join route (limit 20/min) reveals whether a code exists.

**Codes.** 6 characters from 31 (no `0 O 1 I L`), made with `crypto.randomInt`. An invite link is
`/arcade#CODE`: a fragment is not sent to the server, so the link itself does not reach access logs.
The API paths do carry the code, so it appears in request logs once a player uses it.

**The server is the referee.** It shuffles (`crypto.randomInt`), holds the deck and applies every rule.
Snapshots carry only the deck's size. The browser decides nothing in a game; the only rules it holds
are the practice hand in "How to play" (ADR-0028).

**Transport.** Server-sent events read with `fetch` (so the token can be a header), plus POSTs. No new
dependency and no WebSocket. Every change sends each seat a full snapshot; a ping comment goes out
every 20 s because Cloudflare closes a quiet connection after 100 s. A second connection for a seat
replaces the first, which is told (`{type: "replaced"}`) so that it does not reconnect.

**Limits.** 8 seats a room (6 for World Tycoon, 4 for Ludo and Candlewick Poker, 12 for Wolf Moon; ADR-0030, 0031, 0035, 0039); 200 rooms in all; 5 open rooms per creating address; names 16 and messages
200 characters, with control and direction-override characters removed; 5 messages per seat per 5 s.
An empty room is dropped after 2 minutes if nobody ever connected, otherwise after 10 minutes. A lobby
seat that stops connecting is freed after 5 minutes.

**Nobody can stall a table.** In Seven Lamps the server moves on after 45 s, or 15 s if the player it waits for
is not connected: on their turn it banks for them, and a card they had to aim is thrown away (ADR-0033). A room with computer players stops instead while no person is at it (ADR-0036). Nobody can join a game that has started; "Play again" returns to the lobby.

**The rules of Seven Lamps** (World Tycoon's are in ADR-0039). Players draw or bank. A repeated number
blows the player's round. Seven number cards in one hand end the round for everyone and add 15. A game
ends when one player leads at or past 100, 200 or 300. The deck of 125 cards, what each card does and how
a player aims one are in ADR-0033.

**Interface.** Own page and stylesheets, plain ES modules. The front of the page is a shelf with one
box per game; choosing the selected box, or "Play", opens a dialog with the nickname, the buddy, "Create a room", "Play vs computer" (ADR-0036) and "Join with
code" (an invite link opens it too). Player names and chat reach the DOM only as text nodes. Card and
buddy drawings are original constant SVG paths. The nickname and buddy are remembered per device
(ADR-0023). The looping animations are the pictures in the rules dialog, and the lanterns and flames of Candlewick Poker (ADR-0035); the reduced-motion rules in `base.css` stop them. Particles and sound are ADR-0029.

## Alternatives considered

- **WebSocket (`@fastify/websocket`):** a new dependency for traffic that is small and mostly one way.
- **`EventSource`:** cannot send a header, so the token would be in the URL and in logs.
- **Polling:** slower to react and more requests.
- **Storing rooms or chat in SQLite:** would survive a redeploy, but the owner does not want chat kept.
- **Requiring an account:** friends would have to be invited to the whole shelf to play cards.

## Consequences

- A restart or redeploy ends every table. Acceptable for a casual game.
- The server must stay a single process; two would each have their own rooms.
- Anyone who finds the site can create rooms. There is no moderation, report or ban: a room is private
  to whoever has its code, and the host cannot remove a player. The caps above bound memory use, but
  many addresses together could fill all 200 rooms and block new ones until they expire.
- Per-IP limits are only as good as the client address. Behind a proxy, `TRUST_PROXY` must yield the
  real one (ADR-0006, `docs/DEPLOY.md`); if every request seems to come from the proxy, all visitors
  share the limits, including 5 open rooms in total.
- Chat is not private from whoever runs the server: it passes through memory in the clear.
- Relaxing the auth gate for another prefix, or storing any of this state, needs its own ADR.

## Where it lives

- `backend/src/lamps.ts`: the rules (no network)
- `backend/src/arcade.ts`: rooms, seats, chat, timers and routes
- `backend/src/auth.ts`: `PUBLIC_PREFIX`
- `backend/src/app.ts`: the `/arcade` page, route registration, log redaction
- `frontend/pages/arcade.html`, `frontend/css/arcade.css`, arcade tokens in `frontend/css/tokens.css`
- `frontend/js/arcade.js` (page), `frontend/js/arcade-cards.js` (buddies, invite codes, stream parser)
- `frontend/js/lamps*.js`: the table of Seven Lamps (ADR-0033)
- `frontend/js/arcade-art.js` (cards, buddies, the box), `frontend/js/how-to-play.js`
- Ways in: the home page, the Arcade tab in the library and the link on `/login` (ADR-0028)

## How to verify

- `backend/test/lamps.test.ts`: scoring, every card, and 400 random games in which no card is lost or
  duplicated.
- `backend/test/arcade.test.ts`: guest access, CSRF, seat tokens, the live stream, turn checks, limits,
  timeouts, and that a chat message appears nowhere under the data folder.
- `backend/test/auth.test.ts`: every other `/api` route still refuses anonymous requests.
- `frontend/test/arcade-cards.test.js`, `lamps-cards.test.js`; `e2e/arcade.spec.js`: two guests play a round.

## Changelog

- 2026-12-26: created, together with the implementation. Not yet run: `e2e/arcade.spec.js`, and the
  event stream through the production Caddy and Cloudflare.
- 2026-12-26: the front page became a shelf with a game dialog and in-game rules (ADR-0028); the marquee is gone. Corrected: room codes do appear in API paths in request logs.
- 2026-12-26: deployed. The event stream was checked through the production Caddy and Cloudflare: it stayed open through 130 s of idling and a chat message arrived in 0.2 s. `e2e/arcade.spec.js` is still not run.
- 2026-12-26: a second game, World Tycoon, shares these rooms (ADR-0029); the shelf has two boxes.
- 2026-12-26: Ludo and Wolf Moon share these rooms (ADR-0030, ADR-0031). Chat gained server-decided channels; Wolf Moon seats 12.
- 2026-12-26: rooms gained voice chat, off unless the host turns it on (ADR-0032): one more guest route, nothing stored.
- 2026-12-27: the four games and voice chat were deployed; rooms and the voice switch were checked in production. `e2e/arcade.spec.js` is still not run.
- 2026-12-28: Seven Lamps has a new deck and table (ADR-0033), so the rules, the timeout and the file list here changed. Rooms, codes, seats and chat are unchanged: chat is still kept in memory only. `e2e/arcade.spec.js` runs now and passes in all three browser projects.
- 2026-12-28: the new Seven Lamps deck was deployed and a round was played in production (ADR-0033).
- 2026-12-29: away and return (ADR-0034): one more seat route, an `away` action, the last seat also in
  `localStorage`, and a lobby seat is kept 5 minutes instead of 2.
- 2026-12-29: a fifth game, Candlewick Poker (ADR-0035), and computer players in every game (ADR-0036): `solo` when a room is made, and the host action `bots`.
- 2026-12-29: the chat shows who is typing (ADR-0037): one more seat route, nothing stored.
- 2026-12-29: Candlewick Poker, computer players, away and return and the typing sign were deployed. In production a guest opened a room against the computer, a second joined it by code, chatted and was dealt in, with no console errors.
- 2026-12-29: Ludo has a new look (ADR-0038) and one more host action before the start, `bot`: a computer player at a chosen colour.
- 2026-12-30: World Tycoon became Grand Tour (ADR-0039); nothing on its board loops.
