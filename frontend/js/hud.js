// The bar over the picture (ADR-0021). With a mouse it auto-hides after 2.5 s of inactivity while a
// game runs, and comes back on pointer movement or keyboard focus. On touch it is part of the shell
// and stays. Showing/hiding is a single opacity transition; nothing animates continuously.

const IDLE_MS = 2500;

export class Hud {
  /**
   * @param {object} o
   * @param {HTMLElement} o.hud  @param {HTMLElement} o.stage
   * @param {() => boolean} o.canHide  e.g. game running and no dialog open
   */
  constructor(o) {
    Object.assign(this, o);
    this.timer = 0;
    this.visible = true;
    for (const type of ["pointermove", "pointerdown"]) {
      o.stage.addEventListener(type, (e) => {
        if (e.pointerType === "mouse") this.show();
      });
    }
    o.hud.addEventListener("focusin", () => this.show());
    addEventListener("keydown", (e) => {
      if (e.key === "Tab") this.show();
    });
  }

  show() {
    clearTimeout(this.timer);
    if (!this.visible) {
      this.visible = true;
      this.hud.classList.remove("is-hidden");
      this.stage.classList.remove("is-idle");
    }
    this.timer = setTimeout(() => this.hide(), IDLE_MS);
  }

  hide() {
    if (!this.canHide() || this.hud.matches(":hover") || this.hud.querySelector(":focus-visible")) {
      this.timer = setTimeout(() => this.hide(), IDLE_MS);
      return;
    }
    this.visible = false;
    this.hud.classList.add("is-hidden");
    this.stage.classList.add("is-idle"); // hides the mouse cursor except over the DS touch screen
  }
}
