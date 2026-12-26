// The arcade page (ADR-0027): join or create a room, then draw what the server says is on the table.
// This module decides nothing about the game. Names and chat text only ever reach the DOM as text.
// The board games and Wolf Moon draw their own tables (tycoon.js, ludo.js, wolf.js).

import { el, getJson, logout, request } from "./api.js";
import { buddy, cardNode, gameBox } from "./arcade-art.js";
import { ACTIONS, BUDDIES, cleanCode, faceOf, headline, noteLine, parseEvents, showCode } from "./arcade-cards.js";
import { blown, clear, coins, confetti, fireworks, lamp, ring, sparks, zap } from "./fx.js";
import { duck, music, sfx } from "./game-audio.js";
import { openRules } from "./how-to-play.js";
import { wireLoginLinks } from "./login-form.js";
import { createLudo, ludoBoard, ludoBox, ludoLine, ludoStandings } from "./ludo.js";
import { COLOURS, COLOUR_NAMES, ludoPawn } from "./ludo-board.js";
import * as settings from "./settings.js";
import { follow, toast } from "./toast.js";
import { celebrate, createTycoon, standings } from "./tycoon.js";
import { PLAYER_COLORS } from "./tycoon-board.js";
import { board3d, pawn, tycoonBox } from "./tycoon-view.js";
import { sheet } from "./ui.js";
import { createVoice } from "./voice.js";
import { createWolf, mixLine, wolfBox } from "./wolf.js";
import "./zoom-guard.js";

settings.applyDocumentPrefs();
wireLoginLinks();

const SEAT_KEY = "qikade:arcade";
const $ = (id) => document.getElementById(id);

let seat = null; // { code, token } for this tab
let state = null; // the last snapshot
let stream = null; // AbortController of the live connection
let deadline = 0;
let ticking = 0;
let lastSeq = 0;
let unread = 0;
let handKeys = new Set();
const bubbles = new Map(); // seat id -> { text, timer }

const ERRORS = {
  no_room: "No room has that code. Check it with your host.",
  already_started: "That game has already started.",
  room_full: "That room is full.",
  name_taken: "Someone in that room already uses that nickname.",
  bad_name: "Pick a nickname.",
  too_many_rooms: "You already have several rooms open. Close one first.",
  arcade_full: "The arcade is full right now. Try again soon.",
  slow_down: "Slow down a little.",
  no_money: "You do not have enough money for that.",
  bad_trade: "That trade is not possible any more.",
  too_many_offers: "That is enough offers for one turn.",
  build_evenly: "Build and sell evenly across the colour.",
  bid_too_low: "Someone has bid more already.",
  colour_taken: "Someone already has that colour.",
  need_players: "There are not enough players yet.",
  twice_in_a_row: "You guarded them last night. Pick someone else.",
  night_quiet: "The village is asleep. Talk when day breaks.",
};
const explain = (status, code) => ERRORS[code] || (status === 429 ? "Too many tries. Wait a minute." : "That did not work. Try again.");

// ---------- drawing ----------

const handCards = (p) => [...p.numbers, ...p.boosts, ...(p.fuse ? ["fuse"] : [])];

for (const holder of document.querySelectorAll("[data-bulbs]")) {
  const n = Number(holder.dataset.bulbs);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const bulb = el("i");
    bulb.style.left = `${50 + 50 * Math.cos(a)}%`;
    bulb.style.top = `${50 + 50 * Math.sin(a)}%`;
    holder.append(bulb);
  }
}

// ---------- the shelf and the game's dialog ----------

const GAMES = {
  lamps: {
    title: "Seven Lamps",
    lead: "Draw or bank. A repeated number loses the round.",
    about: "Push your luck: draw for more points, but never the same number twice.",
    chips: ["2 to 8 players", "Table chat"],
    box: gameBox,
  },
  tycoon: {
    title: "World Tycoon",
    lead: "Buy cities, build on them, and be the last one with money.",
    about: "Buy cities, build houses and hotels on a 3D board, and be the last one with money.",
    chips: ["2 to 6 players", "3D board", "Table chat"],
    box: tycoonBox,
  },
  ludo: {
    title: "Ludo",
    lead: "Roll a six to get out, and race your pawns home.",
    about: "Roll a six to get out, race round the board, and send your friends back home on the way.",
    chips: ["2 to 4 players", "3D board", "Table chat"],
    box: ludoBox,
  },
  wolf: {
    title: "Wolf Moon",
    lead: "Find the wolves before they outnumber the village.",
    about: "Hidden roles. By day the village votes a suspect out; by night the wolves take one player.",
    chips: ["5 to 12 players", "Village chat"],
    box: wolfBox,
  },
};
let selected = "lamps";

function select(id) {
  selected = id;
  const g = GAMES[id];
  for (const key of Object.keys(GAMES)) {
    $(`box-${key}`).setAttribute("aria-pressed", String(key === id));
  }
  $("info-title").textContent = g.title;
  $("info-text").textContent = g.about;
  $("info-chips").replaceChildren(...g.chips.map((c) => el("li", {}, c)));
}
for (const [id, g] of Object.entries(GAMES)) {
  $(`box-${id}`).append(g.box());
  // The first tap picks a box off the shelf, the next one opens it.
  $(`box-${id}`).addEventListener("click", () => (selected === id ? openGame() : select(id)));
}
select(selected);

const member = document.body.hasAttribute("data-member");
const game = $("game");

let chosen = Number(settings.get("arcade.buddy")) || 0;
function showBuddies() {
  [...$("buddies").children].forEach((b, i) => {
    b.setAttribute("aria-checked", String(i === chosen));
    b.tabIndex = i === chosen ? 0 : -1;
    b.replaceChildren(buddy(i, i === chosen ? "happy" : "calm"));
  });
}
$("buddies").append(
  ...BUDDIES.map((b, i) => el("button", { type: "button", role: "radio", "aria-label": b.name, onclick: () => ((chosen = i), showBuddies()) })),
);
$("buddies").addEventListener("keydown", (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  chosen = (chosen + step + BUDDIES.length) % BUDDIES.length;
  showBuddies();
  $("buddies").children[chosen].focus();
});
showBuddies();

/** With a code in hand, joining is the main thing to do; without one, creating a room is. */
function weigh() {
  const invited = cleanCode($("code").value).length === 6;
  $("join").className = `key small ${invited ? "go" : "quiet"}`;
  $("create").className = `key ${invited ? "quiet" : "go"}`;
}

function openGame(code = "") {
  if (seat) return;
  const g = GAMES[selected];
  // With an invite code, the room already knows which game it is.
  const invited = cleanCode(code).length === 6;
  $("game-title").textContent = invited ? "Join a room" : g.title;
  $("game-lead").textContent = invited ? "Your friend’s room has the game ready." : g.lead;
  $("game-rules").hidden = invited;
  $("game-box").replaceChildren(g.box());
  $("nick").value = settings.get("arcade.name");
  $("code").value = showCode(code);
  $("join-error").textContent = "";
  weigh();
  if (!game.open) game.showModal();
  follow();
  if (code && !$("nick").value) $("nick").focus();
}

$("code").addEventListener("input", () => (($("join-error").textContent = ""), weigh()));
$("play").addEventListener("click", () => openGame());
$("game-close").addEventListener("click", () => game.close());
game.addEventListener("click", (e) => e.target === game && game.close()); // a click beside it
$("bar-form").addEventListener("submit", (e) => {
  e.preventDefault();
  openGame($("bar-code").value);
});

const rules = (play, label, id = selected) => openRules({ play, label, game: id });
$("shelf-rules").addEventListener("click", () => rules(() => openGame(), "Play now"));
$("game-rules").addEventListener("click", () => rules(() => {}, "Play now"));
$("rules-btn").addEventListener("click", () => rules(() => {}, "Back to the table", state?.game));

async function enter(url) {
  const name = $("nick").value.trim();
  if (!name) {
    $("join-error").textContent = ERRORS.bad_name;
    $("nick").focus();
    return;
  }
  settings.set("arcade.name", name);
  settings.set("arcade.buddy", chosen);
  $("join-error").textContent = "";
  try {
    const json = { name, buddy: chosen };
    if (url.endsWith("/rooms")) json.game = selected;
    const res = await request(url, { method: "POST", json, redirectOn401: false });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return void ($("join-error").textContent = explain(res.status, body.error));
    sit({ code: body.code, token: body.token });
  } catch {
    $("join-error").textContent = "The server could not be reached.";
  }
}

$("join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const code = cleanCode($("code").value);
  // Enter in the nickname field with no code means "a new room".
  if (!code) return void enter("/api/arcade/rooms");
  if (code.length !== 6) {
    $("join-error").textContent = "An invite code has six letters and digits.";
    return void $("code").focus();
  }
  enter(`/api/arcade/rooms/${code}/join`);
});
$("create").addEventListener("click", () => enter("/api/arcade/rooms"));

// A signed-in visitor gets the account button the shelf has, with the little it needs here.
if (member) {
  $("account").hidden = false;
  $("account").addEventListener("click", async () => {
    const me = await getJson("/api/auth/me").catch(() => null);
    const d = sheet(
      { class: "menu", "aria-label": "Account" },
      el("p", { class: "who" }, el("span", {}, "Signed in as ", el("b", {}, me?.username ?? "…"))),
      el("button", { type: "button", onclick: () => location.assign("/") }, "Console shelves"),
      el("button", { type: "button", onclick: () => (d.close(), logout()) }, "Sign out"),
    );
  });
}

// ---------- the seat and the live stream ----------

function remember(value) {
  try {
    if (value) sessionStorage.setItem(SEAT_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SEAT_KEY);
  } catch {
    /* storage off: a reload just loses the seat */
  }
}

function sit(value) {
  seat = value;
  remember(value);
  if (game.open) game.close();
  history.replaceState(null, "", "/arcade");
  $("chat-log").replaceChildren();
  connect();
}

/** Back to the front of the arcade. */
function stand(message = "") {
  stream?.abort();
  stream = null;
  seat = state = null;
  remember(null);
  lastSeq = 0;
  handKeys = new Set();
  bubbles.clear();
  tycoon.reset();
  ludo.reset();
  wolf.reset();
  chatAs(PLAIN_CHAT);
  clear();
  music(null);
  voice.reset();
  setDeadline(null);
  setUnread(0);
  openChat(false);
  render();
  if (message) toast(message, { tone: "bad" });
}

async function connect() {
  stream?.abort();
  const mine = new AbortController();
  stream = mine;
  const token = seat.token;
  let wait = 500;
  while (stream === mine) {
    // A server that says nothing for longer than two pings is gone, whatever the socket claims.
    const attempt = new AbortController();
    const cancel = () => attempt.abort();
    mine.signal.addEventListener("abort", cancel, { once: true });
    let quiet = 0;
    const alive = () => (clearTimeout(quiet), (quiet = setTimeout(cancel, 45_000)));
    try {
      alive();
      const res = await fetch(`/api/arcade/rooms/${seat.code}/events`, { headers: { "x-arcade-token": token }, cache: "no-store", signal: attempt.signal });
      if (res.status === 401) return stand("That room has closed.");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stream !== mine) break;
        alive();
        const parsed = parseEvents(buffer + value);
        buffer = parsed.rest;
        for (const event of parsed.events) receive(event);
        wait = 500;
      }
    } catch {
      /* fall through to the retry */
    } finally {
      clearTimeout(quiet);
      mine.signal.removeEventListener("abort", cancel);
    }
    if (stream !== mine) return;
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 2, 8000);
  }
}

function receive(event) {
  if (!seat) return;
  if (event.type === "state") {
    const first = !state;
    const before = state;
    state = event;
    setDeadline(event.msLeft);
    if (voice.room(state)) toast(MIC_CLOSED[state.talk ?? "quiet"]);
    if (state.phase === "lobby" && before && before.phase !== "lobby") clear(); // a new game: a clear table
    const fresh = state.game === "lamps" ? feed(first) : [];
    render();
    const won = before?.phase === "playing" && state.phase === "gameOver";
    if (state.game === "tycoon") {
      if (state.phase === "playing") tycoon.show(state);
      else tycoon.reset();
      if (won) celebrate();
    } else if (state.game === "ludo") {
      if (state.phase === "playing") {
        logLudo(first);
        ludo.show(state);
      } else {
        if (state.phase === "gameOver") logLudo(first);
        ludo.reset();
        if (won) ludo.finish();
      }
    } else if (state.game === "wolf") {
      if (state.phase === "lobby") {
        wolf.reset();
        chatAs(PLAIN_CHAT);
        music(wolf.theme());
      } else wolf.show(state);
    } else {
      effects(fresh, before);
      if (won) celebrate();
    }
  } else if (event.type === "voice") {
    voice.hear(event.from, event.audio);
  } else if (event.type === "history") {
    $("chat-log").replaceChildren();
    for (const m of event.messages) addMessage(m);
  } else if (event.type === "chat") {
    addMessage(event.message);
    const from = event.message.from;
    if (from !== state?.you) {
      sfx.chat();
      if (!chatVisible()) setUnread(unread + 1);
      clearTimeout(bubbles.get(from)?.timer);
      bubbles.set(from, { text: event.message.text, timer: setTimeout(() => (bubbles.delete(from), render()), 6000) });
      render();
    }
  } else if (event.type === "replaced") {
    stand("This seat was opened in another tab.");
  }
}

async function send(kind, body) {
  if (!seat) return;
  try {
    const res = await request(`/api/arcade/rooms/${seat.code}/${kind}`, { method: "POST", json: body, headers: { "x-arcade-token": seat.token }, redirectOn401: false });
    if (res.ok) return true;
    const { error } = await res.json().catch(() => ({}));
    if (error === "not_seated") stand("That room has closed.");
    // A late press (the turn already moved on) needs no message: the table shows why.
    else if (res.status !== 409 || ERRORS[error]) toast(explain(res.status, error), { tone: "bad" });
  } catch {
    toast("The server could not be reached.", { tone: "bad" });
  }
  return false;
}
const act = (type, value) => send("action", value === undefined ? { type } : { type, value });

$("leave").addEventListener("click", async () => {
  stream?.abort();
  stream = null; // or the live loop would take the abort for a lost connection and come back
  await act("leave");
  stand();
});
$("draw").addEventListener("click", () => act("draw"));
$("bank").addEventListener("click", () => act("bank"));
$("start").addEventListener("click", () => act("start"));
$("next").addEventListener("click", () => act(state.phase === "gameOver" ? "again" : "next"));
const tycoon = createTycoon({ act, bubble: (id) => bubble(id) });
const ludo = createLudo({ act, bubble: (id) => bubble(id) });
const wolf = createWolf({ act, bubble: (id) => bubble(id), log: (text, bad) => addEvent(text, bad), chatAs: (mode) => chatAs(mode) });

let ludoSeq = 0;
/** Sent home, got home, won: the moments worth a line in the chat. */
function logLudo(first) {
  const name = (id) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  if ((state.notes.at(-1)?.seq ?? 0) < ludoSeq) ludoSeq = 0; // a new game counts from one again
  for (const note of state.notes) {
    if (note.seq <= ludoSeq) continue;
    ludoSeq = note.seq;
    if (!first && ["capture", "home", "win"].includes(note.kind)) addEvent(ludoLine(note, name, state.you), note.kind === "capture" && note.victim === state.you);
  }
}

/** The host's choice in the lobby: a score to reach, how long the game is, or who is dealt. */
function choices(game) {
  const holder = $("targets");
  if (holder.dataset.game === game) return;
  holder.dataset.game = game;
  const many = game === "wolf"; // any number of special roles may be on at once
  const list =
    game === "wolf"
      ? [["special", "seer", "Seer"], ["special", "guard", "Guard"], ["special", "hunter", "Hunter"]]
      : game === "lamps"
        ? [100, 200, 300].map((n) => ["target", n, String(n)])
        : [["mode", "classic", "Classic"], ["mode", "quick", "Quick"]];
  $("target-label").textContent = { wolf: "Special roles", lamps: "Play to" }[game] ?? "How long";
  holder.setAttribute("role", many ? "group" : "radiogroup");
  holder.replaceChildren(...list.map(([type, value, label]) => el("button", { type: "button", ...(!many && { role: "radio" }), "data-value": value, onclick: () => act(type, value) }, label)));
}

// ---------- voice (ADR-0032) ----------

/** Why the microphone closed itself: who would have heard it is not who did a moment ago. */
const MIC_CLOSED = {
  quiet: "Mic off: the village is asleep.",
  all: "Mic off: everyone can hear again. Tap the mic to talk.",
  pack: "Mic off. Tap it again to talk to the pack only.",
  dead: "Mic off. You are out: tap it to talk with the others who are out.",
};

const voice = createVoice({
  post: (channel, audio) =>
    // Not send(): a piece that comes too late is refused, and that is nothing to tell the player.
    seat && request(`/api/arcade/rooms/${seat.code}/voice`, { method: "POST", json: { channel, audio }, headers: { "x-arcade-token": seat.token }, redirectOn401: false }),
  changed: () => drawVoice(),
  failed: (why) => toast(why, { tone: "bad" }),
});
$("mic-btn").addEventListener("click", () => voice.toggle());
for (const b of $("voice-set").children) b.addEventListener("click", () => act("voice", b.dataset.value === "on"));

function drawVoice() {
  const button = $("mic-btn");
  button.hidden = !(state?.voice && viewFor() !== "home");
  const live = voice.mic === "on";
  button.setAttribute("aria-pressed", String(voice.mic !== "off"));
  button.classList.toggle("sending", voice.sending);
  button.disabled = !state?.talk;
  button.title = !state?.talk ? "The village is asleep" : live && state.talk === "pack" ? "Only the wolves hear you" : "";
  $("mic-label").textContent = voice.mic === "starting" ? "Mic…" : !live ? "Mic off" : state?.talk === "pack" ? "Pack mic" : "Mic on";

  const names = voice.talking.map((id) => state?.players.find((p) => p.id === id)?.name).filter(Boolean);
  $("talking").hidden = !names.length;
  $("talking").textContent = names.length ? `${names.join(", ")} ${names.length === 1 ? "is" : "are"} talking` : "";
  duck(voice.mic === "on" || names.length > 0);
}

/** The host's switch in the lobby, and what it means for everyone else. */
function drawVoiceChoice(host) {
  const hosting = state.host === state.you;
  for (const b of $("voice-set").children) {
    b.setAttribute("aria-checked", String((b.dataset.value === "on") === state.voice));
    b.disabled = !hosting;
  }
  const night = state.game === "wolf" ? " At night only the wolves hear each other." : "";
  $("voice-note").textContent = state.voice
    ? `Tap Mic to talk. Voice is live and not recorded; headphones stop echo.${night}`
    : hosting
      ? "Turn it on before you start. It cannot change during the game."
      : `${host} has voice chat off.`;
}

$("sound-btn").addEventListener("click", () => {
  const row = (label, key) => {
    const input = el("input", { type: "checkbox" });
    input.checked = settings.get(key);
    input.addEventListener("change", () => {
      settings.set(key, input.checked);
      music(state ? theme() : null);
      if (input.checked && key === "arcade.sfx") sfx.lamp(3);
    });
    return el("label", { class: "sound-row" }, el("span", {}, label), input);
  };
  const d = sheet(
    { class: "sheet sound", "aria-label": "Sound" },
    el("header", {}, el("h2", {}, "Sound"), el("button", { type: "button", class: "btn", onclick: () => d.close() }, "Close")),
    row("Music", "arcade.music"),
    row("Sound effects", "arcade.sfx"),
    ...(state?.voice ? [row("Voices of others", "arcade.voice")] : []),
  );
});

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast(`Copy it by hand: ${text}`, { tone: "bad" });
  }
}
$("copy-code").addEventListener("click", () => copy(showCode(state.code), "Code copied"));
$("copy-link").addEventListener("click", () => copy(`${location.origin}/arcade#${state.code}`, "Invite link copied"));

// ---------- the clock ----------

function setDeadline(ms) {
  deadline = ms ? Date.now() + ms : 0;
  clearInterval(ticking);
  ticking = deadline ? setInterval(tick, 1000) : 0;
  tick();
}
function tick() {
  const left = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
  const who = state?.pick?.by ?? state?.turn;
  $("clock").textContent = left > 0 && left <= 15 ? (who === state.you ? `The table moves on for you in ${left}s` : `Moving on in ${left}s`) : "";
}

// ---------- chat ----------

const PLAIN_CHAT = { title: "Chat", placeholder: "Say something" };
/** Who can hear you, and whether you may speak at all (Wolf Moon hushes the village at night). */
function chatAs({ title, note = "", placeholder, shut = false }) {
  $("chat-title").textContent = title;
  $("chat-note").textContent = note;
  $("chat").dataset.voice = title === "Wolf pack" ? "pack" : "";
  const input = $("chat-text");
  input.placeholder = placeholder;
  input.disabled = shut;
  for (const b of document.querySelectorAll("#chat-form button, #quick button")) b.disabled = shut;
}

const chat = $("chat");
const narrow = matchMedia("(max-width: 900px)");
const chatVisible = () => !chat.hidden && (!narrow.matches || chat.classList.contains("is-open"));

function setUnread(n) {
  unread = n;
  $("chat-badge").hidden = !n;
  $("chat-badge").textContent = n > 9 ? "9+" : String(n);
}

function openChat(open) {
  chat.classList.toggle("is-open", open);
  $("chat-toggle").setAttribute("aria-expanded", String(open));
  if (open) {
    setUnread(0);
    $("chat-log").scrollTop = $("chat-log").scrollHeight;
  }
}
$("chat-toggle").addEventListener("click", () => openChat(!chat.classList.contains("is-open")));
$("chat-close").addEventListener("click", () => (openChat(false), $("chat-toggle").focus()));

function addLine(node) {
  const log = $("chat-log");
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  log.append(node);
  while (log.childElementCount > 80) log.firstElementChild.remove();
  if (atEnd) log.scrollTop = log.scrollHeight;
}

function addMessage(m) {
  const color = (BUDDIES[m.buddy] ?? BUDDIES[0]).color;
  const name = el("b", {}, m.name);
  name.style.color = `color-mix(in srgb, ${color} 70%, var(--c-text))`; // readable in both themes
  addLine(el("li", { class: `msg ${m.channel === "all" ? "" : m.channel}` }, buddy(m.buddy), el("p", {}, name, el("span", {}, m.text))));
}

/** Something that happened, as a quiet line between the messages. */
function addEvent(text, bad = false) {
  addLine(el("li", { class: `event ${bad ? "bad" : ""}` }, text));
}

/** What happened at the table, as quiet lines between the messages. Kept only on this page. */
function feed(first) {
  if (!state.round) lastSeq = 0; // back in the lobby: the next game counts from one again
  const name = (id) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  const fresh = [];
  for (const note of state.notes) {
    if (note.seq <= lastSeq) continue;
    lastSeq = note.seq;
    if (!first) fresh.push(note);
    if (!first && note.kind !== "draw") addLine(el("li", { class: `event ${note.kind === "blown" ? "bad" : ""}` }, noteLine(note, name, state.you)));
  }
  return fresh;
}

// ---------- Seven Lamps: sparks and sound ----------

/** Where a player is on screen: at the table, or on the podium once the round is over. */
function placeOf(id) {
  if ($("table").hidden) return document.querySelector(`#podium li[data-player="${id}"] .buddy`);
  return id === state.you ? $("me-who").querySelector(".buddy") : document.querySelector(`.opp[data-player="${id}"] .buddy`);
}

function effect(note) {
  const mine = note.player === state.you;
  switch (note.kind) {
    case "draw": {
      sfx.deal();
      const card = $("last-card");
      if (typeof note.card === "number") {
        if (!mine) return sparks(placeOf(note.player), 8);
        const me = state.players.find((p) => p.id === state.you);
        const lit = lampsLit(me);
        sfx.lamp(lit);
        sparks(card, 10);
        return lamp($("lamps").children[lit - 1]);
      }
      if (note.card === "x2" || note.card.startsWith("+")) {
        sfx.boost();
        return sparks(card, 30, ["#ff6a3d", "#ffd27a", "#fff1cc"]);
      }
      sfx.card();
      return sparks(card, 24, ["#5cc8f0", "#eaa2ee", "#ffd27a"]);
    }
    case "blown": {
      sfx.blown();
      blown(placeOf(note.player));
      if (!mine) return;
      const ringBox = $("ring");
      ringBox.classList.remove("shake");
      void ringBox.offsetWidth; // start the shake again
      return ringBox.classList.add("shake");
    }
    case "saved":
      sfx.zap();
      return zap(placeOf(note.player));
    case "bank": {
      sfx.bank();
      const many = Math.min(28, 6 + Math.round(note.points / 3));
      return mine && !$("table").hidden ? coins($("hand"), $("me-who"), many) : coins($("table").hidden ? $("podium") : $("last-card"), placeOf(note.player), many);
    }
    case "action": {
      const target = placeOf(note.target);
      if (note.card === "lock") return sfx.lock(), ring(target);
      if (note.card === "surge") return sfx.zap(), zap(target, "#eaa2ee");
      return sfx.boost(), sparks(target, 30);
    }
    case "seven":
      sfx.seven();
      fireworks(6);
      return [...$("lamps").children].forEach((node, i) => setTimeout(() => lamp(node), i * 110));
  }
}

/** One after another, so that a deal to the whole table is heard card by card. */
function effects(notes, before) {
  notes.forEach((note, i) => setTimeout(() => state?.game === "lamps" && effect(note), 60 + i * 200));
  const me = state.you;
  const waiting = (s) => s?.phase === "playing" && (s.pick?.by ?? s.turn) === me;
  if (waiting(state) && !waiting(before)) setTimeout(() => sfx.turn(), 250 + notes.length * 200);
  if (before?.phase === "playing" && state.phase === "roundEnd") {
    const best = [...state.players].sort((a, b) => b.gain - a.gain)[0];
    if (best?.gain) setTimeout(() => sparks(document.querySelector(`#podium li[data-player="${best.id}"] .pillar`), 40), 700);
  }
  if (before?.phase === "playing" && state.phase === "gameOver") confetti(1.5);
}

async function say(text) {
  if (!text.trim()) return false;
  return send("chat", { text: text.trim() });
}
$("chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("chat-text");
  const text = input.value;
  input.value = "";
  if (!(await say(text)) && !input.value) input.value = text;
});
$("quick").append(...["Nice!", "Risky…", "GG"].map((t) => el("button", { type: "button", onclick: () => say(t) }, t)));

// ---------- views ----------

const views = ["home", "lobby", "table", "ty-table", "lu-table", "wf-table", "results"]; // "home" is the shelf
const TABLES = { lamps: "table", tycoon: "ty-table", ludo: "lu-table", wolf: "wf-table" };

/** The tune for where we are. Wolf Moon's changes with the time of day. */
const theme = () => (state.game === "wolf" ? wolf.theme() : state.game);

function viewFor() {
  if (!state) return "home";
  if (state.phase === "lobby") return "lobby";
  if (state.game === "wolf") return "wf-table"; // its own phases, and its own ending
  return state.phase === "playing" ? TABLES[state.game] : "results";
}

function render() {
  const view = viewFor();
  for (const v of views) $(v).hidden = v !== view;
  document.body.dataset.view = view;
  const inRoom = view !== "home";
  chat.hidden = $("chat-toggle").hidden = $("leave").hidden = $("room-bar").hidden = $("rules-btn").hidden = $("sound-btn").hidden = !inRoom;
  // In a room, nothing in the bar leads away from the table. CSS decides who sees what outside it.
  document.body.classList.toggle("in-room", inRoom);
  drawVoice();
  if (!state) return;
  if (state.game !== "wolf") music(theme());
  const host = state.players.find((p) => p.id === state.host)?.name ?? "the host";
  $("room-bar").replaceChildren(
    "Room ",
    el("b", {}, showCode(state.code)),
    state.round ? `, round ${state.round}` : "",
    state.game === "lamps" ? "" : el("span", { class: "long" }, `, ${GAMES[state.game].title}`),
    el("span", { class: "long" }, state.round ? `, first to ${state.target}` : ""),
  );
  if (view === "lobby") renderLobby(host);
  else if (view === "table") renderTable();
  else if (view === "ty-table") tycoon.redraw();
  else if (view === "lu-table") ludo.redraw();
  else if (view === "wf-table") wolf.redraw();
  else renderResults(host);
}

const previews = {}; // the boards that wait in a lobby

function preview(game) {
  if (!previews[game]) previews[game] = game === "tycoon" ? board3d() : ludoBoard();
  const holder = $("lobby-board");
  if (holder.firstChild !== previews[game].camera) holder.replaceChildren(previews[game].camera);
  return previews[game];
}

const SEATS = { lamps: 8, tycoon: 6, ludo: 4, wolf: 12 };

/** One chair in the lobby. `p` is who sits there, if anyone. */
function chair(i, p) {
  const { game } = state;
  const note = !p ? "send the code" : !p.connected ? "Connecting" : p.id === state.host ? "Host" : "At the table";
  const face = !p ? "+" : game === "tycoon" ? pawn(i, p.buddy, 54) : game === "ludo" ? ludoPawn(i, 56) : buddy(p.buddy, p.id === state.you ? "happy" : "calm");
  // Ludo: the seats are the four colours, and an empty one can be taken.
  const colour = game === "ludo" && !p && el("button", { type: "button", class: "lu-sit", onclick: () => act("colour", i) }, "Sit here");
  return el(
    "li",
    { class: `seat at-${i}${game === "ludo" ? ` colour-${i}` : ""}${p ? "" : " empty"}` },
    el("span", { class: "seat-face" }, face),
    el("b", {}, p ? `${p.name}${p.id === state.you ? " (you)" : ""}` : game === "ludo" ? COLOUR_NAMES[i] : "Empty seat"),
    colour || el("span", { class: "seat-note" }, note),
    p && bubble(p.id),
  );
}

function renderLobby(host) {
  const hosting = state.host === state.you;
  const { game } = state;
  const seats = SEATS[game];
  const boarded = game === "tycoon" || game === "ludo";
  $("lobby").classList.toggle("ty", boarded);
  $("lobby").classList.toggle("lu", game === "ludo");
  $("lobby").classList.toggle("wf", game === "wolf");
  $("lobby-code").textContent = showCode(state.code);
  drawVoiceChoice(host);
  // You sit at the bottom of a round table; the others follow clockwise. At a board, seats are fixed.
  const mine = game === "lamps" || game === "wolf" ? state.players.findIndex((p) => p.id === state.you) : 0;
  const around = game === "ludo" ? [0, 1, 2, 3].map((c) => state.players.find((p) => p.color === c)) : [...state.players.slice(mine), ...state.players.slice(0, mine)];
  $("lobby-seats").replaceChildren(...Array.from({ length: seats }, (_, i) => chair(i, around[i])));
  if (game === "tycoon") preview(game).seats(state.players.map((p, i) => ({ id: p.id, color: i, buddy: p.buddy, at: 0 })));
  if (game === "ludo") {
    const out = state.mode === "quick" ? [0, -1] : [-1, -1, -1, -1];
    preview(game).place(state.players.map((p) => ({ ...p, pawns: out })));
  }
  choices(game);
  const picked = String(boarded ? state.mode : state.target);
  [...$("targets").children].forEach((b) => {
    if (game === "wolf") b.setAttribute("aria-pressed", String(state.specials[b.dataset.value]));
    else b.setAttribute("aria-checked", String(b.dataset.value === picked));
    b.disabled = !hosting;
  });
  const need = game === "wolf" ? 5 : 2;
  $("mix").hidden = game !== "wolf";
  if (game === "wolf") $("mix").textContent = mixLine(state.players.length, state.wolves, state.specials);
  $("start").hidden = !hosting;
  $("start").textContent = game === "wolf" ? "Deal the roles" : "Start game";
  $("start").disabled = state.players.length < need;
  const count = `${state.players.length} of ${seats} seats taken.`;
  const start = state.players.length < need ? `You need at least ${need} players.` : hosting ? `You can start with ${need} or more.` : `Waiting for ${host} to start.`;
  const rule = {
    tycoon: state.mode === "quick" ? " A quick game ends at the first bankruptcy." : " A classic game goes on until one player is left, or 90 minutes.",
    ludo: state.mode === "quick" ? " Quick: two pawns each, one already out." : " Classic: four pawns each.",
  }[game];
  $("lobby-hint").textContent = `${count} ${start}${rule ?? ""}`;
}

const bubble = (id) => bubbles.has(id) && el("span", { class: "bubble", "aria-hidden": "true" }, bubbles.get(id).text);

const STATUS = { banked: "Banked", blown: "Fuse blown", out: "Left", in: "" };
const lampsLit = (p) => Math.min(7, new Set(p.numbers).size);

function opponent(p, at) {
  const status = p.status === "banked" ? `Banked ${p.points}` : STATUS[p.status] || `${lampsLit(p)} of 7 lamps`;
  return el(
    "article",
    { class: `opp ${p.status}${state.turn === p.id || state.pick?.by === p.id ? " is-turn" : ""}`, "data-at": at, "data-player": p.id, "aria-label": p.name },
    bubble(p.id),
    buddy(p.buddy, faceOf(p.status)),
    el("span", { class: "opp-name" }, el("b", {}, p.name), ` ${p.total} pts`),
    el("span", { class: "opp-cards" }, ...handCards(p).map((c) => cardNode(c, "s"))),
    el("span", { class: "opp-status" }, p.connected ? status : "Away"),
  );
}

function renderTable() {
  const i = state.players.findIndex((p) => p.id === state.you);
  const me = state.players[i];
  const others = [...state.players.slice(i + 1), ...state.players.slice(0, i)];
  const places = { 1: ["top"], 2: ["left", "right"], 3: ["left", "top", "right"] }[others.length];
  $("ring").classList.toggle("crowd", !places);
  $("ring").classList.toggle("solo", others.length === 1);
  $("opps").replaceChildren(...others.map((p, k) => opponent(p, places?.[k] ?? "")));

  $("deck-left").textContent = `${state.deck} left`;
  const last = state.notes.filter((n) => n.kind === "draw").at(-1);
  const slot = $("last-card");
  if (slot.dataset.seq !== String(last?.seq ?? "")) {
    slot.dataset.seq = String(last?.seq ?? "");
    const node = last ? cardNode(last.card) : el("span", { class: "card card-l card-empty" });
    if (last) node.classList.add("deal");
    slot.replaceChildren(node);
  }

  const h = headline(state);
  if ($("head").textContent !== h.title) $("head").textContent = h.title;
  if ($("detail").textContent !== h.detail) $("detail").textContent = h.detail;
  $("head").dataset.tone = h.tone;
  tick();

  const picking = state.pick?.by === state.you;
  const key = picking ? `${state.pick.card}:${state.pick.targets.join()}` : "";
  const picks = $("picks");
  if (picks.dataset.key !== key) {
    picks.dataset.key = key;
    picks.replaceChildren(
      ...(picking
        ? state.pick.targets.map((id) => {
            const who = id === state.you ? "Me" : state.players.find((p) => p.id === id)?.name;
            return el("button", { type: "button", class: "key pick", "data-card": state.pick.card, onclick: () => act("pick", id) }, `${ACTIONS[state.pick.card].name}: ${who}`);
          })
        : []),
    );
  }

  $("me-who").replaceChildren(buddy(me.buddy, faceOf(me.status)), el("span", {}, el("b", {}, me.name), el("small", {}, `${me.total} pts`)));
  const lit = lampsLit(me);
  $("lamps").setAttribute("aria-label", `${lit} of 7 lamps lit`);
  $("lamps").replaceChildren(...Array.from({ length: 7 }, (_, k) => el("i", { class: k < lit ? "on" : "" })));
  $("lamp-note").textContent = `${lit} of 7 for +15`;

  const cards = handCards(me);
  const seen = new Set();
  $("hand").replaceChildren(
    ...cards.map((c, k) => {
      const id = `${state.round}:${c}:${cards.slice(0, k).filter((x) => x === c).length}`;
      seen.add(id);
      const node = cardNode(c);
      if (!handKeys.has(id)) node.classList.add("deal");
      if (me.status === "blown" && cards.indexOf(c) !== cards.lastIndexOf(c)) node.classList.add("blew");
      const holder = el("span", { class: "held" }, node);
      holder.style.setProperty("--i", String(k - (cards.length - 1) / 2));
      return holder;
    }),
  );
  handKeys = seen;

  const mine = state.turn === state.you && !state.pick;
  $("points").textContent = String(me.points);
  $("draw").disabled = $("bank").disabled = !mine;
  $("bank").textContent = mine ? `Bank ${me.points}` : "Bank";
}

function renderResults(host) {
  const hosting = state.host === state.you;
  const over = state.phase === "gameOver";
  if (state.game === "tycoon") renderStandings();
  else if (state.game === "ludo") renderLudo();
  else renderScores(over);
  $("next").hidden = !hosting;
  $("next").textContent = over ? "Play again" : "Next round";
  $("res-wait").textContent = hosting ? "" : `Waiting for ${host} to ${over ? "open a new game" : "deal the next round"}.`;
}

function renderStandings() {
  const result = standings(state);
  $("res-title").textContent = result.title;
  $("res-sub").textContent = result.sub;
  document.querySelector("#results .lamps").hidden = true;
  const top = Math.max(1, ...result.rows.map((r) => r.total));
  $("podium").replaceChildren(
    ...result.rows.map(({ player: p, total, detail }, i) => {
      const li = el(
        "li",
        { class: `place-${Math.min(i + 1, 4)}`, "data-player": p.id },
        pawn(p.color, p.buddy, 84),
        el("b", { class: "p-name" }, `${p.name}${p.id === state.you ? " (you)" : ""}`),
        el("span", { class: "p-detail" }, detail),
        el("span", { class: "pillar who" }, el("strong", {}, `${total.toLocaleString("en-US")}K`), el("span", {}, ["1st", "2nd", "3rd"][i] ?? `${i + 1}th`)),
      );
      li.style.setProperty("--share", String(total / top));
      li.style.setProperty("--who", PLAYER_COLORS[p.color] ?? PLAYER_COLORS[0]);
      return li;
    }),
  );
}

function renderLudo() {
  const result = ludoStandings(state);
  $("res-title").textContent = result.title;
  $("res-sub").textContent = result.sub;
  document.querySelector("#results .lamps").hidden = true;
  $("podium").replaceChildren(
    ...result.rows.map(({ player: p, total, detail, share }, i) => {
      const li = el(
        "li",
        { class: `place-${Math.min(i + 1, 4)}`, "data-player": p.id },
        ludoPawn(p.color, 85),
        el("b", { class: "p-name" }, `${p.name}${p.id === state.you ? " (you)" : ""}`),
        el("span", { class: "p-detail" }, detail),
        el("span", { class: "pillar who" }, el("strong", { class: "words" }, total), el("span", {}, ["1st", "2nd", "3rd"][i] ?? `${i + 1}th`)),
      );
      li.style.setProperty("--share", String(share));
      li.style.setProperty("--who", COLOURS[p.color] ?? COLOURS[0]);
      return li;
    }),
  );
}

function renderScores(over) {
  const ranked = [...state.players].sort((a, b) => b.total - a.total);
  const winner = state.players.find((p) => p.id === state.winner);
  const seven = state.players.find((p) => lampsLit(p) === 7 && p.status !== "blown");
  const title = over ? `${winner?.id === state.you ? "You win" : `${winner?.name ?? "Someone"} wins`} the night` : seven ? `${seven.id === state.you ? "You" : seven.name} lit all seven!` : "Round over";
  $("res-title").textContent = title;
  document.querySelector("#results .lamps").hidden = !seven && !over; // all seven lit means something
  $("res-sub").textContent = over ? `${winner?.total ?? 0} points after ${state.round} rounds.` : `Round ${state.round} is done. First to ${state.target} wins.`;
  const top = Math.max(1, ranked[0]?.total ?? 1);
  $("podium").replaceChildren(
    ...ranked.map((p, i) => {
      const li = el(
        "li",
        { class: `place-${Math.min(i + 1, 4)}`, "data-player": p.id },
        buddy(p.buddy, p.status === "blown" ? "blown" : i === 0 ? "happy" : "calm"),
        el("b", { class: "p-name" }, `${p.name}${p.id === state.you ? " (you)" : ""}`),
        el("span", { class: `p-gain${p.gain ? "" : " none"}` }, p.gain ? `+${p.gain}` : p.status === "blown" ? "Blown" : "+0"),
        el("span", { class: "opp-cards" }, ...handCards(p).map((c) => cardNode(c, "s"))),
        el("span", { class: "pillar" }, el("strong", {}, String(p.total)), el("span", {}, ["1st", "2nd", "3rd"][i] ?? `${i + 1}th`)),
      );
      li.style.setProperty("--share", String(p.total / top));
      return li;
    }),
  );
}

// ---------- start ----------

addEventListener("hashchange", () => {
  const code = cleanCode(location.hash.slice(1));
  if (!seat && code) openGame(code);
});

render();
try {
  const saved = JSON.parse(sessionStorage.getItem(SEAT_KEY));
  // A link to another room beats the seat this tab still remembers.
  const invited = cleanCode(location.hash.slice(1));
  if (saved?.code && saved.token && (!invited || invited === saved.code)) sit(saved);
} catch {
  /* nothing to come back to */
}
// An invite link opens the game with its code filled in.
if (!seat && cleanCode(location.hash.slice(1))) openGame(cleanCode(location.hash.slice(1)));
