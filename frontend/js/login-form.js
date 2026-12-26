// Signing in: the form on /login, and the same form in a dialog over the home page and the arcade,
// where the "Log in" links stay real links to /login (ADR-0028).

import { el, request } from "./api.js";
import { icon } from "./art.js";
import { reducedMotion } from "./settings.js";
import { sounds } from "./sounds.js";
import { iconBtn, sheet } from "./ui.js";

/** @param {HTMLFormElement} form @param {() => void} [onSuccess] called when the light comes on */
export function wireLogin(form, onSuccess) {
  const error = form.querySelector("[data-error]");
  const word = form.querySelector("[data-word]");
  const button = form.querySelector("button[type=submit]");

  function say(text) {
    error.replaceChildren(...(text ? [icon("alert"), text] : []));
  }
  function busy(on) {
    button.disabled = on;
    button.setAttribute("aria-busy", String(on));
    word.textContent = on ? "Checking" : "Power on";
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    say("");
    busy(true);
    try {
      const res = await request("/api/auth/login", {
        method: "POST",
        json: { username: form.elements.username.value.trim(), password: form.elements.password.value },
        redirectOn401: false,
      });
      if (res.ok) {
        onSuccess?.();
        sounds.login();
        setTimeout(() => location.assign("/"), reducedMotion() ? 0 : 260);
        return;
      }
      if (res.status === 429) {
        const { retryAfter } = await res.json().catch(() => ({}));
        say(`Too many tries. Wait ${retryAfter ? `${retryAfter} seconds` : "a minute"}, then try again.`);
      } else if (res.status === 401) say("That name and password don’t match. Try again.");
      else say(`Signing in didn’t work (${res.status}). Try again in a moment.`);
    } catch {
      say("Can’t reach the server. Check your connection.");
    }
    busy(false);
  });
}

// The wordmark's cartridge, the same drawing as in the pages' HTML.
const MARK = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path class="mark-body" d="M7 4h13l5 5v17a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4z"/><rect class="mark-label" x="10" y="8" width="11" height="8.5" rx="1.2"/><path class="mark-grip" d="M11.5 21.5v3M14.5 21.5v3M17.5 21.5v3M20.5 21.5v3" stroke-width="1.6" stroke-linecap="round"/></svg>';

function openLogin() {
  if (document.querySelector("dialog.login-dialog[open]")) return;
  const mark = el("template");
  mark.innerHTML = MARK; // our own constant, never anything from a user
  const form = el(
    "form",
    { class: "console login-front", autocomplete: "on" },
    el("h2", { class: "wordmark" }, mark.content.firstChild, el("span", {}, "Qikade")),
    el("p", { class: "fine" }, "Log in to open your console shelves."),
    el("label", {}, "Username", el("input", { name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, maxlength: "32", autofocus: true })),
    el("label", {}, "Password", el("input", { name: "password", type: "password", autocomplete: "current-password", required: true, maxlength: "1024" })),
    el("p", { class: "err", "data-error": "", role: "alert" }),
    el("button", { type: "submit", class: "btn power" }, el("i", { class: "led" }), el("span", { "data-word": "" }, "Power on")),
    el("p", { class: "fine" }, "Invite only. Ask the shelf owner for an account."),
  );
  const d = sheet({ class: "login-dialog", "aria-label": "Log in" }, form);
  form.append(iconBtn("Close", () => d.close(), "close", { cls: "login-close" }));
  wireLogin(form, () => d.classList.add("is-on"));
}

/** Turn every `a[data-login]` into "open the dialog here"; a modified click still follows the link. */
export function wireLoginLinks() {
  document.addEventListener("click", (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.target.closest?.("a[data-login]")) return;
    e.preventDefault();
    openLogin();
  });
}
