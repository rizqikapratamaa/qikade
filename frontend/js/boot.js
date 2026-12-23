// The boot screen (ADR-0012, ADR-0020): the console with the cartridge in it, a meter that shows real
// progress, one plain sentence, and what you can do about it. The library draws the same screen while
// the cartridge flies in (transitions.js), so the page change does not show.

import { el } from "./api.js";
import { accent, cartBody } from "./carts.js";
import { btn, iconBtn } from "./ui.js";

const SEGMENTS = 12;
const mb = (bytes) => (bytes / 1048576).toFixed(1);

const TEXT = {
  check: () => ["Checking your save", "Looking for a newer save in the cloud."],
  load: (d) => ["Loading the game", d.total ? `${mb(d.loaded)} of ${mb(d.total)} MB` : ""],
  slow: (d) => ["Still loading", `${mb(d.loaded)} of ${mb(d.total)} MB. Mobile data can take a minute. It is quicker next time.`],
  ready: (d) => ["Ready", d.text],
  start: () => ["Starting", "One moment."],
  offline: (d) => ["You’re offline", d.text],
  server: () => ["Can’t reach the server", "The game didn’t load. Your saves are safe. Check your connection and try again."],
  broken: (d) => [d.title, d.text],
};
/** Phases in the same group have the same buttons, so those stay put (and keep the focus). */
const GROUP = { check: "wait", load: "wait", slow: "wait" };

export class BootScreen {
  /** @param {{exit?: () => void}} [o] */
  constructor({ exit } = {}) {
    this.exit = exit;
    this.cart = el("span", { class: "rig-cart" });
    this.led = el("i", { class: "rig-led" });
    this.meter = el("span", { class: "meter", role: "progressbar", "aria-label": "Loading", "aria-valuemin": 0, "aria-valuemax": 100 }, Array.from({ length: SEGMENTS }, () => el("i")));
    this.title = el("h1");
    this.word = el("b", { role: "status" });
    this.sentence = el("span");
    this.shot = el("img", { class: "boot-shot", alt: "Where you stopped", hidden: true });
    this.acts = el("div", { class: "acts" });
    this.node = el(
      "div",
      { class: "boot" },
      iconBtn("Back to the shelf", exit, "back", { cls: "boot-back" }),
      (this.rig = el("div", { class: "rig" }, el("span", { class: "rig-back" }), this.cart, el("span", { class: "rig-front console" }, this.led, this.meter, el("i", { class: "rig-vents" })))),
      (this.info = el("div", { class: "boot-info" }, this.shot, el("div", {}, this.title, el("p", {}, this.word, " ", this.sentence)), this.acts)),
    );
    this.show("check");
  }

  setRom(rom) {
    this.node.setAttribute("style", accent(rom.system));
    this.title.textContent = rom.title;
    this.cart.replaceChildren(cartBody(rom));
  }

  setMeter(share) {
    const on = Math.round(share * SEGMENTS);
    [...this.meter.children].forEach((s, i) => s.classList.toggle("on", i < on));
    this.meter.setAttribute("aria-valuenow", String(Math.round(share * 100)));
  }

  /**
   * @param {keyof typeof TEXT} phase
   * @param {{loaded?: number, total?: number, title?: string, text?: string, picture?: string | null,
   *   actions?: Node[]}} [data]  `actions` replaces the buttons; without it there is Cancel or Back
   */
  show(phase, data = {}) {
    const [word, sentence] = TEXT[phase](data);
    if (this.word.textContent !== `${word}.`) this.word.textContent = `${word}.`;
    this.sentence.textContent = sentence;
    const bad = phase === "server" || phase === "broken";
    this.node.classList.toggle("bad", bad);
    this.led.classList.toggle("on", phase === "ready" || phase === "start");
    if (data.total) this.setMeter(data.loaded / data.total);
    else if (phase !== "load") this.setMeter(phase === "ready" || phase === "start" || phase === "offline" ? 1 : 0);
    if (phase !== "start") {
      this.shot.hidden = !data.picture;
      if (data.picture) this.shot.src = data.picture;
    }

    const group = GROUP[phase] || phase;
    if (this.group === group && !data.actions) return;
    this.group = group;
    if (phase === "start") {
      for (const b of this.acts.children) b.disabled = true;
      return;
    }
    const leave = bad ? btn("Back to the shelf", this.exit, { ic: "shelf" }) : btn("Cancel", this.exit);
    this.acts.replaceChildren(...(data.actions || []), ...(data.actions && !bad ? [] : [leave]));
  }
}

/** The big round button. */
export const powerBtn = (label, onclick) => el("button", { type: "button", class: "btn power", id: "power", onclick }, el("i", { class: "led" }), el("span", {}, label));
