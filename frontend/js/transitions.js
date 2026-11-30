// All page-level motion (ADR-0020): the cartridge launch sequence, power-off on exit, the return to
// the shelf, and view-transition plumbing. Only transform and opacity are animated, through the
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

/**
 * Launch: the cartridge slides toward the screen, drops in ("insert"), a power-on flash, then we
 * navigate; the browser morphs the cartridge into the player stage when it supports cross-document
 * view transitions. Any key, click or tap skips straight to the game. About 1.2 s in total.
 * @param {HTMLElement} cart the .cart link  @param {string} href  @param {() => void} [onInsert]
 */
export function launchCartridge(cart, href, onInsert) {
  const go = () => location.assign(href);
  if (reducedMotion() || !cart.animate) return go();

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    removeEventListener("keydown", finish, true);
    removeEventListener("pointerdown", finish, true);
    const body = cart.querySelector(".cart-body");
    if (body) body.style.viewTransitionName = STAGE_VT_NAME;
    go();
  };
  addEventListener("keydown", finish, true);
  addEventListener("pointerdown", finish, true);

  const tilt = cart.querySelector(".cart-tilt");
  const rect = tilt.getBoundingClientRect();
  const dx = innerWidth / 2 - (rect.left + rect.width / 2);
  const dy = innerHeight / 2 - (rect.top + rect.height / 2);
  const scale = Math.min(2.4, (innerHeight * 0.5) / rect.height);

  const scrim = document.createElement("div");
  scrim.className = "launch-scrim";
  document.body.append(scrim);
  cart.classList.add("is-launching");

  scrim.animate([{ opacity: 0 }, { opacity: 0.92 }], { duration: 480, fill: "forwards", easing: "ease-out" });
  const slide = tilt.animate(
    [
      { transform: "translate(0, -14px) scale(1)" },
      { transform: `translate(${dx}px, ${dy - 30}px) scale(${scale})`, offset: 0.62 },
      { transform: `translate(${dx}px, ${dy - 30}px) scale(${scale})`, offset: 0.7 },
      { transform: `translate(${dx}px, ${dy + 40}px) scale(${scale * 0.94})` },
    ],
    { duration: 860, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
  );
  setTimeout(() => !done && onInsert?.(), 640);
  settle(slide).then(() => {
    if (done) return;
    const flash = document.querySelector(".launch-flash");
    const f = flash.animate([{ opacity: 0 }, { opacity: 0.95, offset: 0.4 }, { opacity: 0 }], { duration: 340, easing: "ease-out" });
    setTimeout(finish, 200);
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
