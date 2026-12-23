// Toasts: one polite live region, auto-dismissed. An Undo keeps a toast for 10 seconds.

import { el } from "./api.js";
import { icon } from "./art.js";

let region = null;

/** Only the top layer can be seen and clicked: an open dialog, else native fullscreen, else the page. */
function host() {
  const dialogs = document.querySelectorAll("dialog[open]");
  const full = document.fullscreenElement || document.webkitFullscreenElement;
  return dialogs[dialogs.length - 1] || (full && full !== document.documentElement ? full : document.body);
}

function place() {
  if (!region) region = el("div", { class: "toasts", role: "status", "aria-live": "polite" });
  const to = host();
  if (region.parentElement !== to) to.append(region);
}
/** Move a toast that is still up to where it can be seen and clicked: also call it when a dialog opens. */
export const follow = () => region?.childElementCount && place();
document.addEventListener("close", follow, true); // a dialog's close event does not bubble
document.addEventListener("fullscreenchange", follow);
document.addEventListener("webkitfullscreenchange", follow);

/**
 * @param {string} text
 * @param {{tone?: "ok"|"bad", undo?: () => void}} [opts]
 */
export function toast(text, { tone = "ok", undo } = {}) {
  place();
  const close = () => node.remove();
  const node = el(
    "div",
    { class: "toast", "data-tone": tone },
    icon(tone === "bad" ? "alert" : "check"),
    el("span", {}, text),
    undo && el("button", { type: "button", onclick: () => (close(), undo()) }, "Undo"),
  );
  region.replaceChildren(node); // a new message replaces the last one, and with it the last Undo
  setTimeout(close, undo ? 10_000 : 4000);
}
