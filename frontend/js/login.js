import { el, request } from "./api.js";
import { icon } from "./art.js";
import { accent, cartBody } from "./carts.js";
import { applyDocumentPrefs, reducedMotion } from "./settings.js";
import { sounds } from "./sounds.js";
import "./zoom-guard.js";

applyDocumentPrefs();

const form = document.getElementById("login-form");
const error = document.getElementById("login-error");
const word = document.getElementById("login-word");
const button = form.querySelector("button");
const belt = document.getElementById("belt");

// Invented games on a slow belt behind the console. Twice the same row, so the loop has no seam.
const GAMES = [["gb", "Brick Lantern"], ["gba", "Tidewater Couriers"], ["nes", "Comet Janitor"], ["nds", "Inkwell Atlas"], ["snes", "Saltmarsh Saga"], ["genesis", "Turbo Cassowary"], ["gbc", "Kite Season"], ["gba", "Moth Hour"]];
belt.append(...[...GAMES, ...GAMES].map(([system, title]) => el("span", { style: accent(system) }, cartBody({ id: title, title, system }))));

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
      json: { username: form.username.value.trim(), password: form.password.value },
      redirectOn401: false,
    });
    if (res.ok) {
      document.body.classList.add("is-on"); // the light comes on, the cartridge drops in, the belt stops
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
