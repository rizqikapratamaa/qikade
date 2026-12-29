// Ludo: Shadow Village on the arcade page (ADR-0030, ADR-0038). The server sends what is true and a list of
// what happened; this file plays the list one thing at a time on a table of its own (`v`), then takes over the
// truth. ludo-view.js draws `v`, ludo-fx.js has the effects. No rules here: the server rolls the die and says
// which ninjas may move.

import { el } from "./api.js";
import { sfx } from "./game-audio.js";
import { ninja, head } from "./ludo-art.js";
import { BASE, CLANS, DOJO, isSafe, victims } from "./ludo-board.js";
import { createFx } from "./ludo-fx.js";
import { logo, victorySky, village } from "./ludo-scene.js";
import { createView } from "./ludo-view.js";
import * as settings from "./settings.js";

const $ = (id) => document.getElementById(id);
const LINGER = 9000; // the winner's sky stays this long before the results

const img = (src, attrs = {}) => el("img", { src, alt: "", ...attrs });

/** The game's box on the shelf. */
export function ludoBox() {
  return el(
    "span",
    { class: "gbox lu-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el(
      "span",
      { class: "gbox-front" },
      img(village(330, 420, { hz: 262, sun: [165, 224, 84] }), { class: "lu-box-scene" }),
      ...[1, 3, 2, 0].map((i) => img(ninja(i, 1), { class: `lu-box-ninja n${i}` })),
      img(logo(), { class: "lu-box-logo" }),
      el("span", { class: "gbox-band" }, "2 to 4 players"),
    ),
  );
}

/** The village behind the lobby, and a winner's sky behind the results. */
export const ludoDusk = () => village(1280, 800, { hz: 560, sun: [640, 480, 165] });
export const ludoSky = (color) => victorySky(color);

/**
 * One clan's banner in the lobby, with whoever took it.
 * @param {number} i  the clan
 * @param {{name: string, bot: boolean, note: string, you: boolean} | null} p
 * @param {{sit: () => void, add?: () => void, remove?: () => void, said: Node | false}} o
 */
export function clanBanner(i, p, { sit, add, remove, said }) {
  const clan = CLANS[i];
  const flag = el(
    "li",
    { class: `clan${p ? "" : " empty"}${p?.you ? " mine" : ""}` },
    el("span", { class: "clan-mask" }, img(head(i))),
    el("h2", {}, clan.name),
    el(
      "div",
      { class: "clan-who" },
      el("p", {}, clan.line),
      p ? el("b", {}, `${p.name}${p.you ? " (you)" : ""}`) : null,
      p ? el("span", { class: "seat-note" }, p.note) : null,
      p?.bot && remove ? el("button", { type: "button", class: "key pap", "aria-label": `Remove ${p.name}`, onclick: remove }, "Remove") : null,
      p ? null : el("button", { type: "button", class: "key flame", "aria-label": `Join clan ${clan.name}`, onclick: sit }, "Join clan"),
      !p && add ? el("button", { type: "button", class: "key pap", "aria-label": `Add a computer player to ${clan.name}`, onclick: add }, "Add computer") : null,
    ),
    said,
  );
  for (const [name, value] of [["--clan", clan.base], ["--clan-dark", clan.dark], ["--clan-on", clan.on]]) flag.style.setProperty(name, value);
  return flag;
}
/** One ninja of each clan; those still missing are faint. */
export const ludoCrew = (taken) => CLANS.map((_, i) => img(ninja(i, 1), taken.includes(i) ? {} : { class: "missing" }));

const PLACES = ["1", "2", "3", "4"];
/** The end of the game: everyone on a tower, by how far they got. */
export function ludoStandings(state) {
  const winner = state.players.find((p) => p.id === state.winner);
  const you = winner?.id === state.you;
  const clan = CLANS[winner?.color ?? 0];
  const allHome = winner?.pawns.every((q) => q === DOJO);
  return {
    color: winner?.color ?? 0,
    title: you ? "You win" : `${winner?.name ?? "Someone"} wins`,
    sub: allHome ? `${winner.pawns.length === 4 ? "All four" : "Both"} ${clan.name} ninjas reached the dojo.` : "Everyone else has left the table.",
    rows: state.places
      .map((id) => state.players.find((p) => p.id === id))
      .filter(Boolean)
      .map((p, i) => ({
        player: p,
        place: PLACES[i],
        picture: ninja(p.color, 1),
        color: CLANS[p.color].base,
        total: `${p.pawns.filter((q) => q === DOJO).length} of ${p.pawns.length} home`,
        detail: p.captures ? `folded ${p.captures} ${p.captures === 1 ? "rival" : "rivals"}` : "folded nobody",
      })),
  };
}

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 * @param {(text: string, bad?: boolean) => void} o.log  a line in the chat
 * @param {() => void} o.done  the winner has been shown to the end
 */
export function createLudo({ act, bubble, log, done }) {
  let state = null;
  let v = null; // what the table shows
  let lastSeq = -1; // -1: nothing seen yet
  let fromLobby = false;
  let chain = Promise.resolve();
  let pending = 0;
  let generation = 0;
  let lingering = 0;
  let deadline = 0;
  let ticking = 0;
  let cues = [];

  const still = () => settings.reducedMotion() || document.hidden;
  const view = createView($("lu-table"), { roll: () => send("roll"), move: (i) => send("move", i), skip, over: results }, still);
  const fx = createFx({ view, still });

  const seatOf = (id) => v.seats.find((s) => s.id === id);
  const who = (id) => (id === state.you ? "You" : (seatOf(id)?.name ?? "Someone"));

  // ---------- the table's own idea of things ----------

  const empty = () => ({ you: state.you, seats: [], turn: null, phase: "busy", die: 0, can: [], note: "", mover: null, big: false, stamp: "", hero: null, sky: false, winLine: "", over: false, sent: false });

  /** Names, chat and who is here change at any time, also in the middle of an effect. */
  function refresh() {
    v.seats = state.players.map((p) => {
      const known = seatOf(p.id) ?? { pawns: [...p.pawns] };
      return { ...known, id: p.id, name: p.name, color: p.color, connected: p.connected, said: bubble(p.id)?.textContent ?? "" };
    });
  }

  /** What is asked, or what the table waits for. */
  function noteNow() {
    const last = state.notes.at(-1);
    const again = last?.player === state.turn && ["move", "capture", "home"].includes(last.kind);
    if (state.turn === state.you) {
      if (state.stage === "move") return `Pick a ninja to move ${state.die}`;
      return again ? "Roll again" : "Shake the cup. A six brings a ninja out.";
    }
    const name = who(state.turn);
    if (state.stage === "move") return `${name} rolled a ${state.die}`;
    return again ? `${name} rolls again` : `${name} is next`;
  }

  /** Nothing is moving: show the snapshot as it is. */
  function settle() {
    if (!v) v = empty();
    refresh();
    const over = state.phase !== "playing";
    const asked = !over && state.turn === state.you;
    const newTurn = asked && v.turn !== state.you;
    for (const s of v.seats) s.pawns = [...state.players.find((p) => p.id === s.id).pawns];
    Object.assign(v, {
      turn: state.turn, phase: over ? "over" : !asked ? "busy" : state.stage === "move" ? "pick" : "roll",
      die: state.die || v.die, can: state.movable, mover: null, big: false, stamp: "", sent: false, note: over ? "" : noteNow(),
    });
    if (newTurn) sfx.turn();
    if (!view.L) view.fit();
    draw();
    light();
  }

  function draw() {
    if (v && view.L) view.draw(v);
  }

  /** The table gets its shape from the room there is. */
  function fit() {
    if (!v || !view.fit()) return;
    draw();
    light();
  }
  new ResizeObserver(fit).observe($("lu-table"));

  // ---------- the incense ----------

  function dark() {
    clearInterval(ticking);
    view.snuffOut();
    view.clock("");
  }

  function light() {
    dark();
    if (!v || pending || v.phase === "over" || !state.turn || !deadline) return;
    view.light(state.turn, deadline - Date.now(), state.wick);
    const tick = () => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      view.clock(left > 0 && left <= 15 ? `Moving on in ${left}s` : "");
    };
    ticking = setInterval(tick, 500);
    tick();
  }

  // ---------- what happened, one thing at a time ----------

  /** A sound in the middle of an effect. */
  function cue(ms, play) {
    if (still()) return;
    cues.push(setTimeout(play, ms));
  }
  function hush() {
    cues.forEach(clearTimeout);
    cues = [];
  }

  /** What follows this note in the same move, if anything. */
  const after = (note) => state.notes.find((n) => n.seq === note.seq + 1);

  /** The last part of a move: a six, a capture or a ninja home earns another throw. */
  async function endOfMove(note, why) {
    if (["capture", "home", "win"].includes(after(note)?.kind)) return;
    if (!why && v.die !== 6) return fx.wait(260);
    const p = seatOf(note.player);
    if (!p) return;
    Object.assign(v, { stamp: "Roll again", note: `${why || "A six"}, roll again` });
    draw();
    sfx.again();
    await fx.extra(p.id, p.color);
    v.stamp = "";
  }

  const PLAY = {
    async roll(note) {
      const { player, die } = note;
      Object.assign(v, { turn: player, note: player === state.you ? "Here it comes" : `${who(player)} shakes the cup` });
      draw();
      sfx.dice();
      const run = fx.roll(die);
      v.die = die;
      draw();
      await run;
      v.note = `${who(player)} rolled a ${die}`;
      draw();
      if (die !== 6 || after(note)?.why === "sixes") return;
      sfx.six();
      await fx.six();
    },

    async move(note) {
      const { player, pawn, from, to } = note;
      const p = seatOf(player);
      if (!p) return;
      Object.assign(v, { turn: player, mover: [player, pawn], note: `${who(player)} ${from === BASE ? "sent a ninja out" : `moved ${to - from}`}` });
      draw();
      let run;
      if (from === BASE) {
        sfx.vanish();
        run = fx.leave(player, p.color, pawn);
      } else {
        view.castMove(p.color, pawn);
        for (let k = 1; k <= to - from; k++) cue(k * fx.hop - 20, () => sfx.hop(k));
        run = fx.move(player, p.color, pawn, from, to);
      }
      p.pawns[pawn] = to;
      draw();
      await run;
      v.last = { id: player, color: p.color, pawn, place: to };
      if (after(note)?.kind === "capture") return; // it stays in front until the rival is gone
      if (from !== BASE && isSafe(p.color, to)) {
        sfx.barrier();
        await fx.safe(p.color, pawn, to);
      }
      v.mover = null;
      draw();
      await endOfMove(note);
    },

    async capture(note) {
      const by = v.last;
      const loser = seatOf(note.victim);
      if (!loser || by?.id !== note.player) return;
      const whom = note.victim === state.you ? "your ninja" : `${loser.name}’s ninja`;
      const hit = victims(by.color, by.place, v.seats).find((x) => x.id === note.victim);
      if (hit) {
        await view.castCapture(by.color, loser.color);
        Object.assign(v, { big: true, note: `${who(note.player)} folded ${whom}` });
        draw();
        sfx.freeze();
        cue(1080, sfx.slash);
        cue(1600, sfx.fold);
        cue(2640, sfx.arrive);
        const run = fx.capture(by, { id: loser.id, color: loser.color, pawn: hit.pawn });
        loser.pawns[hit.pawn] = BASE;
        draw();
        await run;
      }
      log(`${who(note.player)} folded ${whom}`, note.victim === state.you);
      Object.assign(v, { big: false });
      if (after(note)?.kind !== "capture") v.mover = null;
      draw();
      await endOfMove(note, `${who(note.player)} folded ${whom}`);
    },

    async home(note) {
      const p = seatOf(note.player);
      if (!p) return;
      const words = `${p.pawns.filter((q) => q === DOJO).length} of ${p.pawns.length}`;
      v.note = `${who(p.id)} reached the dojo`;
      draw();
      await view.castHome(p.color, words);
      sfx.gong();
      await fx.home();
      log(`${who(p.id)} reached the dojo, ${words}`);
      await endOfMove(note, v.note);
    },

    async pass({ player, why }) {
      Object.assign(v, { turn: player, note: why === "sixes" ? "Three sixes in a row, the turn passes" : `No move with a ${v.die}` });
      draw();
      sfx.miss();
      await fx.wait(850);
    },

    async win({ player }) {
      const p = seatOf(player);
      if (!p) return;
      const line = `${who(player)} ${player === state.you ? "win" : "wins"}`;
      Object.assign(v, { turn: null, phase: "over", hero: p.color, sky: false, winLine: line, note: "" });
      draw();
      await view.skyReady();
      v.big = true;
      sfx.paint();
      cue(fx.fireworks - 100, sfx.win);
      for (let n = 0; n < 8; n++) cue(fx.fireworks + n * 310, sfx.firework);
      const run = fx.victory(p.color);
      v.sky = true;
      draw();
      await run;
      v.big = false;
    },
  };

  function queue(notes, stay = false) {
    const mine = generation;
    const live = () => mine === generation;
    for (const note of notes) {
      pending++;
      chain = chain
        .then(async () => {
          if (!live()) return;
          fit(); // the first note may come before the page has shown the table
          if (!view.L) return;
          Object.assign(v, { phase: "busy", can: [], sent: false });
          dark();
          await PLAY[note.kind]?.(note);
        })
        .catch((e) => console.error(e))
        .then(() => {
          hush();
          if (!live() || --pending) return;
          fx.hurry(false);
          finish(stay);
        });
    }
  }

  /** Everything has been shown. The winner's sky stays a moment. */
  function finish(stay) {
    settle();
    if (state.phase !== "gameOver") return;
    if (v.sky && (stay || !still())) {
      lingering = setTimeout(results, LINGER);
      v.over = true;
      draw();
    } else results();
  }

  function results() {
    clearTimeout(lingering);
    lingering = 0;
    if (v) Object.assign(v, { over: false, sky: false, hero: null });
    draw();
    done();
  }

  // ---------- what you press ----------

  async function send(type, value) {
    if (!v || v.sent) return;
    v.sent = true;
    draw();
    if ((await act(type, value)) || !v) return;
    v.sent = false;
    draw();
  }

  function skip() {
    hush();
    fx.skip();
  }

  return {
    /** A new snapshot. Call it before the view is chosen: `busy` says whether the table still has to be shown. */
    show(next) {
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      const newest = next.notes.at(-1)?.seq ?? 0;
      if (lastSeq < 0 && fromLobby) lastSeq = 0;
      const fresh = next.notes.filter((n) => n.seq > lastSeq);
      // Played: what we saw happen. Taken over as it is: a table we come (back) to, or fell far behind on.
      const follows = lastSeq >= 0 && !document.hidden && fresh.length > 0 && fresh[0].seq === lastSeq + 1;
      lastSeq = newest;
      if (follows) {
        if (!v) {
          v = empty();
          for (const p of state.players) p.pawns.length === 2 && (v.quick = true);
          refresh();
          for (const s of v.seats) s.pawns = s.pawns.map((_, i) => (v.quick && !i ? 0 : BASE)); // as every game starts
        }
        refresh();
        if (pending + fresh.length > 10) fx.hurry(true);
        queue(fresh);
        draw();
      } else if (fresh.length || !v) {
        this.drop();
        settle();
      } else if (pending || lingering) {
        refresh();
        draw();
      } else settle();
    },

    /** Stop playing: whatever was on the way is dropped. */
    drop() {
      generation++;
      pending = 0;
      chain = Promise.resolve();
      clearTimeout(lingering);
      lingering = 0;
      hush();
      fx.stop();
      if (v) Object.assign(v, { big: false, stamp: "", hero: null, sky: false, over: false, mover: null });
    },

    redraw() {
      if (!v) return;
      refresh();
      fit();
      draw();
    },

    /** Whether the table is still showing something, so the results have to wait. */
    busy: () => pending > 0 || lingering > 0,

    /** From the results: paint the winner's sky once more. */
    replay() {
      if (state?.phase !== "gameOver" || this.busy()) return;
      queue([{ kind: "win", player: state.winner, seq: -1 }], true);
    },

    /** @param {boolean} [lobby]  we are waiting in the lobby, so we will see the first throw */
    reset(lobby = false) {
      if (state) {
        this.drop();
        clearInterval(ticking);
        view.clear();
      }
      state = v = null;
      lastSeq = -1;
      fromLobby = lobby;
    },
  };
}
