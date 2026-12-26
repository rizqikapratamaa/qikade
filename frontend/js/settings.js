// Per-device preferences (ADR-0023). One JSON blob in localStorage; every access is wrapped so a
// browser with storage disabled still works with the defaults. No backend involvement.

const KEY = "qikade:settings:v1";

export const DEFAULTS = Object.freeze({
  theme: "dark", // dark | light | system
  motion: "system", // system | reduce
  sounds: false,
  autoFullscreen: true,
  haptics: true,
  "controls.size": 1, // 0.8 - 1.2
  "controls.opacity": 0.85, // 0.3 - 1
  "controls.leftHanded": false,
  "ds.layout": "auto", // auto | stacked | side | bigBottom
  "ds.swap": false,
  shell: "theme", // the handheld body on touch: theme | coral | cart (the cartridge's colour)
  "speed.ff": "2.0", // fast-forward ratio: 2.0 | 3.0 | 4.0
  "video.upscale": "disabled", // EmulatorJS shader name, or "disabled" for sharp pixels
  "hint.ios": false, // iOS "Add to Home Screen" hint dismissed
  "hint.manual": false, // the manual was shown before the first game
  "library.sort": "az", // az | recent
  "library.view": "shelf", // shelf | stack
  favourites: [], // ROM ids
  "arcade.name": "", // nickname offered again on the arcade page
  "arcade.buddy": 0, // 0 - 7
  "arcade.music": true, // background music in a room (ADR-0029)
  "arcade.sfx": true, // sound effects in a room
  "arcade.voice": true, // hear other players' voices, where the host allows voice
  // scaling.<system>: fit | integer | stretch (default fit)
});

let cache = null;
const listeners = new Map();

function load() {
  if (cache) return cache;
  cache = {};
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) cache = JSON.parse(raw) || {};
  } catch {
    cache = {};
  }
  return cache;
}

export function get(key) {
  const v = load()[key];
  if (v !== undefined) return v;
  if (key.startsWith("scaling.")) return "fit";
  return DEFAULTS[key];
}

export function set(key, value) {
  load()[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* storage unavailable: keep in memory */
  }
  for (const fn of listeners.get(key) || []) fn(value);
  for (const fn of listeners.get("*") || []) fn(key, value);
}

export function subscribe(key, fn) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(fn);
  return () => listeners.get(key).delete(fn);
}

export function reducedMotion() {
  if (get("motion") === "reduce") return true;
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Apply theme + motion preference to <html>. Called at the top of every page module. */
export function applyDocumentPrefs() {
  const root = document.documentElement;
  root.dataset.theme = get("theme");
  root.dataset.motion = reducedMotion() ? "reduce" : "full";
}

subscribe("theme", applyDocumentPrefs);
subscribe("motion", applyDocumentPrefs);
