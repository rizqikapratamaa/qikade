// All page-level motion (ADR-0020): the cartridge launch, power on and off, the return to the shelf,
// and view-transition plumbing. Only transform and opacity are animated, through the Web Animations
// API. Under reduced motion every function resolves immediately without movement.

import { reducedMotion } from "./settings.js";
import { BootScreen } from "./boot.js";
import { el } from "./api.js";

const OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const LAUNCH_KEY = "qikade:launch";

/** Skip cross-document view transitions when the user asked for reduced motion in settings. */
export function installViewTransitionGuards() {
  const skip = (e) => {
    if (reducedMotion() && e.viewTransition) e.viewTransition.skipTransition();
  };
  addEventListener("pageswap", skip);
  addEventListener("pagereveal", skip);
}

const settle = (anim) => anim.finished.catch(() => {});

/** Remove everything the launch added (also after a back/forward cache restore). */
function clearLaunch() {
  document.querySelector(".launch")?.remove();
  for (const c of document.querySelectorAll(".is-launching")) c.classList.remove("is-launching");
}
addEventListener("pageshow", (e) => e.persisted && clearLaunch());

/** What the library knew about the game, so the player page can draw its boot screen at once. */
export function launchedRom(id) {
  try {
    const rom = JSON.parse(sessionStorage.getItem(LAUNCH_KEY));
    return rom?.id === id ? rom : null;
  } catch {
    return null;
  }
}

/**
 * The boot screen appears over the library and the cartridge flies from its place on the shelf into
 * the console (620 ms: fly, wait a beat, drop in). Then we navigate to the player page, which shows the
 * same screen. Any key, click or tap skips straight to it.
 * @param {HTMLElement} from  what flies; hidden on the shelf meanwhile
 * @param {object} rom  @param {string} href  @param {() => void} [onInsert]
 */
export function launchCartridge(from, rom, href, onInsert) {
  const go = () => location.assign(href);
  try {
    sessionStorage.setItem(LAUNCH_KEY, JSON.stringify(rom));
  } catch {
    /* storage disabled: the player waits for the server's answer instead */
  }
  if (reducedMotion() || !from.animate) return go();

  const boot = new BootScreen();
  boot.setRom(rom);
  const wall = el("div", { class: "launch-wall" });
  document.body.append(el("div", { class: "launch", "aria-hidden": "true" }, wall, boot.node));
  boot.node.querySelector("img")?.setAttribute("loading", "eager");

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    removeEventListener("keydown", finish, true);
    removeEventListener("pointerdown", finish, true);
    go();
  };
  addEventListener("keydown", finish, true);
  addEventListener("pointerdown", finish, true);

  const start = from.getBoundingClientRect();
  const end = boot.cart.firstElementChild.getBoundingClientRect();
  const dx = start.left + start.width / 2 - (end.left + end.width / 2);
  const dy = start.top + start.height / 2 - (end.top + end.height / 2);
  from.classList.add("is-launching");
  const above = "translate(0, -58%) scale(1)";
  wall.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: OUT });
  for (const part of boot.node.querySelectorAll(".rig-front, .rig-back")) {
    part.animate([{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: OUT });
  }
  for (const part of [boot.info, boot.node.querySelector(".boot-back")]) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 400, fill: "backwards" });
  const fly = boot.cart.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${start.height / end.height})`, easing: OUT },
      { transform: above, offset: 0.68, easing: "linear" },
      { transform: above, offset: 0.78, easing: "cubic-bezier(0.55, 0, 0.8, 0.45)" },
      { transform: "none" },
    ],
    { duration: 620 },
  );
  setTimeout(() => !done && onInsert?.(), 560);
  settle(fly).then(finish);
}

/** A fold of the picture to a line in its middle, for a box whose transform-origin is its corner. */
const line = (box, x = 1) => {
  const r = box.getBoundingClientRect();
  return { scale: `${x} 0.008`, translate: `${((1 - x) * r.width) / 2}px ${r.height / 2}px` };
};
const flat = { scale: "1 1", translate: "0 0" };

/** The picture opens from a line. One move, 220 ms, then nothing of ours moves while the game runs. */
export function powerOn(picture) {
  if (reducedMotion() || !picture.animate) return Promise.resolve();
  return settle(picture.animate([line(picture), flat], { duration: 220, easing: OUT }));
}

/** The picture folds to a line, then a dot. */
export function powerOff(picture) {
  if (reducedMotion() || !picture.animate) return Promise.resolve();
  return settle(picture.animate([flat, { ...line(picture), offset: 0.55 }, { ...line(picture, 0), opacity: 0 }], { duration: 320, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }));
}

/** Library after a game: the cartridge drops back onto its shelf. */
export function returnToShelf(cart) {
  if (!cart) return;
  cart.scrollIntoView({ block: "center", inline: "center" });
  cart.focus({ preventScroll: true });
  if (reducedMotion()) return;
  cart.querySelector(".tilt")?.animate([{ transform: "translateY(-46px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" });
}
