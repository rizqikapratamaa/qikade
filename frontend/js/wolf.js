// Wolf Moon: Pine Hollow's screens (ADR-0031): the card you were dealt, the houses by night and by day,
// the big moments between them, and who was who at the end. The server sends each seat only what it may
// know; nothing is worked out here that would need more than that. The big moments last the same and
// sound the same for every seat, and skipping one only hides your own.

import { el } from "./api.js";
import { artNode } from "./art-node.js";
import { clear } from "./fx.js";
import { music, sfx } from "./game-audio.js";
import { ROLES, historyLines, mixLine, outLine, seatPlace, wolfLine } from "./wolf-text.js";
import { cardBack, fog, logo, portrait, svg } from "./wolf-art.js";
import { backdrop, boxCover, house } from "./wolf-scene.js";
import * as scenes from "./wolf-fx.js";

const $ = (id) => document.getElementById(id);
export { mixLine };

/** The game's box on the shelf. */
export function wolfBox() {
  return el(
    "span",
    { class: "gbox wf-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el("span", { class: "gbox-front" }, el("span", { class: "wf-box-scene" }, artNode(boxCover()), el("span", { class: "wf-box-title" }, artNode(logo(), "wf-logo"))), el("span", { class: "gbox-band" }, "5 to 12 players")),
  );
}

/** A house in the lobby: lit for whoever is here, dark for who is away, waiting for a new neighbour. */
export function wolfHouse(i, p, you) {
  return artNode(house(i, !p ? "empty" : p.connected || p.bot ? "lit" : "dark", { buddy: p?.buddy, mood: p && p.id === you ? "happy" : "calm", day: true }), "wf-house");
}

/** The woods behind the lobby, as a picture a stylesheet can use. */
export const wolfWoods = () => `data:image/svg+xml,${encodeURIComponent(backdrop(true).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="970" height="736" '))}`;

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 * @param {(text: string, bad?: boolean) => void} o.log  a quiet line in the chat
 * @param {(mode: {title: string, note?: string, placeholder: string, shut?: boolean}) => void} o.chatAs
 */
export function createWolf({ act, bubble, log, chatAs }) {
  const root = $("wf-table");
  let state = null;
  let lastSeq = -1;
  let deadline = 0;
  let picked = null; // a seat id, before it is sent
  let stage = ""; // phase and day: a new one forgets what was picked
  let hidden = false; // the role card, turned over
  const seats = new Map();
  let drawnScene = false;
  const queue = []; // big moments still to be shown
  let playing = null;
  let timer = 0;

  const player = (id) => state.players.find((p) => p.id === id);
  const name = (id) => (id === state.you ? "You" : (player(id)?.name ?? "Someone"));
  const theirName = (id) => player(id)?.name ?? "Someone";
  const me = () => player(state.you);

  function build() {
    if (drawnScene) return;
    drawnScene = true;
    $("wf-scene").append(el("div", { class: "wf-night" }, artNode(backdrop(false))), el("div", { class: "wf-day" }, artNode(backdrop(true))));
  }

  // ---------- the big moments ----------

  const buddyOf = (id) => player(id)?.buddy ?? 0;

  /**
   * A table that is narrow or tall shows a whole scene, with a band above and under it; else it fills.
   * On a phone held upright a scene may be drawn `zoom` times as wide, cutting only its empty sides.
   */
  function frame(holder, zoom = 1) {
    const meet = root.clientWidth < root.clientHeight * 1.45;
    const wide = root.clientWidth < root.clientHeight ? zoom : 1;
    for (const node of holder.querySelectorAll(".wf-stage")) {
      node.setAttribute("preserveAspectRatio", meet ? "xMidYMid meet" : "xMidYMid slice");
      node.style.width = `${wide * 100}%`;
      node.style.left = `${(1 - wide) * 50}%`;
    }
  }

  function show() {
    clearTimeout(timer);
    playing = queue.shift() ?? null;
    const box = $("wf-cut");
    const behind = [$("wf-village"), $("wf-end"), $("wf-deal")];
    for (const node of behind) node.inert = Boolean(playing);
    box.hidden = !playing;
    if (!playing) {
      box.replaceChildren();
      if (state?.phase === "gameOver") drawEnding();
      return;
    }
    const { art, extra, title, sub, ms, start, zoom } = playing;
    box.replaceChildren(
      ...[
        artNode(art),
        extra,
        el("div", { class: "wf-caption" }, el("h2", {}, title), sub && el("p", {}, sub)),
        el("button", { type: "button", class: "key small soft wf-skip", onclick: skip }, "Skip"),
      ].filter(Boolean),
    );
    frame(box, zoom);
    start?.();
    timer = setTimeout(show, ms);
  }

  /** Only your own view: what was still to come is said in the chat, and the table is shown. */
  function skip() {
    for (const cut of queue.splice(0)) cut.start?.(true);
    show();
  }

  function enqueue(cut) {
    queue.push(cut);
    if (!playing) show();
  }

  function stop() {
    clearTimeout(timer);
    queue.length = 0;
    playing = null;
    for (const id of ["wf-village", "wf-end", "wf-deal"]) $(id).inert = false;
    $("wf-cut").hidden = true;
    $("wf-cut").replaceChildren();
  }

  /** The ballots as they lay when the count closed, pinned over the barn until the headlamps come on. */
  const lastBallots = () => el("div", { class: "wf-cut-board", "aria-hidden": "true" }, el("div", { class: "wf-board" }, el("b", {}, "Diner"), el("ul", {}, ballots().map(([voter, target], i) => el("li", { style: `animation-delay:${0.15 + i * 0.16}s` }, el("span", {}, voter), el("strong", {}, target))))));

  function play(note) {
    const line = wolfLine(note, name);
    const say = () => line && log(line, note.kind === "verdict" && Boolean(note.out));
    switch (note.kind) {
      case "night":
        say();
        enqueue({ art: scenes.nightfall(), zoom: 1.3, title: "Night falls", sub: "Everyone closes their eyes.", ms: scenes.LENGTHS.nightfall, start: (skipped) => !skipped && sfx.howl() });
        break;
      case "dawn": {
        const you = note.victim === state.you;
        enqueue({ art: scenes.hunt(), zoom: 1.5, title: "The pack is hunting", ms: scenes.LENGTHS.hunt });
        enqueue(
          note.victim
            ? {
                art: scenes.morning(),
                zoom: 1.3,
                title: you ? "You were taken in the night" : `${theirName(note.victim)} was taken in the night`,
                sub: "The window is open. The bed is cold.",
                ms: scenes.LENGTHS.morning,
                start: (skipped) => (say(), !skipped && sfx.taken()),
              }
            : { art: scenes.guard(), zoom: 1.7, title: "Nobody was taken", sub: "Someone stood in the way.", ms: scenes.LENGTHS.guard, start: (skipped) => (say(), !skipped && sfx.dawn()) },
        );
        break;
      }
      case "vote":
        say();
        sfx.vote();
        break;
      case "verdict": {
        const out = note.out && player(note.out);
        if (!out) {
          say();
          sfx.miss();
          break;
        }
        const you = out.id === state.you;
        const wolf = out.role === "werewolf";
        enqueue({ art: scenes.headlights(out.buddy), zoom: 1.7, extra: lastBallots(), title: you ? "You step into the light" : `${out.name} steps into the light`, ms: scenes.LENGTHS.headlights });
        enqueue({
          art: scenes.unmask(wolf, out.buddy),
          zoom: 1.7,
          title: `${you ? "You were" : `${out.name} was`} a ${ROLES[out.role]?.name ?? "Villager"}`,
          sub: wolf ? "The shadow gave it away." : "It was only a shadow.",
          ms: scenes.LENGTHS.verdict,
          start: (skipped) => (say(), !skipped && sfx.gavel()),
        });
        break;
      }
      case "shot":
        enqueue({
          art: scenes.shot(buddyOf(note.target)),
          title: `The Hunter took ${note.target === state.you ? "you" : theirName(note.target)} along`,
          sub: "One shot left. Now none.",
          ms: scenes.LENGTHS.shot,
          start: (skipped) => (say(), !skipped && setTimeout(sfx.shot, 1050)),
        });
        break;
      case "win":
        say();
        break; // the end of the game is its own page
    }
  }

  // ---------- the card ----------

  function mates() {
    return state.players.filter((p) => p.role === "werewolf" && p.id !== state.you).map((p) => p.name);
  }

  /** A card: the picture, and under it the name and the side. */
  const roleCard = (role, buddy) => el("div", { class: "wf-card", "data-role": role }, artNode(portrait(role, buddy), "wf-card-art"), el("div", { class: "wf-plate" }, el("b", {}, ROLES[role].name), el("small", {}, ROLES[role].team)));

  /** Three banks of fog that draw apart from a card just dealt. The same for every role. */
  const mist = () => [0, 1, 2].map((i) => el("span", { class: `wf-mist m${i}`, "aria-hidden": "true" }, artNode(svg("0 0 400 100", fog(6, 8, 388, 84, i === 1 ? "#b9c8c2" : "#8ea4a1"), 'preserveAspectRatio="none" aria-hidden="true"'))));

  function drawDeal() {
    const holder = $("wf-deal");
    const self = me();
    const ready = state.players.filter((p) => p.ready).length;
    const id = `${hidden}:${self.ready}:${ready}:${self.role}:${mates().join()}`;
    if (holder.dataset.id === id) return;
    holder.dataset.id = id;
    const had = holder.contains(document.activeElement);
    const flip = () => {
      hidden = !hidden;
      sfx.flip();
      holder.dataset.id = "";
      drawDeal();
    };
    const pack = mates();
    const role = ROLES[self.role];
    // The card is kept while it is the same card, so that it is not dealt again when somebody gets ready.
    let card = holder.querySelector(".wf-hand");
    if (!card) holder.append((card = el("div", { class: "wf-hand" })), el("div", { class: "wf-story" }));
    const face = `${hidden}:${self.role}`;
    if (card.dataset.face !== face) {
      card.dataset.face = face;
      card.replaceChildren(...(hidden ? [el("button", { type: "button", class: "wf-turn", "aria-label": "Turn over your role card", onclick: flip }, artNode(cardBack(), "wf-back"))] : [roleCard(self.role, self.buddy), ...mist()]));
    }
    holder.querySelector(".wf-story").replaceChildren(
      ...[
        el("p", { class: "wf-private" }, hidden ? "Tap the card to see it again." : "Only you can see this."),
        el("h1", {}, hidden ? "Card hidden" : role.name),
        !hidden && el("p", { class: "wf-does" }, role.text),
        !hidden && self.role === "werewolf" && el("p", { class: "wf-pack" }, pack.length ? `Your pack: ${pack.join(" and ")}` : "You hunt alone."),
        el(
          "div",
          { class: "wf-row" },
          el("button", { type: "button", class: "key go", disabled: self.ready, onclick: () => act("ready") }, self.ready ? "Waiting for the others" : "I am ready"),
          !hidden && el("button", { type: "button", class: "key small soft", onclick: flip }, "Hide card"),
        ),
        el("p", { class: "wf-count" }, `${ready} of ${state.players.filter((p) => p.alive).length} players are ready`),
      ].filter(Boolean),
    );
    if (had) holder.querySelector("button:not(:disabled)")?.focus();
  }

  // ---------- the village ----------

  const living = () => state.players.filter((p) => p.alive);
  const seenBy = (id) => state.seen?.find((s) => s.target === id);
  const lookedTonight = () => state.seen?.find((s) => s.day === state.day);

  /** May this seat be chosen right now, and by what move? */
  function moveFor(p) {
    const self = me();
    if (state.phase === "hunter") return state.hunter === state.you && p.alive && p.id !== state.you ? "shoot" : null;
    if (!self.alive || !p.alive) return null;
    if (state.phase === "day") return p.id !== state.you ? "vote" : null;
    if (state.phase !== "night") return null;
    if (self.role === "werewolf") return p.role !== "werewolf" && !state.picks[state.you] ? "pick" : null;
    if (self.role === "seer") return p.id !== state.you && !lookedTonight() ? "pick" : null;
    if (self.role === "guard") return !state.guarding && p.id !== state.guarded ? "pick" : null;
    return null;
  }

  function tagFor(p) {
    const self = me();
    if (!p.alive) return outLine(p);
    if (p.gone) return "Left";
    if (state.phase === "day" || state.phase === "verdict") {
      if (p.vote === undefined) return state.phase === "day" ? "thinking" : "";
      return p.vote === null ? "skips" : `votes ${theirName(p.vote)}`;
    }
    if (state.phase === "night" && self.role === "werewolf") {
      const wanting = Object.entries(state.picks).filter(([, target]) => target === p.id);
      const wolves = living().filter((w) => w.role === "werewolf");
      if (wanting.length && wanting.length === wolves.length) return wolves.length > 1 ? "Pack agrees" : "Your pick";
      if (wanting.length) return wanting.map(([w]) => (w === state.you ? "Your pick" : `${theirName(w)} picks`)).join(", ");
    }
    if (self.role === "seer" && seenBy(p.id)) return seenBy(p.id).wolf ? "Wolf" : "Not a wolf";
    if (state.phase === "night" && self.role === "guard") {
      if (p.id === state.guarding) return "Watched over";
      if (p.id === state.guarded && !state.guarding) return "Guarded last night";
    }
    if (p.role === "werewolf" && self.role === "werewolf" && p.id !== state.you) return "Wolf";
    return !p.connected ? "Away" : "";
  }

  function drawSeats() {
    const holder = $("wf-seats");
    const mine = state.players.findIndex((p) => p.id === state.you);
    const around = [...state.players.slice(mine), ...state.players.slice(0, mine)];
    for (const [id, node] of seats) {
      if (player(id)) continue;
      node.remove();
      seats.delete(id);
    }
    holder.classList.toggle("crowd", around.length > 8);
    around.forEach((p, i) => {
      const move = moveFor(p);
      let node = seats.get(p.id);
      if (!node) {
        node = el("button", { type: "button", class: "wf-seat", "data-player": p.id });
        node.addEventListener("click", () => {
          picked = picked === p.id ? null : p.id;
          sfx.tap();
          draw();
        });
        seats.set(p.id, node);
      }
      const [x, y] = seatPlace(i, around.length);
      node.style.left = `${x}%`;
      node.style.top = `${y}%`;
      const votes = state.players.filter((v) => v.vote === p.id).length;
      const tag = tagFor(p);
      const said = bubble(p.id);
      node.disabled = !move;
      node.classList.toggle("out", !p.alive);
      node.classList.toggle("wolf", p.role === "werewolf" && state.me.role === "werewolf");
      node.setAttribute("aria-pressed", String(picked === p.id));
      node.setAttribute("aria-label", [p.name, p.id === state.you ? "you" : "", tag, votes ? `${votes} votes` : ""].filter(Boolean).join(", "));
      // Which house is theirs stays; whether its light is on follows the night.
      const own = state.players.findIndex((x) => x.id === p.id);
      const light = !p.alive ? "out" : p.gone || (!p.connected && !p.bot) || (state.phase === "night" && p.id !== state.you) ? "dark" : "lit";
      const day = state.phase === "day" || state.phase === "verdict";
      const key = JSON.stringify([p.name, p.buddy, own, light, day, tag, votes, said ? said.textContent : ""]);
      if (node.dataset.key !== key) {
        node.dataset.key = key;
        node.replaceChildren(
          ...[
            el("span", { class: "wf-face" }, artNode(house(own, light, { buddy: p.buddy, mood: p.id === state.you ? "happy" : "calm", day }), "wf-house"), votes > 0 && el("span", { class: "wf-votes" }, String(votes))),
            el("b", {}, `${p.name}${p.id === state.you ? " (you)" : ""}`),
            el("span", { class: "wf-tag" }, tag),
            said,
          ].filter(Boolean),
        );
      }
      if (holder.children[i] !== node) holder.insertBefore(node, holder.children[i] ?? null);
    });
  }

  /** The words over the village, in its middle, and in the bar under it. */
  function words() {
    const self = me();
    const role = state.me.role;
    const day = state.day;
    const head = { title: "", sub: "", clock: "" };
    let status = ["", ""];
    let line = self.role ? `You are a ${ROLES[role].name}` : "";
    let note = "";
    const keys = [];
    const chosen = picked && player(picked)?.name;
    const send = (label, type, value, extra = {}) =>
      el("button", { type: "button", class: "key small blood", onclick: () => ((picked = null), act(type, value)), ...extra }, label);
    const wait = (label) => el("button", { type: "button", class: "key small soft", disabled: true }, label);

    if (state.phase === "night") {
      head.title = `Night ${day}`;
      head.clock = "Night ends in";
      head.sub = "The village sleeps.";
      status = ["The village sleeps", "Wait for the morning."];
      if (!self.alive) status = ["You are out", "Watch, and talk among those who are out."];
      else if (role === "werewolf") {
        head.sub = "Wolves, choose together.";
        const mineNow = state.picks[state.you];
        const others = Object.entries(state.picks).filter(([w]) => w !== state.you);
        status = mineNow ? ["You have chosen", "Waiting for the night to end."] : ["Who do you take?", "Tap a player."];
        note = others.map(([w, t]) => (t === mineNow ? `You and ${theirName(w)} both want ${theirName(t)}.` : `${theirName(w)} wants ${theirName(t)}. A tie is settled by chance.`)).join(" ");
        if (mineNow) keys.push(el("button", { type: "button", class: "key small soft", onclick: () => act("unpick") }, "Change"));
        else keys.push(picked ? send(`Take ${chosen}`, "pick", picked) : wait("Pick a player"));
      } else if (role === "seer") {
        head.sub = "Seer, open your eyes.";
        const look = lookedTonight();
        status = look ? [`${theirName(look.target)} is ${look.wolf ? "a Werewolf" : "not a wolf"}`, "Your vision stays private."] : ["Look into one player", "Your vision stays private."];
        if (!look) keys.push(picked ? send(`Look at ${chosen}`, "pick", picked) : wait("Pick a player"));
      } else if (role === "guard") {
        head.sub = "Guard, keep watch.";
        status = state.guarding ? [`You watch over ${theirName(state.guarding)}`, "Until the morning."] : ["Who do you protect?", "Not the same one twice in a row."];
        if (!state.guarding) keys.push(picked ? send(`Guard ${chosen}`, "pick", picked) : wait("Pick a player"));
      }
    } else if (state.phase === "day") {
      head.title = state.victim ? `Day ${day}: the wolves took ${theirName(state.victim)}` : `Day ${day}: nobody was taken`;
      head.sub = "Talk it over, then vote one player out.";
      head.clock = "Vote closes in";
      status = ["Cast your vote", "Tap a player. The most votes leaves; a tie spares everyone."];
      if (!self.alive) status = ["You are out", "The village votes without you."];
      else {
        note = role === "werewolf" ? "Blend in. Who takes the blame?" : "Only you can see your card. Votes are public.";
        const voted = self.vote !== undefined;
        if (voted) note = self.vote === null ? "You skip this vote." : `Your vote: ${theirName(self.vote)}`;
        keys.push(el("button", { type: "button", class: "key small soft", disabled: voted && self.vote === null, onclick: () => ((picked = null), act("vote", null)) }, "Skip vote"));
        keys.push(picked && picked !== self.vote ? send(`Vote out ${chosen}`, "vote", picked) : wait("Pick a player"));
      }
    } else if (state.phase === "verdict") {
      const out = state.verdict.out && player(state.verdict.out);
      head.title = `Day ${day}: the vote`;
      head.sub = out ? `${name(out.id) === "You" ? "You were" : `${out.name} was`} voted out.` : "A tie. Nobody left.";
      status = out ? [`${out.name} was a ${ROLES[out.role].name}`, "Night falls soon."] : ["Nobody leaves", "Night falls soon."];
    } else if (state.phase === "hunter") {
      const hunting = state.hunter === state.you;
      head.title = "The Hunter’s last shot";
      head.sub = hunting ? "You are out. Take one other player with you." : `${theirName(state.hunter)} was the Hunter.`;
      head.clock = "The shot comes in";
      status = hunting ? ["Who comes with you?", "Tap a player."] : [`${theirName(state.hunter)} takes aim`, "Wait for the shot."];
      if (hunting) {
        keys.push(el("button", { type: "button", class: "key small soft", onclick: () => ((picked = null), act("shoot", null)) }, "Hold fire"));
        keys.push(picked ? send(`Shoot ${chosen}`, "shoot", picked) : wait("Pick a player"));
      }
    }
    return { head, status, line, note, keys };
  }

  /** Who voted whom, in seat order. */
  const ballots = () => state.players.filter((p) => p.vote !== undefined).map((p) => [p.id === state.you ? "You" : p.name, p.vote === null ? "skips" : theirName(p.vote), p.id]);

  /** The diner's noticeboard: the same public votes as under the houses, to be counted at a glance. */
  function drawBoard() {
    const board = $("wf-board");
    const list = state.phase === "day" || state.phase === "verdict" ? ballots() : [];
    board.hidden = !list.length;
    const pins = board.querySelector("ul");
    const had = new Map([...pins.children].map((li) => [li.dataset.voter, li]));
    pins.replaceChildren(
      ...list.map(([voter, target, id]) => {
        const old = had.get(id);
        if (old && old.dataset.target === target) return old;
        return el("li", { "data-voter": id, "data-target": target }, el("span", {}, voter), el("strong", {}, target));
      }),
    );
  }

  /** The Seer's own look, in the middle of the square. Nobody else is sent `seen`. */
  function drawMirror() {
    const holder = $("wf-mirror");
    const look = state.phase === "night" && state.me.alive && state.me.role === "seer" ? lookedTonight() : null;
    const id = look ? `${look.day}:${look.target}` : "";
    holder.hidden = !look;
    if (holder.dataset.id === id) return;
    holder.dataset.id = id;
    holder.replaceChildren(...(look ? [artNode(scenes.mirror({ wolf: look.wolf, buddy: buddyOf(look.target) }))] : []));
  }

  function drawVillage() {
    drawSeats();
    drawBoard();
    drawMirror();
    const { head, status, line, note, keys } = words();
    const set = (id, text) => {
      if ($(id).textContent !== text) $(id).textContent = text;
    };
    set("wf-title", head.title);
    set("wf-sub", head.sub);
    set("wf-clock-label", head.clock);
    set("wf-head", status[0]);
    set("wf-detail", status[1]);
    set("wf-you", line);
    set("wf-note", note);
    const art = $("wf-role");
    if (art.dataset.role !== state.me.role) {
      art.dataset.role = state.me.role;
      art.replaceChildren(artNode(portrait(state.me.role, me().buddy)));
    }
    // Rebuilt only when it changes, so that a button keeps the focus and a press is never lost.
    const bar = $("wf-keys");
    const id = keys.map((b) => `${b.textContent}:${b.disabled}`).join("|");
    if (bar.dataset.id !== id) {
      bar.dataset.id = id;
      const had = bar.contains(document.activeElement);
      bar.replaceChildren(...keys);
      if (had) bar.querySelector("button:not(:disabled)")?.focus();
    }
  }

  // ---------- the end ----------

  /** The last scene, above who was who. It waits for whatever big moment is still on. */
  function drawEnding(again = false) {
    const holder = $("wf-ending");
    if (!holder || playing || (!again && holder.firstChild)) return;
    const village = state.winner === "village";
    const standing = state.players.filter((p) => p.alive && p.role !== "werewolf").map((p) => p.buddy);
    holder.replaceChildren(artNode(village ? scenes.villageWins(standing) : scenes.wolvesWin()));
  }

  function drawEnd() {
    const holder = $("wf-end");
    const hosting = state.host === state.you;
    const id = `${state.winner}:${state.players.map((p) => p.id + p.role).join()}:${hosting}`;
    if (holder.dataset.id !== id) {
      holder.dataset.id = id;
      const village = state.winner === "village";
      holder.replaceChildren(
        el(
          "div",
          { class: "wf-final" },
          el("div", { id: "wf-ending" }),
          el("div", { class: "wf-verdict" }, el("h1", {}, village ? "The village wins" : "The wolves win"), el("p", {}, village ? "Every wolf is out." : "The wolves are as many as everyone else.")),
        ),
        el(
          "div",
          { class: "wf-credits" },
          el("h2", {}, "Who they were"),
          el(
            "ul",
            { class: "wf-cast", "aria-label": "Who was who" },
            state.players.map((p) =>
              el("li", { class: p.alive ? "" : "out", "data-role": p.role }, artNode(portrait(p.role, p.buddy)), el("b", {}, `${p.name}${p.id === state.you ? " (you)" : ""}`), el("span", {}, ROLES[p.role].name), el("small", {}, outLine(p))),
            ),
          ),
          el(
            "section",
            { "aria-label": "What happened" },
            el("h2", {}, "What happened"),
            el("ol", {}, historyLines(state.history, theirName, (id) => player(id)?.role).map(([when, what]) => el("li", {}, el("b", {}, when), el("span", {}, what)))),
          ),
          el(
            "div",
            { class: "wf-row" },
            hosting
              ? el("button", { type: "button", class: "key go", onclick: () => act("again") }, "Play again")
              : el("p", {}, `Waiting for ${theirName(state.host)} to open a new game.`),
            el("button", { type: "button", class: "key small soft", onclick: () => drawEnding(true) }, "Watch again"),
            el("button", { type: "button", class: "key small soft", onclick: () => $("leave").click() }, "Back to the arcade"),
          ),
        ),
      );
    }
    drawEnding();
  }

  // ---------- drawing ----------

  /** The chat says who can hear you. */
  function voice() {
    if (state.phase === "gameOver") return chatAs({ title: "Chat", placeholder: "Say something" });
    if (!state.me.alive) return chatAs({ title: "Those who are out", note: "The living cannot hear you", placeholder: "Talk to the others who are out" });
    if (state.phase === "night" && state.me.role === "werewolf") return chatAs({ title: "Wolf pack", note: "The village cannot see it", placeholder: "Whisper to the pack" });
    if (state.phase === "night" || state.phase === "deal") return chatAs({ title: "Village", note: "Quiet until morning", placeholder: "The village is asleep", shut: true });
    return chatAs({ title: "Village", note: "Everyone hears you", placeholder: "Say something" });
  }

  function draw() {
    if (!state || root.hidden) return;
    const view = state.phase === "deal" ? "deal" : state.phase === "gameOver" ? "end" : "village";
    root.dataset.view = view;
    root.dataset.sky = state.phase === "day" || state.phase === "verdict" || (state.phase === "gameOver" && state.winner === "village") ? "day" : "night";
    $("wf-deal").hidden = view !== "deal";
    $("wf-village").hidden = view !== "village";
    $("wf-end").hidden = view !== "end";
    if (view === "deal") drawDeal();
    else if (view === "end") drawEnd();
    else drawVillage();
    voice();
    tick();
  }

  function tick() {
    if (!state || root.hidden) return;
    const left = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
    const text = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "";
    $("wf-clock").textContent = text;
    // The last ten seconds of a night or a vote are heard.
    if (left > 0 && left <= 5 && (state.phase === "night" || state.phase === "day") && state.me.alive) sfx.heart();
  }
  setInterval(tick, 1000);

  return {
    theme: () => (!state || state.phase === "lobby" ? "wolfDay" : state.phase === "day" || state.phase === "verdict" ? "wolfDay" : "wolfNight"),

    /** A new snapshot of a game under way, or just over. */
    show(next) {
      const first = lastSeq < 0 || !state;
      const before = state?.phase;
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      build();
      root.hidden = false;
      const now = `${next.phase}:${next.day}`;
      if (now !== stage) {
        stage = now;
        picked = null;
      }
      if (next.phase === "deal" && before !== "deal") hidden = false;
      music(this.theme());
      const fresh = state.notes.filter((n) => n.seq > lastSeq);
      if (fresh.length) lastSeq = fresh.at(-1).seq;
      if (first) {
        stop();
        lastSeq = state.notes.at(-1)?.seq ?? 0;
        draw();
        if (next.phase === "deal") sfx.flip();
        return;
      }
      // Before the table is drawn, so that the last page waits for the moments that lead to it.
      for (const note of fresh) play(note);
      draw();
      if (next.phase === "gameOver" && before && before !== "gameOver") {
        if ((next.me.role === "werewolf") === (next.winner === "wolves")) sfx.win();
        else sfx.sad();
      }
      if (next.phase === "hunter" && next.hunter === next.you && before !== "hunter") sfx.turn();
    },

    redraw() {
      if (state && !root.hidden && root.dataset.view === "village") drawSeats();
    },

    reset() {
      root.hidden = true;
      stop();
      clear();
      lastSeq = -1;
      state = null;
      stage = "";
      picked = null;
      hidden = false;
      for (const id of ["wf-deal", "wf-end", "wf-keys", "wf-role", "wf-mirror"]) {
        $(id).dataset.id = "";
        $(id).dataset.role = "";
        $(id).replaceChildren();
      }
      $("wf-board").querySelector("ul").replaceChildren();
      $("wf-seats").replaceChildren();
      seats.clear();
    },
  };
}
