// World Tycoon's screens (ADR-0029): the board in play, its dialogs and the final count. The server
// decides everything; this draws the last snapshot and plays what happened since the one before it.

import { el } from "./api.js";
import { coins, confetti, dust, fireworks, lamp, blown, ring, sparks, zap } from "./fx.js";
import { music, sfx } from "./game-audio.js";
import * as settings from "./settings.js";
import { sheet } from "./ui.js";
import { CARDS, PLAYER_COLORS, SPACES, colorOf, forSale, levelName, money, reason, tycoonLine } from "./tycoon-board.js";
import { board3d, deed, die, icon, landmark, pawn, plot } from "./tycoon-view.js";

const $ = (id) => document.getElementById(id);
const JAIL_FEE = 50;

/**
 * @param {object} o
 * @param {(type: string, value?: unknown) => Promise<boolean>} o.act  send one move
 * @param {(id: string) => Node | false} o.bubble  what a player just said, if anything
 */
export function createTycoon({ act, bubble }) {
  const root = $("ty-table");
  let state = null;
  let board = null;
  let lastSeq = -1;
  let chain = Promise.resolve();
  let pending = 0;
  let generation = 0;
  let shownTurn = null;
  let flat = false;
  let spin = 45;
  let turns = 0;
  let layout = "";
  let open = null; // { dialog, draw } of the one open game dialog
  const at = new Map(); // seat id -> the space its pawn is shown on
  const dice = [die(), die()];
  const plates = new Map();

  const me = () => state.players.find((p) => p.id === state.you);
  const player = (id) => state.players.find((p) => p.id === id);
  const name = (id) => player(id)?.name ?? "Someone";
  const deedAt = (space) => state.deeds.find((d) => d.at === space);
  const mine = () => state.turn === state.you && state.phase === "playing";

  // ---------- the stage ----------

  function build() {
    if (board) return;
    board = board3d((space) => showSpace(space));
    $("ty-view").append(board.camera);
    $("ty-dice").append(dice[0].node, dice[1].node);
    dice[0].show(3);
    dice[1].show(4);
    new ResizeObserver(fit).observe(root);
  }

  /** Scale the board to the room it has, and pick the layout. */
  function fit() {
    if (!board || root.hidden) return;
    const next = root.clientWidth < 760 ? "narrow" : "wide";
    if (next !== layout) {
      layout = next;
      root.dataset.layout = layout;
    }
    const box = $("ty-view").getBoundingClientRect();
    if (!box.width || !box.height) return;
    let tilt = 54;
    let turn = spin;
    let need = [1180, 760];
    if (flat) [tilt, turn, need] = [0, spin - 45, [850, 850]];
    else if (layout === "narrow") [tilt, turn, need] = [28, spin - 45, [840, 780]];
    board.view(tilt, turn, Math.min(box.width / need[0], box.height / need[1], 1.05));
  }

  $("ty-rotate").addEventListener("click", () => {
    spin += 90;
    flat = false;
    $("ty-flat").textContent = "Top view";
    fit();
  });
  $("ty-flat").addEventListener("click", () => {
    flat = !flat;
    $("ty-flat").textContent = flat ? "3D view" : "Top view";
    fit();
  });

  // ---------- what happened ----------

  const still = () => settings.reducedMotion() || document.hidden || pending > 5;
  const wait = (ms) => (still() ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));
  const plateOf = (id) => plates.get(id);

  async function walk(id, from, to, back, live) {
    let here = from;
    while (here !== to && live()) {
      here = (here + (back ? 39 : 1)) % 40;
      if (still()) here = to;
      at.set(id, here);
      board.move(id, here, here !== to);
      if (here !== to) await wait(170);
      sfx.step();
    }
    at.set(id, to);
    board.move(id, to);
    await wait(180);
  }

  async function play(note, live) {
    say(tycoonLine(note, name, state.you));
    const token = () => board.token(note.player);
    switch (note.kind) {
      case "roll": {
        turns++;
        dice[0].show(note.dice[0], turns, 1);
        dice[1].show(note.dice[1], turns, -1);
        sfx.dice();
        await wait(900);
        await walk(note.player, note.from, note.to, false, live);
        if (note.from !== note.to) sparks(token(), 14, [PLAYER_COLORS[player(note.player)?.color ?? 0], "#fff1cc"]);
        break;
      }
      case "move": {
        if (note.back) await walk(note.player, note.from, note.to, true, live);
        else {
          at.set(note.player, note.to);
          board.move(note.player, note.to);
          sfx.deal();
          await wait(350);
          lamp(token());
        }
        break;
      }
      case "salary":
        sfx.coins();
        coins(board.tile(0), plateOf(note.player));
        await wait(400);
        break;
      case "buy":
        sfx.buy();
        lamp(board.tile(note.space));
        coins(plateOf(note.player), board.tile(note.space), 8);
        await wait(450);
        break;
      case "won":
        if (note.player) {
          sfx.sold();
          lamp(board.tile(note.space));
          coins(plateOf(note.player), board.tile(note.space), 8);
          await wait(450);
        }
        break;
      case "rent":
        sfx.coins();
        coins(plateOf(note.player), plateOf(note.to), Math.min(30, 8 + Math.round(note.amount / 40)));
        await wait(700);
        break;
      case "tax":
        sfx.coins();
        coins(plateOf(note.player), board.tile(note.space));
        await wait(500);
        break;
      case "card":
        showCard(note.card);
        sfx.card();
        await wait(1500);
        break;
      case "jail":
        at.set(note.player, 10);
        board.move(note.player, 10);
        sfx.jail();
        await wait(350);
        ring(board.tile(10), "#ff8d98");
        break;
      case "free":
        sfx.lamp(5);
        sparks(token(), 20);
        break;
      case "build":
        sfx.build();
        dust(board.tile(note.space));
        await wait(350);
        break;
      case "sell":
      case "mortgage":
      case "redeem":
        sfx.coins();
        break;
      case "auction":
        sfx.turn();
        ring(board.tile(note.space), "#ffd27a");
        break;
      case "bid":
        sfx.bid();
        sparks(plateOf(note.player), 8);
        break;
      case "offer":
        if (note.to === state.you) sfx.turn();
        break;
      case "trade":
        sfx.sold();
        zap(plateOf(note.player), "#ffd27a");
        zap(plateOf(note.to), "#ffd27a");
        break;
      case "declined":
      case "owes":
        sfx.sad();
        break;
      case "bankrupt":
        sfx.blown();
        blown(plateOf(note.player));
        await wait(700);
        break;
    }
  }

  function showCard(id) {
    const [deck, title, text] = CARDS[id];
    const node = el("div", { class: `ty-event ${deck}` }, el("span", {}, icon(deck, 20), deck === "chance" ? "Chance" : "City Fund"), el("b", {}, title), el("p", {}, text));
    $("ty-event").replaceChildren(node);
    setTimeout(() => node.remove(), 3200);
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

  // ---------- drawing ----------

  const say = (detail) => {
    if ($("ty-detail").textContent !== detail) $("ty-detail").textContent = detail;
  };

  function headline() {
    const { stage, offer, auction, turn, you } = state;
    if (pending) return turn === you ? "Your move" : `${name(turn)} is moving`;
    if (offer) return offer.to === you ? `${name(offer.from)} offers a trade` : `Waiting for ${name(offer.to)}`;
    if (auction) return `${SPACES[auction.space].name} goes to auction`;
    if (me().bankrupt) return "You are out";
    if (turn !== you) return `${name(turn)}’s turn`;
    if (stage === "buy") return `${SPACES[me().at].name} is for sale`;
    if (stage === "debt") return `You owe ${money(state.debt.amount)}`;
    if (stage === "end") return "Done here?";
    return me().jail ? "You are in jail" : "Your turn";
  }

  const key = (label, cls, onclick, attrs = {}) => el("button", { type: "button", class: `key small ${cls}`, onclick, ...attrs }, label);

  function actions() {
    if (pending || state.phase !== "playing") return [];
    const { stage, offer, auction, you } = state;
    const self = me();
    const owns = state.deeds.some((d) => d.owner === you);
    const cities = owns && key("My cities", "soft", showCities);
    const trade = !self.bankrupt && state.deeds.length > 0 && key("Trade", "soft", () => showTrade());
    if (offer) return [offer.from === you && key("Take the offer back", "soft", () => act("answer", false))];
    if (auction || !mine()) return [cities];
    if (stage === "roll") {
      return [
        key("Roll dice", "go big", () => act("roll"), { id: "ty-roll" }),
        self.jail > 0 && key(`Pay ${money(JAIL_FEE)}`, "bank", () => act("jailfee"), { disabled: self.cash < JAIL_FEE }),
        cities,
        trade,
      ];
    }
    if (stage === "buy") {
      const { price } = SPACES[self.at];
      return [
        key(self.cash < price ? "Not enough money" : `Buy for ${money(price)}`, "go", () => act("buy"), { disabled: self.cash < price }),
        key("Auction", "paper", () => act("pass")),
        cities,
      ];
    }
    if (stage === "debt") {
      return [
        cities && key("Raise money", "bank", showCities),
        trade,
        key("Go bankrupt", "paper", confirmBankrupt),
      ];
    }
    return [key("End turn", "go big", () => act("end"), { id: "ty-end" }), cities, trade];
  }

  function offerPanel() {
    const { offer } = state;
    const list = (spots, cash) => [...spots.map((s) => SPACES[s].name), ...(cash > 0 ? [money(cash)] : [])].join(", ") || "nothing";
    return el(
      "div",
      { class: "ty-offer" },
      el("h3", {}, `${name(offer.from)} offers a trade`),
      el("dl", {}, el("dt", {}, "You get"), el("dd", {}, list(offer.give, offer.cash)), el("dt", {}, "You give"), el("dd", {}, list(offer.get, -offer.cash))),
      el("div", { class: "ty-row" }, key("Accept", "go", () => act("answer", true)), key("No thanks", "paper", () => act("answer", false))),
    );
  }

  function auctionPanel() {
    const { auction, you } = state;
    const self = me();
    const out = self.bankrupt || auction.passed.includes(you);
    const top = auction.bidder === you;
    const steps = [10, 50, 100].map((n) => auction.bid + n);
    return el(
      "div",
      { class: "ty-auction" },
      el("div", { class: "ty-row" }, el("span", { class: "ty-medal" }, forSaleArt(auction.space)), el("div", {}, el("h3", {}, SPACES[auction.space].name), el("p", {}, `Price on the board ${money(SPACES[auction.space].price)}`))),
      el("p", { class: "ty-high" }, auction.bidder ? `${top ? "You lead" : `${name(auction.bidder)} leads`} with ${money(auction.bid)}` : "No bids yet"),
      out
        ? el("p", {}, "You are out of this auction.")
        : top
          ? el("p", {}, "Waiting for the others.")
          : el(
              "div",
              { class: "ty-row" },
              steps.map((n) => key(`Bid ${money(n)}`, "go", () => act("bid", n), { disabled: n > self.cash })),
              key("Pass", "paper", () => act("fold")),
            ),
      el("p", { class: "ty-count", id: "ty-count" }),
    );
  }

  const forSaleArt = (space) => (SPACES[space].kind === "city" ? landmark(SPACES[space].name, 48) : icon(SPACES[space].icon, 40));

  function panel() {
    const box = $("ty-panel");
    const { offer, auction, stage } = state;
    let node = null;
    let id = "";
    if (!pending && state.phase === "playing") {
      if (offer?.to === state.you) [id, node] = [`offer:${offer.id}`, offerPanel];
      else if (auction) [id, node] = [`auction:${auction.space}:${auction.bid}:${auction.passed.length}:${me().cash}`, auctionPanel];
      else if (mine() && stage === "buy") [id, node] = [`buy:${me().at}`, () => deed(me().at)];
    }
    if (box.dataset.id === id) return;
    box.dataset.id = id;
    box.replaceChildren(...(node ? [node()] : []));
  }

  function drawPlates() {
    const holder = $("ty-plates");
    for (const [id, node] of plates) {
      if (!player(id)) {
        node.remove();
        plates.delete(id);
      }
    }
    for (const p of state.players) {
      let node = plates.get(p.id);
      if (!node) {
        node = el("article", { class: "ty-plate", "data-player": p.id });
        plates.set(p.id, node);
      }
      node.style.setProperty("--who", PLAYER_COLORS[p.color] ?? PLAYER_COLORS[0]);
      node.dataset.seat = String(p.color);
      node.classList.toggle("is-turn", state.turn === p.id);
      node.classList.toggle("out", p.bankrupt);
      node.setAttribute("aria-label", `${p.name}, ${money(p.cash)}`);
      const said = bubble(p.id);
      node.replaceChildren(
        ...[
          el("header", {}, pawn(p.color, p.buddy, 34), el("b", {}, `${p.name}${p.id === state.you ? " (you)" : ""}`)),
          el(
            "p",
            {},
            el("strong", {}, p.bankrupt ? "Bankrupt" : money(p.cash)),
            el("span", {}, !p.connected ? "Away" : p.jail ? "In jail" : `worth ${money(p.worth)}`),
          ),
          said,
        ].filter(Boolean),
      );
      if (holder.children[p.color] !== node) holder.append(node);
    }
  }

  function drawBoard() {
    const colorOfOwner = (id) => player(id)?.color ?? 0;
    board.own(state.deeds.map((d) => ({ at: d.at, level: d.level, mortgaged: d.mortgaged, color: colorOfOwner(d.owner) })));
    board.seats(state.players.filter((p) => !p.bankrupt).map((p) => ({ id: p.id, color: p.color, buddy: p.buddy, at: at.get(p.id) ?? p.at })));
    if (!pending) {
      for (const p of state.players) {
        at.set(p.id, p.at);
        board.move(p.id, p.at);
      }
    }
  }

  function draw() {
    if (!state || root.hidden) return;
    drawPlates();
    drawBoard();
    const head = headline();
    if ($("ty-head").textContent !== head) $("ty-head").textContent = head;
    if (!pending) {
      const last = state.notes.at(-1);
      say(state.auction && !last ? "" : last ? tycoonLine(last, name, state.you) : "Everyone starts with 1,500K.");
    }
    // Rebuilt only when it changes, so that a button keeps the focus and a press is never lost.
    const bar = $("ty-actions");
    const next = actions().filter(Boolean);
    const id = next.map((b) => `${b.textContent}:${b.disabled}`).join("|");
    if (bar.dataset.id !== id) {
      bar.dataset.id = id;
      const had = bar.contains(document.activeElement);
      bar.replaceChildren(...next);
      if (had) bar.querySelector("button:not(:disabled)")?.focus();
    }
    panel();
    open?.draw();
    if (!pending && mine() && shownTurn !== state.turn) sfx.turn();
    if (!pending) shownTurn = state.turn;
    tick();
    fit();
  }

  let deadline = 0;
  function tick() {
    if (!state || state.phase !== "playing") return;
    const left = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    const text = left <= 0 ? "" : state.auction ? `Closes in ${left}s` : left <= 15 ? `Moving on in ${left}s` : "";
    $("ty-clock").textContent = state.auction ? "" : text;
    const count = $("ty-count");
    if (count) count.textContent = text;
  }
  setInterval(tick, 500);

  // ---------- dialogs ----------

  function dialog(label, render) {
    open?.dialog.close();
    const body = el("div", { class: "ty-dialog-body" });
    const d = sheet({ class: "sheet ty-dialog", "aria-label": label }, el("header", {}, el("h2", {}, label), el("button", { type: "button", class: "btn", onclick: () => d.close() }, "Close")), body);
    let drawn = "";
    const here = {
      dialog: d,
      draw(force = false) {
        const next = render();
        if (!next) return d.close();
        const [id, nodes] = next;
        if (!force && id === drawn) return;
        drawn = id;
        body.replaceChildren(...[nodes()].flat().filter(Boolean));
      },
    };
    d.addEventListener("close", () => {
      if (open === here) open = null;
    });
    open = here;
    here.draw();
    return here;
  }

  /** The buttons for one piece of your own land. */
  function manage(space) {
    const d = deedAt(space);
    if (!d || d.owner !== state.you) return null;
    const s = SPACES[space];
    const free = mine() && !state.auction && !state.offer;
    const button = (label, cls, type, why) =>
      el("button", { type: "button", class: `key small ${cls}`, disabled: !free || Boolean(why), title: reason(why), onclick: () => act(type, space) }, label);
    const redeemCost = Math.ceil(Math.floor(s.price / 2) * 1.1);
    return el(
      "div",
      { class: "ty-row" },
      s.kind === "city" && button(`Build, ${money(s.house)}`, "bank", "build", state.stage === "debt" ? "no_money" : d.cannot.build),
      s.kind === "city" && d.level > 0 && button(`Sell, ${money(s.house / 2)}`, "soft", "sell", d.cannot.sell),
      d.mortgaged
        ? button(`Lift mortgage, ${money(redeemCost)}`, "paper", "redeem", state.stage === "debt" || me().cash < redeemCost ? "no_money" : "")
        : button(`Mortgage, +${money(Math.floor(s.price / 2))}`, "paper", "mortgage", d.cannot.mortgage),
    );
  }

  const worthKey = () => `${state.turn}:${state.stage}:${Boolean(state.offer)}:${me().cash}:${JSON.stringify(state.deeds)}`;

  function showCities() {
    dialog("My cities", () => {
      const own = state.deeds.filter((d) => d.owner === state.you).sort((a, b) => a.at - b.at);
      return [
        worthKey(),
        () => [
          el("p", { class: "ty-cash" }, el("b", {}, money(me().cash)), state.debt && mine() ? ` in hand, ${money(state.debt.amount)} to pay` : " in hand"),
          !own.length && el("p", {}, "You own nothing yet. Stop on a free city to buy it."),
          el(
            "div",
            { class: "ty-holdings" },
            own.map((d) => {
              const s = SPACES[d.at];
              const band = el("i", { class: "ty-chip" });
              band.style.background = colorOf(s);
              return el(
                "section",
                { "data-at": d.at },
                el("header", {}, band, forSaleArt(d.at), el("div", {}, el("h3", {}, s.name), el("p", {}, d.mortgaged ? "Mortgaged" : s.kind === "city" ? levelName(d.level) : "Earns rent"))),
                s.kind === "city" && d.level > 0 && plot(d.at, d.level),
                manage(d.at),
              );
            }),
          ),
        ],
      ];
    });
  }

  function showSpace(space) {
    const s = SPACES[space];
    if (!forSale(s)) return void say([s.name, s.note].filter(Boolean).join(". "));
    dialog(s.name, () => {
      const d = deedAt(space);
      return [
        worthKey(),
        () => [deed(space), el("p", { class: "ty-owned-by" }, d ? `Owned by ${d.owner === state.you ? "you" : name(d.owner)}${d.mortgaged ? ", mortgaged" : d.level ? `, ${levelName(d.level).toLowerCase()}` : ""}` : "Nobody owns it yet"), manage(space)],
      ];
    });
  }

  function confirmBankrupt() {
    dialog("Go bankrupt?", () =>
      state.debt && mine()
        ? [
            "confirm",
            () => [
              el("p", {}, `You leave the game. What you own goes to ${state.debt.to ? name(state.debt.to) : "the bank"}.`),
              el("div", { class: "ty-row" }, key("Go bankrupt", "go", () => (open?.dialog.close(), act("giveup"))), key("Keep playing", "soft", () => open?.dialog.close())),
            ],
          ]
        : null,
    );
  }

  function showTrade() {
    const others = () => state.players.filter((p) => p.id !== state.you && !p.bankrupt);
    let to = others().find((p) => state.deeds.some((d) => d.owner === p.id))?.id ?? others()[0]?.id;
    const give = new Set();
    const get = new Set();
    let cash = 0;
    const here = dialog("Trade", () => {
      if (!mine() || state.offer || state.auction || !player(to)) return null;
      // A city with buildings in its colour group cannot change hands: the server says so too.
      const built = new Set(state.deeds.filter((d) => d.level > 0).map((d) => SPACES[d.at].group));
      const tradable = (owner) => state.deeds.filter((d) => d.owner === owner && !(SPACES[d.at].kind === "city" && built.has(SPACES[d.at].group)));
      for (const [set, owner] of [[give, state.you], [get, to]]) for (const s of set) if (!tradable(owner).some((d) => d.at === s)) set.delete(s);
      cash = Math.max(-player(to).cash, Math.min(me().cash, cash));
      const chips = (owner, set) => {
        const list = tradable(owner);
        if (!list.length) return el("p", {}, "Nothing to offer.");
        return list.map((d) => {
          const s = SPACES[d.at];
          const band = el("i", { class: "ty-chip" });
          band.style.background = colorOf(s);
          return el(
            "button",
            { type: "button", class: "ty-pick", "aria-pressed": String(set.has(d.at)), onclick: () => ((set.has(d.at) ? set.delete(d.at) : set.add(d.at)), here.draw(true)) },
            band,
            el("span", {}, el("b", {}, s.name), el("small", {}, `${money(s.price)}${d.mortgaged ? ", mortgaged" : ""}`)),
          );
        });
      };
      const words = (set, extra) => [...[...set].map((s) => SPACES[s].name), ...(extra > 0 ? [money(extra)] : [])].join(" and ") || "nothing";
      const step = (by) => ((cash = Math.max(-player(to).cash, Math.min(me().cash, cash + by))), here.draw(true));
      return [
        `${to}:${cash}:${[...give]}:${[...get]}:${worthKey()}`,
        () => [
          el(
            "div",
            { class: "ty-row", role: "radiogroup", "aria-label": "Trade with" },
            others().map((p) => el("button", { type: "button", role: "radio", class: "ty-who", "aria-checked": String(p.id === to), onclick: () => ((to = p.id), get.clear(), here.draw(true)) }, pawn(p.color, p.buddy, 30), p.name)),
          ),
          el("div", { class: "ty-sides" }, el("section", {}, el("h3", {}, "You give"), chips(state.you, give)), el("section", {}, el("h3", {}, `${name(to)} gives`), chips(to, get))),
          el(
            "div",
            { class: "ty-row ty-money" },
            key("−", "soft", () => step(-50), { "aria-label": `${name(to)} adds more money` }),
            el("b", {}, cash === 0 ? "No money" : cash > 0 ? `You add ${money(cash)}` : `${name(to)} adds ${money(-cash)}`),
            key("+", "soft", () => step(50), { "aria-label": "You add more money" }),
          ),
          el("p", { class: "ty-summary" }, `You give ${words(give, cash)}. You get ${words(get, -cash)}.`),
          key("Send offer", "go", async () => {
            const sent = await act("trade", { to, give: [...give], get: [...get], cash });
            if (sent) here.dialog.close();
          }, { disabled: !give.size && !get.size }),
        ],
      ];
    });
  }

  // ---------- from the page ----------

  return {
    /** A new snapshot of a game that is running. */
    show(next) {
      const first = lastSeq < 0 || !state;
      state = next;
      deadline = next.msLeft ? Date.now() + next.msLeft : 0;
      build();
      root.hidden = false;
      music("tycoon");
      const fresh = state.notes.filter((n) => n.seq > lastSeq);
      if (fresh.length) lastSeq = fresh.at(-1).seq;
      if (first) {
        lastSeq = state.notes.at(-1)?.seq ?? 0;
        for (const p of state.players) at.set(p.id, p.at);
        if (state.dice) state.dice.forEach((v, i) => dice[i].show(v));
        draw();
        return;
      }
      queue(fresh);
      draw();
    },

    /** Only what players said changed. */
    redraw() {
      if (state && !root.hidden) drawPlates();
    },

    /** Back to the lobby, the results or the shelf. */
    hide() {
      root.hidden = true;
      open?.dialog.close();
      $("ty-panel").replaceChildren();
      $("ty-panel").dataset.id = "";
      $("ty-event").replaceChildren();
    },

    /** Forget the game: another one starts counting from one again. */
    reset() {
      this.hide();
      generation++;
      pending = 0;
      chain = Promise.resolve();
      lastSeq = -1;
      shownTurn = null;
      state = null;
      at.clear();
    },
  };
}

/** The final count, for the results view. */
export function standings(state) {
  const ranked = [...state.players].sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || b.worth - a.worth);
  const winner = state.players.find((p) => p.id === state.winner);
  const broke = state.players.filter((p) => p.bankrupt).map((p) => p.name);
  const owned = (p) => state.deeds.filter((d) => d.owner === p.id);
  return {
    winner,
    title: winner ? `${winner.id === state.you ? "You are" : `${winner.name} is`} the tycoon` : "Game over",
    sub: `${broke.length ? `${broke.join(" and ")} went bankrupt. ` : ""}Money, cities and buildings are counted.`,
    rows: ranked.map((p) => {
      const houses = owned(p).reduce((n, d) => n + (d.level < 5 ? d.level : 0), 0);
      const hotels = owned(p).filter((d) => d.level === 5).length;
      const parts = [`${owned(p).length} owned`, houses && `${houses} ${houses === 1 ? "house" : "houses"}`, hotels && `${hotels} ${hotels === 1 ? "hotel" : "hotels"}`];
      return { player: p, total: p.worth, detail: p.bankrupt ? "Bankrupt" : parts.filter(Boolean).join(", ") };
    }),
  };
}

/** The winner's moment: paper, fireworks and a fanfare. */
export function celebrate() {
  sfx.win();
  confetti(3.5);
  fireworks(4);
}
