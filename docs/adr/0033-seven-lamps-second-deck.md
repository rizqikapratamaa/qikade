# ADR-0033: Seven Lamps, second deck: 125 cards, aimed cards and a table that plays each step

- **Status:** Accepted
- **Date:** 2026-12-28
- **Related:** ADR-0002, ADR-0003, ADR-0019, ADR-0020, ADR-0024, ADR-0027, ADR-0028, ADR-0029

## Context

The first Seven Lamps (ADR-0027) had 94 cards, and only two of them did anything to somebody else. The
owner wanted a sharper game: cards that take points away, cards that move between hands, a few numbers
with a trick, and cards that look printed instead of drawn as flat chips. The design was approved on a
canvas first. The table itself (oval felt, fanned hand, lobby, podium) had to stay as it was.

The push-your-luck idea is shared by several published games. As in ADR-0002 and ADR-0019, no other
game's name, logo, ornament or text may be added to the repo. The card names below are ours.

## Decision

### The deck and the rules (`backend/src/lamps.ts`)

**125 cards:** `n` copies of each number 1 to 13 (one of the seven 7s is Unlucky 7), one 0, two extra
number cards (Lucky 13, Blackout), six boosts, six drains and 19 action cards.

| Card | Copies | What it does |
| --- | --- | --- |
| `+2 +4 +6 +8 +10`, Double `×2` | 1 each | stays with whoever draws it |
| `−2 −4 −6 −8 −10`, Half `÷2` | 1 each | the drawer gives it to anyone still in or banked, or keeps it |
| Lock | 3 | a player who is still in banks at once |
| Surge | 3 | a player who is still in draws three |
| Overload | 2 | a player draws four, **banked players too** |
| One more | 2 | a player draws one card, then has to stop; banked players too |
| Fuse | 3 | forgives one repeat; a second one is passed to a player who is in and has none |
| Swap | 2 | any two face-up cards of two different hands trade places (never a Fuse) |
| Steal | 2 | takes a face-up card from another hand (no Fuse if the thief has one) |
| Discard | 2 | throws away any face-up card |
| Unlucky 7 | 1 | counts as a 7 and never blows a fuse when drawn; the drawer loses every other card but a Fuse |
| Lucky 13 | 1 | counts as a 13; its hand may hold one more 13 |
| Blackout | 1 | counts as a 0; its hand is worth nothing until it lights seven, and it cannot bank |

**The order of the sum** is fixed: numbers, then `×2`, then `÷2` rounded down, then plus, then minus,
never below zero. Lighting seven lamps then adds 15. A number card lights a lamp each, odd ones too.

**A repeat counts however it arrives.** After a Swap or a Steal both hands are checked, the hand of the
player who used the card first: a repeat blows the fuse, and a seventh number ends the round. A
banked hand can be blown by an Overload, a One more, a Swap or a Steal. Lucky 13 and Blackout keep their
trick when they change hands; Unlucky 7 wipes only the hand that drew it.

**Cards drawn during a Surge or Overload wait** until its draws are over, except a second Fuse. If the
player blows or the round ends, they are thrown away.

**A card with one possible use plays itself; one with none is thrown away.** The table never asks a
question with a single answer.

**Nobody can stall, and being slow never hurts others.** When the time of ADR-0027 runs out, a card
that had to be aimed is thrown away; on their turn the player banks, or with nothing to bank sits out
for what the hand is worth. When a player leaves, the card they were aiming is thrown away.

**A pick has a number.** The snapshot carries `pick` with an `id`, who chooses, and every legal player or
card; for a drain also what each player would have left. The answer is `{id, to}`, `{id, cards: [k]}` or,
for a Swap, `{id, cards: [k, k]}`. An answer to an older pick is refused, so a double tap can never land
on the next card. Every card on the table has a key `k` for the whole match.

### The page

**Notes, then the snapshot.** The server numbers everything that happens (`notes`) and sends the last 48
with each snapshot. The page replays the new ones on its own copy of the table (`step`), one effect at a
time, and then takes over the snapshot. The snapshot is always right: after a gap in the numbers, a
reload or an effect that fails, the page shows it without playing anything. A test replays random games
and compares the two after every move. What the notes may no longer reach (whether a hand was locked,
which two cards blew it) is in the snapshot as `locked` and `twins`.

**The browser still holds no rules.** It shows the points, targets and results it is sent. Only the
practice hand (ADR-0028) counts for itself.

**Choosing.** A player is chosen by tapping the seat or a button in the middle, which shows the result
("33 → 25"). A card is tapped where it lies; on a phone the others' cards open in a panel at a size for
fingers. A Swap takes two taps, and the first can be put back (tap it again, "Put back", or Escape). All
of them are real buttons with full names ("Choose Number 9 from Dita"). For a keyboard, focus moves to
the first answer, unless the person is typing a message.

**Card faces are drawn in code** (`lamps-art.js`) as SVG data URIs, lit and dark, from our own shapes.
There is no image file, and the CSP already allows `img-src data:`. The colours of the cards live there
and not in `tokens.css`, because an image cannot read CSS variables.

**The other players' cards look like your own.** Side seats on a wide screen show the same face, only
smaller. Where a card is tiny (a phone, five or more players, the results) `lamps-art.js` draws a compact cut of
it: the same paper, frame and colours, a bigger numeral or icon, no name band and no corner number. A seat
always fits four cards in a row.

**Motion.** Effects move `transform` and `opacity` only and end by themselves; nothing loops while the
table waits. With reduced motion, or while the page is hidden, cards simply appear in their new place.
Sounds are synthesized and follow the room's switches (ADR-0029).

## Alternatives considered

- **Let the drawer keep nothing and always hit the leader:** less to choose, and less fun.
- **Choose for a player who runs out of time:** the server would be playing against somebody.
- **Send each step as its own event with a pause on the server:** a slow or hidden page would fall
  behind, and the timers would have to know how long an effect lasts.
- **Card images as files:** 40 faces, four versions each, to store, and a colour change would mean exporting them again.
- **Plain coloured chips for the other players' cards:** built first, but they did not look like the same deck.
- **The whole face at every size:** the name and the corner number are only noise at 20 pixels.
- **Dragging cards:** hard on a phone and not usable from a keyboard.

## Consequences

- One press can play for several seconds. The buttons stay off until the table is still, while the
  server's 45 s already runs.
- A new card touches the rules, the wording (`lamps-cards.js`), the art, the effects and "How to play".
  Tests fail if a card in the deck has no name, face or note text.
- With 8 players on a small phone the seats scroll away above the table when a choice opens; the
  answers stay visible.
- The odds in "How to play" are written by hand and must follow the deck.

## Where it lives

- `backend/src/lamps.ts`: the deck, the rules, picks and notes; `backend/src/arcade.ts`: the snapshot
- `frontend/js/lamps-cards.js`: names, sentences, `tableOf` and `step`, the practice hand (no DOM)
- `frontend/js/lamps-art.js`: the card faces and their colours
- `frontend/js/lamps.js`: the table, choosing, the queue of notes
- `frontend/js/lamps-fx.js`: the effects; shapes in `fx.js`, sounds in `game-audio.js`
- `frontend/js/how-to-play.js`: the eight steps; `frontend/js/arcade-art.js`: a card on the page
- The table in `frontend/pages/arcade.html` and `frontend/css/arcade.css`; `--tone-*` in `tokens.css`

## How to verify

- `backend/test/lamps.test.ts`: the deck, the sum, every card, repeats after a Swap or Steal, waiting
  cards, timeouts, leaving in the middle of a choice, and 400 random games in which all 125 cards are
  accounted for after every step.
- `frontend/test/lamps-cards.test.js`: every card has a name and its four faces (lit, dark, whole, compact); the replay ends at the
  server's table; the wording.
- `e2e/arcade.spec.js`: two guests play a round, choices included.
- By hand: `docs/TESTING.md`, "Arcade".

## Changelog

- 2026-12-28: created, together with the implementation. The sounds have not been checked by ear.
- 2026-12-28: the other players' cards and the results use the card faces instead of coloured chips.
- 2026-12-28: deployed. Two guests played a round on the live site, one on a phone-sized screen, with an action card, a blown fuse and a chat line; no page errors. Not yet tried on real phones, and the sounds are still unheard.
- 2026-12-29: computer players can take seats (ADR-0036). The rules are unchanged.
