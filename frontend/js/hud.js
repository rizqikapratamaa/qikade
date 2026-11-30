// Player HUD (ADR-0021): a small top-right cluster that auto-hides after ~2.5 s of inactivity
// while a game runs, and comes back on pointer movement, keyboard focus, or a tap on the edge
// handle. Showing/hiding is a single opacity transition; nothing animates continuously.

const IDLE_MS = 2500;

export class Hud {
  /**
   * @param {object} o
   * @param {HTMLElement} o.hud  @param {HTMLElement} o.handle  @param {HTMLElement} o.stage
   * @param {() => boolean} o.canHide  e.g. game running and no menu/dialog open
   */
  constructor(o) {
    Object.assign(this, o);
    this.timer = 0;
    this.visible = true;
    o.stage.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") this.poke();
    });
    o.stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") this.poke();
    });
    o.handle.addEventListener("click", () => this.show(true));
    o.hud.addEventListener("focusin", () => this.show(true));
    o.hud.addEventListener("pointerenter", () => this.show(false));
    addEventListener("keydown", (e) => {
      if (e.key === "Tab") this.show(true);
    });
  }

  poke() {
    this.show(true);
  }

  show(armTimer) {
    clearTimeout(this.timer);
    if (!this.visible) {
      this.visible = true;
      this.hud.classList.remove("is-hidden");
      this.stage.classList.remove("is-idle");
      this.handle.setAttribute("aria-expanded", "true");
    }
    if (armTimer) this.timer = setTimeout(() => this.hide(), IDLE_MS);
  }

  hide() {
    if (!this.canHide() || this.hud.contains(document.activeElement)) {
      this.timer = setTimeout(() => this.hide(), IDLE_MS);
      return;
    }
    this.visible = false;
    this.hud.classList.add("is-hidden");
    this.stage.classList.add("is-idle"); // hides the mouse cursor except over the DS touch screen
    this.handle.setAttribute("aria-expanded", "false");
  }
}
