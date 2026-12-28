// Seven Lamps, the parts with no DOM and no network (ADR-0033): what the cards are called, every sentence
// the table can say, and how the server's notes change what lies on it. The rules live only on the server
// (backend/src/lamps.ts); nothing here decides who wins what.

export const BOOSTS = ["+2", "+4", "+6", "+8", "+10", "x2"];
export const DRAINS = ["-2", "-4", "-6", "-8", "-10", "d2"];
export const ACTION_IDS = ["lock", "surge", "fuse", "more", "swap", "steal", "toss", "over"];
const ODDS = { u7: 7, l13: 13, z0: 0 };
const NAMES = { u7: "Unlucky 7", l13: "Lucky 13", z0: "Blackout", x2: "Double", d2: "Half", lock: "Lock", surge: "Surge", fuse: "Fuse", more: "One more", swap: "Swap", steal: "Steal", toss: "Discard", over: "Overload" };
const LAMPS = 7;

export const kindOf = (v) => (typeof v === "number" ? "number" : v in ODDS ? "odd" : BOOSTS.includes(v) ? "boost" : DRAINS.includes(v) ? "drain" : ACTION_IDS.includes(v) ? "action" : undefined);
/** The number a card counts as, or undefined. */
export const numberOf = (v) => (typeof v === "number" ? v : ODDS[v]);
export const lampsOf = (cards) => Math.min(LAMPS, cards.filter((c) => numberOf(c.v) !== undefined).length);

/** What a card is called in a sentence: "7", "×2", "−4", "Unlucky 7", "Swap". */
export const label = (v) => (v === "x2" ? "×2" : v === "d2" ? "÷2" : NAMES[v] ?? String(v).replace("-", "−"));
/** Its full name, for a screen reader. */
export const cardName = (v) => {
  const kind = kindOf(v);
  if (kind === "number") return `Number ${v}`;
  return NAMES[v] ?? (kind === "boost" ? `Boost ${v}` : `Drain ${label(v)}`);
};

// ---------- what lies on the table ----------

/**
 * The table as it looked before the notes of the last press: a plain copy that the page changes note by
 * note, so that every card is seen to move. Once the notes are through it equals the snapshot again.
 */
export function tableOf(state) {
  return {
    deck: state.deck,
    last: state.notes.reduce((last, n) => lastAfter(n, last), null),
    storm: state.storm,
    seven: state.notes.findLast((n) => n.kind === "seven")?.player ?? null,
    players: state.players.map((p) => ({
      id: p.id,
      status: p.status,
      points: p.points,
      total: p.total,
      cards: p.cards.map((c) => ({ ...c })),
      locked: p.locked,
      twins: p.twins,
    })),
  };
}

/** The card that lies face up beside the deck. */
function lastAfter(n, last) {
  if (n.kind === "round" || n.kind === "shuffle") return null;
  if (n.kind === "swap" || n.kind === "steal" || n.kind === "toss") return n.kind;
  return n.kind === "draw" || n.kind === "use" || n.kind === "discard" ? n.card : last;
}

/** One note later. Changes `table`. */
export function step(table, n) {
  const at = (id) => table.players.find((p) => p.id === id);
  const p = at(n.player);
  const drop = (from, keys) => (from.cards = from.cards.filter((c) => !keys.includes(c.k)));
  table.last = lastAfter(n, table.last);
  if (n.deck !== undefined) table.deck = n.deck;
  // A Surge is over as soon as anything else happens than its own draws and what they set off.
  if (n.kind === "draw") table.storm = n.why === "surge" || n.why === "over" ? { player: n.player, card: n.why, left: n.left } : null;
  else if (["round", "use", "swap", "steal", "toss", "discard", "bank", "seven"].includes(n.kind)) table.storm = null;

  if (n.kind === "round") {
    table.seven = null;
    for (const q of table.players) Object.assign(q, { cards: [], points: 0, locked: false, twins: [], status: q.status === "out" ? "out" : "in" });
  } else if (n.kind === "draw" && n.k !== undefined) p?.cards.push({ k: n.k, v: n.card });
  else if (n.kind === "blown" && p) Object.assign(p, { status: "blown", locked: false, twins: n.keys });
  else if (n.kind === "saved" && p) drop(p, [n.keys[1], n.fuse]);
  else if (n.kind === "wipe" && p) drop(p, n.keys);
  else if (n.kind === "bank" && p) Object.assign(p, { status: "banked", locked: n.why === "lock" });
  else if (n.kind === "use" && n.k !== undefined) at(n.target)?.cards.push({ k: n.k, v: n.card });
  else if (n.kind === "swap") {
    for (const [here, there] of [[n.a, n.b], [n.b, n.a]]) {
      const hand = at(here.player);
      if (hand) hand.cards = hand.cards.map((c) => (c.k === here.k ? { k: there.k, v: there.v } : c));
    }
  } else if (n.kind === "steal") {
    if (at(n.from.player)) drop(at(n.from.player), [n.from.k]);
    p?.cards.push({ k: n.from.k, v: n.from.v });
  } else if (n.kind === "toss" && at(n.from.player)) drop(at(n.from.player), [n.from.k]);
  else if (n.kind === "seven") table.seven = n.player;
  for (const [id, points] of Object.entries(n.now ?? {})) if (at(id)) at(id).points = points;
  return table;
}

// ---------- words ----------

/** Who is who for the reader: `name(id)` gives a nickname, `you` is the reader's seat. */
const people = (name, you) => ({
  me: (id) => id === you,
  Who: (id) => (id === you ? "You" : name(id)),
  who: (id) => (id === you ? "you" : name(id)),
  whose: (id) => (id === you ? "your" : `${name(id)}’s`),
  Whose: (id) => (id === you ? "Your" : `${name(id)}’s`),
});
const lineOf = (text, bad = false) => ({ text, bad });

/** A line for the chat about what happened, or null when it is not worth one. */
export function noteLine(n, name, you) {
  const { me, Who, who, whose, Whose } = people(name, you);
  switch (n.kind) {
    case "round":
      return lineOf(me(n.player) ? "You deal this round" : `${name(n.player)} deals this round`);
    case "shuffle":
      return lineOf("Deck empty. The used cards are shuffled back in.");
    case "wait":
      return lineOf(`${label(n.card)} waits until the draws are over`);
    case "blown":
      return lineOf(`A second ${n.card} blew ${whose(n.player)} fuse`, true);
    case "saved":
      return lineOf(`${Whose(n.player)} fuse stopped a second ${n.card}`);
    case "wipe":
      return n.keys.length ? lineOf(`Unlucky 7 wiped ${whose(n.player)} cards`, me(n.player)) : null;
    case "bank":
      if (n.why === "lock") return null; // the Lock has its own line
      return lineOf(n.why === "late" ? `Time ran out: ${who(n.player)} banked ${n.points}` : `${Who(n.player)} banked ${n.points}`);
    case "use":
      if (n.card === "fuse") return lineOf(`${Who(n.player)} passed a fuse to ${who(n.target)}`);
      return lineOf(`${Who(n.player)} used ${label(n.card)} on ${n.player === n.target ? (me(n.player) ? "yourself" : "themselves") : who(n.target)}`, me(n.target) && !me(n.player));
    case "swap":
      return lineOf(`${Who(n.player)} swapped ${label(n.a.v)} and ${label(n.b.v)}`);
    case "steal":
      return lineOf(`${Who(n.player)} stole ${label(n.from.v)} from ${who(n.from.player)}`, me(n.from.player));
    case "toss":
      return lineOf(`${Who(n.player)} threw away ${n.from.player === n.player ? (me(n.player) ? "your own" : "their own") : whose(n.from.player)} ${label(n.from.v)}`, me(n.from.player) && !me(n.player));
    case "discard":
      if (n.why === "late") return lineOf(`Time ran out: ${label(n.card)} is thrown away`);
      return n.why === "left" ? null : lineOf(`Nobody can take ${label(n.card)}. It is thrown away.`);
    case "seven":
      return lineOf(`${Who(n.player)} lit all seven lamps`);
    default:
      return null; // a plain draw is seen, not told
  }
}

const said = (title, detail = "", tone = "plain") => ({ title, detail, tone });
const toGo = (left) => (left > 1 ? `${left} cards to go.` : left === 1 ? "One card to go." : "Last card.");

/** The big words in the middle while a note plays, or null to leave what is there. */
export function noteHead(n, name, you) {
  const { me, Who, who, whose, Whose } = people(name, you);
  const mine = me(n.player);
  switch (n.kind) {
    case "round":
      return said("Dealing", "One card each.");
    case "draw":
      if (n.k === undefined) return n.why === "surge" || n.why === "over" ? said(`${label(n.why)} on ${who(n.player)}`, `${label(n.card)} waits.`, n.why) : said(`${Who(n.player)} drew ${label(n.card)}`);
      if (n.card === "fuse" && mine) return said("You have a fuse", "It covers your next repeat.", "lamp");
      if (n.card === "u7") return said("Unlucky 7", `${mine ? "You keep" : `${name(n.player)} keeps`} only the 7.`, "u7");
      if (n.card === "l13") return said("Lucky 13", `${Who(n.player)} may hold two 13s.`, "lamp");
      if (n.card === "z0") return said("Blackout", `${mine ? "You need" : `${name(n.player)} needs`} all seven, or it is zero.`, "z0");
      return n.why === "surge" || n.why === "over" ? said(`${label(n.why)} on ${who(n.player)}`, toGo(n.left), n.why) : null;
    case "blown":
      return mine ? said("Fuse blown!", `A second ${n.card}. No points this round.`, "bad") : said(`${Whose(n.player)} fuse blew`, `A second ${n.card}. No points this round.`, "bad");
    case "saved":
      return said(mine ? "Fuse saved you" : `${Whose(n.player)} fuse held`, `The second ${n.card} was thrown away.`, "lamp");
    case "bank":
      if (n.why === "lock") return null;
      return said(`${Who(n.player)} banked ${n.points}`, mine ? "You sit out until the round ends." : "", "ok");
    case "use": {
      const after = n.now?.[n.target] ?? n.was;
      if (n.card === "lock") return said(me(n.target) ? `Locked at ${after}` : `${name(n.target)} is locked`, me(n.target) ? "Points banked, no more cards this round." : `${after} points banked, no more cards.`, "lock");
      if (n.card === "surge") return said(`Surge on ${who(n.target)}`, "Three cards, one after another.", "surge");
      if (n.card === "over") return said(`Overload on ${who(n.target)}`, "Four cards, one after another.", "over");
      if (n.card === "more") return said(`One more for ${who(n.target)}`, "One card, then stop.", "more");
      if (n.card === "fuse") return said(`A fuse for ${who(n.target)}`, `It covers ${me(n.target) ? "your" : "their"} next repeat.`, "lamp");
      return said(`${label(n.card)} for ${who(n.target)}`, `Round points go from ${n.was} to ${after}.`, "bad");
    }
    case "swap":
      return said("Swap", `${Who(n.player)} swapped ${label(n.a.v)} and ${label(n.b.v)}.`, "swap");
    case "steal":
      return said("Steal", `${Who(n.player)} stole ${label(n.from.v)} from ${who(n.from.player)}.`, "steal");
    case "toss":
      return said("Discard", `${Who(n.player)} threw away ${n.from.player === n.player ? (mine ? "your own" : "their own") : whose(n.from.player)} ${label(n.from.v)}.`);
    case "discard":
      return said(label(n.card), n.why === "late" ? "Time ran out, so it is thrown away." : n.why === "left" ? "It is thrown away." : "Nobody can take it. It is thrown away.");
    case "seven":
      return said(mine ? "Seven lamps!" : `${name(n.player)} lit all seven`, "The round ends for everyone.", "lamp");
    default:
      return null;
  }
}

/** What the player has to decide with this card. `first` is the card already chosen for a swap. */
export function askFor(card, first = null) {
  if (card === "swap") return first ? `Trade the ${label(first.v)} for a card from another player.` : "Tap the first card.";
  const drain = kindOf(card) === "drain" && card !== "d2";
  return drain
    ? `Who loses ${-Number(card)} points?`
    : {
        lock: "Who has to bank right now?",
        surge: "Who has to draw three cards?",
        over: "Who has to draw four? Banked players too.",
        more: "Who draws one more, then has to stop?",
        fuse: "You can hold one. Who gets this one?",
        d2: "Whose numbers are cut in half?",
        steal: "Tap a card to take it.",
        toss: "Tap any card to throw it away.",
      }[card];
}

/** The big words while the table waits for somebody. */
export function headline(state, first = null) {
  const name = (id) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  const mine = state.players.find((p) => p.id === state.you);
  const { pick } = state;
  if (pick?.by === state.you) return said(`You drew ${label(pick.card)}`, askFor(pick.card, first), "lamp");
  if (pick) return said(`${name(pick.by)} drew ${label(pick.card)}`, pick.kind === "player" ? "Who will get it?" : pick.kind === "swap" ? "Which two cards will trade places?" : "Which card will it be?");
  if (state.turn === state.you) {
    if (mine.cards.some((c) => c.v === "z0")) return said("Your turn", "Blackout: light all seven or score zero.", "lamp");
    return said("Your turn", mine.canBank ? "Draw again, or bank what you have." : "Nothing to bank yet, so draw one.", "lamp");
  }
  if (!state.turn) return said("Dealing");
  const sitting = { blown: "Your fuse is blown. No points this round.", banked: `You banked ${mine?.points}. Watch the others.` }[mine?.status];
  return said(`${name(state.turn)}’s turn`, sitting ?? "Will they push their luck?");
}

const plural = (n) => `${n} ${n === 1 ? "lamp" : "lamps"}`;
/** What choosing this player would mean: "33 → 25" for a drain, how they stand for the rest. */
export function preview(card, target, cards) {
  if (kindOf(card) === "drain") return { text: `${target.now} → ${target.then}`, spoken: `from ${target.now} to ${target.then} points` };
  const text = `${plural(lampsOf(cards))}, ${target.now}`;
  return { text, spoken: `${text} points` };
}

/** The pill under a player: a few words and their tone. `tail` is left out where there is no room. */
export function pillOf(p, storm, connected = true) {
  const n = lampsOf(p.cards);
  if (!connected) return { text: "Away", tone: "off" };
  if (p.status === "out") return { text: "Left", tone: "off" };
  if (storm?.player === p.id && p.status !== "blown") return { text: `${label(storm.card)}, ${storm.left} to go`, tone: "surge" };
  if (p.status === "blown") return { text: "Fuse blown", tone: "bad" };
  if (p.status === "banked") return p.locked ? { text: `Locked ${p.points}`, tone: "lock" } : { text: `Banked ${p.points}`, tone: "ok" };
  if (n < LAMPS && p.cards.some((c) => c.v === "z0")) return { text: `${n} of 7`, tail: " or zero", tone: "z0" };
  return { text: `${n} of 7`, tail: " lamps", tone: "lamp" };
}

/** How a buddy feels about its hand. Nervous: more than a fifth of the full deck would repeat a number. */
export function moodOf(p) {
  if (p.status === "blown") return "blown";
  if (p.status === "banked" || lampsOf(p.cards) >= LAMPS) return "happy";
  if (p.status !== "in" || p.cards.some((c) => c.v === "fuse")) return "calm";
  const copies = [...new Set(p.cards.map((c) => numberOf(c.v)).filter((n) => n !== undefined))].reduce((sum, n) => sum + n, 0);
  return copies > 25 ? "nervous" : "calm";
}

// ---------- the practice hand in "How to play" (ADR-0028) ----------
// Numbers only: nothing is counted and nothing is sent anywhere. The real game is dealt and judged by the
// server.

/** The number cards still in a practice deck: n copies of n, one 0, minus those in the hand. */
function practiceDeck(hand) {
  const deck = [0];
  for (let n = 1; n <= 13; n++) deck.push(...Array(n).fill(n));
  for (const card of hand) deck.splice(deck.indexOf(card), 1);
  return deck;
}

/** The hand with one more card on it. `random` returns [0, 1). */
export function practiceDraw(hand, random = Math.random) {
  const deck = practiceDeck(hand);
  return [...hand, deck[Math.floor(random() * deck.length)]];
}

export function practiceStatus(hand) {
  if (new Set(hand).size < hand.length) return "blown";
  return hand.length >= LAMPS ? "seven" : "playing";
}

/** The chance, from 0 to 1, that the next card is one already held. */
export function practiceRisk(hand) {
  const deck = practiceDeck(hand);
  return deck.filter((card) => hand.includes(card)).length / deck.length;
}
