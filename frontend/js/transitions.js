// All page-level motion (ADR-0020): the cartridge launch sequence (cartridge into a console), power-off
// on exit, the return to the shelf, and view-transition plumbing. Only transform and opacity are animated, through the
// Web Animations API. Under reduced motion every function resolves immediately without movement.

import { reducedMotion } from "./settings.js";

const STAGE_VT_NAME = "game-stage";

/** Skip cross-document view transitions when the user asked for reduced motion in settings. */
export function installViewTransitionGuards() {
  const skip = (e) => {
    if (reducedMotion() && e.viewTransition) e.viewTransition.skipTransition();
  };
  addEventListener("pageswap", skip);
  addEventListener("pagereveal", skip);
}

function settle(anim) {
  return anim.finished.catch(() => {});
}

const SLOT_GAP = 22; // px of air between the hovering cartridge and the slot
const SHOWN_AFTER_INSERT = 0.28; // fraction of the cartridge still above the slot when it is in

function el(cls, parent) {
  const n = document.createElement("span");
  n.className = cls;
  parent?.append(n);
  return n;
}

/** Remove everything the launch sequence added (also after a back/forward cache restore). */
function clearLaunch() {
  for (const n of document.querySelectorAll(".launch-scrim, .launch-rig")) n.remove();
  for (const c of document.querySelectorAll(".cart.is-launching")) c.classList.remove("is-launching");
}
addEventListener("pageshow", (e) => e.persisted && clearLaunch());

/**
 * The cartridge is cloned into a fixed layer (the shelf row clips overflow, so animating the
 * original gets it cut off) and the clone flies to a generic top-loading console that rises from
 * the bottom of the screen. It then drops into the slot, goes behind the console's front panel, the
 * power LED lights and a flash covers the screen before we navigate. Where cross-document view
 * transitions exist, the flash is what morphs into the player stage. Any key, click or tap skips
 * straight to the game. About 1.3 s in total.
 * @param {HTMLElement} cart the .cart link  @param {string} href  @param {() => void} [onInsert]
 */
export function launchCartridge(cart, href, onInsert) {
  const go = () => location.assign(href);
  const tilt = cart.querySelector(".cart-tilt");
  if (reducedMotion() || !cart.animate || !tilt) return go();

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    removeEventListener("keydown", finish, true);
    removeEventListener("pointerdown", finish, true);
    const flash = document.querySelector(".launch-flash");
    if (flash) flash.style.viewTransitionName = STAGE_VT_NAME;
    go();
  };
  addEventListener("keydown", finish, true);
  addEventListener("pointerdown", finish, true);

  // Where the cartridge is now, and how big the console and the cartridge must be.
  const rect = tilt.getBoundingClientRect();
  const w0 = tilt.offsetWidth;
  const h0 = tilt.offsetHeight;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let W = Math.min(460, innerWidth * 0.86);
  let scale = 1;
  let H = h0;
  let panelH = 0;
  let total = 0;
  for (let i = 0; i < 4; i++) {
    scale = Math.min(2.4, (W * 0.44) / w0);
    H = h0 * scale;
    panelH = Math.max(W * 0.4, H * (1 - SHOWN_AFTER_INSERT) + 18);
    total = H + SLOT_GAP + panelH;
    if (total <= innerHeight * 0.84) break;
    W *= (innerHeight * 0.84) / total;
  }
  const rigLeft = (innerWidth - W) / 2;
  const slotY = (innerHeight - total) / 2 + H + SLOT_GAP; // the console's top edge

  const scrim = el("launch-scrim", document.body);
  const rig = el("launch-rig", document.body);
  rig.setAttribute("aria-hidden", "true");
  rig.style.cssText = `left:${rigLeft}px;top:${slotY}px;width:${W}px;height:${panelH}px;--slot-w:${w0 * scale + 24}px;`;
  rig.style.setProperty("--accent", cart.style.getPropertyValue("--accent"));
  el("rig-back", rig);
  const clone = tilt.cloneNode(true);
  clone.className = "rig-cart";
  clone.removeAttribute("aria-hidden");
  clone.querySelector("img")?.setAttribute("loading", "eager");
  clone.style.cssText = `left:${cx - w0 / 2 - rigLeft}px;top:${cy - h0 / 2 - slotY}px;width:${w0}px;height:${h0}px;`;
  rig.append(clone);
  const front = el("rig-front", rig);
  const led = el("rig-led", front);
  el("rig-vents", front);
  el("rig-buttons", front);
  el("rig-stripe", front);
  el("rig-lip", rig);
  cart.classList.add("is-launching");

  scrim.animate([{ opacity: 0 }, { opacity: 0.92 }], { duration: 420, fill: "forwards", easing: "ease-out" });
  rig.animate(
    [
      { opacity: 0, transform: "translateY(48px)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    { duration: 380, fill: "backwards", easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );

  // Fly above the slot (centre of the slot, `SLOT_GAP` above it), hold a beat, then drop in.
  const dx = W / 2 - (cx - rigLeft);
  const hoverDy = -SLOT_GAP - H / 2 - (cy - slotY);
  const insertDy = H * (0.5 - SHOWN_AFTER_INSERT) - (cy - slotY);
  const at = (y) => `translate(${dx}px, ${y}px) scale(${scale})`;
  const fly = clone.animate(
    [
      { transform: "translate(0, 0) scale(1)", easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      { transform: at(hoverDy), offset: 0.62, easing: "linear" },
      { transform: at(hoverDy), offset: 0.72, easing: "cubic-bezier(0.55, 0, 0.8, 0.45)" },
      { transform: at(insertDy) },
    ],
    { duration: 820, fill: "forwards" },
  );
  setTimeout(() => !done && onInsert?.(), 740);
  settle(fly).then(() => {
    if (done) return;
    // Clunk: the console settles, the power LED comes on, then the screen flashes.
    rig.animate([{ transform: "translateY(0)" }, { transform: "translateY(4px)", offset: 0.4 }, { transform: "translateY(0)" }], { duration: 160, easing: "ease-out" });
    led.classList.add("on");
    const flash = document.querySelector(".launch-flash");
    const f = flash.animate([{ opacity: 0 }, { opacity: 0.95, offset: 0.4 }, { opacity: 0 }], { duration: 340, delay: 90, easing: "ease-out" });
    setTimeout(finish, 290);
    settle(f);
  });
}

/** Player exit: a short CRT-style collapse of the stage, then resolve. */
export function powerOff(stage) {
  if (reducedMotion() || !stage.animate) return Promise.resolve();
  stage.style.viewTransitionName = STAGE_VT_NAME;
  return settle(
    stage.animate(
      [
        { transform: "scale(1, 1)", opacity: 1 },
        { transform: "scale(1, 0.006)", opacity: 1, offset: 0.55 },
        { transform: "scale(0, 0.006)", opacity: 0 },
      ],
      { duration: 380, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" },
    ),
  );
}

/** Library after exiting a game: the cartridge drops back onto its shelf. */
export function returnToShelf(cart) {
  if (!cart) return;
  cart.scrollIntoView({ block: "nearest", inline: "center" });
  if (reducedMotion()) return cart.focus({ preventScroll: true });
  cart.classList.add("is-returning");
  cart.addEventListener("animationend", () => cart.classList.remove("is-returning"), { once: true });
  cart.focus({ preventScroll: true });
}

export { STAGE_VT_NAME };
