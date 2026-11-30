// Player page: fetch the user's cloud SRAM, decide what to boot with, start EmulatorJS with that
// save already in its virtual filesystem, then keep the SRAM and save states synced (ADR-0012,
// ADR-0013, ADR-0014: unchanged by the revamp). Layout, fullscreen, HUD, touch controls and the DS
// touch screen are delegated to layout.js, fullscreen.js, hud.js, controls.js and ds-touch.js.
//
// EmulatorJS 4.2.3 integration points used (all from its loader.js / emulator.js):
//   EJS_player, EJS_core, EJS_gameUrl, EJS_pathtodata, EJS_biosUrl, EJS_gameName, EJS_Buttons,
//   EJS_defaultOptions, EJS_startButtonName, EJS_ready, EJS_onGameStart, EJS_onSaveState,
//   EJS_onLoadState, emulator.on("saveDatabaseLoaded" | "start-clicked"),
//   gameManager.getSaveFilePath() / getSaveFile() / loadSaveFiles() / getState() / loadState() /
//   restart() / simulateInput() / getVideoDimensions(), emulator.changeSettingOption(),
//   emulator.pause() / play() / setVolume()

import { getJson, request, el } from "./api.js";
import { SramSync } from "./sync.js";
import * as settings from "./settings.js";
import * as fullscreen from "./fullscreen.js";
import { keepAwake } from "./wakelock.js";
import { computeStageLayout } from "./layout.js";
import { systemUi } from "./systems.js";
import { Controls } from "./controls.js";
import { Hud } from "./hud.js";
import { DsTouch, coreLayoutName, dsVideo, bottomScreenRect, CORE_DIMS } from "./ds-touch.js";
import { powerOff, installViewTransitionGuards } from "./transitions.js";
import { openSettings } from "./settings-panel.js";
import "./zoom-guard.js";
import { installAudioUnlock } from "./audio-unlock.js";

settings.applyDocumentPrefs();
installViewTransitionGuards();
// The stage is named "game-stage" in CSS so the library's cartridge can morph into it. Drop the name
// once the page has been revealed (Safari keeps named elements in special rendering paths).
addEventListener("pagereveal", (e) => {
  const drop = () => document.getElementById("stage")?.style.setProperty("view-transition-name", "none");
  if (e.viewTransition) e.viewTransition.finished.then(drop, drop);
  else drop();
});
setTimeout(() => document.getElementById("stage")?.style.setProperty("view-transition-name", "none"), 1500);

const romId = decodeURIComponent(location.pathname.split("/").pop() || "");
const stage = document.getElementById("stage");
const game = document.getElementById("game");
const chip = document.getElementById("sync-chip");
const overlay = document.getElementById("boot-overlay");
const overlayText = document.getElementById("boot-text");
const menuBtn = document.getElementById("menu-button");
const menu = document.getElementById("menu");
const slotSelect = document.getElementById("slot");
const dsOverlay = document.getElementById("ds-touch");
const POLL_MS = 10_000;
const isTouch = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && !matchMedia("(pointer: fine)").matches);

let rom;
let emu = null; // window.EJS_emulator once ready
const unlockAudio = installAudioUnlock(() => window.EJS_emulator);
let sync;
let started = false;
let autoEtag = null;
let injectedPath = null;
let initialSram = null;
let controls = null;
let pausedForBackground = false;
let isDs = false;

// ---------- status chip (LED) ----------

function setChip(state, detail) {
  chip.dataset.state = state;
  const time = (ms) => new Date(ms || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const text =
    {
      idle: "No cloud save yet",
      synced: `Synced ${time(detail)} ✓`,
      saving: "Saving…",
      offline: "Offline, will retry",
      conflict: "Conflict",
      error: detail || "Sync error",
    }[state] || state;
  chip.querySelector(".sync-text").textContent = text;
  chip.title = state === "synced" ? "In-game save is stored on the server" : text;
}

function message(text) {
  if (emu?.displayMessage) emu.displayMessage(text, 3000);
}

function deviceLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return `${browser}${os ? " on " + os : ""}`;
}

// ---------- conflict dialog (behaviour unchanged, ADR-0013) ----------

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function resolveConflict({ local, server, preBoot }) {
  const dialog = document.getElementById("conflict");
  const fmt = (ms) => new Date(ms).toLocaleString();
  document.getElementById("conflict-local").textContent = `This device: saved ${fmt(local.savedAt)}`;
  document.getElementById("conflict-cloud").textContent = server
    ? `Cloud: saved ${fmt(server.updatedAt)}${server.deviceLabel ? ` (${server.deviceLabel})` : ""}`
    : "Cloud: no save (it was deleted on another device)";
  document.getElementById("conflict-note").textContent = preBoot
    ? "This device has a save that was never uploaded, and the cloud save changed since."
    : "Another device saved this game while you were playing. The game is paused.";
  if (emu && started) emu.pause();
  const safe = (rom?.title || "save").replace(/[^A-Za-z0-9 ._-]/g, "_");
  return new Promise((resolve) => {
    const done = (choice) => {
      dialog.close();
      for (const b of buttons) b.onclick = null;
      if (emu && started) emu.play();
      resolve(choice);
    };
    const buttons = dialog.querySelectorAll("button");
    dialog.querySelector('[data-choice="cloud"]').onclick = () => done("cloud");
    dialog.querySelector('[data-choice="device"]').onclick = () => done("device");
    dialog.querySelector('[data-choice="both"]').onclick = () => {
      download(local.bytes, `${safe} (this device).sav`);
      if (server) setTimeout(() => download(server.bytes, `${safe} (cloud).sav`), 300);
    };
    dialog.addEventListener("cancel", (e) => e.preventDefault(), { once: true }); // must choose
    dialog.showModal();
  });
}

// ---------- emulator save file plumbing (ADR-0012) ----------

function writeFsFile(FS, path, bytes) {
  let cur = "";
  for (const part of path.split("/").slice(1, -1)) {
    cur += "/" + part;
    try {
      FS.mkdir(cur);
    } catch {
      /* exists */
    }
  }
  if (FS.analyzePath(path).exists) FS.unlink(path);
  if (bytes) FS.writeFile(path, bytes);
}

// EmulatorJS names the content after the URL's last segment (<romId>.<ext>). RetroArch then saves to
// <savefile_directory>/<core library name>/<romId>.<saveExt>, e.g. /data/saves/mGBA/<id>.srm. The folder
// name comes from the core and is only known after boot, so we remember it per core in localStorage.
const saveDirKey = () => `qikade:savedir:${emu.getCore()}`;

function savePathCandidates(FS) {
  const name = `${rom.id}.${emu.saveFileExt || "srm"}`;
  const paths = new Set();
  try {
    const learned = localStorage.getItem(saveDirKey());
    if (learned && /^\/data\/saves(\/[^/]+)?$/.test(learned)) paths.add(`${learned}/${name}`);
  } catch {
    /* storage disabled */
  }
  const roots = ["/data/saves"];
  try {
    for (const d of FS.readdir("/data/saves")) {
      if (d !== "." && d !== ".." && FS.isDir(FS.stat(`/data/saves/${d}`).mode)) roots.push(`/data/saves/${d}`);
    }
  } catch {
    /* empty */
  }
  for (const r of roots) if (FS.analyzePath(`${r}/${name}`).exists) paths.add(`${r}/${name}`);
  if (!paths.size) paths.add(`/data/saves/${name}`);
  return [...paths];
}

function onSaveDatabaseLoaded(FS) {
  // Overwrite whatever EmulatorJS' own IndexedDB copy holds for this game with the save we decided on.
  const paths = savePathCandidates(FS);
  for (const p of paths) writeFsFile(FS, p, initialSram);
  injectedPath = paths[0];
}

function readSram() {
  try {
    const bytes = emu.gameManager.getSaveFile(); // flushes the core's SRAM to the file first
    return bytes ? new Uint8Array(bytes) : null;
  } catch {
    return null;
  }
}

async function applyCloud(bytes) {
  const gm = emu.gameManager;
  writeFsFile(gm.FS, gm.getSaveFilePath(), bytes);
  gm.loadSaveFiles();
  gm.restart();
  message("Loaded the cloud save. Game restarted.");
}

function onGameStart() {
  started = true;
  stage.classList.add("is-running");
  overlay.remove(); // also stops the boot LED animation for good
  document.getElementById("ios-hint")?.remove();
  const gm = emu.gameManager;
  const actual = gm.getSaveFilePath();
  if (actual) {
    try {
      localStorage.setItem(saveDirKey(), actual.slice(0, actual.lastIndexOf("/")));
    } catch {
      /* storage disabled */
    }
  }
  if (actual && actual !== injectedPath) {
    console.info("qikade: injecting save at", actual);
    writeFsFile(gm.FS, actual, initialSram);
    if (initialSram) {
      gm.loadSaveFiles();
      gm.restart();
    }
  }
  // Our touch layer and controls replace EmulatorJS' pointer lock and virtual gamepad.
  try {
    emu.changeSettingOption("lockMouse", "disabled");
    emu.changeSettingOption("virtual-gamepad", "disabled");
    if (isDs) applyDsLayout();
  } catch {
    /* settings menu not ready */
  }
  applySpeedAndVideo();
  setFastForward(false); // never resume a session in fast-forward
  request(`/api/roms/${rom.id}/played`, { method: "POST" }).catch(() => {});
  setInterval(() => {
    if (!sync.conflict) {
      const b = readSram();
      if (b) sync.noteLocal(b);
    }
  }, POLL_MS);
  if (rom.autosaveStateSeconds > 0) setInterval(autosaveState, rom.autosaveStateSeconds * 1000);
  keepAwake(true);
  if (controls) controls.root.hidden = false;
  relayout();
  hud.show(true);
  updateMenu();
}

// ---------- save states (ADR-0014, unchanged) ----------

async function listSaves() {
  try {
    return (await getJson(`/api/saves/${rom.id}`)).saves;
  } catch {
    return [];
  }
}

function putState(slot, bytes, ifMatch) {
  return request(`/api/saves/${rom.id}/state/${slot}`, {
    method: "PUT",
    headers: { "If-Match": ifMatch, "Content-Type": "application/octet-stream", "X-Device-Label": deviceLabel() },
    body: bytes,
  });
}

async function uploadState(slot, bytes) {
  const current = (await listSaves()).find((s) => s.kind === "state" && s.slot === String(slot));
  let res = await putState(slot, bytes, current?.etag ?? "*");
  if (res.status === 412) res = await putState(slot, bytes, res.headers.get("ETag") ?? "*"); // explicit save: overwrite
  return res;
}

async function saveStateToCloud(slot) {
  if (!started) return;
  let state;
  try {
    state = emu.gameManager.getState().slice();
  } catch {
    return message("Could not create a save state");
  }
  message(`Saving state to cloud (slot ${slot})…`);
  try {
    const res = await uploadState(slot, state);
    if (!res.ok) return message(`Cloud state save failed (HTTP ${res.status})`);
    message(`Saved state to cloud (slot ${slot})`);
    uploadThumb(slot);
    updateMenu();
  } catch {
    message("Offline: state was not saved to the cloud");
  }
}

async function uploadThumb(slot) {
  try {
    const { blob } = await emu.takeScreenshot("canvas", "png", 1);
    if (!blob || blob.type !== "image/png" || blob.size > 500 * 1024) return;
    await request(`/api/saves/${rom.id}/state/${slot}/thumb`, { method: "PUT", headers: { "Content-Type": "image/png" }, body: blob });
  } catch {
    /* thumbnails are optional */
  }
}

async function loadStateFromCloud(slot) {
  if (!started) return;
  try {
    const res = await request(`/api/saves/${rom.id}/state/${slot}`);
    if (res.status === 404) return message(slot === "auto" ? "No previous session saved yet" : `No cloud state in slot ${slot}`);
    if (!res.ok) return message(`Could not load state (HTTP ${res.status})`);
    emu.gameManager.loadState(new Uint8Array(await res.arrayBuffer()));
    message(slot === "auto" ? "Resumed last session" : `Loaded state from cloud (slot ${slot})`);
  } catch {
    message("Offline: could not load the cloud state");
  }
}

let autosaving = false;
async function autosaveState() {
  if (!started || autosaving || emu.paused || document.hidden || sync.conflict) return;
  autosaving = true;
  try {
    const state = emu.gameManager.getState().slice();
    let res = await putState("auto", state, autoEtag ?? "*");
    if (res.status === 412) res = await putState("auto", state, res.headers.get("ETag") ?? "*");
    if (res.ok) autoEtag = res.headers.get("ETag");
  } catch {
    /* offline: next tick */
  } finally {
    autosaving = false;
  }
}

function emuSlot() {
  return String(emu?.getSettingValue?.("save-state-slot") || slotSelect.value || "1");
}

// ---------- layout ----------

function safeInsets() {
  const cs = getComputedStyle(stage);
  const px = (v) => parseFloat(cs.getPropertyValue(v)) || 0;
  return { top: px("padding-top"), right: px("padding-right"), bottom: px("padding-bottom"), left: px("padding-left") };
}

function dsLayoutChoice(landscape) {
  const pref = settings.get("ds.layout");
  if (pref !== "auto") return pref;
  return landscape ? "side" : "stacked";
}

let dsCore = "Top/Bottom";
let dsDims = CORE_DIMS["Top/Bottom"];

function relayout() {
  if (!rom) return;
  const ui = systemUi(rom.system);
  const stageSize = { w: stage.clientWidth, h: stage.clientHeight };
  const safe = safeInsets();
  const scaling = settings.get(`scaling.${rom.system}`);
  stage.dataset.scaling = scaling;
  let video = { h: ui.h, dar: ui.dar };
  let reserveTop = 0;
  const landscape = stageSize.w - safe.left - safe.right >= stageSize.h - safe.top - safe.bottom;
  if (isDs) {
    const layout = dsLayoutChoice(landscape);
    const core = coreLayoutName(layout, layout !== "bigBottom" && settings.get("ds.swap"));
    if (core !== dsCore) {
      dsCore = core;
      dsDims = CORE_DIMS[core];
      if (started) setCoreOption("melonds_screen_layout", core);
    }
    video = dsVideo(dsCore, dsDims);
    // Keep the HUD corner off the touch screen when the touch screen reaches the top edge.
    const touchAtTop = dsCore !== "Top/Bottom";
    if (touchAtTop && !(isTouch && landscape)) reserveTop = 54;
    document.getElementById("hud-layout").textContent = { stacked: "Stack", side: "Side", bigBottom: "Big" }[layout];
    document.getElementById("hud-swap").hidden = layout === "bigBottom";
    document.getElementById("hud-swap").setAttribute("aria-pressed", String(!!settings.get("ds.swap")));
  }
  const l = computeStageLayout({
    stage: stageSize,
    safe,
    video,
    mode: scaling,
    touch: isTouch && !!controls,
    ds: isDs,
    controlScale: settings.get("controls.size"),
    reserveTop,
    dpr: devicePixelRatio || 1,
  });
  const box = l.screen;
  Object.assign(game.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  game.style.transform = l.stretch ? `translate(${l.stretch.area.x - box.x}px, ${l.stretch.area.y - box.y}px) scale(${l.stretch.sx}, ${l.stretch.sy})` : "";
  controls?.place(l.controls);
  const scaleBtn = document.getElementById("hud-scale");
  scaleBtn.textContent = { fit: "Fit", integer: "1:1", stretch: "Fill" }[l.mode];
  scaleBtn.setAttribute("aria-label", `Scaling: ${l.mode}`);
  game.scrollTo(0, 0);
  if (isDs) {
    observeCanvas();
    placeDsOverlay();
  }
}

function placeDsOverlay() {
  const canvas = game.querySelector("canvas");
  const sr = stage.getBoundingClientRect();
  const rect = canvas && started ? canvas.getBoundingClientRect() : game.getBoundingClientRect();
  const b = bottomScreenRect(rect, { core: dsCore, dims: dsDims });
  dsOverlay.hidden = !b || !started;
  if (!b) return;
  Object.assign(dsOverlay.style, { left: `${b.left - sr.left}px`, top: `${b.top - sr.top}px`, width: `${b.width}px`, height: `${b.height}px` });
}

// ---------- fast-forward and upscaling (EmulatorJS "ff-ratio", "fastForward", "shader" settings) ----------

function applySpeedAndVideo() {
  if (!started) return;
  setCoreOption("ff-ratio", String(settings.get("speed.ff")));
  setCoreOption("shader", String(settings.get("video.upscale")));
  stage.dataset.upscale = settings.get("video.upscale") === "disabled" ? "off" : "on";
}

function setFastForward(on) {
  if (!started) return;
  setCoreOption("fastForward", on ? "enabled" : "disabled");
  const btn = document.getElementById("hud-ff");
  btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? `Fast-forward ${Number(settings.get("speed.ff"))}× (on)` : `Fast-forward ${Number(settings.get("speed.ff"))}×`;
}

function setCoreOption(name, value) {
  try {
    emu.changeSettingOption(name, value);
  } catch {
    /* menu not built yet: EJS_defaultOptions covers boot */
  }
}

function applyDsLayout() {
  setCoreOption("melonds_touch_mode", "Touch");
  setCoreOption("melonds_screen_gap", "0");
  setCoreOption("melonds_hybrid_small_screen", "Top");
  setCoreOption("melonds_screen_layout", dsCore);
  // Confirm the real output size once the core has produced a frame in the new layout.
  setTimeout(() => {
    try {
      const w = emu.gameManager.getVideoDimensions("width");
      const h = emu.gameManager.getVideoDimensions("height");
      if (w > 0 && h > 0 && (w !== dsDims.w || h !== dsDims.h)) {
        dsDims = { w, h };
        relayout();
      }
    } catch {
      /* keep the table values */
    }
  }, 400);
  fullscreen.relockOrientation();
}

let layoutFrame = 0;
function scheduleLayout() {
  if (layoutFrame) return;
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0;
    relayout();
  });
}
new ResizeObserver(scheduleLayout).observe(stage);
// EmulatorJS' container is overflow:hidden but taller inside (hidden menus); focusing something in it
// scrolls it and shifts the canvas. Keep it pinned so the picture and the DS touch overlay line up.
game.addEventListener("scroll", () => {
  if (game.scrollTop || game.scrollLeft) game.scrollTo(0, 0);
  if (isDs) placeDsOverlay();
});
let canvasObserved = false;
function observeCanvas() {
  const canvas = game.querySelector("canvas");
  if (!canvas || canvasObserved) return;
  canvasObserved = true;
  new ResizeObserver(() => isDs && placeDsOverlay()).observe(canvas);
}
addEventListener("orientationchange", scheduleLayout);
visualViewport?.addEventListener("resize", scheduleLayout);

// ---------- HUD, menu, keyboard ----------

const hud = new Hud({
  hud: document.getElementById("hud"),
  handle: document.getElementById("hud-handle"),
  stage,
  canHide: () => started && menu.hidden && !document.querySelector("dialog[open]"),
});

async function updateMenu() {
  const slot = slotSelect.value;
  document.getElementById("save-state").textContent = `Save state to cloud (slot ${slot})`;
  document.getElementById("load-state").textContent = `Load state from cloud (slot ${slot})`;
  document.getElementById("hud-save").title = `Save state to cloud (slot ${slot})`;
  document.getElementById("hud-load").title = `Load state from cloud (slot ${slot})`;
  const saves = await listSaves();
  const s = saves.find((x) => x.kind === "state" && x.slot === slot);
  document.getElementById("slot-info").textContent = s ? `Slot ${slot}: ${new Date(s.updatedAt).toLocaleString()}${s.deviceLabel ? ` · ${s.deviceLabel}` : ""}` : `Slot ${slot} is empty`;
  const auto = saves.find((x) => x.kind === "state" && x.slot === "auto");
  autoEtag ??= auto?.etag ?? null;
  document.getElementById("resume").disabled = !auto || !started;
  document.getElementById("save-state").disabled = !started;
  document.getElementById("load-state").disabled = !s || !started;
}

function toggleMenu(open = menu.hidden) {
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
  if (open) {
    hud.show(false);
    updateMenu();
  } else hud.show(true);
}

async function exitToShelf() {
  toggleMenu(false);
  if (started && !sync.conflict) {
    const b = readSram();
    if (b) await sync.noteLocal(b);
  }
  if (fullscreen.isActive()) await fullscreen.exit();
  await powerOff(stage);
  location.assign(`/?from=${encodeURIComponent(romId)}`);
}

menuBtn.addEventListener("click", () => toggleMenu());
document.addEventListener("pointerdown", (e) => {
  if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) toggleMenu(false);
});
slotSelect.value = String(settings.get("state.slot"));
slotSelect.addEventListener("change", () => {
  settings.set("state.slot", slotSelect.value);
  try {
    emu?.changeSettingOption?.("save-state-slot", slotSelect.value);
  } catch {
    /* settings menu not built yet */
  }
  updateMenu();
});
const act = (id, fn) => document.getElementById(id).addEventListener("click", fn);
act("save-state", () => (toggleMenu(false), saveStateToCloud(slotSelect.value)));
act("load-state", () => (toggleMenu(false), loadStateFromCloud(slotSelect.value)));
act("resume", () => (toggleMenu(false), loadStateFromCloud("auto")));
act("hud-save", () => saveStateToCloud(slotSelect.value));
act("hud-load", () => loadStateFromCloud(slotSelect.value));
act("sync-now", () => {
  if (started) {
    const b = readSram();
    if (b) sync.noteLocal(b);
  }
  sync.kick();
  toggleMenu(false);
});
act("open-settings", () => (toggleMenu(false), openSettings()));
act("exit", exitToShelf);
act("exit-menu", exitToShelf);
act("hud-fullscreen", () => fullscreen.toggle());
act("hud-mute", () => {
  if (!started) return;
  const mute = !emu.muted;
  emu.setVolume(mute ? 0 : emu.volume || 0.5);
  emu.muted = mute;
  document.getElementById("hud-mute").setAttribute("aria-pressed", String(mute));
});
act("hud-scale", () => {
  const order = isDs ? ["fit", "integer"] : ["fit", "integer", "stretch"];
  const cur = settings.get(`scaling.${rom.system}`);
  settings.set(`scaling.${rom.system}`, order[(order.indexOf(cur) + 1) % order.length]);
  relayout();
});
act("hud-layout", () => {
  const landscape = stage.clientWidth >= stage.clientHeight;
  const order = ["stacked", "side", "bigBottom"];
  const cur = dsLayoutChoice(landscape);
  settings.set("ds.layout", order[(order.indexOf(cur) + 1) % order.length]);
});
act("hud-swap", () => settings.set("ds.swap", !settings.get("ds.swap")));
act("hud-ff", () => setFastForward(document.getElementById("hud-ff").getAttribute("aria-pressed") !== "true"));
settings.subscribe("speed.ff", () => {
  applySpeedAndVideo();
  setFastForward(document.getElementById("hud-ff").getAttribute("aria-pressed") === "true");
});
settings.subscribe("video.upscale", applySpeedAndVideo);
for (const k of ["ds.layout", "ds.swap", "controls.size", "controls.leftHanded"]) settings.subscribe(k, scheduleLayout);

fullscreen.init(stage, { orientationFor: () => (isDs ? (dsCore === "Top/Bottom" || dsCore === "Bottom/Top" ? "portrait" : "landscape") : "landscape") });
fullscreen.on("change", (e) => {
  const btn = document.getElementById("hud-fullscreen");
  btn.setAttribute("aria-label", e.detail.active ? "Exit fullscreen" : "Enter fullscreen");
  scheduleLayout();
});

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea, dialog")) return;
  if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    fullscreen.toggle();
  } else if (e.key === "Escape" && !menu.hidden) toggleMenu(false);
});
game.addEventListener("dblclick", () => {
  if (started && !isTouch) fullscreen.toggle();
});

// ---------- leaving / backgrounding ----------

// Registered before EmulatorJS loads, so these run before its own beforeunload "exit" handler.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    if (started && !sync.conflict) {
      const b = readSram(); // flush first, exactly as before the revamp
      if (b) sync.noteLocal(b);
    }
    if (started && emu && !emu.paused) {
      emu.pause();
      pausedForBackground = true;
    }
  } else if (pausedForBackground) {
    pausedForBackground = false;
    if (!sync.conflict) emu.play();
  }
});
const unloadFlush = () => {
  if (started) sync?.flushOnUnload(readSram());
};
addEventListener("pagehide", unloadFlush);
addEventListener("beforeunload", unloadFlush);

// ---------- boot ----------

function bootEmulator() {
  overlayText.textContent = "Starting emulator…";
  const defaults = { "virtual-gamepad": "disabled", lockMouse: "disabled" };
  if (isDs) {
    Object.assign(defaults, {
      melonds_touch_mode: "Touch",
      melonds_screen_layout: dsCore,
      melonds_screen_gap: "0",
      melonds_hybrid_small_screen: "Top",
    });
  }
  Object.assign(window, {
    EJS_player: "#game",
    EJS_core: rom.core,
    EJS_gameUrl: rom.fileUrl,
    EJS_gameName: rom.title,
    EJS_pathtodata: rom.ejsPath, // versioned, immutable-cached EmulatorJS folder
    EJS_biosUrl: rom.bios ? rom.bios.url : "",
    EJS_color: getComputedStyle(document.documentElement).getPropertyValue("--c-accent").trim() || "#ff6a3d",
    EJS_backgroundColor: "rgba(0, 0, 0, 0)", // the title card shows through until the game starts
    EJS_threads: !!rom.threads,
    EJS_language: "en-US",
    EJS_disableAutoLang: false, // loader.js only skips auto language detection when this is exactly false
    EJS_startButtonName: "Power on",
    EJS_defaultOptions: defaults,
    // No netplay (third-party server), no "exit emulation" (unmounts the save FS mid-session), and
    // no EmulatorJS fullscreen button: fullscreen.js is the single fullscreen state machine.
    EJS_Buttons: { netplay: false, exitEmulation: false, fullscreen: false },
    EJS_ready() {
      emu = window.EJS_emulator;
      emu.on("saveDatabaseLoaded", onSaveDatabaseLoaded);
      // The "Power on" click is a user gesture: the one moment we may enter fullscreen automatically.
      emu.on("start-clicked", () => {
        unlockAudio();
        if (settings.get("autoFullscreen")) fullscreen.enter();
      });
      overlay.classList.add("is-ready"); // drops behind the game box; "Power on" sits on top
      overlayText.textContent = "Press Power on";
      relayout();
    },
    EJS_onGameStart: onGameStart,
    EJS_onSaveState() {
      saveStateToCloud(emuSlot());
    },
    EJS_onLoadState() {
      loadStateFromCloud(emuSlot());
    },
  });
  const s = document.createElement("script");
  s.src = `${rom.ejsPath}loader.js`;
  s.onerror = () => fail("EmulatorJS is missing on the server (run scripts/fetch-emulatorjs.sh).");
  document.body.append(s);
}

function fail(text) {
  overlay.hidden = false;
  overlay.classList.add("error");
  overlayText.textContent = text;
}

function maybeShowIosHint() {
  const ios = /iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
  if (!ios || standalone || settings.get("hint.ios")) return;
  const hint = document.getElementById("ios-hint");
  hint.hidden = false;
  document.getElementById("ios-hint-close").addEventListener("click", () => {
    settings.set("hint.ios", true);
    hint.hidden = true;
  });
}

async function main() {
  if (!/^[0-9a-f]{40}$/.test(romId)) return fail("Unknown game.");
  let me;
  try {
    [me, rom] = await Promise.all([getJson("/api/auth/me"), getJson(`/api/roms/${romId}`)]);
  } catch (err) {
    return fail(err?.status === 404 ? "This game is not on the shelf (or its system is disabled)." : "Could not reach the server.");
  }
  document.title = `${rom.title} · Qikade`;
  document.getElementById("game-title").textContent = rom.title;
  document.getElementById("boot-title").textContent = rom.title;
  stage.dataset.system = rom.system;
  isDs = rom.system === "nds";
  if (isDs) {
    document.getElementById("hud-layout").hidden = false;
    document.getElementById("hud-swap").hidden = false;
    const landscape = stage.clientWidth >= stage.clientHeight;
    const layout = dsLayoutChoice(landscape);
    dsCore = coreLayoutName(layout, layout !== "bigBottom" && settings.get("ds.swap"));
    dsDims = CORE_DIMS[dsCore];
    new DsTouch({ overlay: dsOverlay, canvas: () => game.querySelector("canvas"), layout: () => ({ core: dsCore, dims: dsDims }) });
  }
  if (isTouch) {
    controls = new Controls({
      root: document.getElementById("controls"),
      system: rom.system,
      send: (id, value) => started && emu.gameManager.simulateInput(0, id, value),
    });
    controls.root.hidden = true;
  }
  relayout();
  maybeShowIosHint();
  if (rom.biosRequired && !rom.bios) {
    return fail(`This system needs a BIOS file in data/bios/${rom.system}/ on the server.`);
  }

  sync = new SramSync({ romId: rom.id, userId: me.id, deviceLabel: deviceLabel(), onStatus: setChip, resolveConflict, applyCloud });
  overlayText.textContent = "Checking cloud save…";
  initialSram = await sync.prepare();
  bootEmulator();
}

main();
