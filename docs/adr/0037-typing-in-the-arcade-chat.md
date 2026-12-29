# ADR-0037: Who is typing in the arcade chat

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** ADR-0020, ADR-0027, ADR-0031, ADR-0032

## Context

The owner wants to see in the chat that somebody is typing: three dots that move as a wave, and the faces of several
people stacked, as phone messengers show it. This tells others about something a player has not sent yet, and in Wolf
Moon the mere fact that somebody types at night would give away who is awake.

## Decision

**Only the fact travels.** `POST /api/arcade/rooms/:code/typing` `{ on }` (seat token, CSRF as everywhere, 600 a minute
per address, no request log below a warning) becomes `{ type: "typing", from, on }` on the event streams of the others.
The route must never accept any part of the text.

**Who is told is the server's decision**, by the same `channel()` and `hears()` as a chat message (ADR-0031): at night only
wolves see a wolf type, a villager is refused, and the living never see the dead type. The one who types is not told.

**It ends by itself.** A page says `on` at the first letter and again at most every 3 s while the field changes; the others
forget it after 6 s without news. A message from that seat ends it at once, and so does an emptied field (`on: false`).
The server keeps one time per seat, passes `on` on at most once a second, and `off` only after an `on`. Nothing is
stored, repeated to a page that connects later, or written down. A failed request is not reported to the player.

**The page** also drops those who left or are away, and everyone when its own audience changes (night falls).

**The picture.** One row between the messages and the quick replies: up to three faces, each over the one before, then
"+N", then a bubble with three dots. The order is who began first. The row has the same sentence as text for screen
readers ("Dita and Bram are typing"), outside the live region, so it is not read out each time. The wave is a CSS loop with
`transform` and `opacity` that exists only while somebody types; with reduced motion the dots stand still.

## Alternatives considered

- **Part of the snapshot:** every start and stop would send every seat the whole table, and Wolf Moon's rule that a seat
  gets a snapshot only when it learns something new would have to know about it.
- **The `action` route:** it answers for the game and publishes a snapshot after each action.
- **A timer on the server that sends the end:** more state, and a page needs its own timer anyway for a lost line.
- **Names beside the dots:** the faces are already the players' faces at the table; long names do not fit on a phone.

## Consequences

- Somebody who thinks for longer than 6 s in the middle of a sentence seems to have stopped until the next letter.
- On a narrow screen the row is inside the chat drawer, so a closed drawer does not show it.
- Computer players never type: they do not chat (ADR-0036).

## Where it lives

- `backend/src/arcade.ts`: `typing`, the route
- `frontend/js/typing.js`: when to tell, who is typing, the sentence
- `frontend/js/arcade.js` (`drawTyping`), `frontend/pages/arcade.html` (`#typing`), `frontend/css/arcade.css` (`.typing`)

## How to verify

- `backend/test/arcade.test.ts` (the route), `wolf.test.ts` (nobody learns who types at night), `frontend/test/typing.test.js`.
- `e2e/arcade.spec.js`: the row appears while a friend types and goes with their message.
- By hand: three devices, two type at the same time; once with reduced motion.

## Changelog

- 2026-12-29: created, together with the implementation.
- 2026-12-29: deployed. Through the production Caddy and Cloudflare the sign reached a second player in about 0.2 s and went with the message.
