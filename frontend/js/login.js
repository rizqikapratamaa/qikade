import { el } from "./api.js";
import { accent, cartBody } from "./carts.js";
import { wireLogin } from "./login-form.js";
import { applyDocumentPrefs } from "./settings.js";
import "./zoom-guard.js";

applyDocumentPrefs();

const form = document.getElementById("login-form");
const belt = document.getElementById("belt");

// Invented games on a slow belt behind the console. Twice the same row, so the loop has no seam.
const GAMES = [["gb", "Brick Lantern"], ["gba", "Tidewater Couriers"], ["nes", "Comet Janitor"], ["nds", "Inkwell Atlas"], ["snes", "Saltmarsh Saga"], ["genesis", "Turbo Cassowary"], ["gbc", "Kite Season"], ["gba", "Moth Hour"]];
belt.append(...[...GAMES, ...GAMES].map(([system, title]) => el("span", { style: accent(system) }, cartBody({ id: title, title, system }))));

// the light comes on, the cartridge drops in, the belt stops
wireLogin(form, () => document.body.classList.add("is-on"));
