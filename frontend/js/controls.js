// Virtual gamepad for touch devices (ADR-0022). Replaces EmulatorJS' built-in one so that the
// controls never cover a DS screen and follow the stage layout. Multi-touch: every pointer is
// tracked by pointerId, so a thumb can hold the D-pad while another finger presses A or taps the
// DS touch screen (which is a different element, see ds-touch.js).

import { el } from "./api.js";
import { controlSet, DPAD } from "./systems.js";
import * as settings from "./settings.js";

export class Controls {
  /**
   * @param {object} o
   * @param {HTMLElement} o.root   container covering the stage (pointer-events only on the pads)
   * @param {string} o.system
   * @param {(id:number, value:0|1) => void} o.send  forwards to gameManager.simulateInput(0, id, value)
   */
  constructor(o) {
    Object.assign(this, o);
    this.pointers = new Map(); // pointerId -> Set of input ids
    this.sent = new Set(); // inputs currently held down in the core
    this.build();
    for (const t of ["pointerdown", "pointermove"]) this.root.addEventListener(t, (e) => this.track(e));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) this.root.addEventListener(t, (e) => this.release(e.pointerId));
    this.root.addEventListener("contextmenu", (e) => e.preventDefault());
    addEventListener("blur", () => this.releaseAll());
    document.addEventListener("visibilitychange", () => document.hidden && this.releaseAll());
    for (const k of ["controls.size", "controls.opacity", "controls.leftHanded"]) settings.subscribe(k, () => this.applyPrefs());
    this.applyPrefs();
  }

  build() {
    const set = controlSet(this.system);
    const btn = ([label, id], cls = "") => el("button", { type: "button", class: `ctl-btn ${cls}`, "data-input": id, "aria-label": label, tabindex: -1 }, label);
    const dpad = el(
      "div",
      { class: "ctl-dpad", "aria-hidden": "true" },
      el("span", { class: "ctl-dpad-up" }),
      el("span", { class: "ctl-dpad-down" }),
      el("span", { class: "ctl-dpad-left" }),
      el("span", { class: "ctl-dpad-right" }),
      el("b"),
    );
    this.dpad = dpad;
    const face = el("div", { class: `ctl-face ctl-face-${set.face.length}` }, set.face.map((b) => btn(b, `ctl-face-btn ctl-${b[0].toLowerCase()}`)));
    const [lSh, rSh] = set.shoulders;
    const [metaL, metaR] = set.meta;
    this.zoneA = el("div", { class: "ctl-zone ctl-zone-a" }, el("div", { class: "ctl-shoulder" }, lSh ? btn(lSh, "ctl-sh") : null), el("div", { class: "ctl-main" }, dpad), el("div", { class: "ctl-meta" }, metaL ? btn(metaL, "ctl-pill") : null));
    this.zoneB = el("div", { class: "ctl-zone ctl-zone-b" }, el("div", { class: "ctl-shoulder" }, rSh ? btn(rSh, "ctl-sh") : null), el("div", { class: "ctl-main" }, face), el("div", { class: "ctl-meta" }, metaR ? btn(metaR, "ctl-pill") : null));
    this.root.replaceChildren(this.zoneA, this.zoneB);
  }

  applyPrefs() {
    this.root.style.setProperty("--ctl-scale", String(settings.get("controls.size")));
    this.root.style.setProperty("--ctl-opacity", String(settings.get("controls.opacity")));
    this.root.classList.toggle("is-left-handed", !!settings.get("controls.leftHanded"));
  }

  /** Place the two control zones according to the stage layout (see layout.js). */
  place(controls) {
    this.root.hidden = !controls;
    if (!controls) return;
    this.root.dataset.mode = controls.mode;
    // Little room under a tall picture: smaller keys instead of keys that touch each other.
    this.root.classList.toggle("is-tight", controls.mode === "below" && controls.below.h < 94 + 60 + 150 * settings.get("controls.size"));
    const lefty = !!settings.get("controls.leftHanded");
    let a;
    let b;
    if (controls.mode === "below") {
      const r = controls.below;
      a = { x: r.x, y: r.y, w: r.w / 2, h: r.h };
      b = { x: r.x + r.w / 2, y: r.y, w: r.w / 2, h: r.h };
    } else {
      a = controls.left;
      b = controls.right;
    }
    if (lefty) [a, b] = [b, a];
    for (const [zone, r] of [[this.zoneA, a], [this.zoneB, b]]) {
      Object.assign(zone.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
  }

  inputsAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || !this.root.contains(hit)) return [];
    const b = hit.closest("[data-input]");
    if (b) return [Number(b.dataset.input)];
    if (!hit.closest(".ctl-dpad")) return [];
    const r = this.dpad.getBoundingClientRect();
    const dx = (x - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (y - (r.top + r.height / 2)) / (r.height / 2);
    if (Math.hypot(dx, dy) < 0.22) return [];
    const out = [];
    if (dx < -0.38) out.push(DPAD.left);
    if (dx > 0.38) out.push(DPAD.right);
    if (dy < -0.38) out.push(DPAD.up);
    if (dy > 0.38) out.push(DPAD.down);
    return out;
  }

  track(e) {
    if (e.type === "pointermove" && !this.pointers.has(e.pointerId)) return;
    if (e.type === "pointerdown") {
      const zone = e.target.closest?.(".ctl-zone");
      if (!zone) return;
      e.preventDefault();
      try {
        zone.setPointerCapture(e.pointerId); // keeps sliding between buttons/directions working
      } catch {
        /* best effort */
      }
    }
    this.pointers.set(e.pointerId, new Set(this.inputsAt(e.clientX, e.clientY)));
    this.sync();
  }

  release(pointerId) {
    if (this.pointers.delete(pointerId)) this.sync();
  }

  releaseAll() {
    this.pointers.clear();
    this.sync();
  }

  sync() {
    const want = new Set();
    for (const s of this.pointers.values()) for (const id of s) want.add(id);
    let pressedNew = false;
    for (const id of want) {
      if (!this.sent.has(id)) {
        this.send(id, 1);
        pressedNew = true;
      }
    }
    for (const id of this.sent) if (!want.has(id)) this.send(id, 0);
    this.sent = want;
    if (pressedNew && settings.get("haptics")) {
      try {
        navigator.vibrate?.(10);
      } catch {
        /* ignore */
      }
    }
    for (const b of this.root.querySelectorAll("[data-input]")) b.classList.toggle("is-pressed", want.has(Number(b.dataset.input)));
    this.dpad.dataset.dirs = [DPAD.up, DPAD.down, DPAD.left, DPAD.right].filter((d) => want.has(d)).join(" ");
  }
}
