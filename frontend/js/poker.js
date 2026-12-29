// Candlewick Poker's table on the arcade page (ADR-0035). The server sends what is true and a list of what
// happened; this file plays the list one thing at a time on a table of its own (`v`), then takes over the
// truth. poker-view.js draws `v`, poker-fx.js has the effects. No rules here: the server says which cards
// may go and what they can make.

import { el } from "./api.js";
import { sfx } from "./game-audio.js";
import { cardFace, wizard } from "./poker-art.js";
import { KINDS, askText, byPower, bySuit, cardName, read, threw, throwLabel, throwText } from "./poker-cards.js";
import { STOP, createFx } from "./poker-fx.js";
import { logoArt, room, tableArt } from "./poker-scene.js";
import { createView, money } from "./poker-view.js";
import * as settings from "./settings.js";

const $ = (id) => document.getElementById(id);
const CHIPS = 1000; // everyone starts with this many, as on the server
const LINGER = 9000; // the last bill stays this long before the results

/** Candlewick Poker as a box on a shelf. */
export function pokerBox() {
  return el(
    "span",
    { class: "gbox po-box", "aria-hidden": "true" },
    el("span", { class: "gbox-side" }),
    el(
      "span",
      { class: "gbox-front" },
      el("img", { class: "po-box-room", src: room({ w: 320, h: 448, dome: { x: 160, y: 236, r: 128 }, floor: 330, gap: 60 }), alt: "" }),
      el("img", { class: "po-box-room", src: tableArt({ w: 320, h: 448, x: 160, y: 372, a: 150, b: 62, deep: 16 }), alt: "" }),
      el("img", { class: "po-box-logo", src: logoArt().src, alt: "" }),
      el("span", { class: "po-box-cards" }, [23, 38, 12].map((c) => el("img", { src: cardFace(c), alt: "" }))),
      el("span", { class: "gbox-band" }, "2 to 4 players"),
    ),
  );
}
/** The library behind the lobby and the results. */
export const pokerRoom = () => room({ w: 1280, h: 800, dome: { x: 640, y: 400, r: 380 }, floor: 660 });

const sameCards = (a, b) => a.length === b.length && a.every((c) => b.includes(c));

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 * @param {(text: string, bad?: boolean) => void} o.log  a line in the chat
 * @param {() => void} o.done  the last round has been shown to its end
 */
export function createPoker({ act, bubble, log, done }) {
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
  let sort = "rank";

  const still = () => settings.reducedMotion() || document.hidden;
  const view = createView($("po-table"), { pick, throw: throwPicked, pass, sort: resort, choose, ideas, next, back, skip }, still);
  const fx = createFx({ view, still, set: (patch) => (Object.assign(v, patch), draw()) });

  const seatOf = (id) => v.seats.find((s) => s.id === id);
  const you = () => state.you;
  const nameOf = (id) => (id === you() ? "You" : (seatOf(id)?.name ?? "Someone"));

  // ---------- the table's own idea of things ----------

  const empty = () => ({
    seats: [], hand: [], order: [], dealt: null, open: true, picked: [], usable: null, asked: false, away: false, stuck: false, sent: false, kinds: [], ideasOpen: false, sort,
    button: { ok: false, text: "" }, pile: null, under: [], lead: null, turn: null, winner: null, runes: 0, hush: false, title: "", sub: "", tone: "", banner: null, end: null,
    dusk: false, dark: null, flare: false, night: false, draco: false, busy: false, next: null, waiting: null,
  });

  /** Everyone at the table with you first, then clockwise. */
  function around() {
    const mine = state.players.findIndex((p) => p.id === state.you);
    return [...state.players.slice(mine), ...state.players.slice(0, mine)];
  }

  /** Names, chat and who is here change at any time, also in the middle of an effect. */
  function refresh() {
    v.seats = around().map((p) => {
      const known = seatOf(p.id) ?? { chips: p.chips, left: p.left, passed: p.passed, say: "", face: "calm" };
      return { ...known, id: p.id, name: p.name, buddy: p.buddy, connected: p.connected, away: p.away, bubble: bubble(p.id) };
    });
  }

  function putInOrder() {
    v.sort = sort;
    v.order = [...v.hand].sort(sort === "suit" ? bySuit : byPower);
  }

  /** Nothing is moving: show the snapshot as it is. */
  function settle() {
    if (!v) v = empty();
    refresh();
    const over = state.phase !== "playing";
    const asked = state.turn === state.you;
    const newTurn = asked && !v.asked;
    Object.assign(v, {
      busy: false, hush: false, dealt: null, open: true, runes: 0, dark: null, night: false, draco: false, banner: null, sent: false,
      hand: over ? [] : state.hand, pile: state.pile, under: state.under, lead: state.lead, turn: state.turn, winner: over ? (state.bill?.winner ?? null) : null, dusk: over, flare: over, asked,
    });
    for (const s of v.seats) {
      const p = state.players.find((x) => x.id === s.id);
      const won = v.winner === s.id;
      Object.assign(s, { chips: p.chips, left: p.left, passed: p.passed, say: p.passed ? "Pass" : "", face: won ? "happy" : over ? "sad" : "calm" });
    }
    v.end = over && state.bill ? bill(state.bill.rows.length, state.bill.sum) : null;
    putInOrder();
    v.picked = asked ? v.picked.filter((c) => v.hand.includes(c)) : [];
    v.stuck = asked && !state.ideas?.length;
    v.usable = asked ? new Set(state.usable) : null;
    v.away = asked && !!state.players.find((p) => p.id === state.you)?.idle;
    if (!asked) v.ideasOpen = false;
    const mover = seatOf(state.turn);
    v.tone = asked ? "you" : "";
    v.title = over ? "" : asked ? "Your turn" : mover ? `${mover.name} is thinking` : "";
    v.sub = !asked ? "" : v.away ? "Your candle burned down twice. Are you still there?" : askText({ ...state, stuck: v.stuck });
    if (v.stuck && settings.get("arcade.sfx") && newTurn) sfx.miss();
    else if (newTurn) sfx.turn();
    const hosting = state.host === state.you;
    const last = state.phase === "gameOver";
    v.next = !over || !v.end ? null : last ? "See the results" : hosting ? "Next round" : null;
    v.waiting = over && !last && !hosting ? `Waiting for ${nameOf(state.host)} to deal the next round.` : null;
    choicesNow();
    draw();
    light();
  }

  const bill = (shown, got) => ({
    round: state.round, winner: state.bill.winner, rows: state.bill.rows, price: state.price, last: state.pile?.cards ?? [], shown, got,
    names: Object.fromEntries(state.players.map((p) => [p.id, p])),
  });

  /** The words on the button and the kinds you can throw, for the cards that are picked. */
  function choicesNow() {
    v.button = v.asked ? throwLabel(v.picked, { ...state, stuck: v.stuck }) : { ok: false, text: "" };
    const picked = v.button.ok ? read(v.picked) : null;
    v.kinds = (v.asked ? (state.ideas ?? []) : []).map(({ kind, throws }) => {
      const on = picked?.kind === kind;
      const nth = on ? Math.max(0, throws.findIndex((t) => sameCards(t, v.picked))) : 0;
      return { kind, count: throws.length, on, nth, cards: throws[nth] };
    });
  }

  function draw() {
    if (!v || !view.L) return;
    view.draw(v);
  }

  /** The table gets its shape from the room there is. */
  function fit() {
    if (!v || !view.fit()) return;
    fx.build();
    draw();
    light();
  }
  new ResizeObserver(fit).observe($("po-table"));

  // ---------- the candle ----------

  function light() {
    clearInterval(ticking);
    if (!v || v.busy || !state.turn || !deadline) {
      view.snuffOut();
      view.clock("");
      return;
    }
    view.light(state.turn, deadline - Date.now(), state.candle);
    const tick = () => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      view.clock(v?.asked && !v.away && left > 0 && left <= 10 ? `${left}s` : "");
    };
    ticking = setInterval(tick, 500);
    tick();
  }

  // ---------- what happened, one thing at a time ----------

  /** What the table looks like between two events: nobody is asked anything. */
  function quiet() {
    Object.assign(v, { busy: true, asked: false, title: "", sub: "", turn: null, ideasOpen: false, next: null, waiting: null, usable: null, kinds: [] });
    view.snuffOut();
    clearInterval(ticking);
    view.clock("");
  }

  /** The hand you were dealt, which the snapshot may already show with cards missing. */
  function dealtHand(seq) {
    const thrown = state.notes.filter((n) => n.seq > seq && n.kind === "throw" && n.player === state.you).flatMap((n) => n.cards);
    return [...state.hand, ...thrown].map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  }

  const PLAY = {
    async deal(note) {
      Object.assign(v, { end: null, winner: null, pile: null, under: [], dusk: false, flare: false, banner: null, hush: true, picked: [], hand: dealtHand(note.seq), dealt: 0, open: false });
      for (const s of v.seats) Object.assign(s, { left: 0, passed: false, say: "", face: "calm", chips: note.round === 1 ? CHIPS : s.chips });
      v.order = [];
      draw();
      log(`Round ${note.round} of ${state.rounds}`);
      sfx.shuffle();
      const jobs = [];
      const { L } = view;
      if (still()) {
        for (const s of v.seats) s.left = 13;
        v.dealt = 13;
      } else {
        await fx.wait(200);
        await fx.shuffle();
      }
      for (let k = v.dealt; k < 13; k++) {
        if (k % 3 === 0) sfx.deal();
        for (const [i, s] of v.seats.entries()) {
          const to = i ? view.spot(v, s.id).hand : L.place(k, 13);
          jobs.push(
            fx.dealCard(to, i ? 0.4 : L.mine.w / 88, k).then(() => {
              if (i) s.left = k + 1;
              else v.dealt = s.left = k + 1;
              draw();
            }),
          );
          await fx.wait(k < 2 ? 70 : 36);
        }
      }
      await Promise.all(jobs);
      v.hush = false;
      v.open = true;
      sfx.flip();
      draw();
      await fx.wait(620);
      putInOrder();
      v.dealt = null;
      draw();
      fx.sorted();
      await fx.wait(520);
      await hop(note.player);
      if (note.must !== null && note.player !== you()) {
        Object.assign(v, { title: `${nameOf(note.player)} starts`, sub: `They hold the ${cardName(note.must)}.`, tone: "" });
        draw();
        await fx.wait(900);
      }
    },

    async throw({ player, cards, what, bomb, left }) {
      const s = seatOf(player);
      const mine = player === you();
      const { L } = view;
      const from = cards.map((c, k) => {
        if (mine) {
          const [x, y] = L.place(Math.max(0, v.order.indexOf(c)), v.order.length || 1);
          return [x, y - L.mine.up];
        }
        const [x, y] = s ? view.spot(v, player).hand : L.mid;
        return [x + (k - cards.length / 2) * 8, y];
      });
      if (v.pile) v.under = [v.pile.cards, ...v.under].slice(0, 2);
      Object.assign(v, { pile: null, runes: cards.length });
      if (mine) {
        v.hand = v.hand.filter((c) => !cards.includes(c));
        v.picked = [];
        putInOrder();
      }
      if (s) Object.assign(s, { left, say: "" });
      draw();
      await fx.hurl(cards, from, mine);
      Object.assign(v, { pile: { by: player, cards, what }, runes: 0 });
      draw();
      fx.slam(cards, what);
      sfx.slam(cards.length);
      await fx.wait(240);
      if (what > 2) log(threw(nameOf(player), what));
      if (bomb) v.banner = { title: "Bomb!", sub: `${KINDS[what]} beats the ${v.under[0]?.length > 1 ? "Twos" : "Two"}`, size: 2 };
      else if (what > 2 && what < 8) v.banner = { title: KINDS[what], sub: `${nameOf(player)}: ${throwText(cards)}`, size: what > 5 ? 2 : 1 };
      draw();
      sfx.thrown(what, cards[0] === 39);
      await fx.loud(what, cards);
      if (what === 8) {
        Object.assign(v, { night: false, banner: { title: KINDS[8], sub: `${nameOf(player)}: Ten to Ace in one suit`, size: 2 } });
        draw();
        await fx.wait(900);
      }
      Object.assign(v, { night: false, flare: false, dusk: false, draco: false });
      if (v.banner) await fx.wait(260);
      v.banner = null;
      draw();
      if (left === 1 && s) {
        Object.assign(v, { dark: player, dusk: true, flare: true, banner: { title: "Last card!", sub: mine ? "You have one card left" : `${s.name} has one card left`, size: 1 } });
        s.face = "wow";
        draw();
        sfx.lastCard();
        await fx.lastCard(view.spot(v, player).plate);
        Object.assign(v, { dark: null, dusk: false, flare: false, banner: null });
        s.face = "calm";
        draw();
        await fx.wait(220);
      }
      await fx.wait(140);
    },

    async pass({ player }) {
      const s = seatOf(player);
      if (!s) return;
      Object.assign(s, { say: "Pass", passed: true });
      if (player === you()) v.picked = [];
      draw();
      sfx.tapped();
      await fx.tap(view.spot(v, player).tap);
      await fx.wait(120);
    },

    async clear({ player }) {
      const { L } = view;
      const lying = [];
      v.under.forEach((cards, deep) => cards.forEach((card, k) => {
        const [x, y] = L.slot(k, cards.length);
        lying.push({ card, at: [x - 16, y - 24 - deep * 8] });
      }));
      v.pile?.cards.forEach((card, k) => lying.push({ card, at: L.slot(k, v.pile.cards.length) }));
      for (const s of v.seats) Object.assign(s, { say: "", passed: false });
      Object.assign(v, { title: player === you() ? "You lead" : `${nameOf(player)} leads`, sub: "Everyone else passed.", tone: "", pile: null, under: [] });
      draw();
      sfx.swept();
      await fx.sweep(lying);
      await hop(player);
      fx.burst(...view.spot(v, player).plate, { n: 10, dist: 60 });
      v.title = v.sub = "";
      draw();
      await fx.wait(120);
    },

    async out({ player }) {
      const s = seatOf(player);
      if (!s || state.bill?.winner !== player) return;
      Object.assign(v, { winner: player, dusk: true, flare: true, banner: { title: player === you() ? "You are out!" : `${s.name} is out`, sub: "No cards left", size: 2 } });
      for (const other of v.seats) Object.assign(other, { say: "", passed: false, face: other === s ? "happy" : "sad" });
      draw();
      if (player === you()) sfx.win();
      else sfx.arrive();
      await fx.out(view.spot(v, player).plate);
      await count();
      log(`${nameOf(player)} ${player === you() ? "win" : "wins"} round ${state.round} and ${money(state.bill.sum)} chips`);
    },
  };

  async function hop(to) {
    if (to === v.lead || !seatOf(to)) return;
    const { L } = view;
    const from = seatOf(v.lead) ? view.spot(v, v.lead).hop : L.mid;
    v.lead = to;
    draw();
    sfx.hops();
    await fx.hop(view.jerboa, from, view.spot(v, to).hop);
  }

  /** The bill: each hand turns up in its row, then its chips go to the winner. */
  async function count() {
    Object.assign(v, { banner: null, hand: [], order: [], end: bill(0, 0) });
    draw();
    await fx.wait(380);
    for (const row of v.end.rows) {
      v.end.shown++;
      draw();
      sfx.flip();
      await fx.wait(360);
      fx.coins(view.spot(v, row.id).plate, view.L.bank, Math.min(12, 4 + row.pay / 30), { gap: 34, high: 80, dur: 480 });
      sfx.coins();
      await fx.wait(620);
      const s = seatOf(row.id);
      if (s) s.chips -= row.pay;
      v.end.got += row.pay;
      fx.burst(...view.L.bank, { n: 8, dist: 44 });
      draw();
      await fx.wait(160);
    }
    const winner = seatOf(v.end.winner);
    if (!winner) return;
    const { plate } = view.spot(v, winner.id);
    fx.coins(view.L.bank, plate, 14, { gap: 30, high: 60, dur: 560 });
    await fx.wait(760);
    winner.chips += v.end.got;
    fx.ring(...plate, { to: 0.9, dur: 800 });
    fx.burst(...plate, { n: 18, dist: 90 });
    draw();
    await fx.wait(300);
  }

  function queue(notes) {
    const mine = generation;
    const live = () => mine === generation;
    for (const note of notes) {
      pending++;
      chain = chain
        .then(async () => {
          if (!live()) return;
          fit(); // the first note comes before the page has shown the table
          if (!view.L) return;
          quiet();
          await PLAY[note.kind]?.(note);
        })
        .catch((e) => {
          if (e !== STOP) console.error(e);
        })
        .then(() => {
          if (!live() || --pending) return;
          fx.calm();
          finish();
        });
    }
  }

  /** Everything has been shown. After the last round the bill stays a moment. */
  function finish() {
    if (state.phase === "gameOver" && state.bill && !still()) lingering = setTimeout(results, LINGER);
    settle();
    if (state.phase === "gameOver" && !lingering) done();
  }

  function results() {
    clearTimeout(lingering);
    lingering = 0;
    done();
  }

  // ---------- what you press ----------

  function pick(c) {
    if (!v || v.sent || v.away) return;
    if (v.picked.includes(c)) v.picked = v.picked.filter((x) => x !== c);
    else {
      if (v.picked.length === 5 || (v.asked && v.usable && !v.usable.has(c))) return;
      v.picked = [...v.picked, c];
    }
    sfx.tap();
    choicesNow();
    draw();
  }

  /** Presses on the same kind walk through its choices, lowest first. */
  function choose(kind) {
    const throws = state.ideas?.find((i) => i.kind === kind)?.throws;
    if (!throws) return;
    const now = throws.findIndex((t) => sameCards(t, v.picked));
    v.picked = [...throws[(now + 1) % throws.length]];
    sfx.tap();
    choicesNow();
    draw();
  }

  async function send(type, value) {
    v.sent = true;
    v.ideasOpen = false;
    draw();
    if (await act(type, value)) return;
    if (!v) return;
    v.sent = false;
    draw();
  }
  function throwPicked() {
    if (v?.asked && v.button.ok && !v.sent) send("throw", v.picked);
  }
  function pass() {
    if (v?.asked && v.pile && !v.sent) send("pass");
  }
  function back() {
    act("back");
  }
  function resort() {
    sort = sort === "rank" ? "suit" : "rank";
    putInOrder();
    draw();
  }
  function ideas() {
    v.ideasOpen = !v.ideasOpen;
    draw();
  }
  function next() {
    if (state.phase === "gameOver") results();
    else act("next");
  }
  function skip() {
    fx.skip();
  }

  return {
    /** A new snapshot. Call it before the view is chosen: `busy` says whether the table still has to be shown. */
    show(next) {
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      const newest = next.notes.at(-1)?.seq ?? 0;
      const first = lastSeq < 0;
      if (first && fromLobby) lastSeq = 0;
      const fresh = next.notes.filter((n) => n.seq > lastSeq);
      // Played: what we saw happen. Taken over as it is: a table we come (back) to, or fell far behind on.
      const follows = lastSeq >= 0 && !document.hidden && fresh.length && fresh[0].seq === lastSeq + 1;
      lastSeq = newest;
      if (follows) {
        clearTimeout(lingering);
        lingering = 0;
        if (!v) v = empty();
        refresh();
        if (pending + fresh.length > 5) fx.skip();
        queue(fresh);
      } else if (fresh.length || !v) {
        this.drop();
        settle();
      } else if (pending) {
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
      fx.stop();
      fx.calm();
    },

    redraw() {
      if (!v) return;
      refresh();
      fit();
      draw();
    },

    /** Whether the table is still showing something, so the results have to wait. */
    busy: () => pending > 0 || lingering > 0,

    talk: (ids) => view.talk(ids),

    /** @param {boolean} [lobby]  we are waiting in the lobby, so we will see the first deal */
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

const PLACES = ["1st", "2nd", "3rd", "4th"];

/** The end of the game: everyone from most chips to least, and the finest moments. */
export function pokerResults(state) {
  const you = state.you;
  const player = (id) => state.players.find((p) => p.id === id);
  const name = (id) => (id === you ? "you" : (player(id)?.name ?? "someone who left"));
  const ranked = state.places.map(player).filter(Boolean);
  const winner = ranked[0];
  const top = Math.max(1, ...ranked.map((p) => p.chips));
  const broke = ranked.some((p) => p.chips < 1);
  return {
    title: `${winner?.id === you ? "You win" : `${winner?.name ?? "Someone"} wins`} the table`,
    sub: broke ? `Someone ran out of chips in round ${state.round}.` : state.round >= state.rounds ? `${state.round} rounds. The last candle is out.` : "Everyone else has left the table.",
    rows: ranked.map((p, i) => {
      const gain = p.chips - CHIPS;
      return {
        player: p,
        face: wizard(p.buddy, gain > 0 ? "happy" : p.chips > 400 ? "calm" : "worry"),
        gain: `${gain < 0 ? "−" : "+"}${money(Math.abs(gain))}`,
        lost: gain < 0,
        total: money(p.chips),
        place: PLACES[i],
        share: p.chips / top,
      };
    }),
    best: state.best && el("div", { class: "po-best" }, el("span", {}, state.best.cards.map((c) => el("img", { src: cardFace(c), alt: cardName(c) }))), el("p", {}, "Best throw", el("b", {}, `${KINDS[state.best.what]}, ${name(state.best.id)}`))),
    biggest: state.biggest && el("p", {}, "Biggest round", el("b", {}, `+${money(state.biggest.sum)}, ${name(state.biggest.id)}`)),
  };
}
