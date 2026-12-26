// The arcade page (ADR-0027): join or create a room, then draw what the server says is on the table.
// This module decides nothing about the game. Names and chat text only ever reach the DOM as text.

import { el, getJson, logout, request } from "./api.js";
import { buddy, cardNode, gameBox } from "./arcade-art.js";
import { ACTIONS, BUDDIES, cleanCode, faceOf, headline, noteLine, parseEvents, showCode } from "./arcade-cards.js";
import { openRules } from "./how-to-play.js";
import { wireLoginLinks } from "./login-form.js";
import * as settings from "./settings.js";
import { follow, toast } from "./toast.js";
import { sheet } from "./ui.js";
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

$("box-play").append(gameBox());
$("game-box").append(gameBox());
$("props").append(
  ...["lock", "surge", "fuse"].map((kind) => {
    const card = cardNode(kind);
    card.querySelector(".card-face").textContent = ACTIONS[kind].name;
    return card;
  }),
);

// ---------- the shelf and the game's dialog ----------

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
$("box-play").addEventListener("click", () => openGame());
$("game-close").addEventListener("click", () => game.close());
game.addEventListener("click", (e) => e.target === game && game.close()); // a click beside it
$("bar-form").addEventListener("submit", (e) => {
  e.preventDefault();
  openGame($("bar-code").value);
});

const rules = (play, label) => openRules({ play, label });
$("shelf-rules").addEventListener("click", () => rules(() => openGame(), "Play now"));
$("game-rules").addEventListener("click", () => rules(() => {}, "Play now"));
$("rules-btn").addEventListener("click", () => rules(() => {}, "Back to the table"));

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
    const res = await request(url, { method: "POST", json: { name, buddy: chosen }, redirectOn401: false });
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
    state = event;
    setDeadline(event.msLeft);
    feed(first);
    render();
  } else if (event.type === "history") {
    $("chat-log").replaceChildren();
    for (const m of event.messages) addMessage(m);
  } else if (event.type === "chat") {
    addMessage(event.message);
    const from = event.message.from;
    if (from !== state?.you) {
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
    else if (res.status !== 409) toast(explain(res.status, error), { tone: "bad" });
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
$("targets").append(...[100, 200, 300].map((n) => el("button", { type: "button", role: "radio", onclick: () => act("target", n) }, String(n))));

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
  addLine(el("li", { class: "msg" }, buddy(m.buddy), el("p", {}, name, el("span", {}, m.text))));
}

/** What happened at the table, as quiet lines between the messages. Kept only on this page. */
function feed(first) {
  if (!state.round) lastSeq = 0; // back in the lobby: the next game counts from one again
  const name = (id) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  for (const note of state.notes) {
    if (note.seq <= lastSeq) continue;
    lastSeq = note.seq;
    if (!first && note.kind !== "draw") addLine(el("li", { class: `event ${note.kind === "blown" ? "bad" : ""}` }, noteLine(note, name, state.you)));
  }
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

const views = ["home", "lobby", "table", "results"]; // "home" is the shelf

function render() {
  const view = !state ? "home" : state.phase === "lobby" ? "lobby" : state.phase === "playing" ? "table" : "results";
  for (const v of views) $(v).hidden = v !== view;
  document.body.dataset.view = view;
  const inRoom = view !== "home";
  chat.hidden = $("chat-toggle").hidden = $("leave").hidden = $("room-bar").hidden = $("rules-btn").hidden = !inRoom;
  // In a room, nothing in the bar leads away from the table. CSS decides who sees what outside it.
  document.body.classList.toggle("in-room", inRoom);
  if (!state) return;
  const host = state.players.find((p) => p.id === state.host)?.name ?? "the host";
  $("room-bar").replaceChildren(
    "Room ",
    el("b", {}, showCode(state.code)),
    state.round ? `, round ${state.round}` : "",
    el("span", { class: "long" }, state.round ? `, first to ${state.target}` : ""),
  );
  if (view === "lobby") renderLobby(host);
  else if (view === "table") renderTable();
  else renderResults(host);
}

function renderLobby(host) {
  const hosting = state.host === state.you;
  $("lobby-code").textContent = showCode(state.code);
  // You sit at the bottom; the others follow clockwise.
  const mine = state.players.findIndex((p) => p.id === state.you);
  const around = [...state.players.slice(mine), ...state.players.slice(0, mine)];
  $("lobby-seats").replaceChildren(
    ...Array.from({ length: 8 }, (_, i) => {
      const p = around[i];
      const note = !p ? "send the code" : !p.connected ? "Connecting" : p.id === state.host ? "Host" : "At the table";
      return el(
        "li",
        { class: `seat at-${i}${p ? "" : " empty"}` },
        el("span", { class: "seat-face" }, p ? buddy(p.buddy, p.id === state.you ? "happy" : "calm") : "+"),
        el("b", {}, p ? `${p.name}${p.id === state.you ? " (you)" : ""}` : "Empty seat"),
        el("span", { class: "seat-note" }, note),
        p && bubble(p.id),
      );
    }),
  );
  [...$("targets").children].forEach((b) => {
    b.setAttribute("aria-checked", String(Number(b.textContent) === state.target));
    b.disabled = !hosting;
  });
  $("start").hidden = !hosting;
  $("start").disabled = state.players.length < 2;
  const count = `${state.players.length} of 8 seats taken.`;
  $("lobby-hint").textContent = hosting ? `${count} You can start with 2 or more.` : `${count} Waiting for ${host} to start.`;
}

const bubble = (id) => bubbles.has(id) && el("span", { class: "bubble", "aria-hidden": "true" }, bubbles.get(id).text);

const STATUS = { banked: "Banked", blown: "Fuse blown", out: "Left", in: "" };
const lampsLit = (p) => Math.min(7, new Set(p.numbers).size);

function opponent(p, at) {
  const status = p.status === "banked" ? `Banked ${p.points}` : STATUS[p.status] || `${lampsLit(p)} of 7 lamps`;
  return el(
    "article",
    { class: `opp ${p.status}${state.turn === p.id || state.pick?.by === p.id ? " is-turn" : ""}`, "data-at": at, "aria-label": p.name },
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
  const over = state.phase === "gameOver";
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
        { class: `place-${Math.min(i + 1, 4)}` },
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
  const hosting = state.host === state.you;
  $("next").hidden = !hosting;
  $("next").textContent = over ? "Play again" : "Next round";
  $("res-wait").textContent = hosting ? "" : `Waiting for ${host} to ${over ? "open a new game" : "deal the next round"}.`;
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
