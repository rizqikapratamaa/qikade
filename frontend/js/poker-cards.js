// Candlewick Poker's cards with no DOM and no network (ADR-0035): what a card and a throw are called, how a
// hand is sorted, and what the cards you picked would be. The server decides what may be thrown
// (backend/src/poker.ts); this copy only words the button before you press it. poker-cards.test.js
// compares the two.
//
// A card is suit * 13 + rank: hearts, diamonds, clubs, spades, from Two to Ace. 3 is low and 2 is high, and
// diamonds < clubs < hearts < spades.

export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const WORDS = ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"];
const SUITS = ["Hearts", "Diamonds", "Clubs", "Spades"];
const SUIT_ORDER = [2, 0, 1, 3];

export const suitOf = (c) => Math.floor(c / 13);
/** 0 for a Three, up to 11 for an Ace and 12 for a Two. */
export const strength = (c) => ((c % 13) + 12) % 13;
const power = (c) => strength(c) * 4 + SUIT_ORDER[suitOf(c)];
export const byPower = (a, b) => power(a) - power(b);
export const bySuit = (a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || strength(a) - strength(b);

export const cardName = (c) => `${WORDS[c % 13]} of ${SUITS[suitOf(c)]}`;
const shortName = (c) => `${RANKS[c % 13]} of ${SUITS[suitOf(c)]}`;

/** The nine throws, weakest first. The index is `kind`, as in KINDS on the server. */
export const KINDS = ["Single", "Pair", "Three of a Kind", "Straight", "Flush", "Full House", "Four of a Kind", "Straight Flush", "Royal Flush"];
const NEED = ["a single", "a pair", "three of a kind", "a straight", "a flush", "a full house", "four of a kind", "a straight flush", "a royal flush"];
const HOUSE = 5;
const FOUR = 6;
const TWO = 12;

/** What these cards are together, or null when they are nothing. */
export function read(list) {
  const cards = [...list].sort(byPower);
  const n = cards.length;
  const r = cards.map(strength);
  const top = n ? power(cards[n - 1]) : 0;
  const is = (kind, value) => ({ kind, value, cards });
  if (n === 1) return is(0, top);
  if (n === 2) return r[0] === r[1] ? is(1, top) : null;
  if (n === 3) return r[0] === r[2] ? is(2, r[0]) : null;
  if (n !== 5) return null;
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  const run = r[4] < TWO && r.every((x, k) => x === r[0] + k);
  if (run && flush) return is(r[4] === TWO - 1 ? 8 : 7, top);
  if (r[0] === r[3] || r[1] === r[4]) return is(FOUR, r[1]);
  if (r[0] === r[1] && r[3] === r[4] && (r[2] === r[1] || r[2] === r[3])) return is(HOUSE, r[2]);
  if (flush) return is(4, top);
  return run ? is(3, top) : null;
}

const isBomb = (t, on) => !!on && on.cards.length < 5 && strength(on.cards[0]) === TWO && t.kind >= FOUR;
export const beats = (t, on, bombs) =>
  !on || (bombs && isBomb(t, on)) || (t.cards.length === on.cards.length && (t.kind > on.kind || (t.kind === on.kind && t.value > on.value)));

// ---------- words ----------

const many = (word) => (word === "Six" ? "Sixes" : `${word}s`);
const word = (value) => WORDS[(value + 1) % 13]; // from strength() back to a rank

/** "Pair of Nines", "Straight to the Jack". */
export function throwText(cards) {
  const t = read(cards);
  const top = strength(t.cards.at(-1));
  return [
    () => cardName(t.cards[0]),
    () => `Pair of ${many(word(top))}`,
    () => `Three ${many(word(top))}`,
    () => `Straight to the ${word(top)}`,
    () => `Flush, ${word(top)} high`,
    () => `Full house, ${many(word(t.value))}`,
    () => `Four ${many(word(t.value))}`,
    () => `Straight flush to the ${word(top)}`,
    () => "Royal flush",
  ][t.kind]();
}

/** "Dita threw a full house", for the chat. */
export const threw = (name, kind) => `${name} threw ${NEED[kind]}`;

/** What you are asked to do now. `stuck`: nothing you hold may be thrown. */
export function askText({ pile, must, stuck }) {
  if (must !== null) return `Start with the ${shortName(must)}.`;
  if (!pile) return "The table is clear. Throw anything.";
  if (stuck) return "Nothing beats that. Pass this one.";
  if (pile.what > 2) return `Beat the ${KINDS[pile.what].toLowerCase()}, or pass.`;
  const text = throwText(pile.cards);
  return `Beat the ${pile.what ? text.replace(/^P/, "p").replace(/^T/, "t") : text}, or pass.`;
}

/**
 * The words on the throw button for the cards you picked, and whether they may go.
 * @param {number[]} picked
 * @param {{pile: {cards: number[]} | null, must: number | null, bombs: boolean, stuck: boolean}} table
 */
export function throwLabel(picked, { pile, must, bombs, stuck }) {
  const no = (text) => ({ ok: false, text });
  if (stuck) return no("Nothing beats it");
  if (!picked.length) return no("Pick cards");
  const t = read(picked);
  if (!t) return no(picked.length === 4 ? "Pick 5 cards" : "Not a hand");
  if (must !== null && !picked.includes(must)) return no(`Use the ${shortName(must)}`);
  const on = pile && read(pile.cards);
  if (beats(t, on, bombs)) return { ok: true, text: `Throw ${t.kind ? NEED[t.kind].replace(/^an? /, "") : `the ${WORDS[picked[0] % 13]}`}` };
  if (t.cards.length !== on.cards.length) return no(`Needs ${on.cards.length} ${on.cards.length > 1 ? "cards" : "card"}`);
  return no("Too low");
}
