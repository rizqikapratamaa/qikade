// World Tycoon: Grand Tour on the arcade page (ADR-0039). The server sends what is true and a list of what
// happened; this file plays the list one thing at a time on a table of its own (`v`), then takes over the
// truth. tycoon-view.js draws `v`, tycoon-fx.js has the effects. No rules here: the server rolls the dice
// and says what may be done and what it costs.

import { el } from "./api.js";
import { confetti, fireworks } from "./fx.js";
import { sfx } from "./game-audio.js";
import * as settings from "./settings.js";
import { badge, caseArt, cardArt, cityArt } from "./tycoon-art.js";
import { BOARD, CARDS, EVENTS, FLY, LANDMARKS, LEVELS, PLAYER_COLORS, POWERS, REGIONS, SPACES, money, printedRent } from "./tycoon-board.js";
import { createFx } from "./tycoon-fx.js";
import { auctionPanel, bonusCards, cityCard, cityPicture, createView, key, pic, suitcase, toastCard } from "./tycoon-view.js";

const $ = (id) => document.getElementById(id);
const STOPS = { station: "Passing pays 200K", airport: "Fly on for 40K", festival: "Double one rent", customs: "Pay 10% of your cash" };
const low = (t) => (/^Grand/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 * @param {() => void} o.done  the last thing of a game has been shown
 */
export function createTycoon({ act, bubble, done }) {
  const root = $("ty-table");
  let state = null;
  let v = null; // what the table shows
  let lastSeq = -1; // -1: nothing seen yet
  let chain = Promise.resolve();
  let pending = 0;
  let generation = 0;
  let line = ""; // what is going on, in words
  let panel = null; // the city card that is open
  let trade = null; // the trade being put together
  let sent = ""; // the decision just sent, so that it is not pressed twice
  let deadline = 0;
  let shownTurn = null;
  let dropped = ""; // the pins already dropped
  let ended = true; // the end has been celebrated, or there is nothing to celebrate yet

  const still = () => settings.reducedMotion() || document.hidden;
  const view = createView(root, { press, player: (id) => id !== state.you && openTrade(id), trade: () => openTrade(), zoom: toggleZoom });
  const fx = createFx({ view, root, still });

  const seat = (id) => v.seats.find((s) => s.id === id);
  const who = (id) => (id === state.you ? "You" : (seat(id)?.name ?? state.players.find((p) => p.id === id)?.name ?? "Someone"));
  const me = () => seat(state.you);
  const myAsk = () => (!pending && state.ask?.player === state.you ? state.ask : null);
  const place = (at) => SPACES[at].name;

  // ---------- the table's own idea of things ----------

  function fromState() {
    const colors = new Map(state.players.map((p) => [p.id, p.color]));
    const seats = state.players.map((p) => ({ ...p, cards: [...p.cards], said: bubble(p.id)?.textContent ?? "" }));
    const model = {
      you: state.you,
      round: state.round,
      turn: state.phase === "playing" ? state.turn : null,
      dice: state.dice,
      now: state.now,
      next: state.next,
      flag: state.flag,
      marks: [...state.marks],
      deeds: new Map(state.deeds.map((d) => [d.at, { ...d, shares: [...d.shares] }])),
      prices: state.prices,
      seats,
      ranking: [...seats].sort((a, b) => b.worth - a.worth).map((p) => p.id),
      pins: [],
      get tokens() {
        return this.seats.map((p) => ({ id: p.id, color: p.color, at: p.at }));
      },
      color: (id) => colors.get(id) ?? Math.max(0, state.order.indexOf(id)),
      name: (id) => who(id),
      worthToMe: (at) => model.deeds.get(at)?.values[colors.get(state.you)] ?? SPACES[at].price,
    };
    return model;
  }

  /** Change the table as one note says, without any motion. */
  const APPLY = {
    round: (n) => Object.assign(v, { round: n.round, now: n.now, next: n.next }),
    turn: (n) => (v.turn = n.player),
    roll: (n) => (v.dice = n.dice),
    move: (n) => set(n.player, { at: n.to }),
    fly: (n) => (set(n.player, { at: n.to }), pay(n.player, FLY)),
    bank: (n) => pay(n.player, -n.amount),
    fuel: (n) => pay(n.player, n.amount),
    customs: (n) => pay(n.player, n.amount),
    toll: (n) => (pay(n.player, n.amount), pay(n.to, -n.amount)),
    rent: (n) => (pay(n.player, n.amount), pay(n.to, -n.amount)),
    buy: (n) => own(n),
    won: (n) => own(n),
    upgrade: (n) => {
      pay(n.player, n.amount);
      const d = v.deeds.get(n.space);
      if (d) d.level = n.level;
      if (n.level === 3) v.marks[SPACES[n.space].region] = n.player;
    },
    sell: (n) => {
      pay(n.player, -n.amount);
      const d = v.deeds.get(n.space);
      if (d?.level) d.level--;
      else v.deeds.delete(n.space);
    },
    invest: (n) => {
      pay(n.player, n.amount);
      pay(n.to, -n.amount);
      v.deeds.get(n.space)?.shares.push(n.player);
    },
    festival: (n) => (v.flag = n.space),
    bust: (n) => set(n.player, { at: 0, cash: n.amount, cards: [] }),
    trade: (n) => {
      pay(n.player, n.cash);
      pay(n.to, -n.cash);
      for (const [list, owner] of [[n.give, n.to], [n.get, n.player]]) for (const at of list) if (v.deeds.has(at)) v.deeds.get(at).owner = owner;
    },
  };
  const set = (id, what) => seat(id) && Object.assign(seat(id), what);
  const pay = (id, amount) => seat(id) && (seat(id).cash -= amount);
  function own(n) {
    pay(n.player, n.amount);
    const fresh = state.deeds.find((d) => d.at === n.space);
    v.deeds.set(n.space, { ...(fresh ?? { values: [], rent: printedRent(n.space, 0) }), at: n.space, owner: n.player, level: 0, shares: [] });
  }
  /** A note of a table that is gone (left, or overtaken by a newer snapshot) changes nothing. */
  const apply = (note) => {
    if (!v || note.gen !== generation) return;
    APPLY[note.kind]?.(note);
    view.draw(v);
  };

  // ---------- what happened, one thing at a time ----------

  async function toast(card, ms) {
    const node = toastCard(card);
    const mid = view.middle();
    Object.assign(node.style, { left: `${mid.x}px`, top: `${mid.y}px` });
    view.nodes.stage.append(node);
    fx.turnOver();
    await fx.wait(ms);
    node.remove();
  }

  const say = (words) => ((line = words), drawDock());
  const above = (id, dy = -40) => view.spot(seat(id)?.at ?? 0, dy);

  const PLAY = {
    async round(n) {
      apply(n);
      say(`Round ${n.round} begins`);
      if (n.now) await fx.sweep(n.now.kind, n.now.region >= 0 ? `${REGIONS[n.now.region].name}: ${low(EVENTS[n.now.kind].short)}` : EVENTS[n.now.kind].short);
      fx.flip();
    },
    async turn(n) {
      apply(n);
      say(n.player === state.you ? "" : `${who(n.player)} is up`);
      if (view.zoom !== null && seat(n.player)) view.aim(seat(n.player).at);
      fx.pop("turn");
    },
    async roll(n) {
      apply(n);
      say(`${who(n.player)} rolled ${n.dice[0]} and ${n.dice[1]}`);
      sfx.dice();
      await fx.dice(...n.dice);
    },
    async move(n) {
      const p = seat(n.player);
      if (!p) return;
      const plane = n.kind === "fly" || n.steps > 6;
      say(`${who(n.player)} ${plane ? "flew" : "took the train"} to ${place(n.to)}`);
      v.pins = [];
      if (view.zoom !== null) view.aim(n.to);
      view.draw(v);
      if (plane) sfx.toss();
      else sfx.hop(Math.min(6, n.steps));
      await fx.travel(n.player, p.color, n.from, n.to, n.kind === "fly" ? 0 : n.steps);
      apply(n);
      await fx.land(n.player);
    },
    fly: (n) => PLAY.move(n),
    async buy(n) {
      const p = seat(n.player);
      if (!p) return apply(n);
      say(`${who(n.player)} ${n.kind === "won" ? "won" : "bought"} ${place(n.space)} for ${money(n.amount)}`);
      sfx.buy();
      const stamp = fx.stamp(p.color, n.space);
      await fx.wait(300);
      apply(n);
      fx.coins(view.row(n.player), view.spot(n.space, -20), 5);
      await stamp;
    },
    async won(n) {
      sfx.sold();
      await fx.hammer();
      await PLAY.buy(n);
    },
    async auction(n) {
      say(`${place(n.space)} goes to auction`);
      await fx.wait(300);
    },
    async bid(n) {
      say(`${who(n.player)} bid ${money(n.amount)}`);
      sfx.bid();
      fx.pop("bidbox");
    },
    async nobid(n) {
      say(`Nobody bid for ${place(n.space)}`);
      await fx.wait(600);
    },
    async upgrade(n) {
      const region = SPACES[n.space].region;
      say(`${who(n.player)} built ${n.level === 3 ? `the ${LANDMARKS[region]}` : `a ${LEVELS[n.level].toLowerCase()}`} in ${place(n.space)}`);
      if (view.zoom !== null) view.aim(n.space);
      apply(n);
      sfx.build();
      await fx.rise(n.space, n.level);
      if (n.level === 3) await toast({ art: cityArt(v.color(n.player), 3, region), title: LANDMARKS[region], words: POWERS[region], color: "#ffc933", who: `${who(n.player)} built it` }, 1400);
    },
    async rent(n) {
      const from = above(n.player, -30);
      say(`${who(n.player)} paid ${who(n.to)} ${money(n.amount)} ${n.kind === "rent" ? "rent in" : "to pass"} ${place(n.space)}`);
      fx.say(`−${money(n.amount)}`, from.x, from.y - 30, PLAYER_COLORS[v.color(n.player)]);
      sfx.coins();
      const count = n.kind === "toll" ? 3 : Math.min(10, 4 + Math.round(n.amount / 60));
      await Promise.all([fx.coins(from, view.row(n.to), count), ...(n.shares ?? []).map((id, i) => fx.coins(from, view.row(id), 1, count + i))]);
      apply(n);
      fx.pop(`worth${n.to}`);
    },
    toll: (n) => PLAY.rent(n),
    async bank(n) {
      const why = { station: "Grand Station", reserve: "the Great Reserve", carnival: "the Carnival Wheel", grant: "a travel grant" }[n.why];
      const from = n.why === "station" ? view.spot(0, -40) : above(n.player);
      say(`${who(n.player)} got ${money(n.amount)} from ${why}`);
      fx.say(`+${money(n.amount)}`, from.x, from.y - 20, "#0f8550");
      sfx.coins();
      await fx.coins(from, view.row(n.player), 5);
      apply(n);
    },
    async fuel(n) {
      const from = above(n.player);
      say(`${who(n.player)} paid ${money(n.amount)} for fuel`);
      fx.say(`−${money(n.amount)} fuel`, from.x, from.y - 20, "#d65a00");
      apply(n);
      await fx.wait(500);
    },
    async customs(n) {
      say(`${who(n.player)} paid ${money(n.amount)} at Customs`);
      const from = above(n.player);
      fx.say(`−${money(n.amount)}`, from.x, from.y - 20, "#2458d6");
      apply(n);
      await fx.wait(600);
    },
    async card(n) {
      const [title, words, color] = CARDS[n.card];
      say(`${who(n.player)} got ${title}`);
      sfx.card();
      await toast({ art: cardArt(n.card), title, words, color, who: `Bonus card for ${who(n.player) === "You" ? "you" : who(n.player)}` }, n.player === state.you ? 1400 : 900);
    },
    async played(n) {
      say(`${who(n.player)} played ${CARDS[n.card][0]}`);
      await fx.wait(500);
    },
    async festival(n) {
      apply(n);
      say(`The festival moved to ${place(n.space)}`);
      fx.ring(n.space, "#8a35c9");
      const at = view.spot(n.space, -50);
      fx.sparks(at.x, at.y, 14, 90);
      await fx.wait(700);
    },
    async sell(n) {
      say(`${who(n.player)} sold in ${place(n.space)} for ${money(n.amount)}`);
      apply(n);
      await fx.wait(500);
    },
    async invest(n) {
      say(`${who(n.player)} took a share of ${place(n.space)}`);
      await fx.coins(view.row(n.player), view.row(n.to), 4);
      apply(n);
    },
    async bust(n) {
      say(`${who(n.player)} could not pay`);
      sfx.sad();
      await fx.coins(view.spot(0, -60), view.row(n.player), 9);
      apply(n);
      await toast({ art: caseArt(v.color(n.player)), title: "Fresh start", words: `${who(n.player)} could not pay. 300K from the bank, back at Grand Station, 200K off the final score.`, color: "#14224a", who: "Nobody is out" }, 1500);
    },
    async offer(n) {
      if (n.to === state.you) sfx.turn();
      say(`${who(n.player)} made ${who(n.to) === "You" ? "you" : who(n.to)} an offer`);
    },
    async declined(n) {
      say(`${who(n.player)} said no to ${who(n.to) === "You" ? "you" : who(n.to)}`);
    },
    async trade(n) {
      say(`${who(n.player)} and ${who(n.to) === "You" ? "you" : who(n.to)} traded`);
      const [a, b] = [n.give[0] ?? n.get[0], n.get[0] ?? n.give[0]];
      if (n.give.length && n.get.length) await fx.swap(view.spot(a, -30), view.spot(b, -30), [cityArt(v.color(n.player), 0, SPACES[a].region), cityArt(v.color(n.to), 0, SPACES[b].region)]);
      apply(n);
      [...n.give, ...n.get].forEach((at, i) => fx.ring(at, "#ffc933", i * 200));
      sfx.coins();
      await fx.wait(600);
    },
  };
  async function play(note, gen) {
    if (gen !== generation) return;
    const step = { ...note, gen };
    if (still() || pending > 14 || !view.L) return apply(step);
    try {
      await PLAY[step.kind]?.(step);
    } catch (err) {
      // A failed effect never leaves the table wrong: settle() draws the truth. An effect cut off
      // because the table is gone has nothing to say.
      if (gen === generation) console.error(err);
    }
  }

  /** Nothing is moving: show the snapshot as it is. */
  function settle() {
    v = fromState();
    fx.fresh();
    fx.clear();
    if (!view.L) view.fit();
    const ask = state.ask?.player === state.you ? state.ask : null;
    const mine = me();
    if (ask?.kind === "die") v.pins = ask.options.map((n) => ({ at: (mine.at + n) % BOARD, n, tone: describe((mine.at + n) % BOARD).tone, act: () => send("die", n) }));
    else if (ask?.kind === "fly") v.pins = flights().map((at) => ({ at, n: "", tone: "buy", act: () => send("fly", at) }));
    if (trade && !state.players.some((p) => p.id === trade.to)) trade = null;
    if (trade) {
      trade.give = trade.give.filter((at) => v.deeds.get(at)?.owner === state.you);
      trade.get = trade.get.filter((at) => v.deeds.get(at)?.owner === trade.to);
    }
    view.draw(v);
    drawDock();
    drawPanels();
    const key = JSON.stringify(v.pins.map((p) => [p.at, p.n]));
    if (v.pins.length && key !== dropped) fx.drop();
    dropped = key;
    const turn = state.turn === state.you && state.phase === "playing" ? `${state.round}:${state.ask?.kind === "roll"}` : null;
    if (turn && state.ask?.kind === "roll" && shownTurn !== turn) {
      sfx.turn();
      if (view.zoom !== null) view.aim(mine.at);
    }
    shownTurn = turn;
    if (state.phase !== "gameOver") ended = false;
    else if (!ended) {
      ended = true;
      done();
    }
  }

  // ---------- what may be done ----------

  async function send(type, value) {
    const key = JSON.stringify([state.ask, type === "share" || type === "answer" || type === "bid" || type === "offer" ? value : null]);
    if (sent === key) return;
    sent = key;
    drawDock();
    await act(type, value);
    sent = "";
    drawDock(); // the answer may have been drawn while this one was still on its way
  }

  /** What the space `to` would mean for me. */
  function describe(to) {
    const space = SPACES[to];
    if (space.kind !== "city") return { name: space.name, note: STOPS[space.kind], tone: "free" };
    const d = v.deeds.get(to);
    if (!d) return { name: space.name, note: `For sale, ${money(v.prices[to] ?? space.price)}`, tone: "buy" };
    if (d.owner === state.you) return { name: space.name, note: "Your own city", tone: "mine" };
    return { name: space.name, note: `Pay ${who(d.owner)} ${money(d.rent)}`, tone: "pay" };
  }

  /** The three best places to fly to: cities for sale that are worth it, then my own. */
  function flights() {
    const mine = me();
    const open = SPACES.filter((s) => s.kind === "city" && s.at !== mine.at && !v.deeds.has(s.at) && (v.prices[s.at] ?? s.price) <= mine.cash - FLY);
    const own = SPACES.filter((s) => s.kind === "city" && s.at !== mine.at && v.deeds.get(s.at)?.owner === state.you);
    return [...open.sort((a, b) => b.price - a.price), ...own].slice(0, 3).map((s) => s.at);
  }

  function press(at) {
    if (!v) return;
    const ask = myAsk();
    const space = SPACES[at];
    if (ask?.kind === "die") {
      const n = ask.options.find((n) => (me().at + n) % BOARD === at);
      if (n !== undefined) return void send("die", n);
    }
    if (ask?.kind === "fly" && at !== me().at) return void send("fly", at);
    if (ask?.kind === "festival" && v.deeds.get(at)?.owner === state.you) return void send("festival", at);
    if (space.kind !== "city") return;
    panel = at;
    trade = null;
    drawPanels();
  }

  function openTrade(to) {
    if (state.phase !== "playing" || pending) return;
    const others = state.players.filter((p) => p.id !== state.you);
    if (!others.length) return;
    const owner = to ?? others.find((p) => state.deeds.some((d) => d.owner === p.id))?.id ?? others[0].id;
    trade = { to: owner, give: [], get: [], cash: 0 };
    panel = null;
    drawPanels();
  }

  function toggleZoom() {
    view.aim(view.zoom === null ? (me()?.at ?? 0) : null);
    view.draw(v);
  }

  // ---------- the dock: it always answers one question, what can I do now? ----------

  const head = (title, words, end) => [
    el("div", { class: "gt-say" }, suitcase(v.color(myAsk() ? state.you : (state.turn ?? state.you)), 40), el("div", {}, el("h1", {}, title), el("p", { role: "status" }, words)), el("span", { class: "gt-clock" }), end),
  ];

  const option = ({ big, tone, name, note, side, art, onclick, label }) =>
    el("button", { type: "button", class: `gt-option ${tone ?? ""}`, onclick, "aria-label": label }, big !== undefined ? el("b", { class: "gt-big" }, String(big)) : art, el("span", {}, el("b", {}, name), note ? el("i", {}, note) : null), side ? el("span", { class: "gt-side" }, side) : null);

  function question(ask) {
    const mine = me();
    const cash = money(mine.cash);
    const rows = (nodes) => el("div", { class: "gt-options" }, nodes);
    const row = (...keys) => el("div", { class: "gt-row" }, keys);
    switch (ask.kind) {
      case "bonus":
        return [head("You are last, so you pick first", "Press one of the two cards on the board.")];
      case "first":
        return [
          head("Fly first class?", "Choose any number, or roll as usual.", key("Roll instead", () => send("first", 0), "gt-navy")),
          el("div", { class: "gt-numbers" }, Array.from({ length: 12 }, (_, i) => {
            const e = describe((mine.at + i + 1) % BOARD);
            return key(String(i + 1), () => send("first", i + 1), "gt-number", { "aria-label": `${i + 1} to ${e.name}. ${e.note}`, title: `${e.name}. ${e.note}` });
          })),
        ];
      case "roll":
        return [head("Your turn", `You are in ${place(mine.at)} with ${cash}.`), row(key("Roll the dice", () => send("roll"), "gt-red"))];
      case "reroll":
        return [head("Aurora Dome", "Keep these dice, or roll both again."), row(key("Keep", () => send("reroll", false), "gt-red"), key("Roll again", () => send("reroll", true)))];
      case "die": {
        const [a, b] = state.dice;
        return [
          head("Choose where to go", "Take one die, or add both."),
          rows(ask.options.map((n) => {
            const e = describe((mine.at + n) % BOARD);
            return option({ big: n, tone: e.tone, name: e.name, note: e.note, side: [n > 6 ? "By plane" : "By train", n === a + b ? el("br") : null, n === a + b ? "both dice" : null], onclick: () => send("die", n) });
          })),
        ];
      }
      case "buy":
        return [
          head(`${place(ask.space)} is for sale`, `You have ${cash}. Pass, and it goes to auction.`),
          row(key(`Buy for ${money(ask.cost)}`, () => send("buy", true), "gt-red", { disabled: mine.cash < ask.cost }), key("Send to auction", () => send("buy", false))),
        ];
      case "free":
        return [head("Use your free stay?", `Rent in ${place(ask.space)} is ${money(ask.rent)}.`), row(key("Use the card", () => send("free", true), "gt-red"), key(`Pay ${money(ask.rent)}`, () => send("free", false)))];
      case "sell":
        return [
          head(`You need ${money(ask.owed)} more`, "Sell to the bank for half of what it cost."),
          rows([...v.deeds.values()].filter((d) => d.owner === state.you).map((d) => option({ art: cityPicture(v.color(state.you), d.level, SPACES[d.at].region, 36), name: place(d.at), note: d.level ? `The ${LEVELS[d.level].toLowerCase()}` : "The city", side: `get ${money(d.sell)}`, onclick: () => send("sell", d.at) }))),
        ];
      case "fly":
        return [
          head("Fly anywhere for 40K", "Press a city on the map, or stay here.", key("Stay", () => send("fly", -1), "gt-navy")),
          rows(flights().map((at) => {
            const e = describe(at);
            return option({ art: pic(badge(v.color(state.you)), { width: 30, height: 30 }), tone: e.tone, name: e.name, note: e.note, onclick: () => send("fly", at) });
          })),
        ];
      case "festival":
        return [
          head("The festival is yours", "One of your cities earns double rent until the flag moves."),
          rows([...v.deeds.values()].filter((d) => d.owner === state.you).sort((a, b) => b.rent - a.rent).map((d) => option({ art: cityPicture(v.color(state.you), d.level, SPACES[d.at].region, 36), name: place(d.at), note: `Rent ${money(v.flag === d.at ? d.rent : Math.min(500, d.rent * 2))}`, onclick: () => send("festival", d.at) }))),
        ];
      case "upgrade": {
        const open = [...v.deeds.values()].filter((d) => d.owner === state.you && d.canUp && d.up <= mine.cash).sort((a, b) => b.level - a.level);
        return [
          head("Build something?", `One upgrade a turn. You have ${cash}.`, key("End turn", () => send("upgrade", -1), "gt-navy")),
          rows(open.map((d) => option({ art: cityPicture(v.color(state.you), d.level + 1, SPACES[d.at].region, 36), name: `${d.level === 2 ? LANDMARKS[SPACES[d.at].region] : LEVELS[d.level + 1]} in ${place(d.at)}`, note: `rent ${money(d.rent)} → ${money(printedRent(d.at, d.level + 1))}`, side: money(d.up), onclick: () => send("upgrade", d.at) }))),
        ];
      }
      default:
        return [head("Waiting for the others", "They may buy a share of your new city.")];
    }
  }

  const WAITING = { bonus: "picks a bonus card", first: "thinks about first class", roll: "is about to roll", reroll: "looks at the dice", die: "is choosing a die", buy: "may buy", free: "has a free stay", sell: "is raising money", fly: "picks a flight", festival: "moves the festival", upgrade: "may build", shares: "waits for offers of money" };

  function shareOffer() {
    const s = state.share;
    if (s?.mine !== "open") return s?.mine === "yes" ? el("p", { class: "gt-asked" }, "You asked for a share") : null;
    return el(
      "div",
      { class: "gt-share-offer" },
      el("p", {}, el("b", {}, `A share of ${place(s.space)}?`), "Get 10% of its rent all game."),
      el("div", { class: "gt-row" }, key(`Invest ${money(s.cost)}`, () => send("share", true), "gt-red", { disabled: me().cash < s.cost }), key("No", () => send("share", false))),
    );
  }

  function watching() {
    if (state.phase !== "playing") return [head("The tour is over", "Fifteen rounds, all counted up.")];
    const skip = pending ? key("Skip", () => fx.jump(), "gt-flatkey") : null;
    const ask = state.ask;
    const name = state.turn === state.you ? "You" : who(state.turn);
    const title = state.turn === state.you ? "You are on the move" : `${name}’s turn`;
    const words = pending ? line : ask?.kind === "auction" ? "Everybody can bid." : ask?.player && ask.player !== state.you ? `${who(ask.player)} ${WAITING[ask.kind]}` : line;
    const out = state.trades.find((t) => t.from === state.you);
    return [
      head(title, words || `Watching ${name}`, skip),
      shareOffer(),
      !pending && out ? el("div", { class: "gt-waiting" }, el("span", {}, `Your offer to ${who(out.to)} is waiting.`), key("Withdraw", () => send("withdraw"), "gt-flatkey")) : null,
      !pending && !out && state.share?.mine !== "open" && state.turn !== state.you ? el("p", { class: "gt-hint" }, "While you wait: trade with anyone, press a city to read it, or buy a share when somebody buys.") : null,
    ];
  }

  function drawDock() {
    if (!v || !view.L) return;
    const ask = myAsk();
    const sign = JSON.stringify([pending ? ["busy", line] : ["idle", state.ask, state.phase], state.turn, state.share, state.trades.map((t) => t.id), me()?.cash, sent, ask ? [...v.deeds.values()].filter((d) => d.owner === state.you) : null]);
    view.paint(view.nodes.dock, sign, () => {
      const nodes = (ask ? [...question(ask), shareOffer()] : watching()).flat().filter(Boolean);
      if (sent) for (const n of nodes) for (const b of n.querySelectorAll?.("button") ?? []) b.disabled = true;
      return nodes;
    });
    tick();
  }

  // ---------- the panels ----------

  function tradePanel() {
    const t = trade;
    const mine = me();
    const them = seat(t.to);
    const sum = (list) => list.reduce((n, at) => n + (v.deeds.get(at)?.values[them.color] ?? 0), 0);
    const gap = Math.round((sum(t.give) + t.cash - sum(t.get) * 1.1) / 10) * 10;
    const empty = !t.give.length && !t.get.length;
    const change = (fn) => () => (fn(), drawPanels());
    const column = (title, owner, chosen) =>
      el(
        "div",
        {},
        el("h3", {}, title),
        el(
          "div",
          {},
          [...v.deeds.values()]
            .filter((d) => d.owner === owner)
            .map((d) => el("button", { type: "button", "aria-pressed": String(chosen.includes(d.at)), onclick: change(() => (chosen.includes(d.at) ? chosen.splice(chosen.indexOf(d.at), 1) : chosen.length < 3 && chosen.push(d.at))) }, cityPicture(v.color(owner), d.level, SPACES[d.at].region, 34), el("span", {}, el("b", {}, place(d.at)), `${d.level ? LEVELS[d.level] : "City only"}, ${money(d.spent ?? 0)}`))),
        ),
      );
    return el(
      "section",
      { class: "gt-pan gt-trading", "aria-label": "Trade" },
      el("header", {}, el("h2", {}, "Trade"), state.players.filter((p) => p.id !== state.you).map((p) => el("button", { type: "button", "aria-pressed": String(p.id === t.to), onclick: change(() => (trade = { to: p.id, give: t.give, get: [], cash: 0 })) }, suitcase(p.color, 24), p.name))),
      el("div", { class: "gt-columns" }, column("You give", state.you, t.give), column(`You get from ${them.name}`, t.to, t.get)),
      el(
        "div",
        { class: "gt-money" },
        key("−", change(() => (t.cash = Math.max(t.cash - 10, -them.cash))), "gt-flatkey", { "aria-label": "10K less" }),
        el("b", {}, t.cash === 0 ? "No cash" : t.cash > 0 ? `You add ${money(t.cash)}` : `${them.name} adds ${money(-t.cash)}`),
        key("+", change(() => (t.cash = Math.min(t.cash + 10, mine.cash))), "gt-flatkey", { "aria-label": "10K more" }),
      ),
      el("p", { class: `gt-mood ${empty ? "" : gap >= 0 ? "good" : "bad"}`, role: "status" }, empty ? "Pick a city on one side or both" : gap >= 0 ? (them.bot ? `${them.name} would say yes` : `A good deal for ${them.name}`) : them.bot ? `${them.name} wants about ${money(-gap)} more` : `${money(-gap)} short of fair for ${them.name}`),
      el(
        "div",
        { class: "gt-row" },
        key("Send the offer", async () => {
          const offer = { to: t.to, give: t.give, get: t.get, cash: t.cash };
          trade = null;
          drawPanels();
          await send("offer", offer);
        }, "gt-red", { disabled: empty }),
        key("Close", change(() => (trade = null))),
      ),
    );
  }

  /** An offer made to me stands apart: it waits for no turn. */
  function offerPanel() {
    const t = state.trades.find((x) => x.to === state.you);
    if (!t || pending || state.phase !== "playing") return null;
    const names = (list) => (list.length ? list.map(place).join(" and ") : "");
    const give = [names(t.get), t.cash < 0 ? money(-t.cash) : ""].filter(Boolean).join(" and ") || "nothing";
    const get = [names(t.give), t.cash > 0 ? money(t.cash) : ""].filter(Boolean).join(" and ") || "nothing";
    return el(
      "section",
      { class: "gt-pan gt-offered", "aria-label": "Trade offer" },
      el("h2", {}, `${who(t.from)} offers a trade`),
      el("p", {}, "You get ", el("b", {}, get), ". You give ", el("b", {}, give), "."),
      el("div", { class: "gt-row" }, key("Accept", () => send("answer", { id: t.id, yes: true }), "gt-red"), key("No thanks", () => send("answer", { id: t.id, yes: false }))),
    );
  }

  function drawPanels() {
    if (!v || !view.L) return;
    const ask = myAsk();
    const auction = !pending && state.auction;
    const openCity = panel ?? (ask?.kind === "buy" && view.L.kind !== "phone" ? ask.space : null); // a phone keeps the dock free
    const over = view.nodes.panel;
    let sign = "";
    let make = () => [];
    if (ask?.kind === "bonus") {
      sign = `bonus:${ask.cards}`;
      make = () => bonusCards(ask.cards, (i) => send("bonus", i));
    } else if (auction) {
      const a = state.auction;
      const mine = me();
      const out = a.passed.includes(state.you) || !a.who.includes(state.you);
      const lead = a.bidder === state.you;
      const next = a.bidder ? a.bid + 10 : a.min;
      sign = JSON.stringify(["auction", a, mine.cash]);
      make = () =>
        auctionPanel(v, a, {
          left: secondsLeft(state.bidMs),
          span: state.bidMs / 1000,
          sold: false,
          bids: [0, 10, 40].map((more) => key(`Bid ${money(next + more)}`, () => send("bid", next + more), "gt-red", { disabled: out || lead || next + more > mine.cash })),
          fold: key("Pass", () => send("fold"), "", { disabled: out || lead }),
          note: out ? "You are out of this one." : lead ? "You lead. Wait for the hammer." : `You have ${money(mine.cash)}.`,
        });
    } else if (trade) {
      sign = JSON.stringify(["trade", trade, [...v.deeds.values()].map((d) => [d.at, d.owner, d.level]), v.seats.map((p) => p.cash)]);
      make = tradePanel;
    } else if (openCity !== null) {
      const d = v.deeds.get(openCity);
      const mine = d?.owner === state.you;
      const actions = [];
      if (ask?.kind === "upgrade" && mine && d.canUp && d.up <= me().cash) actions.push(() => key(`Build for ${money(d.up)}`, () => ((panel = null), send("upgrade", openCity)), "gt-red"));
      if (d && !mine) actions.push(() => key("Offer a trade", () => openTrade(d.owner), "gt-gold"));
      if (panel !== null) actions.unshift(() => key("Close", () => ((panel = null), drawPanels()), "gt-navy"));
      sign = JSON.stringify(["city", openCity, d, v.marks, v.prices[openCity], ask?.kind, panel !== null]);
      make = () => cityCard(v, openCity, actions.map((a) => a()));
    }
    view.paint(over, sign, make);
    over.classList.toggle("open", !!sign);
    const offer = offerPanel();
    view.paint(view.nodes.offer, offer ? String(state.trades.find((x) => x.to === state.you).id) : "", () => offer);
  }

  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || root.hidden || (panel === null && !trade)) return;
    panel = trade = null;
    drawPanels();
  });

  // ---------- time ----------

  const secondsLeft = (most) => Math.max(0, Math.ceil(Math.min(most ?? Infinity, deadline ? deadline - Date.now() : (most ?? 0)) / 1000));

  function tick() {
    if (!state || root.hidden || !view.L) return;
    const clock = view.nodes.dock.querySelector(".gt-clock");
    if (clock) {
      const left = secondsLeft();
      const asked = !pending && (state.ask?.player === state.you || (state.share?.mine === "open" && state.ask?.kind === "shares"));
      clock.textContent = asked && left > 0 && left <= 15 ? `${left}s` : "";
    }
    const count = view.nodes.panel.querySelector(".gt-count > b");
    if (count && state.auction) {
      const left = secondsLeft(state.bidMs);
      if (count.textContent !== String(left)) {
        count.textContent = String(left);
        count.classList.toggle("hot", left <= 3);
        if (left <= 3 && left > 0) fx.pop("clock");
      }
      view.nodes.panel.querySelector(".gt-fuse i").style.transform = `scaleX(${Math.min(1, left / (state.bidMs / 1000))})`;
    }
  }
  setInterval(tick, 250);

  new ResizeObserver(() => {
    if (state && v && view.fit()) {
      view.draw(v);
      drawDock();
      drawPanels();
    }
  }).observe(root);

  return {
    show(next) {
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      const newest = state.notes.at(-1)?.seq ?? 0;
      const gap = lastSeq < 0 || (state.notes.length && state.notes[0].seq > lastSeq + 1);
      const fresh = gap ? [] : state.notes.filter((n) => n.seq > lastSeq);
      lastSeq = Math.max(lastSeq, newest);
      if (gap || !v || document.hidden) {
        generation++;
        pending = 0;
        chain = Promise.resolve();
        fx.jump();
        return void settle();
      }
      // Names, chat and who is here change at any time, also in the middle of an effect.
      for (const p of v.seats) {
        const now = state.players.find((x) => x.id === p.id);
        if (now) Object.assign(p, { connected: now.connected, said: bubble(p.id)?.textContent ?? "" });
      }
      const gen = generation;
      for (const note of fresh) {
        pending++;
        chain = chain.then(() => play(note, gen)).finally(() => {
          if (gen !== generation) return;
          if (--pending === 0) settle();
          else drawDock();
        });
      }
      if (!pending) settle();
      else {
        view.draw(v);
        drawDock();
        drawPanels();
      }
    },
    redraw() {
      if (!state || !v) return;
      for (const p of v.seats) p.said = bubble(p.id)?.textContent ?? "";
      if (view.fit() && !pending) return void settle();
      view.draw(v);
      drawDock();
      drawPanels();
    },
    busy: () => pending > 0,
    reset() {
      generation++;
      fx.jump();
      state = v = panel = trade = null;
      lastSeq = -1;
      pending = 0;
      chain = Promise.resolve();
      line = sent = dropped = "";
      shownTurn = null;
      ended = true;
      view.drop();
    },
  };
}

// ---------- the end ----------

/** The final ranking, for the results page. */
export function standings(state) {
  const ranked = [...state.players].sort((a, b) => b.worth - a.worth);
  const winner = state.players.find((p) => p.id === state.winner);
  return {
    winner,
    title: winner ? `${winner.id === state.you ? "You win" : `${winner.name} wins`} the Grand Tour` : "Game over",
    sub: state.round >= state.rounds ? "Fifteen rounds, all counted up." : "Everyone else left the table.",
    rows: ranked.map((p) => {
      const cities = state.deeds.filter((d) => d.owner === p.id).length;
      const marks = state.marks.filter((id) => id === p.id).length;
      const parts = [`${cities} ${cities === 1 ? "city" : "cities"}`, marks && `${marks} ${marks === 1 ? "landmark" : "landmarks"}`, p.busts && `${p.busts} fresh ${p.busts === 1 ? "start" : "starts"}`];
      return { player: p, total: p.worth, detail: parts.filter(Boolean).join(", ") };
    }),
  };
}

/** The winner's moment: paper, fireworks and a fanfare. */
export function celebrate() {
  sfx.win();
  confetti(3.5);
  fireworks(4);
}
