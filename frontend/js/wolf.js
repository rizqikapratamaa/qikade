// Wolf Moon's screens (ADR-0031): the card you were dealt, the village by night and by day, and who
// was who at the end. The server sends each seat only what it may know; nothing is worked out here
// that would need more than that.

import { el } from "./api.js";
import { buddy } from "./arcade-art.js";
import { artNode } from "./art-node.js";
import { blown, clear, confetti, fireworks, ring, sparks, zap } from "./fx.js";
import { music, sfx } from "./game-audio.js";
import { ROLES, historyLines, mixLine, outLine, seatPlace, wolfLine } from "./wolf-text.js";
import { CARD_BACK, LOGO, ROLE_ART, VILLAGE } from "./wolf-art.js";

const $ = (id) => document.getElementById(id);
export { mixLine };

/** The corner of the village with the moon in it. */
function boxScene() {
  const scene = artNode(VILLAGE.night);
  scene.setAttribute("viewBox", "810 40 340 320");
  return scene;
}

/** The game's box on the shelf. */
export function wolfBox() {
  return el(
    "span",
    { class: "gbox wf-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el("span", { class: "gbox-front" }, el("span", { class: "wf-box-title" }, artNode(LOGO, "wf-logo")), el("span", { class: "wf-box-scene" }, boxScene()), el("span", { class: "gbox-band" }, "5 to 12 players")),
  );
}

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

  const player = (id) => state.players.find((p) => p.id === id);
  const name = (id) => (id === state.you ? "You" : (player(id)?.name ?? "Someone"));
  const theirName = (id) => player(id)?.name ?? "Someone";
  const me = () => player(state.you);

  function build() {
    if (drawnScene) return;
    drawnScene = true;
    $("wf-scene").append(el("div", { class: "wf-night" }, artNode(VILLAGE.night)), el("div", { class: "wf-day" }, artNode(VILLAGE.day)));
  }

  // ---------- what happened ----------

  const nodeOf = (id) => seats.get(id)?.querySelector(".wf-face") ?? null;

  function play(note) {
    const line = wolfLine(note, name);
    if (line) log(line, note.kind === "verdict" && Boolean(note.out));
    switch (note.kind) {
      case "night":
        sfx.howl();
        break;
      case "dawn":
        if (note.victim) {
          sfx.taken();
          setTimeout(() => blown(nodeOf(note.victim)), 600);
        } else sfx.dawn();
        break;
      case "vote":
        sfx.vote();
        break;
      case "verdict":
        if (note.out) {
          sfx.gavel();
          ring(nodeOf(note.out), "#ff5c6c");
          sparks(nodeOf(note.out), 26, ["#ff5c6c", "#ffd27a", "#fff1cc"]);
        } else sfx.miss();
        break;
      case "shot":
        sfx.shot();
        zap(nodeOf(note.target), "#ffd27a");
        setTimeout(() => blown(nodeOf(note.target)), 200);
        break;
      case "win":
        break;
    }
  }

  // ---------- the card ----------

  function mates() {
    return state.players.filter((p) => p.role === "werewolf" && p.id !== state.you).map((p) => p.name);
  }

  function roleCard(role) {
    const r = ROLES[role];
    return el("div", { class: "wf-card", "data-role": role }, artNode(ROLE_ART[role], "wf-card-art"), el("b", {}, r.name), el("span", {}, r.text), el("small", {}, `Team ${r.team}`));
  }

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
    holder.replaceChildren(
      ...[
        el("h1", {}, hidden ? "Card hidden" : "Your role"),
        el("p", {}, hidden ? "Tap the card to see it again." : "Only you can see this."),
        hidden
          ? el("button", { type: "button", class: "wf-turn", "aria-label": "Turn over your role card", onclick: flip }, artNode(CARD_BACK, "wf-back"))
          : roleCard(self.role),
        !hidden && self.role === "werewolf" && el("p", { class: "wf-pack" }, pack.length ? `Your pack: ${pack.join(" and ")}` : "You hunt alone."),
        el(
          "div",
          { class: "wf-row" },
          !hidden && el("button", { type: "button", class: "key small soft", onclick: flip }, "Hide card"),
          el("button", { type: "button", class: "key go", disabled: self.ready, onclick: () => act("ready") }, self.ready ? "Waiting for the others" : "I am ready"),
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
      const key = JSON.stringify([p.name, p.buddy, p.alive, tag, votes, said ? said.textContent : ""]);
      if (node.dataset.key !== key) {
        node.dataset.key = key;
        node.replaceChildren(
          ...[
            el("span", { class: "wf-face" }, buddy(p.buddy, !p.alive ? "blown" : "calm"), votes > 0 && el("span", { class: "wf-votes" }, String(votes))),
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
        status = look ? [`${theirName(look.target)} is ${look.wolf ? "a wolf" : "not a wolf"}`, "Your vision stays private."] : ["Look into one player", "Your vision stays private."];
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

  function drawVillage() {
    drawSeats();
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
      art.replaceChildren(artNode(ROLE_ART[state.me.role]));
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

  function drawEnd() {
    const holder = $("wf-end");
    const hosting = state.host === state.you;
    const id = `${state.winner}:${state.players.map((p) => p.id + p.role).join()}:${hosting}`;
    if (holder.dataset.id === id) return;
    holder.dataset.id = id;
    const village = state.winner === "village";
    holder.replaceChildren(
      el("h1", {}, village ? "The village wins" : "The wolves win"),
      el("p", {}, village ? "Every wolf is out." : "The wolves are as many as everyone else."),
      el(
        "ul",
        { class: "wf-cast", "aria-label": "Who was who" },
        state.players.map((p) =>
          el(
            "li",
            { class: p.alive ? "" : "out", "data-role": p.role },
            artNode(ROLE_ART[p.role]),
            el("b", {}, `${p.name}${p.id === state.you ? " (you)" : ""}`),
            el("span", {}, ROLES[p.role].name),
            el("small", {}, outLine(p)),
          ),
        ),
      ),
      el(
        "section",
        { "aria-label": "What happened" },
        el("h2", {}, "What happened"),
        el(
          "ol",
          {},
          historyLines(state.history, theirName, (id) => player(id)?.role).map(([when, what]) => el("li", {}, el("b", {}, when), el("span", {}, what))),
        ),
      ),
      el(
        "div",
        { class: "wf-row" },
        el("button", { type: "button", class: "key soft", onclick: () => $("leave").click() }, "Back to the arcade"),
        hosting
          ? el("button", { type: "button", class: "key go", onclick: () => act("again") }, "Play again")
          : el("p", {}, `Waiting for ${theirName(state.host)} to open a new game.`),
      ),
    );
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
      draw();
      if (first) {
        lastSeq = state.notes.at(-1)?.seq ?? 0;
        if (next.phase === "deal") sfx.flip();
        return;
      }
      for (const note of fresh) play(note);
      if (next.phase === "gameOver" && before && before !== "gameOver") {
        const won = (next.me.role === "werewolf") === (next.winner === "wolves");
        if (won) {
          sfx.win();
          confetti(2);
          fireworks(3);
        } else sfx.sad();
      }
      if (next.phase === "hunter" && next.hunter === next.you && before !== "hunter") sfx.turn();
    },

    redraw() {
      if (state && !root.hidden && root.dataset.view === "village") drawSeats();
    },

    reset() {
      root.hidden = true;
      clear();
      lastSeq = -1;
      state = null;
      stage = "";
      picked = null;
      hidden = false;
      for (const id of ["wf-deal", "wf-end", "wf-keys", "wf-role"]) {
        $(id).dataset.id = "";
        $(id).dataset.role = "";
        $(id).replaceChildren();
      }
      $("wf-seats").replaceChildren();
      seats.clear();
    },
  };
}
