// Seven Lamps, the parts with no DOM and no network (ADR-0027): card and buddy drawings (all original
// line art, ADR-0019), the words for what happened at the table, and the event stream parser.
// The rules themselves live only on the server.

const NUMBER_ART = [
  "M15 9a5 5 0 1 0 10 0a5 5 0 1 0-10 0",
  "M20 2v14M16 5l4-3",
  "M4 7q4-5 8 0t8 0t8 0t8 0M4 13q4-5 8 0t8 0t8 0t8 0",
  "M3 16l9-11 6 7 6-10 13 14z",
  "M12 16a8 8 0 0 1 16 0M20 2v3M9 6l2 2M31 6l-2 2M4 16h32",
  "M20 16V2M20 16L9 5M20 16L31 5M20 16L3 12M20 16l17-4",
  "M3 16h34M6 16V8h6v8M16 16V3h7v13M27 16v-6h7v6",
  "M20 1l2.5 5.5 6 .7-4.5 4 1.3 6-5.3-3-5.3 3 1.3-6-4.5-4 6-.7z",
  "M14 9a6 6 0 1 0 12 0a6 6 0 1 0-12 0M6 13c4 2 24-5 28-9",
  "M5 16h7v-4h7V8h7V4h9",
  "M9 4l5 5-5 5-5-5zM20 4l5 5-5 5-5-5zM31 4l5 5-5 5-5-5z",
  "M23 1l-10 9h6l-3 7 11-10h-6z",
  "M7 16V4l7 6 6-8 6 8 7-6v12z",
];
const BOOST_ART = NUMBER_ART[5];

export const ACTIONS = {
  lock: { name: "Lock", art: "M13 8h14v9H13zM16 8V5a4 4 0 0 1 8 0v3", ask: "Who has to bank right now?" },
  surge: { name: "Surge", art: "M23 1l-10 9h6l-3 7 11-10h-6z", ask: "Who has to draw three cards?" },
  fuse: { name: "Spare fuse", art: "M4 9h8l3-6 5 12 5-12 3 6h8", ask: "Who gets the spare fuse?" },
};

/** What to draw for a card: a number, a boost ("+4", "x2") or an action. */
export function cardInfo(card) {
  if (typeof card === "number") return { tone: String(card), label: String(card), corner: String(card), art: NUMBER_ART[card], name: `Number ${card}` };
  const action = ACTIONS[card];
  if (action) return { tone: card, label: card === "fuse" ? "FUSE" : action.name.toUpperCase(), corner: "", art: action.art, name: action.name };
  const label = card === "x2" ? "×2" : card;
  return { tone: "boost", label, corner: label, art: BOOST_ART, name: card === "x2" ? "Double" : `Boost ${card}` };
}

/** Eight original characters. Index 0-7 is what the server stores. */
export const BUDDIES = [
  { name: "Coral", color: "#ff6a3d", body: "M24 5a19 19 0 1 1 0 38a19 19 0 1 1 0-38z" },
  { name: "Teal", color: "#2ec4b6", body: "M24 3l18 10v22L24 45 6 35V13z" },
  { name: "Violet", color: "#a99bff", body: "M13 6h22a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z" },
  { name: "Amber", color: "#f2a93b", body: "M20 7a5 5 0 0 1 8 0l16 27a5 5 0 0 1-4 8H8a5 5 0 0 1-4-8z" },
  { name: "Sky", color: "#5cc8f0", body: "M24 3l21 21-21 21L3 24z" },
  { name: "Orchid", color: "#eaa2ee", body: "M24 4c10 12 17 18 17 26a17 14 0 0 1-34 0c0-8 7-14 17-26z" },
  { name: "Lime", color: "#a7d84a", body: "M8 8h32v18c0 9-8 15-16 18C16 41 8 35 8 26z" },
  { name: "Rose", color: "#ff8d98", body: "M15 6h18a15 15 0 0 1 0 36H15a15 15 0 0 1 0-36z" },
];

export const FACES = {
  calm: "M18 22v3M30 22v3M19 31q5 4 10 0",
  happy: "M15 24q3-4 6 0M27 24q3-4 6 0M17 29q7 9 14 0",
  blown: "M15 21l6 6M21 21l-6 6M27 21l6 6M33 21l-6 6M18 35q6-6 12 0",
};

export const faceOf = (status) => (status === "blown" ? "blown" : status === "banked" ? "happy" : "calm");

/** One line about one event. `name(id)` gives a nickname; `you` is the reader's seat id. */
export function noteLine(note, name, you) {
  const me = note.player === you;
  const who = me ? "You" : name(note.player);
  switch (note.kind) {
    case "draw": {
      const card = cardInfo(note.card);
      const what = typeof note.card === "number" || card.tone === "boost" ? card.label : card.name;
      return `${who} drew ${typeof note.card === "number" ? "a " : ""}${what}`;
    }
    case "blown":
      return `A second ${note.card}. ${me ? "Your" : `${who}’s`} fuse blew`;
    case "saved":
      return `${me ? "Your" : `${who}’s`} spare fuse took a second ${note.card}`;
    case "bank":
      return `${who} banked ${note.points}`;
    case "seven":
      return `${who} lit all seven lamps!`;
    case "discard":
      return `Nobody could take the ${ACTIONS[note.card].name}, so it was thrown away`;
    case "action": {
      const to = note.target === note.player ? (me ? "yourself" : "themself") : note.target === you ? "you" : name(note.target);
      if (note.card === "lock") return `${who} locked ${to}`;
      if (note.card === "surge") return `${who} surged ${to}`;
      return `${who} gave ${to} a spare fuse`;
    }
    default:
      return "";
  }
}

/** The big words in the middle of the table. */
export function headline(state) {
  const name = (id) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  const mine = state.players.find((p) => p.id === state.you);
  const last = state.notes.at(-1);
  const detail = last ? noteLine(last, name, state.you) : "Cards are dealt.";
  const pick = state.pick;
  if (pick) {
    const card = ACTIONS[pick.card].name;
    if (pick.by === state.you) return { title: `You drew ${card === "Spare fuse" ? "another fuse" : `a ${card}`}`, detail: ACTIONS[pick.card].ask, tone: "lamp" };
    return { title: `${name(pick.by)} is aiming a ${card}`, detail, tone: "plain" };
  }
  if (state.turn === state.you) return { title: "Your turn", detail, tone: "lamp" };
  if (mine?.status === "blown") return { title: "Fuse blown!", detail: "No points this round.", tone: "bad" };
  if (mine?.status === "banked") return { title: `Banked ${mine.points}`, detail, tone: "ok" };
  return { title: state.turn ? `${name(state.turn)}’s turn` : "Dealing", detail, tone: "plain" };
}

// The practice hand in "How to play" (ADR-0028): numbers only, nothing is counted and nothing is sent
// anywhere. The real game is dealt and judged by the server.

/** The number cards still in a practice deck: n copies of n, one 0, minus those in the hand. */
function practiceDeck(hand) {
  const deck = [0];
  for (let n = 1; n <= 12; n++) deck.push(...Array(n).fill(n));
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
  return hand.length >= 7 ? "seven" : "playing";
}

/** The chance, from 0 to 1, that the next card is one already held. */
export function practiceRisk(hand) {
  const deck = practiceDeck(hand);
  return deck.filter((card) => hand.includes(card)).length / deck.length;
}

/** Cut a text/event-stream buffer into its events. Comment lines (pings) carry nothing. */
export function parseEvents(buffer) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop();
  const events = [];
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (!data) continue;
    try {
      events.push(JSON.parse(data));
    } catch {
      /* a broken event: the next snapshot replaces whatever it said */
    }
  }
  return { events, rest };
}

/** "k7q-4md" → "K7Q4MD", and back to "K7Q-4MD" for people. */
export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const showCode = (s) => (cleanCode(s).length > 3 ? `${cleanCode(s).slice(0, 3)}-${cleanCode(s).slice(3)}` : cleanCode(s));
