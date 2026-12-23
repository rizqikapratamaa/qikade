// The pause panel (ADR-0021): saves, picture, controls and the rest in four tabs. A sheet from below
// in portrait, the right side otherwise, so the game stays in view next to it. It only draws and asks;
// everything it can do is a function player.js hands in.

import { deviceName, el, when, whenWhere } from "./api.js";
import { icon } from "./art.js";
import { accent } from "./carts.js";
import { nextFree, SLOTS } from "./states.js";
import { panes } from "./settings-panel.js";
import { btn, iconBtn, row, sheet, slider, switchBtn, tabs } from "./ui.js";

const TABS = [["saves", "Saves"], ["screen", "Screen"], ["controls", "Controls"], ["more", "More"]];
/** Input ids of the RetroPad (systems.js) and what a player calls them. */
const KEY_NAMES = [[8, "A"], [0, "B"], [9, "X"], [1, "Y"], [10, "L"], [11, "R"], [3, "Start"], [2, "Select"]];

const picture = (url) => {
  const img = el("img", { alt: "" });
  url.then((u) => u && (img.src = u));
  return img;
};

export class PausePanel {
  /**
   * @param {object} game
   * @param {{id: string, system: string}} game.rom
   * @param {boolean} game.touch
   * @param {Promise<string | null>} game.now    picture of the moment the game stopped (object URL)
   * @param {() => Record<string, object> | null} game.saves   states by slot; null: not known (offline)
   * @param {() => Promise<void>} game.refresh   fetch them again
   * @param {(slot: string, save: object) => Promise<string | null>} game.picture  object URL
   * @param {() => {icon: string, state: string, sentence: string}} game.status
   * @param {() => Promise<{savedAt: number, from: string}[]>} game.kept
   * @param {Record<string, Function>} game.act  save, load, remove, undoLoad, playKept, downloadKept, sync,
   *   download, restart, keys, cheats, manual, fullscreen, exit, volume, mute
   * @param {(button: number) => string} game.keyFor
   */
  constructor(game, { tab = "saves", full = false, onclose }) {
    this.game = game;
    this.full = full;
    this.view = {};
    this.pictures = new Map();
    this.sync = el("p", { class: "syncline" });
    this.pane = el("div", { class: "pane", role: "tabpanel" });
    this.foot = el("footer");
    this.tabs = tabs(TABS, tab, (t) => this.show(t));
    this.dialog = sheet(
      { class: `pause${game.touch ? " is-touch" : ""}`, "aria-label": "Paused", style: accent(game.rom.system) },
      el("header", {}, el("div", {}, el("h2", {}, "Paused"), this.sync), iconBtn("Resume", () => this.close(), "close")),
      this.tabs,
      this.pane,
      this.foot,
    );
    this.dialog.addEventListener("close", onclose);
    this.update();
    this.show(tab);
    this.foot.querySelector(".pri")?.focus();
    if (tab === "saves") this.refresh();
  }

  get open() {
    return this.dialog.open;
  }

  close() {
    this.dialog.close();
  }

  /** The sync light and sentence changed. */
  update() {
    const s = this.game.status();
    this.sync.dataset.state = s.state;
    this.sync.replaceChildren(el("span", { class: "lamp" }, s.icon ? icon(s.icon) : null), s.sentence);
  }

  async refresh() {
    await this.game.refresh();
    const n = this.view.slot;
    // Don't pull a question out from under the player; the lists redraw when they go back.
    if (this.open && this.tab === "saves" && !n) this.saves();
  }

  show(tab) {
    this.tab = tab;
    this.tabs.show(tab);
    this.view = {};
    const g = this.game;
    this.setFoot(btn("Resume", () => this.close(), { ic: "play", cls: "pri" }), btn("Back to the shelf", g.act.exit, { ic: "shelf" }));
    if (tab === "saves") return this.saves();
    this.fill(...{ screen: () => panes.screen({ system: g.rom.system, layout: g.layout }), controls: () => this.controls(), more: () => this.more() }[tab]());
  }

  fill(...nodes) {
    this.pane.replaceChildren(...nodes.filter(Boolean));
    this.pane.scrollTop = 0;
  }

  setFoot(...nodes) {
    this.foot.replaceChildren(...nodes.filter(Boolean));
  }

  /** The picture of a slot; an empty frame until (or unless) there is one. */
  shot(slot, save) {
    const key = `${slot}:${save.updatedAt}`;
    if (!this.pictures.has(key)) this.pictures.set(key, this.game.picture(slot, save));
    return picture(this.pictures.get(key));
  }

  // ---------- saves ----------

  saves() {
    const g = this.game;
    const saves = g.saves();
    // A redraw keeps the keyboard where it was.
    const focused = this.pane.contains(document.activeElement) ? document.activeElement.dataset.slot : null;
    const last = saves?.auto;
    this.fill(
      g.act.undoLoad &&
        el("div", { class: "undo" }, icon("load"), el("span", {}, "You loaded a state. Want to go back to where you were?"), btn("Undo load", g.act.undoLoad)),
      this.full && el("p", { class: "full", role: "status" }, "All 9 slots are full. Pick one to save over."),
      last &&
        el("button", { type: "button", class: "last", onclick: () => g.act.load("auto") }, this.shot("auto", last), el("span", {}, el("b", {}, "Last session"), whenWhere(last)), icon("load")),
      saves
        ? el("div", { class: "slots" }, SLOTS.map((n) => this.slot(n, saves[n])))
        : el("p", { class: "full", role: "status" }, "Can’t reach your save states. They are safe in the cloud."),
      (this.keptList = el("ul", { class: "kept", id: "kept-list" })),
    );
    if (focused) this.pane.querySelector(`[data-slot="${focused}"]`)?.focus();
    g.kept().then((list) => this.keptList.replaceChildren(...list.map((k) => this.keptRow(k))));
  }

  slot(n, save) {
    const { act } = this.game;
    if (!save) {
      return el(
        "button",
        { type: "button", class: "slot", "data-slot": n, "aria-label": `Slot ${n} is empty. Save here.`, onclick: () => act.save(n, null) },
        el("span", { class: "hole" }, icon("save")),
        el("b", {}, n),
        el("span", {}, "Empty", el("small", {}, "Tap to save here")),
      );
    }
    return el(
      "button",
      { type: "button", class: "slot", "data-slot": n, "aria-label": `Slot ${n}, ${whenWhere(save)}`, onclick: () => this.detail(n) },
      this.shot(n, save),
      el("b", {}, n),
      el("span", {}, when(save.updatedAt), el("small", {}, deviceName(save.deviceLabel))),
    );
  }

  keptRow(k) {
    const { act } = this.game;
    const name = whenWhere({ updatedAt: k.savedAt, deviceLabel: k.from });
    return el(
      "li",
      { class: "undo" },
      icon("cloud"),
      el("span", {}, el("b", {}, "Kept save. "), `In-game save from ${name}. Using it restarts the game and keeps your current one here.`),
      btn("Use it", () => act.playKept(k), { "aria-label": `Use the save from ${name}` }),
      iconBtn(`Download the save from ${name}`, () => act.downloadKept(k), "save"),
    );
  }

  detail(n) {
    const { act, saves } = this.game;
    const save = saves()[n];
    this.view = { slot: n };
    this.fill(
      el(
        "div",
        { class: "detail" },
        btn("All slots", () => this.back(n), { ic: "back", cls: "ghost" }),
        el("div", { class: "detail-in" }, this.shot(n, save), el("div", {}, el("h3", {}, `Slot ${n}`), el("p", {}, whenWhere(save), el("br"), `${Math.round(save.size / 1024)} KB`))),
      ),
    );
    const load = btn("Load", () => act.load(n), { ic: "load", cls: "pri" });
    this.setFoot(load, btn("Save over it", () => this.replace(n), { ic: "save" }), iconBtn(`Delete slot ${n}`, () => act.remove(n), "trash"));
    (this.full ? this.foot.children[1] : load).focus();
  }

  back(n) {
    this.show("saves");
    this.pane.querySelector(`[data-slot="${n}"]`)?.focus();
  }

  replace(n) {
    const { act, saves, now } = this.game;
    const save = saves()[n];
    const free = nextFree(saves());
    this.view = { slot: n };
    this.fill(
      el(
        "div",
        { class: "detail" },
        btn("Don’t replace", () => this.detail(n), { ic: "back", cls: "ghost" }),
        el("h3", {}, `Replace slot ${n}?`),
        el(
          "div",
          { class: "swapfig" },
          el("figure", {}, this.shot(n, save), el("figcaption", {}, `Slot ${n}, ${whenWhere(save)}`)),
          icon("next"),
          el("figure", {}, picture(now), el("figcaption", {}, "Now")),
        ),
      ),
    );
    const yes = btn(`Replace slot ${n}`, () => act.save(n, save), { cls: "pri" });
    this.setFoot(yes, free && btn(`Use empty slot ${free}`, () => act.save(free, null)));
    yes.focus();
  }

  /** A save, delete or undo went through: back to the slots, with the new picture. */
  changed(slot) {
    this.full = false;
    if (this.open && this.tab === "saves") this.back(slot);
  }

  // ---------- the other tabs ----------

  controls() {
    const { act, touch, keyFor } = this.game;
    const change = row("Keyboard and gamepad", "Change which key does what.", btn("Change keys", act.keys));
    if (touch) return [...panes.touch(), change];
    const keys = [...KEY_NAMES.map(([id, name]) => [keyFor(id), name]), ["F", "Full screen"], ["Esc", "Pause"]].filter(([k]) => k);
    return [change, el("div", { class: "keys" }, keys.map(([k, name]) => el("span", {}, el("kbd", {}, k), name)))];
  }

  more() {
    const { act, touch } = this.game;
    const item = (label, ic, fn) => el("button", { type: "button", onclick: fn }, icon(ic), label);
    const v = act.volume();
    return [
      row("Sound", "", switchBtn("Sound", !v.muted, (on) => act.mute(!on))),
      row("Volume", "", slider("Volume", v.volume, 0.05, 1, act.setVolume), "wide"),
      ...panes.play(),
      el(
        "div",
        { class: "list" },
        touch && item("Full screen", "full", act.fullscreen),
        item("Sync in-game save now", "cloud", act.sync),
        item("Download in-game save", "save", act.download),
        item("Cheats", "star", act.cheats),
        item("The manual", "book", act.manual),
        item("Restart the game", "scan", act.restart),
      ),
    ];
  }
}
