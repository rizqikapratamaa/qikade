// Every screen and state in the deliverable. The gallery draws each one at three sizes in both themes.
import { SLOTS_FULL } from "./data.js";
export const DEVICES = {
  desktop: { name: "Desktop", w: 1440, h: 900 },
  portrait: { name: "iPhone portrait", w: 390, h: 844, touch: true, safe: { t: 47, r: 0, b: 34, l: 0 } },
  landscape: { name: "iPhone landscape", w: 844, h: 390, touch: true, safe: { t: 0, r: 47, b: 21, l: 47 } },
};
const pause = (o) => ({ screen: "play", over: { k: "pause", tab: "saves", ...o } });
const lib = (o, x = {}) => ({ screen: "library", lib: o, ...x });
const boot = (phase, pct = 1, x = {}) => ({ screen: "boot", boot: { phase, pct }, ...x });
export const STATES = [
  ["Sign in", [
    ["login", "Sign in", "The form is the console. The cartridge clicks in when you’re let through.", { screen: "login" }],
    ["login-error", "Wrong password", "Says what happened. Your name stays typed.", { screen: "login", login: "error" }],
    ["login-limit", "Too many tries", "The server allows 5 a minute, so the page says how long to wait.", { screen: "login", login: "limit" }],
  ]],
  ["Library", [
    ["library", "Shelves", "Cartridges stand on the wood and captions sit on the shelf edge. The first thing on the shelf is where you stopped.", lib({})],
    ["library-stack", "Stacks, for big shelves", "The same cartridges lying flat. 112 games, every title readable.", lib({ view: "stack" })],
    ["library-search", "Search", "Works in both views. Press / on a keyboard.", lib({ q: "ha", search: true })],
    ["library-none", "No results", "Offers the way back.", lib({ q: "zelkova", search: true })],
    ["library-turn", "Cartridge turned over", "Tap the dots, hold, or right-click. Favourites live here.", lib({}, { over: { k: "turn", id: "gba-0" } })],
    ["library-menu", "Account menu", "Rescan and Sign out move out of the bar.", lib({}, { over: { k: "menu" } })],
    ["library-loading", "Loading", "Same heights as the real shelves, so nothing jumps.", lib({ status: "loading" })],
    ["library-empty", "Empty shelf", "What to do, and where.", lib({ status: "empty" })],
    ["library-offline", "Server not reachable", "Today this is a toast over an endless skeleton.", lib({ status: "offline" })],
  ]],
  ["Settings and the manual", [
    ["settings", "Settings: look", "Four short groups in place of one long list.", lib({}, { over: { k: "settings", tab: "look" } })],
    ["settings-play", "Settings: play", "", lib({}, { over: { k: "settings", tab: "play" } })],
    ["settings-screen", "Settings: screen", "", lib({}, { over: { k: "settings", tab: "screen" } })],
    ["settings-touch", "Settings: touch", "Size, side and shell colour.", lib({}, { over: { k: "settings", tab: "controls" } })],
    ["manual-1", "Manual: your buttons", "Shown once before the first game on a touch device. Always in Pause, More.", boot("fresh", 1, { over: { k: "manual", page: 0 } })],
    ["manual-2", "Manual: two ways to save", "The one thing friends get wrong.", boot("fresh", 1, { over: { k: "manual", page: 1 } })],
    ["manual-3", "Manual: two screens", "", boot("fresh", 1, { gid: "nds-0", over: { k: "manual", page: 2 } })],
  ]],
  ["Starting a game", [
    ["boot-check", "Checking your save", "The launch animation ends on this screen, so there is no blank gap.", boot("check", 0)],
    ["boot-load", "Loading", "A real percentage: the server sends the file size.", boot("load", 0.58)],
    ["boot-slow", "Slow connection", "After 10 seconds the words change.", boot("slow", 0.33, { gid: "nds-0" })],
    ["boot-ready", "Ready, you’ve played before", "Continue goes straight to where you stopped.", boot("ready")],
    ["boot-fresh", "Ready, first time", "", boot("fresh", 1, { gid: "nes-0" })],
    ["boot-offline", "Offline with a save here", "You can still play.", boot("offline")],
    ["boot-err", "Server not reachable", "Your saves are safe comes first.", boot("err-server", 0.41)],
    ["boot-file", "Missing system file", "Try again is left out, because it can’t help.", boot("err-file", 0)],
    ["boot-ios", "Add to Home Screen hint", "iPhone browser only. Sits below the switch, never over it.", boot("ready"), { ios: true, only: ["portrait", "landscape"] }],
  ]],
  ["Playing", [
    ["play", "Playing", "On a phone the page is the handheld. The three keys sit on the shell, so nothing covers the game.", { screen: "play" }],
    ["play-idle", "Bar hidden", "Desktop only: hides after 2.5 seconds, back on mouse move, Tab or Esc.", { screen: "play", hud: false }, { only: ["desktop"] }],
    ["play-gb", "Small square screen", "No shoulder buttons, so they’re not drawn.", { screen: "play", gid: "gb-0", x: 300 }],
    ["play-md", "Three face buttons", "", { screen: "play", gid: "genesis-0", x: 260, ff: true }],
    ["play-ds", "Two screens, automatic", "Stacked upright, large touch screen sideways, side by side on a computer.", { screen: "play", gid: "nds-0" }],
    ["play-ds-side", "Two screens, side by side", "", { screen: "play", gid: "nds-0", set: { layout: "side" } }],
    ["play-ds-large", "Two screens, large touch", "", { screen: "play", gid: "nds-0", set: { layout: "large" } }],
    ["play-ds-stacked", "Two screens, stacked", "", { screen: "play", gid: "nds-0", set: { layout: "stacked" } }],
    ["play-left", "Left-handed, coral shell", "", { screen: "play", gid: "snes-0", set: { lefty: true, shell: "coral" } }, { only: ["portrait", "landscape"] }],
    ["play-saved", "State saved", "One tap, always into an empty slot, with Undo.", { screen: "play", toast: { t: "Saved to slot 4.", undo: 1 } }],
    ["play-loaded", "State loaded", "Loads at once. Undo takes you back to the second before.", { screen: "play", x: 610, toast: { t: "Loaded slot 2.", undo: 1 } }],
    ["play-offline", "Offline", "", { screen: "play", sync: "offline" }],
    ["play-error", "Save refused", "The bar stays visible until it’s fixed.", { screen: "play", sync: "error" }],
    ["play-exit", "Leaving", "Saves your place first.", { screen: "play", over: { k: "parking" } }],
  ]],
  ["Paused", [
    ["pause", "Saves", "Pictures, times and devices. An empty slot saves in one tap.", pause()],
    ["pause-slot", "One slot", "Load is the main button. Saving over it takes one more step.", pause({ slot: 2 })],
    ["pause-replace", "Save over a slot", "Shows both pictures and offers an empty slot.", pause({ slot: 2, step: "replace" })],
    ["pause-full", "All slots full", "Save never picks a victim for you.", { ...pause({ full: true }), slots: SLOTS_FULL }],
    ["pause-screen", "Screen", "Changes show in the game behind.", pause({ tab: "screen" })],
    ["pause-screen-ds", "Screen, two-screen game", "", { ...pause({ tab: "screen" }), gid: "nds-0" }],
    ["pause-controls", "Controls", "Touch settings on a phone, keys on a computer.", pause({ tab: "controls" })],
    ["pause-more", "More", "Sound, speed, sync, manual.", pause({ tab: "more" })],
    ["pause-kept", "The save you didn’t pick", "Still here after a conflict.", { ...pause(), kept: 1 }],
  ]],
  ["Save conflict", [
    ["conflict", "While playing", "The newer save is picked for you, and one button confirms it.", { screen: "play", sync: "conflict", over: { k: "conflict" } }],
    ["conflict-cloud", "The other one picked", "Says the game will restart.", { screen: "play", sync: "conflict", over: { k: "conflict", pick: "cloud" } }],
    ["conflict-pre", "Before the game starts", "Here the cloud is newer, so the cloud is picked.", { ...boot("check", 0), over: { k: "conflict", pre: true, pick: "cloud" } }],
  ]],
];
export const FLAT = STATES.flatMap(([group, list]) => list.map(([id, title, note, state, x = {}]) => ({ id, title, note, state, group, ...x })));
