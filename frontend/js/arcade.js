// The arcade page (ADR-0027): join or create a room, then draw what the server says is on the table.
// This module decides nothing about the game. Names and chat text only ever reach the DOM as text.
// Each game draws its own table (lamps.js, tycoon.js, ludo.js, wolf.js, poker.js).

import { el, getJson, logout, request } from "./api.js";
import { buddy, cardNode, gameBox } from "./arcade-art.js";
import { BUDDIES, cleanCode, parseEvents, showCode } from "./arcade-cards.js";
import { createBackGuard } from "./back-guard.js";
import { clear, sparks } from "./fx.js";
import { duck, music, sfx } from "./game-audio.js";
import { openRules } from "./how-to-play.js";
import { createLamps, litSeven } from "./lamps.js";
import { wireLoginLinks } from "./login-form.js";
import { clanBanner, createLudo, ludoBox, ludoCrew, ludoDusk, ludoSky, ludoStandings } from "./ludo.js";
import { createPoker, pokerBox, pokerResults, pokerRoom } from "./poker.js";
import { wizard } from "./poker-art.js";
import * as settings from "./settings.js";
import { follow, toast } from "./toast.js";
import { celebrate, createTycoon, standings } from "./tycoon.js";
import { PLAYER_COLORS, reason } from "./tycoon-board.js";
import { boardPicture, suitcase, tycoonBox } from "./tycoon-view.js";
import { createTyping, typingLine } from "./typing.js";
import { btn, sheet } from "./ui.js";
import { createVoice } from "./voice.js";
import { dropSeat, findSeat, keepSeat } from "./way-back.js";
import { createWolf, mixLine, wolfBox, wolfHouse, wolfWoods } from "./wolf.js";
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
let unread = 0;
let lastChat = 0; // the newest message in the log, so a new connection adds only what is new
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
  bid_too_low: "Someone has bid more already.",
  colour_taken: "Someone already has that colour.",
  need_players: "There are not enough players yet.",
  twice_in_a_row: "You guarded them last night. Pick someone else.",
  night_quiet: "The village is asleep. Talk when day breaks.",
  bad_throw: "Those cards do not go together.",
  too_low: "That does not beat the pile.",
};
const explain = (status, code) => (state?.game === "tycoon" && reason(code)) || ERRORS[code] || (status === 429 ? "Too many tries. Wait a minute." : "That did not work. Try again.");

// ---------- drawing ----------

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
    chips: ["2 to 8 players", "vs computer", "Table chat"],
    box: gameBox,
  },
  tycoon: {
    title: "World Tycoon",
    lead: "Fifteen rounds. The richest traveller wins.",
    about: "Grand Tour: travel round the world, buy cities and build them up to landmarks. Nobody is knocked out.",
    chips: ["2 to 6 players", "vs computer", "About 30 minutes", "Table chat"],
    box: tycoonBox,
  },
  ludo: {
    title: "Ludo: Shadow Village",
    lead: "Roll a six to go out, and race your ninjas to the dojo.",
    about: "Four ninja clans race for the dojo. Roll a six to go out, and fold your rivals into paper cranes.",
    chips: ["2 to 4 players", "vs computer", "Table chat"],
    box: ludoBox,
  },
  wolf: {
    title: "Wolf Moon: Pine Hollow",
    lead: "Find the wolves before they outnumber the village.",
    about: "Hidden roles. By day the village votes a suspect out; by night the wolves take one player.",
    chips: ["5 to 12 players", "vs computer", "Village chat"],
    box: wolfBox,
  },
  poker: {
    title: "Candlewick Poker",
    lead: "Beat the throw on the table, and be the first with no cards left.",
    about: "Capsa banting at midnight: thirteen cards each, throw poker hands, and empty your hand first. Play chips only.",
    chips: ["2 to 4 players", "vs computer", "Table chat"],
    box: pokerBox,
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
  $("game-rules").hidden = $("solo").hidden = invited;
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

/** @param {boolean} [solo]  with computer players in the other seats */
async function enter(url, solo = false) {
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
    if (url.endsWith("/rooms")) Object.assign(json, { game: selected, solo });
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
$("solo").addEventListener("click", () => enter("/api/arcade/rooms", true));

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
  keepSeat(value);
  if (game.open) game.close();
  history.replaceState(history.state, "", "/arcade");
  $("chat-log").replaceChildren();
  lastChat = 0;
  guard.hold();
  connect();
}

/** Back to the front of the arcade. `keep`: the seat lives on elsewhere, so this device still knows it. */
function stand(message = "", { keep = false } = {}) {
  stream?.abort();
  stream = null;
  if (!keep) dropSeat(seat);
  seat = state = null;
  remember(null);
  guard.release();
  document.querySelector("dialog.leave")?.close();
  bubbles.clear();
  typing.reset();
  lamps.reset();
  tycoon.reset();
  ludo.reset();
  wolf.reset();
  poker.reset();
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
    const before = state;
    state = event;
    // Keep the table's idea of us right: we may have gone or come back while the line was being set up.
    const me = state.players.find((p) => p.id === state.you);
    if (me && me.away !== document.hidden) tellAway(document.hidden);
    setDeadline(event.msLeft);
    // A new audience (Wolf Moon's night) starts afresh; nobody writes from a page they left.
    typing.keep(before && before.talk !== state.talk ? [] : state.players.filter((p) => !p.away).map((p) => p.id));
    if (voice.room(state)) toast(MIC_CLOSED[state.talk ?? "quiet"]);
    if (state.phase === "lobby" && before && before.phase !== "lobby") clear(); // a new game: a clear table
    if (state.game === "lamps") {
      if (state.phase === "lobby") lamps.reset();
      else lamps.show(state); // before the view is chosen: the table stays until its last card has landed
    } else if (state.game === "poker") {
      if (state.phase === "lobby") poker.reset(true);
      else poker.show(state); // the same: the last bill is counted out before the results
    } else if (state.game === "ludo") {
      if (state.phase === "lobby") ludo.reset(true);
      else ludo.show(state); // the same: the winner's sky comes before the results
    } else if (state.game === "tycoon") {
      if (state.phase === "lobby") tycoon.reset();
      else tycoon.show(state); // the same: the last move is played before the results
    }
    render();
    if (state.game === "wolf") {
      if (state.phase === "lobby") {
        wolf.reset();
        chatAs(PLAIN_CHAT);
        music(wolf.theme());
      } else wolf.show(state);
    }
  } else if (event.type === "voice") {
    voice.hear(event.from, event.audio);
  } else if (event.type === "history") {
    for (const m of event.messages) if (m.id > lastChat) addMessage(m);
  } else if (event.type === "typing") {
    typing.hear(event.from, event.on);
  } else if (event.type === "chat") {
    const from = event.message.from;
    typing.hear(from, false);
    addMessage(event.message);
    if (from !== state?.you) {
      sfx.chat();
      if (!chatVisible()) setUnread(unread + 1);
      clearTimeout(bubbles.get(from)?.timer);
      bubbles.set(from, { text: event.message.text, timer: setTimeout(() => (bubbles.delete(from), render()), 6000) });
      render();
    }
  } else if (event.type === "replaced") {
    stand("This seat was opened in another tab.", { keep: true });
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

// ---------- leaving, and not leaving by accident (ADR-0034) ----------

async function leave() {
  stream?.abort();
  stream = null; // or the live loop would take the abort for a lost connection and come back
  await act("leave");
  stand();
}

const midGame = () => !!state && !["lobby", "gameOver"].includes(state.phase);

/** What leaving costs, said as it is: often the game goes on, but not always. */
function leaveCost() {
  if (!midGame()) return "You give up your seat.";
  const seated = state.players.filter((p) => !p.gone);
  const others = seated.filter((p) => !p.bot && p.id !== state.you);
  if (!others.length) return seated.some((p) => p.bot) ? "The game ends: computer players don’t play on alone." : "The game ends and the room closes.";
  return seated.length > 2 ? "The game goes on without you, and you can’t join it again." : "This ends the game, and you can’t join it again.";
}

function askLeave() {
  const d = sheet(
    { class: "sheet leave", "aria-label": "Leave the table?" },
    el("h2", {}, "Leave the table?"),
    el("p", {}, leaveCost()),
    el("div", { class: "acts" }, btn("Stay", () => d.close(), { cls: "pri", autofocus: true }), btn("Leave", () => (d.close(), leave()))),
  );
}

/** Back closes what lies on top; at the table itself it asks first. */
const guard = createBackGuard(() => {
  if (!seat) return;
  const open = document.querySelector("dialog[open]");
  if (open) return void open.close();
  if (chat.classList.contains("is-open")) return openChat(false);
  askLeave();
});

$("leave").addEventListener("click", () => (midGame() ? askLeave() : leave()));

/** The others see "Away"; the seat stays. keepalive: the page may be frozen right after this. */
function tellAway(value) {
  if (!seat) return;
  request(`/api/arcade/rooms/${seat.code}/action`, { method: "POST", json: { type: "away", value }, headers: { "x-arcade-token": seat.token }, keepalive: true, redirectOn401: false }).catch(() => {});
}
document.addEventListener("visibilitychange", () => {
  if (!seat || !stream) return;
  if (document.visibilityState === "hidden") tellAway(true);
  else connect(); // a phone may have cut the line in the background without a word
});
addEventListener("pageshow", (e) => e.persisted && seat && connect()); // back from the browser's cache
$("start").addEventListener("click", () => act("start"));
$("next").addEventListener("click", () => act(state.phase === "gameOver" ? "again" : "next"));
const lamps = createLamps({ act, bubble: (id) => bubble(id), log: (text, bad) => addEvent(text, bad), done: () => roundOver() });
const tycoon = createTycoon({ act, bubble: (id) => bubble(id), done: () => (render(), celebrate()) });
const ludo = createLudo({ act, bubble: (id) => bubble(id), log: (text, bad) => addEvent(text, bad), done: () => render() });
const poker = createPoker({ act, bubble: (id) => bubble(id), log: (text, bad) => addEvent(text, bad), done: () => (render(), celebrate()) });
const wolf = createWolf({ act, bubble: (id) => bubble(id), log: (text, bad) => addEvent(text, bad), chatAs: (mode) => chatAs(mode) });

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
        : game === "poker"
          ? [5, 10, 20].map((n) => ["price", n, String(n)])
          : game === "ludo"
            ? [["mode", "classic", "Classic", "Four ninjas each"], ["mode", "quick", "Quick", "Two ninjas each, one already out"]]
            : []; // World Tycoon is always fifteen rounds
  $("target-label").textContent = { wolf: "Special roles", lamps: "Play to", poker: "Chips per card left" }[game] ?? "How long";
  $("target-more").replaceChildren(
    ...(game === "poker" ? [["Rounds", [5, 10, 15].map((n) => ["rounds", n, String(n)])], ["Bombs beat Twos", [["bombs", true, "Yes"], ["bombs", false, "No"]]]] : []).map(([label, options]) =>
      el("div", { class: "target" }, el("span", {}, label), el("div", { class: "targets", role: "radiogroup", "aria-label": label }, options.map(([type, value, text]) => el("button", { type: "button", role: "radio", "data-type": type, "data-value": String(value), onclick: () => act(type, value) }, text)))),
    ),
  );
  holder.parentElement.hidden = !list.length;
  holder.setAttribute("role", many ? "group" : "radiogroup");
  holder.replaceChildren(...list.map(([type, value, label, more]) => el("button", { type: "button", ...(!many && { role: "radio" }), "data-value": value, onclick: () => act(type, value) }, more ? [el("b", {}, label), el("span", {}, more)] : label)));
}

const botCount = () => state.players.filter((p) => p.bot).length;
$("bots-less").addEventListener("click", () => act("bots", botCount() - 1));
$("bots-more").addEventListener("click", () => act("bots", botCount() + 1));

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
  poker.talk(voice.talking);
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
  if (state?.game === "lamps" && lamps.busy()) return void ($("clock").textContent = ""); // the cards are still moving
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

/** The faces of those who are writing, one over the other, beside a bubble of three dots (ADR-0037). */
const FACES_SHOWN = 3;
function drawTyping(ids) {
  const box = $("typing");
  const people = ids.map((id) => state?.players.find((p) => p.id === id)).filter(Boolean);
  const log = $("chat-log");
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  box.hidden = !people.length;
  if (people.length) {
    const more = people.length - FACES_SHOWN;
    if (!box.childElementCount) {
      box.append(el("span", { class: "sr-only" }), el("span", { class: "faces", "aria-hidden": "true" }), el("span", { class: "dots", "aria-hidden": "true" }, el("i"), el("i"), el("i")));
    }
    const [line, faces] = box.children; // the dots stay as they are, so that their wave does not start over
    line.textContent = typingLine(people.map((p) => p.name));
    const shown = people.slice(0, FACES_SHOWN);
    for (const face of [...faces.children]) if (!shown.some((p) => p.id === face.dataset.id)) face.remove();
    shown.forEach((p, i) => {
      if (faces.children[i]?.dataset.id !== p.id) faces.insertBefore(el("span", { class: "face", "data-id": p.id }, buddy(p.buddy)), faces.children[i] ?? null);
    });
    if (more > 0) faces.append(el("span", { class: "face more", "data-id": "more" }, `+${more}`));
  } else box.replaceChildren();
  if (atEnd) log.scrollTop = log.scrollHeight; // the row takes its place from the log
}
const typing = createTyping({
  tell: (on) => {
    if (!seat) return;
    // Not worth a word when it fails: the next letter tries again.
    request(`/api/arcade/rooms/${seat.code}/typing`, { method: "POST", json: { on }, headers: { "x-arcade-token": seat.token }, redirectOn401: false }).catch(() => {});
  },
  changed: drawTyping,
});
$("chat-text").addEventListener("input", (e) => typing.wrote(e.target.value));

function addMessage(m) {
  lastChat = m.id;
  const color = (BUDDIES[m.buddy] ?? BUDDIES[0]).color;
  const name = el("b", {}, m.name);
  name.style.color = `color-mix(in srgb, ${color} 70%, var(--c-text))`; // readable in both themes
  addLine(el("li", { class: `msg ${m.channel === "all" ? "" : m.channel}` }, buddy(m.buddy), el("p", {}, name, el("span", {}, m.text))));
}

/** Something that happened, as a quiet line between the messages. */
function addEvent(text, bad = false) {
  addLine(el("li", { class: `event ${bad ? "bad" : ""}` }, text));
}

/** Seven Lamps has played a round to its end: on to the podium. */
function roundOver() {
  render();
  if (state.phase === "gameOver") return celebrate();
  const best = [...state.players].sort((a, b) => b.gain - a.gain)[0];
  if (best?.gain) setTimeout(() => sparks(document.querySelector(`#podium li[data-player="${best.id}"] .pillar`), 40), 700);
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
  typing.sent();
  if (!(await say(text)) && !input.value) input.value = text;
});
$("quick").append(...["Nice!", "Risky…", "GG"].map((t) => el("button", { type: "button", onclick: () => say(t) }, t)));

// ---------- views ----------

const views = ["home", "lobby", "table", "ty-table", "lu-table", "wf-table", "po-table", "results"]; // "home" is the shelf
const TABLES = { lamps: "table", tycoon: "ty-table", ludo: "lu-table", wolf: "wf-table", poker: "po-table" };

/** The tune for where we are. Wolf Moon's changes with the time of day. */
const theme = () => (state.game === "wolf" ? wolf.theme() : state.game);

function viewFor() {
  if (!state) return "home";
  if (state.phase === "lobby") return "lobby";
  if (state.game === "wolf") return "wf-table"; // its own phases, and its own ending
  // Poker counts a round out on the table itself; only the end of the game has a page.
  if (state.game === "poker") return state.phase !== "gameOver" || poker.busy() ? "po-table" : "results";
  if (state.game === "tycoon") return state.phase !== "gameOver" || tycoon.busy() ? "ty-table" : "results";
  if (state.game === "ludo") return state.phase !== "gameOver" || ludo.busy() ? "lu-table" : "results";
  return state.phase === "playing" || (state.game === "lamps" && lamps.busy()) ? TABLES[state.game] : "results";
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
    state.game === "poker" && state.round ? el("span", { class: "long" }, ` of ${state.rounds}`) : "",
    state.game === "lamps" ? "" : el("span", { class: "long" }, `, ${GAMES[state.game].title}`),
    el("span", { class: "long" }, state.game === "lamps" && state.round ? `, first to ${state.target}` : ""),
  );
  if (view === "lobby") renderLobby(host);
  else if (view === "table") lamps.redraw();
  else if (view === "ty-table") tycoon.redraw();
  else if (view === "lu-table") ludo.redraw();
  else if (view === "wf-table") wolf.redraw();
  else if (view === "po-table") poker.redraw();
  else renderResults(host);
}

let map = null; // World Tycoon's board, waiting in the lobby

function preview() {
  map ??= boardPicture();
  const holder = $("lobby-board");
  if (holder.firstChild !== map) holder.replaceChildren(map);
}

const SEATS = { lamps: 8, tycoon: 6, ludo: 4, wolf: 12, poker: 4 };

const seatNote = (p) => (!p ? "send the code" : p.bot ? "Computer" : !p.connected ? (p.away ? "Away" : "Connecting") : p.id === state.host ? "Host" : "At the table");

/** Ludo: the seats are the banners of the four clans, and an empty one can be joined. */
function clans(hosting) {
  const seated = [0, 1, 2, 3].map((c) => state.players.find((p) => p.color === c));
  $("lobby-seats").replaceChildren(
    ...seated.map((p, i) =>
      clanBanner(i, p && { name: p.name, bot: p.bot, you: p.id === state.you, note: seatNote(p) }, { sit: () => act("colour", i), ...(hosting && { add: () => act("bot", i), remove: () => act("bot", i) }), said: p && bubble(p.id) }),
    ),
  );
  $("lobby-board").replaceChildren(...ludoCrew(state.players.map((p) => p.color)));
}

/** One chair in the lobby. `p` is who sits there, if anyone. */
function chair(i, p) {
  const { game } = state;
  const note = seatNote(p);
  const face = game === "wolf" ? wolfHouse(i, p, state.you) : !p ? "+" : game === "tycoon" ? suitcase(i, 54) : game === "poker" ? wizard(p.buddy, p.id === state.you ? "happy" : "calm") : buddy(p.buddy, p.id === state.you ? "happy" : "calm");
  return el(
    "li",
    { class: `seat at-${i}${p ? "" : " empty"}` },
    el("span", { class: "seat-face" }, face),
    el("b", {}, p ? `${p.name}${p.id === state.you ? " (you)" : ""}` : "Empty seat"),
    el("span", { class: "seat-note" }, note),
    p && bubble(p.id),
  );
}

function renderLobby(host) {
  const hosting = state.host === state.you;
  const { game } = state;
  const seats = SEATS[game];
  const boarded = game === "tycoon" || game === "ludo";
  $("lobby").classList.toggle("ty", game === "tycoon");
  $("lobby").classList.toggle("lu", game === "ludo");
  $("lobby").classList.toggle("wf", game === "wolf");
  $("lobby").classList.toggle("po", game === "poker");
  if (game === "poker") inLibrary($("lobby"));
  if (game === "ludo") backdrop($("lobby"), "--lu-dusk", ludoDusk());
  if (game === "wolf") backdrop($("lobby"), "--wf-woods", wolfWoods());
  $("lobby-code").textContent = showCode(state.code);
  drawVoiceChoice(host);
  // You sit at the bottom of a round table; the others follow clockwise. At a board, seats are fixed.
  const mine = !boarded ? state.players.findIndex((p) => p.id === state.you) : 0;
  const around = [...state.players.slice(mine), ...state.players.slice(0, mine)];
  if (game === "ludo") clans(hosting);
  else $("lobby-seats").replaceChildren(...Array.from({ length: seats }, (_, i) => chair(i, around[i])));
  if (game === "tycoon") preview();
  choices(game);
  const picked = String(boarded ? state.mode : game === "poker" ? state.price : state.target);
  [...$("targets").children].forEach((b) => {
    if (game === "wolf") b.setAttribute("aria-pressed", String(state.specials[b.dataset.value]));
    else b.setAttribute("aria-checked", String(b.dataset.value === picked));
    b.disabled = !hosting;
  });
  for (const b of $("target-more").querySelectorAll("button")) {
    b.setAttribute("aria-checked", String(b.dataset.value === String(state[b.dataset.type])));
    b.disabled = !hosting;
  }
  const bots = botCount();
  $("bots").hidden = game === "ludo" || (!hosting && !bots); // Ludo has a key on each clan's banner
  $("bots-count").textContent = String(bots);
  $("bots-less").hidden = $("bots-more").hidden = !hosting;
  $("bots-less").disabled = !bots;
  $("bots-more").disabled = state.players.length >= seats;
  const need = game === "wolf" ? 5 : 2;
  $("mix").hidden = game !== "wolf";
  if (game === "wolf") $("mix").textContent = mixLine(state.players.length, state.wolves, state.specials);
  $("start").hidden = !hosting;
  $("start").textContent = { wolf: "Deal the roles", poker: "Deal the cards" }[game] ?? "Start game";
  $("start").disabled = state.players.length < need;
  const count = `${state.players.length} of ${seats} ${game === "ludo" ? "clans" : "seats"} taken.`;
  const start = state.players.length < need ? `You need at least ${need} players.` : hosting ? `You can start with ${need} or more.` : `Waiting for ${host} to start.`;
  const rule = {
    tycoon: " Fifteen rounds, about half an hour. The richest traveller wins.",
    poker: " Everyone starts with 1,000 play chips.",
  }[game];
  $("lobby-hint").textContent = `${count} ${start}${rule ?? ""}`;
}

const backdrops = new WeakMap();
/** Give a page the picture behind it, once. */
function backdrop(node, name, src) {
  if (backdrops.get(node) === src) return;
  backdrops.set(node, src);
  node.style.setProperty(name, `url("${src}")`);
}
/** Candlewick Poker's lobby and results stand in its library. */
const inLibrary = (node) => backdrop(node, "--po-room", pokerRoom());

const bubble = (id) => bubbles.has(id) && el("span", { class: "bubble", "aria-hidden": "true" }, bubbles.get(id).text);

function renderResults(host) {
  const hosting = state.host === state.you;
  const over = state.phase === "gameOver";
  $("results").classList.toggle("po", state.game === "poker");
  $("results").classList.toggle("lu", state.game === "ludo");
  $("results").classList.toggle("ty", state.game === "tycoon");
  $("res-more").replaceChildren();
  if (state.game === "tycoon") renderStandings();
  else if (state.game === "poker") renderPoker();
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
        suitcase(p.color, 84),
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
  backdrop($("results"), "--lu-sky", ludoSky(result.color));
  $("res-title").textContent = result.title;
  $("res-sub").textContent = result.sub;
  document.querySelector("#results .lamps").hidden = true;
  $("podium").replaceChildren(
    ...result.rows.map(({ player: p, place, picture, color, total, detail }, i) => {
      const li = el(
        "li",
        { class: `place-${i + 1}`, "data-player": p.id },
        el("img", { class: "lu-winner", src: picture, alt: "" }),
        el("span", { class: "tower" }, el("i", {}), place),
        el("b", { class: "p-name" }, `${p.name}${p.id === state.you ? " (you)" : ""}`),
        el("strong", {}, total),
        el("span", { class: "p-detail" }, detail),
      );
      li.style.setProperty("--who", color);
      return li;
    }),
  );
  $("res-more").replaceChildren(
    el("button", { type: "button", class: "key pap", onclick: () => leave() }, "Back to the shelf"),
    el("button", { type: "button", class: "key night", onclick: () => (ludo.replay(), render()) }, "Watch the victory"),
    el("p", {}, "The rest are placed by how far they got."),
  );
}

function renderPoker() {
  const result = pokerResults(state);
  inLibrary($("results"));
  $("res-title").textContent = result.title;
  $("res-sub").textContent = result.sub;
  document.querySelector("#results .lamps").hidden = true;
  $("podium").replaceChildren(
    ...result.rows.map(({ player: p, face, gain, lost, total, place, share }, i) => {
      const li = el(
        "li",
        { class: `place-${i + 1}`, "data-player": p.id },
        face,
        el("b", { class: "p-name" }, `${p.name}${p.id === state.you ? " (you)" : ""}`),
        el("span", { class: `p-gain${lost ? " none" : ""}` }, gain),
        el("span", { class: "pillar" }, el("strong", {}, total), el("span", {}, place)),
      );
      li.style.setProperty("--share", String(share));
      return li;
    }),
  );
  $("res-more").replaceChildren(el("div", { class: "po-ledge", "aria-hidden": "true" }), ...(result.best ? [el("div", { class: "po-moments" }, result.best, result.biggest)] : []));
}

/** A small card on the podium; dark when its fuse blew. */
function smallCard({ v }, dark) {
  const node = cardNode(v, "s", { both: true });
  node.classList.toggle("is-dark", dark);
  return node;
}

function renderScores(over) {
  const ranked = [...state.players].sort((a, b) => b.total - a.total);
  const winner = state.players.find((p) => p.id === state.winner);
  const seven = state.players.find(litSeven);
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
        el("span", { class: "opp-cards" }, ...p.cards.map((c) => smallCard(c, p.status === "blown"))),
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

async function arrive() {
  // A link to another room beats the seat this device still remembers.
  const invited = cleanCode(location.hash.slice(1));
  const wanted = (code) => !invited || invited === code;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SEAT_KEY));
    if (saved?.code && saved.token && wanted(saved.code)) return sit(saved);
  } catch {
    /* nothing in this tab */
  }
  // The tab or the app was closed: go back to the seat, unless someone is on it right now.
  const table = await findSeat();
  if (seat) return;
  if (table && !table.connected && wanted(table.code)) {
    sit({ code: table.code, token: table.token });
    return void toast("You’re back at your table.");
  }
  // An invite link opens the game with its code filled in.
  if (invited) openGame(invited);
}
arrive();
