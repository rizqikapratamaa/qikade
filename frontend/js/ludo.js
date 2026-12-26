// Ludo's screens (ADR-0030): the tilted board, the four corners and the die. The server decides
// everything; this draws the last snapshot and walks the pawns through what happened since.

import { el } from "./api.js";
import { artNode } from "./art-node.js";
import { blown, confetti, lamp, ring, sparks } from "./fx.js";
import { music, sfx } from "./game-audio.js";
import { BOARD, LOGO } from "./ludo-art.js";
import { COLOURS, COLOUR_NAMES, ludoPawn, spot } from "./ludo-board.js";
import * as settings from "./settings.js";
import { die } from "./tycoon-view.js";

const $ = (id) => document.getElementById(id);
const PAWN_W = 40;
const PAWN_H = 55;
const PAWN_FOOT = 51; // from the top of the drawing to where it stands
/** Where each colour's name is written on its yard. */
const YARD_NAMES = [[120, 364], [120, 6], [480, 6], [480, 364]];

/** A board seen at an angle: `place(players, can)` sets the pawns, `fit` scales it to its holder. */
export function ludoBoard({ onPawn } = {}) {
  const names = YARD_NAMES.map(([x, y]) => {
    const tag = el("span", { class: "lu-yard-name" });
    tag.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`;
    return tag;
  });
  const board = el("div", { class: "lu-board" }, artNode(BOARD, "lu-art"), ...names);
  const camera = el("div", { class: "lu-camera" }, board);
  const pawns = new Map(); // `${seat id}:${pawn}` -> node

  return {
    camera,
    board,
    token: (id, i) => pawns.get(`${id}:${i}`),

    /** @param {{id:string,name:string,color:number,pawns:number[]}[]} players */
    place(players, { can = [], mine = null } = {}) {
      names.forEach((tag, color) => (tag.textContent = players.find((p) => p.color === color)?.name ?? ""));
      const all = players.flatMap((p) => p.pawns.map((place, i) => ({ key: `${p.id}:${i}`, p, i, place, at: spot(p.color, i, place) })));
      const stacks = Map.groupBy ? Map.groupBy(all, (x) => x.at.join()) : groupBy(all, (x) => x.at.join());
      const seen = new Set();
      for (const stack of stacks.values()) {
        stack.forEach(({ key, p, i, place, at }, k) => {
          seen.add(key);
          let node = pawns.get(key);
          if (!node) {
            node = el(onPawn ? "button" : "span", { class: "lu-pawn", ...(onPawn && { type: "button" }) }, ludoPawn(p.color));
            if (onPawn) node.addEventListener("click", () => onPawn(i));
            pawns.set(key, node);
            board.append(node);
          }
          const many = stack.length > 1;
          const dx = many ? [-9, 9, -9, 9][k % 4] : 0;
          const dy = stack.length > 2 ? [-7, -7, 7, 7][k % 4] : 0;
          const scale = place === 56 ? 0.62 : many ? 0.78 : 1;
          node.style.setProperty("--x", `${at[0] + dx - PAWN_W / 2}px`);
          node.style.setProperty("--y", `${at[1] + dy - PAWN_FOOT}px`);
          node.style.setProperty("--s", String(scale));
          // The nearer row of the board is in front.
          node.style.zIndex = String(Math.round(at[1] + dy));
          const movable = p.id === mine && can.includes(i);
          node.classList.toggle("can", movable);
          if (onPawn) {
            node.disabled = !movable;
            node.setAttribute("aria-label", `${p.name}, pawn ${i + 1}${movable ? ", move it" : ""}`);
          }
        });
      }
      for (const [key, node] of pawns) {
        if (seen.has(key)) continue;
        node.remove();
        pawns.delete(key);
      }
    },

    /** Scale to the room there is; `flat` looks straight down. */
    fit(holder, flat) {
      const box = holder.getBoundingClientRect();
      if (!box.width || !box.height) return;
      camera.classList.toggle("flat", flat);
      camera.style.setProperty("--k", String(Math.min(box.width / (flat ? 660 : 740), box.height / (flat ? 660 : 590), 1.15)));
    },
  };
}

function groupBy(list, key) {
  const out = new Map();
  for (const item of list) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
}

/** The game's box on the shelf. Drawn in percent, so that it shrinks with the box. */
export function ludoBox() {
  const stand = (color, i, place) => {
    const [x, y] = spot(color, i, place);
    const holder = el("span", { class: "lu-mini-pawn" }, ludoPawn(color));
    holder.style.left = `${x / 6}%`;
    holder.style.top = `${y / 6}%`;
    holder.style.zIndex = String(y);
    return holder;
  };
  const pawns = [[0, 0, -1], [0, 1, -1], [0, 2, 12], [1, 0, -1], [1, 1, 3], [2, 0, -1], [2, 1, 30], [3, 0, -1], [3, 1, -1], [3, 2, 45]];
  return el(
    "span",
    { class: "gbox lu-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el(
      "span",
      { class: "gbox-front" },
      el("span", { class: "lu-plate" }, artNode(LOGO, "lu-logo")),
      el("span", { class: "lu-mini" }, artNode(BOARD, "lu-art"), ...pawns.map((p) => stand(...p))),
      el("span", { class: "gbox-band" }, "2 to 4 players"),
    ),
  );
}

/** What the last thing that happened means, in words. */
export function ludoLine(note, name, you) {
  const who = note.player === you ? "You" : name(note.player);
  switch (note.kind) {
    case "roll":
      return `${who} rolled a ${note.die}`;
    case "move":
      return note.from === -1 ? `${who} brought a pawn out` : `${who} moved ${note.to - note.from}`;
    case "capture":
      return `${who} sent ${note.victim === you ? "you" : name(note.victim)} back home`;
    case "home":
      return `${who} got a pawn home`;
    case "pass":
      return note.why === "sixes" ? "Three sixes in a row, turn passes" : "No move this turn";
    case "win":
      return note.player === you ? "You win" : `${who} wins`;
    default:
      return "";
  }
}

export function ludoStandings(state) {
  const rows = state.places.map((id) => {
    const p = state.players.find((x) => x.id === id);
    if (!p) return null;
    const home = p.pawns.filter((q) => q === 56).length;
    const sent = p.captures ? `sent ${p.captures} ${p.captures === 1 ? "rival" : "rivals"} home` : "sent nobody home";
    return { player: p, total: `${home} of ${p.pawns.length} home`, detail: sent, share: p.pawns.reduce((n, q) => n + q + 1, 0) / (p.pawns.length * 57) };
  });
  const winner = state.players.find((p) => p.id === state.winner);
  const you = winner?.id === state.you;
  const allHome = winner?.pawns.every((q) => q === 56);
  return {
    title: `${you ? "You win" : `${winner?.name ?? "Someone"} wins`}`,
    sub: allHome ? `All of ${you ? "your" : `${winner.name}’s`} pawns are home. The rest are placed by how far they got.` : "Everyone else has left the table.",
    rows: rows.filter(Boolean),
  };
}

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 */
export function createLudo({ act, bubble }) {
  const root = $("lu-table");
  let state = null;
  let board = null;
  let flat = false;
  let lastSeq = -1;
  let chain = Promise.resolve();
  let pending = 0;
  let generation = 0;
  let shownTurn = null;
  let deadline = 0;
  const shown = new Map(); // seat id -> the places its pawns are drawn at
  const cube = die();
  const corners = new Map();

  const player = (id) => state.players.find((p) => p.id === id);
  const name = (id) => player(id)?.name ?? "Someone";

  function build() {
    if (board) return;
    board = ludoBoard({ onPawn: (i) => act("move", i) });
    $("lu-view").append(board.camera);
    $("lu-die").append(cube.node);
    cube.show(1);
    new ResizeObserver(fit).observe($("lu-view"));
  }

  const fit = () => board && !root.hidden && board.fit($("lu-view"), flat);

  $("lu-flat").addEventListener("click", () => {
    flat = !flat;
    $("lu-flat").textContent = flat ? "Tilt board" : "Top view";
    fit();
  });
  $("lu-roll").addEventListener("click", () => act("roll"));

  // ---------- what happened ----------

  const still = () => settings.reducedMotion() || document.hidden || pending > 6;
  const wait = (ms) => (still() ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));

  async function play(note, live) {
    say(ludoLine(note, name, state.you));
    switch (note.kind) {
      case "roll":
        cube.show(note.die, ++turns, 1);
        sfx.dice();
        await wait(850);
        break;
      case "move": {
        const places = shown.get(note.player);
        if (!places) break;
        if (note.from === -1) {
          places[note.pawn] = 0;
          drawBoard();
          sfx.out();
          ring(board.token(note.player, note.pawn), COLOURS[player(note.player)?.color ?? 0]);
          await wait(320);
          break;
        }
        for (let place = note.from + 1; place <= note.to && live(); place++) {
          if (still()) place = note.to;
          places[note.pawn] = place;
          drawBoard();
          sfx.hop(place - note.from);
          await wait(170);
        }
        break;
      }
      case "capture": {
        const places = shown.get(note.victim);
        const truth = player(note.victim)?.pawns ?? [];
        // The pawn the server now has in the yard, while the board still shows it out.
        const i = places?.findIndex((q, k) => q !== -1 && truth[k] === -1) ?? -1;
        if (i < 0) break;
        sfx.capture();
        blown(board.token(note.victim, i));
        await wait(260);
        places[i] = -1;
        drawBoard();
        await wait(380);
        break;
      }
      case "home":
        sfx.arrive();
        sparks(corners.get(note.player), 40, [COLOURS[player(note.player)?.color ?? 0], "#ffd27a", "#fff1cc"]);
        lamp(corners.get(note.player));
        await wait(450);
        break;
      case "pass":
        sfx.miss();
        await wait(600);
        break;
      case "win":
        break;
    }
  }

  function queue(notes) {
    const mineNow = generation;
    const live = () => mineNow === generation;
    for (const note of notes) {
      pending++;
      chain = chain
        .then(() => (live() ? play(note, live) : undefined))
        .catch(() => {})
        .then(() => {
          if (!live()) return;
          pending--;
          if (!pending) draw();
        });
    }
  }
  let turns = 0;

  // ---------- drawing ----------

  const say = (text) => {
    if ($("lu-detail").textContent !== text) $("lu-detail").textContent = text;
  };

  function drawBoard() {
    const players = state.players.map((p) => ({ ...p, pawns: shown.get(p.id) ?? p.pawns }));
    const mine = !pending && state.turn === state.you ? state.you : null;
    board.place(players, { can: state.movable, mine });
  }

  function drawCorners() {
    const holder = $("lu-players");
    for (const [id, node] of corners) {
      if (player(id)) continue;
      node.remove();
      corners.delete(id);
    }
    for (const p of state.players) {
      let node = corners.get(p.id);
      if (!node) {
        node = el("article", { class: "lu-corner", "data-player": p.id });
        corners.set(p.id, node);
        holder.append(node);
      }
      node.dataset.colour = String(p.color);
      node.classList.toggle("is-turn", state.turn === p.id && state.phase === "playing");
      const places = shown.get(p.id) ?? p.pawns;
      const home = places.filter((q) => q === 56).length;
      const yard = places.filter((q) => q === -1).length;
      node.setAttribute("aria-label", `${p.name}, ${COLOUR_NAMES[p.color]}, ${home} of ${places.length} home`);
      const said = bubble(p.id);
      node.replaceChildren(
        ...[
          el("header", {}, ludoPawn(p.color, 34), el("b", {}, `${p.name}${p.id === state.you ? " (you)" : ""}`)),
          el("p", {}, el("strong", {}, `${home} of ${places.length} home`), el("span", {}, !p.connected ? "Away" : yard ? `${yard} in yard` : "all out")),
          el(
            "span",
            { class: "lu-progress", "aria-hidden": "true" },
            places.map((q) => {
              const bar = el("i");
              bar.style.setProperty("--done", String((q + 1) / 57));
              return el("span", {}, bar);
            }),
          ),
          said,
        ].filter(Boolean),
      );
    }
  }

  function headline() {
    const { turn, you, stage, movable, die: value } = state;
    if (turn !== you) return `${name(turn)}’s turn`;
    if (pending) return "Your turn";
    if (stage === "move") return movable.length ? `Pick a pawn to move ${value}` : "Your turn";
    return state.notes.at(-1)?.kind === "roll" ? "Your turn" : "Roll the die";
  }

  function draw() {
    if (!state || root.hidden) return;
    if (!pending) for (const p of state.players) shown.set(p.id, [...p.pawns]);
    drawCorners();
    drawBoard();
    const head = headline();
    if ($("lu-head").textContent !== head) $("lu-head").textContent = head;
    if (!pending) {
      const last = state.notes.at(-1);
      say(last ? ludoLine(last, name, state.you) : "A six brings a pawn out.");
    }
    const mine = !pending && state.turn === state.you && state.stage === "roll";
    $("lu-roll").disabled = !mine;
    root.classList.toggle("my-move", !pending && state.turn === state.you && state.stage === "move");
    if (!pending && state.turn === state.you && shownTurn !== state.turn) sfx.turn();
    if (!pending) shownTurn = state.turn;
    tick();
    fit();
  }

  function tick() {
    if (!state || state.phase !== "playing") return;
    const left = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    $("lu-clock").textContent = left > 0 && left <= 15 ? `Moving on in ${left}s` : "";
  }
  setInterval(tick, 500);

  return {
    /** A new snapshot of a game that is running. */
    show(next) {
      const first = lastSeq < 0 || !state;
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      build();
      root.hidden = false;
      music("ludo");
      const fresh = state.notes.filter((n) => n.seq > lastSeq);
      if (fresh.length) lastSeq = fresh.at(-1).seq;
      if (first) {
        lastSeq = state.notes.at(-1)?.seq ?? 0;
        if (state.die) cube.show(state.die);
        draw();
        return;
      }
      queue(fresh);
      draw();
    },

    /** The last snapshot: cheer once. */
    finish() {
      confetti(2.5);
      sfx.win();
    },

    /** Only what players said changed. */
    redraw() {
      if (state && !root.hidden) drawCorners();
    },

    /** Forget the game: another one starts counting from one again. */
    reset() {
      root.hidden = true;
      generation++;
      pending = 0;
      chain = Promise.resolve();
      lastSeq = -1;
      shownTurn = null;
      state = null;
      shown.clear();
    },
  };
}
