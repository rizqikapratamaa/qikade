// The table of Seven Lamps (ADR-0033): seats, hands, the middle, and choosing who or which card. The server
// sends a snapshot and the notes that led to it; this module keeps its own copy of the table, lets
// lamps-fx.js play the notes on it one by one, and ends up at the snapshot. It decides nothing: what may be
// chosen, and what a choice would do, comes with the snapshot.

import { el } from "./api.js";
import { buddy, cardBack, cardNode } from "./arcade-art.js";
import { BUDDIES } from "./arcade-cards.js";
import { sfx } from "./game-audio.js";
import { cardName, headline, label, lampsOf, moodOf, noteHead, noteLine, numberOf, pillOf, preview, step, tableOf } from "./lamps-cards.js";
import { STOPPED, createDirector } from "./lamps-fx.js";
import * as settings from "./settings.js";

const $ = (id) => document.getElementById(id);
/** Where a finger is too big for the small cards at the seats: they come up larger in the middle. */
const fingers = matchMedia("(max-width: 640px), (pointer: coarse)");
/** Where the seats are narrow: their cards get the compact face. */
const narrow = matchMedia("(max-width: 640px)");
const HOLD = 1100; // how long the end of a round stays on the table before the podium

/**
 * @param {{ act: (type: string, value?: unknown) => Promise<boolean | undefined>, bubble: (id: string) => Node | false,
 *           log: (text: string, bad?: boolean) => void, done: () => void }} o
 *   `log` puts a line in the chat, `done` is called when a round has been played to its end
 */
export function createLamps({ act, bubble, log, done }) {
  let state = null; // the last snapshot
  let table = null; // what is on screen, a few notes behind it
  let queue = [];
  let playing = false;
  let run = 0;
  let lastSeq = 0;
  let lastTurn = null;
  let first = null; // a swap: the card already chosen, { player, k, v }
  let sent = false; // a press is on its way
  let asked = 0; // the pick that is open on screen
  let keyed = false; // the last press came from a keyboard: keep its place
  let shown = 0;
  let rolling = 0;
  let onSpot = { card: null, lit: false };
  let lampRow = null; // while lamps go out one by one
  let limbo = null; // a card that repeats a number: it lights nothing
  const people = new Map(); // id -> { name, buddy, connected }, kept for whoever leaves mid-note
  const seats = new Map(); // id -> the nodes of a seat
  const cards = new Map(); // k -> { k, v, own, node, face, tilt, owner }
  const hidden = new Set();
  const marked = new Set();
  const gone = new Set(); // cards whose lamp went out before the hand did

  const nodes = { table: $("table"), felt: $("felt"), deck: $("deck"), spot: $("spot"), hand: $("hand"), lamps: $("lamps"), points: $("points"), shade: $("shade"), black: $("black"), flash: $("flash"), bonus: $("bonus") };
  nodes.deck.append(cardBack());
  nodes.lamps.append(...Array.from({ length: 7 }, () => el("i")));

  const name = (id) => people.get(id)?.name ?? "Someone";
  const seated = (id) => table?.players.find((p) => p.id === id);
  const you = () => state?.you;
  const idle = () => !playing && !queue.length;
  const alight = (p) => (p.status === "blown" ? 0 : lampsOf(p.cards.filter((c) => c.k !== limbo)));
  /** The choice that is open right now, if it is yours. */
  const choice = () => (idle() && !sent && state.phase === "playing" && state.pick?.by === state.you ? state.pick : null);

  // ---------- the hand ----------

  /** The place of card `i` of `n` in the fan. */
  function fan(i, n) {
    const middle = (n - 1) / 2;
    const width = nodes.hand.clientWidth || 340;
    const gap = n > 1 ? Math.min(60, (width - 96) / (n - 1)) : 0;
    return { x: (i - middle) * gap, y: Math.min(26, (i - middle) ** 2 * 1.5 * (gap / 60)), r: (i - middle) * Math.min(3.5, 13 / n) };
  }
  const FALLEN = [[12, -9], [5, 6], [15, -5], [8, 10], [13, -7], [6, 8], [10, -6]];

  function cardOf({ k, v }, owner, own) {
    const old = cards.get(k);
    const size = own ? "l" : narrow.matches || $("ring").classList.contains("crowd") ? "s" : "m";
    if (old?.owner === owner && old.v === v && old.size === size) return old;
    const face = cardNode(v, size, { both: true });
    const node = el("span", { class: own ? "held" : "mini", "data-k": k }, face);
    const card = { k, v, own, size, owner, node, face, tilt: 0 };
    cards.set(k, card);
    return card;
  }

  /** The cards of one player, in order. A node lives as long as its card stays in the same hand. */
  function drawCards(holder, p) {
    const own = p.id === state.you;
    const pick = choice();
    const list = p.cards.map((c) => cardOf(c, p.id, own));
    const keep = new Set(list.map((c) => c.node));
    for (const node of [...holder.children]) if (!keep.has(node)) node.remove();
    list.forEach((c, i) => {
      if (holder.children[i] !== c.node) holder.insertBefore(c.node, holder.children[i] ?? null);
      const open = Boolean(pick && pick.kind !== "player" && pick.cards.some((x) => x.k === c.k) && (!first || first.player !== p.id || first.k === c.k));
      const chosen = first?.k === c.k;
      c.face.classList.toggle("is-dark", p.status === "blown" || gone.has(c.k));
      c.face.classList.toggle("is-twin", marked.has(c.k) || p.twins.includes(c.k));
      c.node.classList.toggle("is-hidden", hidden.has(c.k));
      c.node.classList.toggle("is-open", open);
      c.node.classList.toggle("is-chosen", chosen);
      c.node.classList.toggle("is-shut", Boolean(pick && pick.kind !== "player") && !open);
      takeButton(c, open && (own || !fingers.matches), chosen);
      if (!own) return;
      const { x, y, r } = fan(i, list.length);
      const [drop, turn] = p.status === "blown" ? FALLEN[i % 7] : [0, 0];
      c.tilt = r + turn;
      c.node.style.zIndex = String(i + 1);
      c.node.style.transform = `translate(${x}px,${y + drop - (chosen ? 22 : 0)}px) rotate(${c.tilt}deg)`;
    });
  }

  const whose = (id) => (id === state.you ? "your hand" : name(id));
  const takeLabel = (c, chosen) => (chosen ? `Put back ${cardName(c.v)}` : `Choose ${cardName(c.v)} from ${whose(c.owner)}`);
  /** The invisible button over a card that may be chosen. */
  function takeButton(c, open, chosen) {
    if (!open) {
      c.button?.remove();
      c.button = null;
      return;
    }
    if (!c.button) {
      c.button = el("button", { type: "button", class: "take-card", onclick: (e) => take(c, e) });
      c.node.append(c.button);
    }
    c.button.setAttribute("aria-label", takeLabel(c, chosen));
  }

  // ---------- the seats ----------

  function seatNode(p, at) {
    const face = el("span", { class: "opp-face" });
    const points = el("span", { class: "opp-status" });
    const hand = el("span", { class: "opp-cards" });
    const total = el("span");
    const bar = el("span", { class: "lock-bar", "aria-hidden": "true", hidden: true });
    const talk = el("span", { class: "opp-talk" });
    // The buttons in the middle are the ones for a keyboard and a screen reader; this one is for aim.
    const button = el("button", { type: "button", class: "take-seat", tabindex: "-1", "aria-hidden": "true", hidden: true, onclick: () => aim(p.id) });
    const zone = el(
      "article",
      { class: "opp", "data-at": at, "data-player": p.id, "aria-label": name(p.id) },
      talk,
      face,
      el("span", { class: "opp-name" }, el("b", {}, name(p.id)), total),
      el("span", { class: "opp-hand" }, hand, bar),
      points,
      button,
    );
    return { zone, buddy: face, points, cards: hand, bar, total, talk, button };
  }

  /** You sit at the bottom; the others follow clockwise. Built again only when somebody comes or goes. */
  function drawSeats() {
    const i = table.players.findIndex((p) => p.id === state.you);
    const others = [...table.players.slice(i + 1), ...table.players.slice(0, i)];
    const places = { 1: ["top"], 2: ["left", "right"], 3: ["left", "top", "right"] }[others.length];
    const key = [state.you, ...others.map((p) => p.id)].join();
    if ($("opps").dataset.key !== key) {
      $("opps").dataset.key = key;
      $("ring").classList.toggle("crowd", !places);
      $("ring").classList.toggle("solo", others.length === 1);
      seats.clear();
      cards.clear();
      for (const [n, p] of others.entries()) seats.set(p.id, seatNode(p, places?.[n] ?? ""));
      $("opps").replaceChildren(...[...seats.values()].map((s) => s.zone));
      $("hand").replaceChildren();
      const face = el("span", { class: "opp-face" });
      const total = el("small");
      $("me-who").replaceChildren(face, el("span", {}, el("b", {}, name(state.you)), total));
      seats.set(state.you, { zone: $("tray"), buddy: face, points: nodes.points, cards: nodes.hand, bar: $("my-bar"), total });
    }
    const pick = choice();
    for (const p of table.players) {
      const seat = seats.get(p.id);
      const own = p.id === state.you;
      const who = people.get(p.id);
      const mood = `${who.buddy} ${marked.size && p.cards.some((c) => marked.has(c.k)) ? "blown" : moodOf(p)}`;
      if (seat.buddy.dataset.mood !== mood) {
        seat.buddy.dataset.mood = mood;
        seat.buddy.replaceChildren(buddy(who.buddy, mood.split(" ")[1]));
      }
      seat.total.textContent = `${own ? "" : " "}${p.total} pts`;
      seat.bar.hidden = !p.locked;
      if (own && p.locked) seat.bar.textContent = `Locked at ${p.points}`;
      drawCards(seat.cards, p);
      if (own) continue;
      const talk = bubble(p.id);
      seat.talk.replaceChildren(...(talk && !pick ? [talk] : []));
      const pill = pillOf(p.status === "in" ? { ...p, cards: p.cards.filter((c) => c.k !== limbo) } : p, table.storm, who.connected);
      const key2 = `${pill.text}|${pill.tail ?? ""}`;
      if (seat.points.dataset.key !== key2) {
        seat.points.dataset.key = key2;
        seat.points.replaceChildren(pill.text, ...(pill.tail ? [el("span", { class: "tail" }, pill.tail)] : []));
      }
      seat.points.dataset.tone = pill.tone;
      seat.zone.className = `opp ${p.status}${idle() && (state.turn === p.id || state.pick?.by === p.id) ? " is-turn" : ""}`;
      const target = Boolean(pick?.kind === "player" && pick.targets.some((t) => t.id === p.id));
      seat.button.hidden = !target;
      seat.zone.classList.toggle("is-target", target);
    }
  }

  // ---------- the middle ----------

  function drawSpot() {
    const pick = idle() && state.phase === "playing" ? state.pick : null;
    const { card, lit } = pick ? { card: pick.card, lit: true } : onSpot;
    const key = String(card);
    if (nodes.spot.dataset.card !== key) {
      nodes.spot.dataset.card = key;
      nodes.spot.replaceChildren(card === null ? el("span", { class: "card card-l card-empty", "aria-hidden": "true" }, "Next card") : cardNode(card));
    }
    nodes.spot.classList.toggle("spent", card !== null && !lit);
    $("piles").classList.toggle("choosing", Boolean(choice()));
    $("deck-left").textContent = `${table.deck} left`;
  }

  function say({ title, detail, tone }) {
    if ($("head").textContent !== title) $("head").textContent = title;
    if ($("detail").textContent !== detail) $("detail").textContent = detail;
    $("head").dataset.tone = tone;
  }

  /** One button for each player the card may go to. Your own comes last. */
  function pickButtons(pick) {
    const own = (t) => t.id === state.you;
    return [...pick.targets].sort((a, b) => own(a) - own(b)).map((t) => {
      const { text, spoken } = preview(pick.card, t, seated(t.id)?.cards ?? []);
      const title = own(t) ? "Keep it" : name(t.id);
      const button = el("button", { type: "button", class: `key aim${own(t) ? " own" : ""}`, "aria-label": `${title}: ${spoken}`, onclick: () => aim(t.id) }, el("b", {}, title), el("span", {}, text));
      if (!own(t)) button.style.setProperty("--who", BUDDIES[people.get(t.id).buddy]?.color ?? BUDDIES[0].color);
      return button;
    });
  }

  /** On a phone: everyone else's cards, large enough for a finger. */
  function drawPicker(pick) {
    const panel = $("picker");
    const open = Boolean(pick && pick.kind !== "player" && fingers.matches);
    panel.hidden = !open;
    if (!open) return void panel.replaceChildren();
    const h = headline(state, first);
    const rows = table.players.filter((p) => p.id !== state.you && p.cards.some((c) => pick.cards.some((x) => x.k === c.k)));
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    panel.replaceChildren(
      el("p", { class: "picker-head", "aria-hidden": "true" }, el("b", {}, h.title), el("span", {}, h.detail)),
      ...rows.map((p) => {
        const who = el("b", { class: "picker-who" }, name(p.id));
        who.style.color = BUDDIES[people.get(p.id).buddy]?.color;
        const open = p.cards.filter((c) => pick.cards.some((x) => x.k === c.k));
        return el(
          "div",
          { class: "picker-row" },
          who,
          el("span", {}, open.map((c) => {
            const chosen = first?.k === c.k;
            const shut = Boolean(first) && first.player === p.id && !chosen;
            return el("button", { type: "button", class: `picker-card${chosen ? " is-chosen" : ""}`, "data-k": c.k, disabled: shut, "aria-label": takeLabel({ ...c, owner: p.id }, chosen), onclick: (e) => take({ ...c, owner: p.id }, e) }, cardNode(c.v));
          })),
        );
      }),
      ...(first ? [undoButton()] : pick.cards.some((c) => c.player === state.you) ? [el("p", { class: "picker-note" }, "Yours are in your hand below.")] : []),
    );
    if (focused) panel.querySelector(`[data-k="${focused}"]`)?.focus({ preventScroll: true });
  }
  const undoButton = () => el("button", { type: "button", class: "key undo", onclick: undo }, `Put back ${label(first.v)}`);

  function drawChoice() {
    const pick = choice();
    const picks = $("picks");
    const key = !pick ? "" : JSON.stringify([pick, first?.k, fingers.matches]);
    if (picks.dataset.key !== key) {
      picks.dataset.key = key;
      picks.replaceChildren(...(!pick ? [] : pick.kind === "player" ? pickButtons(pick) : first && !fingers.matches ? [undoButton()] : []));
      drawPicker(pick);
    }
    const now = pick?.id ?? 0;
    if (now === asked) return;
    asked = now;
    if (now) $("view").scrollTop = $("view").scrollHeight; // on a small screen the middle of the table is above the hand
    // A new choice: a keyboard starts at its first answer. Nobody is pulled out of a message they type.
    if (now && !document.activeElement?.closest("#chat")) document.querySelector("#picks button, #picker button, .take-card")?.focus({ preventScroll: true });
  }

  function drawKeys() {
    const p = seated(state.you);
    const turn = idle() && !sent && state.phase === "playing" && state.turn === state.you && !state.pick;
    const can = turn && state.players.find((x) => x.id === state.you)?.canBank;
    $("draw").disabled = !turn;
    $("bank").disabled = !can;
    $("bank").textContent = can ? `Bank ${p.points}` : "Bank";
    if (turn && keyed && document.activeElement === document.body) $("draw").focus({ preventScroll: true });
  }

  function drawLamps() {
    const n = lampRow ?? alight(seated(state.you));
    [...nodes.lamps.children].forEach((bulb, i) => bulb.classList.toggle("on", i < n));
    nodes.lamps.setAttribute("aria-label", `${n} of 7 lamps lit`);
    $("lamp-note").textContent = `${n} of 7 for +15`;
  }

  function draw() {
    if (!state || !table || !seated(state.you)) return;
    drawSeats();
    drawSpot();
    drawLamps();
    drawChoice();
    drawKeys();
    if (idle()) say(headline(state, first));
  }

  /** Points roll to their new number instead of jumping. */
  function count() {
    const to = seated(state.you)?.points ?? 0;
    clearInterval(rolling);
    if (to === shown || settings.reducedMotion() || document.hidden) {
      shown = to;
      return void (nodes.points.textContent = String(to));
    }
    const from = shown;
    let i = 0;
    rolling = setInterval(() => {
      i++;
      shown = Math.round(from + ((to - from) * i) / 9);
      nodes.points.textContent = String(shown);
      if (i >= 9) clearInterval(rolling);
    }, 38);
    nodes.points.animate([{ transform: "none" }, { transform: "scale(1.22)" }, { transform: "none" }], 420);
  }

  // ---------- choosing ----------

  async function press(type, value, e) {
    if (sent) return;
    sent = true;
    keyed = e ? e.detail === 0 : keyed;
    draw();
    if (await act(type, value)) return; // the next snapshot opens the table again
    sent = false;
    draw();
  }
  const aim = (to) => {
    const pick = choice();
    if (pick) press("pick", { id: pick.id, to });
  };
  /** A card was tapped. A swap needs two, from two hands; the first one can be put back. */
  function take(c, e) {
    const pick = choice();
    if (!pick) return;
    keyed = e.detail === 0;
    if (pick.kind !== "swap") return void press("pick", { id: pick.id, cards: [c.k] });
    if (first?.k === c.k) return undo();
    if (first) {
      const both = [first.k, c.k];
      first = null;
      return void press("pick", { id: pick.id, cards: both });
    }
    first = { player: c.owner, k: c.k, v: c.v };
    draw();
  }
  function undo() {
    const k = first?.k;
    first = null;
    draw();
    // Its button may have gone with it.
    if (document.activeElement === document.body) (cards.get(k)?.button ?? document.querySelector("#picker button"))?.focus({ preventScroll: true });
  }
  document.addEventListener("keydown", (e) => e.key === "Escape" && first && !document.querySelector("dialog[open]") && undo());
  fingers.addEventListener("change", draw);
  addEventListener("resize", () => nodes.table.hidden || draw());
  $("draw").addEventListener("click", (e) => press("draw", undefined, e));
  $("bank").addEventListener("click", (e) => press("bank", undefined, e));

  // ---------- the notes ----------

  const director = createDirector({
    nodes,
    you,
    commit(n, { hide = [], limbo: repeat = false } = {}) {
      step(table, n);
      for (const k of [hide].flat()) hidden.add(k);
      limbo = repeat ? n.k : null;
      if (["blown", "saved", "round"].includes(n.kind)) [marked, gone].forEach((set) => set.clear());
      lampRow = null;
      if (n.kind === "draw") onSpot = { card: n.card, lit: n.k === undefined };
      else if (table.last === null) onSpot = { card: null, lit: false };
      draw();
    },
    show: (k) => (hidden.delete(k), cards.get(k)?.node.classList.remove("is-hidden")),
    tell(n) {
      const head = noteHead(n, name, state.you);
      if (head) say(head);
    },
    count,
    spot: (card, lit) => ((onSpot = { card, lit }), drawSpot()),
    lamps: (n) => ((lampRow = n), drawLamps()),
    lit: (id) => alight(seated(id)),
    mark: (keys) => (keys.forEach((k) => marked.add(k)), draw()),
    dark: (k) => (gone.add(k), cards.get(k)?.face.classList.add("is-dark")),
    seat: (id) => seats.get(id),
    card: (k) => cards.get(k),
    hand: (id) => seated(id)?.cards ?? [],
    faces: () => [...nodes.table.querySelectorAll(".held > .card, .mini > .card")],
  });

  async function playAll() {
    const mine = run;
    let played = 0;
    try {
      await director.wait(0); // let the page show the table first
      while (queue.length) {
        const n = queue.shift();
        const line = noteLine(n, name, state.you);
        if (line) log(line.text, line.bad);
        if (document.hidden) step(table, n); // nobody is looking
        else {
          await director.play(n, queue[0], queue.length);
          played++;
        }
      }
      if (state.phase !== "playing" && played) await director.wait(HOLD);
    } catch (e) {
      if (e === STOPPED || mine !== run) return;
      console.error(e); // an effect failed: the snapshot is still right
    }
    playing = false;
    settle(played > 0);
    if (state.phase !== "playing") done();
  }

  /** The table is what the server says it is, whatever the notes made of it. */
  function settle(live) {
    table = tableOf(state);
    queue = [];
    for (const set of [hidden, marked, gone]) set.clear();
    lampRow = limbo = null;
    onSpot = { card: table.last, lit: false };
    draw();
    const points = seated(state.you)?.points ?? 0;
    if (!live || points !== shown) count();
    const waiting = state.phase === "playing" ? (state.pick?.by ?? state.turn) : null;
    if (live && waiting && waiting !== lastTurn) {
      director.turn(lastTurn, waiting);
      if (waiting === state.you) sfx.turn();
    }
    lastTurn = waiting;
  }

  return {
    /** A new snapshot. The first one after joining or a reload is simply there; later ones are played. */
    show(next) {
      const before = state;
      state = next;
      sent = false;
      if (first && !state.pick?.cards?.some((c) => c.k === first.k)) first = null;
      for (const p of state.players) people.set(p.id, { name: p.name, buddy: p.buddy, connected: p.connected });
      const last = state.notes.at(-1)?.seq ?? 0;
      const fresh = state.notes.filter((n) => n.seq > lastSeq);
      // Too much has happened while the connection was down, or this is another match.
      const gap = !before || !table || last < lastSeq || (fresh.length > 0 && fresh[0].seq > lastSeq + 1);
      lastSeq = last;
      if (gap) {
        run++;
        playing = false;
        director.stop();
        lastTurn = state.pick?.by ?? state.turn;
        return settle(false);
      }
      queue.push(...fresh);
      if (playing) return;
      if (!queue.length) return settle(false);
      playing = true;
      playAll();
    },
    redraw: draw,
    /** Something is still being played: the table stays on screen. */
    busy: () => playing,
    reset() {
      run++;
      director.stop();
      clearInterval(rolling);
      state = table = first = lastTurn = null;
      queue = [];
      playing = sent = keyed = false;
      lastSeq = asked = shown = 0;
      for (const set of [people, seats, cards, hidden, marked, gone]) set.clear();
      $("opps").dataset.key = "";
      $("picks").dataset.key = "";
      $("picks").replaceChildren();
      $("picker").hidden = true;
    },
  };
}

/** Did this hand light all seven? */
export const litSeven = (p) => p.status !== "blown" && p.cards.filter((c) => numberOf(c.v) !== undefined).length >= 7;
