// Player page: fetch the user's cloud SRAM, decide what to boot with, load the game while the boot
// screen shows how far it is, start EmulatorJS with that save already in its virtual filesystem, then
// keep the SRAM and save states synced (ADR-0012, ADR-0013, ADR-0014). The boot screen, layout,
// fullscreen, bar, touch controls, DS touch screen, state slots and pause panel are delegated to
// boot.js, layout.js, fullscreen.js, hud.js, controls.js, ds-touch.js, states.js and pause.js.
//
// EmulatorJS 4.2.3 integration points used (all from its loader.js / emulator.js):
//   EJS_player, EJS_core, EJS_gameUrl, EJS_pathtodata, EJS_biosUrl, EJS_gameName, EJS_Buttons,
//   EJS_defaultOptions, EJS_ready, EJS_onGameStart, EJS_onSaveState, EJS_onLoadState,
//   emulator.on("saveDatabaseLoaded" | "start-clicked"), its ".ejs_start_button",
//   emulator.downloadFile() and startGameError() (wrapped, see hookEmulator), emulator.storage.rom,
//   gameManager.getSaveFilePath() / getSaveFile() / loadSaveFiles() / getState() / loadState() /
//   restart() / simulateInput() / getVideoDimensions(), emulator.changeSettingOption(),
//   emulator.pause() / play() / setVolume(), emulator.controls and keyMap

import { clock, deviceLabel, deviceName, el, getJson, request, thisDevice, when } from "./api.js";
import { icon, fillIcons } from "./art.js";
import { accent } from "./carts.js";
import { SramSync } from "./sync.js";
import * as settings from "./settings.js";
import * as fullscreen from "./fullscreen.js";
import { keepAwake } from "./wakelock.js";
import { computeStageLayout } from "./layout.js";
import { systemUi } from "./systems.js";
import { Controls } from "./controls.js";
import { Hud } from "./hud.js";
import { DsTouch, coreLayoutName, dsVideo, bottomScreenRect, CORE_DIMS } from "./ds-touch.js";
import { installViewTransitionGuards, launchedRom, powerOff, powerOn } from "./transitions.js";
import { createBackGuard } from "./back-guard.js";
import { BootScreen, powerBtn } from "./boot.js";
import { nextFree, StateSlots } from "./states.js";
import { PausePanel } from "./pause.js";
import { openManual } from "./manual.js";
import { btn, iconBtn } from "./ui.js";
import { toast } from "./toast.js";
import "./zoom-guard.js";
import { installAudioUnlock } from "./audio-unlock.js";

settings.applyDocumentPrefs();
installViewTransitionGuards();
fillIcons();

const romId = decodeURIComponent(location.pathname.split("/").pop() || "");
const $ = (id) => document.getElementById(id);
const stage = $("stage");
const game = $("game");
const chip = $("sync-chip");
const ffBtn = $("hud-ff");
const dsOverlay = $("ds-touch");
const POLL_MS = 10_000;
const SLOW_MS = 10_000; // loading for this long: say that it is still going, and why
const PARK_MS = 20_000; // the most that saving your place may hold you up on the way out
const isTouch = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && !matchMedia("(pointer: fine)").matches);

let rom;
let emu = null; // window.EJS_emulator once ready
const unlockAudio = installAudioUnlock(() => window.EJS_emulator);
let sync;
let slots; // StateSlots
let saves = null; // the last known states by slot; null when they could not be fetched
let started = false;
let leaving = false;
let autoEtag = null;
let injectedPath = null;
let initialSram = null;
let initialSavedAt = null; // when that in-game save was made
let controls = null;
let pausedForBackground = false;
let lastShot; // the newest picture of the game, for a save made while the page is hidden
let placeSaved = false; // "auto" holds this moment: the game has not run since
let placeFrom = Infinity; // no save on leaving before this: the title screen must not replace "auto"
let restoring = false; // "Continue" is still putting "auto" back
const SETTLE_MS = 30_000;
let isDs = false;

const boot = new BootScreen({ exit: () => location.assign(`/?from=${encodeURIComponent(romId)}`) });
$("boot-overlay").append(boot.node);

// ---------- the sync light ----------

const status = { state: "idle", icon: "", sentence: "", savedAt: null };

function setChip(state, detail) {
  const [word, ic, sentence] = {
    idle: ["No save", "", "Save inside the game and it goes to the cloud by itself."],
    synced: ["Saved", "check", "Your in-game save is in the cloud."],
    saving: ["Saving", "cloud", "Sending your in-game save to the cloud."],
    offline: ["Offline", "swap", "Your save is safe on this device. It uploads when you are back online."],
    conflict: ["Two saves", "alert", "Two devices saved this game. Pick one to go on."],
    error: ["Not saved", "alert", `The cloud refused this save. It is still on this device.${detail ? ` (${detail})` : ""}`],
  }[state];
  Object.assign(status, { state, icon: ic, sentence });
  chip.dataset.state = state;
  chip.querySelector(".lamp").replaceChildren(...(ic ? [icon(ic)] : []));
  chip.querySelector(".sync-text").textContent = word;
  if (state === "synced") status.savedAt = detail || Date.now();
  chip.dataset.time = state === "synced" ? clock(status.savedAt) : "";
  chip.title = sentence;
  panel?.update();
  if (state === "conflict" || state === "error") hud.show();
}

// ---------- two saves: the conflict dialog and the kept saves (ADR-0013, ADR-0026) ----------

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function saveFileName(from) {
  return `${(rom?.title || "save").replace(/[^A-Za-z0-9 ._-]/g, "_")} (${from}).sav`;
}

async function resolveConflict({ local, server, preBoot, keepOther }) {
  if (started) {
    panel?.close(); // one question at a time; `sync.conflict` keeps the game paused
    // The game kept running until now: pick up an in-game save made since the upload was refused.
    const now = readSram();
    if (now) await sync.noteLocal(now);
    local = sync.pending || local;
    emu.pause();
  }
  const $ = (id) => document.getElementById(id);
  const dialog = $("conflict");
  const radios = [...dialog.querySelectorAll('input[name="save"]')];
  const play = $("conflict-play");
  const here = thisDevice();
  const other = deviceName(server?.deviceLabel);
  const who = !other ? "Another device" : other === here ? `Another ${other}` : `Your ${other}`;
  const size = (bytes) => `${Math.max(1, Math.round(bytes.length / 1024))} KB`;

  $("conflict-why").textContent = !server
    ? "The cloud save was deleted on another device."
    : preBoot
      ? `This ${here} has a save that never reached the cloud. ${who} saved this game since.`
      : `${who} saved this game while you were playing here. The game is paused.`;
  $("conflict-device-name").textContent = `This ${here}`;
  $("conflict-device-when").textContent = when(local.savedAt);
  $("conflict-device-size").textContent = size(local.bytes);
  $("conflict-cloud-name").textContent = other ? `Cloud, from ${other}` : "Cloud";
  $("conflict-cloud-when").textContent = server ? when(server.updatedAt) : "No save";
  $("conflict-cloud-size").textContent = server ? size(server.bytes) : "";
  const newer = server && server.updatedAt > local.savedAt ? "cloud" : "device";
  $("conflict-device-newer").hidden = !server || newer !== "device";
  $("conflict-cloud-newer").hidden = newer !== "cloud";

  const picked = () => radios.find((r) => r.checked).value;
  const show = () => {
    const cloud = picked() === "cloud";
    play.textContent = cloud ? (server ? "Play the cloud save" : "Go on without it") : `Play this ${here}’s save`;
    $("conflict-next").textContent = cloud
      ? server
        ? `The game ${preBoot ? "starts" : "restarts"} with this save.`
        : preBoot
          ? "The game starts without a save."
          : "You go on right where you are. The cloud stays empty until your next in-game save."
      : preBoot
        ? "The game starts with this save."
        : "You go on right where you are.";
  };
  for (const r of radios) {
    r.checked = r.value === newer;
    r.onchange = show;
  }
  show();

  let downloaded = false;
  $("conflict-both").onclick = () => {
    downloaded = true;
    download(local.bytes, saveFileName("this device"));
    if (server) setTimeout(() => download(server.bytes, saveFileName("cloud")), 300);
  };
  return new Promise((resolve) => {
    let settled = false;
    play.onclick = async () => {
      play.disabled = true;
      const choice = picked();
      const kept = await keepOther(choice);
      play.disabled = false;
      if (!kept && !downloaded) {
        $("conflict-next").textContent = "This browser can’t keep the other save. Choose “Download both” first, then play.";
        return;
      }
      settled = true;
      dialog.close();
      if (started && !panel) emu.play();
      resolve(choice);
    };
    dialog.oncancel = (e) => e.preventDefault(); // must choose
    // Browsers let a second Escape or Back through without a cancel event: open it again.
    dialog.onclose = () => settled || dialog.showModal();
    dialog.showModal();
    radios.find((r) => r.checked).focus();
  });
}

/** Keep the in-game save the game has now before something replaces it. */
const keepCurrent = (bytes) => sync.keep({ bytes, savedAt: Date.now(), from: deviceLabel() });

async function playKept(k) {
  if (!started || sync.conflict) return;
  const current = readSram();
  if (current && !(await keepCurrent(current))) return toast("This browser can’t keep your current save, so nothing changed.", { tone: "bad" });
  panel?.close();
  loadSram(k.bytes);
  toast("Playing the kept save. The game restarted.");
  sync.noteLocal(k.bytes); // uploads like any other in-game save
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

function loadSram(bytes) {
  const gm = emu.gameManager;
  writeFsFile(gm.FS, gm.getSaveFilePath(), bytes);
  gm.loadSaveFiles();
  gm.restart();
}

async function applyCloud(bytes) {
  loadSram(bytes);
  toast("Playing the cloud save. The game restarted.");
}

function onGameStart() {
  started = true;
  stage.classList.add("is-running");
  $("boot-overlay").remove();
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
  guard.hold();
  placeFrom = Date.now() + SETTLE_MS;
  $("hud").hidden = false;
  relayout();
  powerOn(game).then(() => isDs && placeDsOverlay()); // measured mid-move, the overlay would be a dot
  if (!isTouch) hud.show();
}

// ---------- save states (ADR-0014) ----------

async function refreshSaves() {
  try {
    saves = await slots.list();
    autoEtag ??= saves.auto?.etag ?? null;
  } catch {
    saves = null;
  }
}

const PICTURE_WIDTHS = [480, 320, 160]; // the server takes at most 512 KiB (ADR-0010)

/** A small PNG of the current frame, or null. Call it inside an animation frame (see capture). */
async function statePicture() {
  try {
    const { blob } = await emu.takeScreenshot("canvas", "png", 1);
    const frame = await createImageBitmap(blob);
    for (const width of PICTURE_WIDTHS) {
      const scale = Math.min(1, width / frame.width);
      const png = await toPng(Math.round(frame.width * scale), Math.round(frame.height * scale), (ctx, w, h) => ctx.drawImage(frame, 0, 0, w, h));
      if (png && png.size <= 500 * 1024) return png;
    }
  } catch {
    /* pictures are optional */
  }
  return null;
}

function toPng(width, height, draw) {
  const canvas = el("canvas", { width, height });
  draw(canvas.getContext("2d"), width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

const nextFrame = () => new Promise((r) => (requestAnimationFrame(r), setTimeout(r, 100)));

let frozen = null; // { picture, url } of the moment the game was paused for the panel

/** The machine's state and a picture of the same moment. */
async function capture() {
  const bytes = emu.gameManager.getState().slice();
  if (frozen) return { bytes, picture: await frozen.picture };
  await nextFrame(); // the canvas can only be read in the frame that drew it
  return { bytes, picture: await statePicture() };
}

let saving = Promise.resolve(); // one save at a time: a second tap takes the next empty slot

/** Save this moment. `slot` null: the next empty one. `replaces` is what the player saw in the slot. */
function saveState(slot = null, replaces = null) {
  if (!started) return;
  let shot;
  try {
    shot = capture();
  } catch {
    return toast("The game can’t be saved right now. Try again in a moment.", { tone: "bad" });
  }
  saving = saving.then(async () => {
    try {
      const { bytes, picture } = await shot;
      await refreshSaves();
      if (!saves) throw new Error("offline");
      const n = slot ?? nextFree(saves);
      if (!n) return openPause("saves", true); // it never picks a slot to save over for you
      const undo = await slots.save(n, bytes, picture, slot ? replaces : null);
      await slotChanged(n, replaces ? `Slot ${n} replaced.` : `Saved to slot ${n}.`, undo);
    } catch (err) {
      console.warn("save state", err);
      toast(replaces ? "That didn’t work, so the slot is unchanged." : "The state was not saved. Check your connection.", { tone: "bad" });
    }
  });
  return saving;
}

async function removeState(slot) {
  try {
    await slotChanged(slot, `Slot ${slot} deleted.`, await slots.clear(slot));
  } catch {
    toast("The slot was not deleted. Check your connection.", { tone: "bad" });
  }
}

async function slotChanged(slot, text, undo) {
  await refreshSaves();
  panel?.changed(slot);
  toast(text, {
    undo:
      undo &&
      (() =>
        undo().then(
          () => slotChanged(slot, "Undone."),
          () => toast("Undo didn’t work. Check your connection.", { tone: "bad" }),
        )),
  });
}

let undoLoad = null; // the state from before the last load

/**
 * Put a state into the running game. Some cores put the in-game save of that moment into the state
 * (mGBA does not), and it would then sync. So when loading changes the in-game save, the one from
 * before is kept (ADR-0026).
 */
async function applyState(bytes) {
  const before = readSram();
  emu.gameManager.loadState(bytes);
  await new Promise((r) => setTimeout(r, 400)); // the core loads it in one of its next frames
  const after = readSram();
  if (!before || !after || before.every((b, i) => b === after[i])) return "";
  return (await keepCurrent(before)) ? " It has another in-game save in it; the one you had is in Pause, Saves." : " It has another in-game save in it.";
}

async function loadState(slot) {
  if (!started) return;
  try {
    const { bytes } = await slots.bytes(slot);
    undoLoad = emu.gameManager.getState().slice();
    panel?.close();
    const note = await applyState(bytes);
    toast(`${slot === "auto" ? "Back to your last session." : `Loaded slot ${slot}.`}${note}`, { undo: undoLastLoad });
  } catch {
    toast("The state didn’t load. Check your connection.", { tone: "bad" });
  }
}

async function undoLastLoad() {
  if (!undoLoad) return;
  const bytes = undoLoad;
  undoLoad = null;
  panel?.close();
  await applyState(bytes);
  toast("Back to where you were.");
}

let placing = Promise.resolve(); // writes of "auto", one at a time and in order

function writeAuto(bytes, picture) {
  if (picture) lastShot = picture;
  placing = placing
    .catch(() => {})
    .then(async () => {
      autoEtag = await slots.write("auto", bytes, picture, { etag: autoEtag });
    });
  return placing;
}

/** "auto" is where you stopped: written every minute, and on the way out. Last writer wins. */
async function savePlace() {
  const { bytes, picture } = await capture();
  await writeAuto(bytes, picture);
}

let autosaving = false;
async function autosaveState() {
  if (!started || leaving || autosaving || emu.paused || document.hidden || sync.conflict) return;
  autosaving = true;
  try {
    await savePlace();
  } catch {
    /* offline: next tick */
  } finally {
    autosaving = false;
  }
}

// ---------- layout ----------

function safeInsets() {
  const cs = getComputedStyle(stage);
  const px = (v) => parseFloat(cs.getPropertyValue(v)) || 0;
  return { top: px("padding-top"), right: px("padding-right"), bottom: px("padding-bottom"), left: px("padding-left") };
}

const isLandscape = () => stage.clientWidth >= stage.clientHeight;

function dsLayoutChoice(landscape = isLandscape()) {
  const pref = settings.get("ds.layout");
  if (pref !== "auto") return pref;
  return !landscape ? "stacked" : isTouch ? "bigBottom" : "side";
}

let dsCore = "Top/Bottom";
let dsDims = CORE_DIMS["Top/Bottom"];

const place = (node, r) => Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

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
    // Keep the bar off the touch screen when the touch screen reaches the top edge.
    if (!isTouch && dsCore !== "Top/Bottom") reserveTop = 66;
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
  place(game, box);
  game.style.transform = l.stretch ? `translate(${l.stretch.area.x - box.x}px, ${l.stretch.area.y - box.y}px) scale(${l.stretch.sx}, ${l.stretch.sy})` : "";
  controls?.place(started ? l.controls : null);
  $("well").hidden = !l.well || !started;
  if (l.well) {
    place($("well"), l.well);
    const below = l.controls.below;
    // Where the keys of the bar go, and how much of the picture the pause sheet leaves in view.
    stage.style.setProperty("--keys-top", `${below?.y ?? 0}px`);
    stage.style.setProperty("--grip", `${l.controls.left?.w ?? 0}px`);
    document.documentElement.style.setProperty("--pause-top", `${Math.min(below?.y ?? 0, stageSize.h - 500)}px`);
  }
  stage.dataset.mode = l.controls?.mode ?? "bar";
  stage.dataset.shell = settings.get("shell");
  game.scrollTo(0, 0);
  if (isDs) {
    observeCanvas();
    placeDsOverlay();
  }
  redraw();
}

function placeDsOverlay() {
  const canvas = game.querySelector("canvas");
  const sr = stage.getBoundingClientRect();
  const rect = canvas && started ? canvas.getBoundingClientRect() : game.getBoundingClientRect();
  const b = bottomScreenRect(rect, { core: dsCore, dims: dsDims });
  dsOverlay.hidden = !b || !started;
  if (b) place(dsOverlay, { x: b.left - sr.left, y: b.top - sr.top, w: b.width, h: b.height });
}

/** While paused, a new size or filter only shows once the core draws: let it run for a moment. */
let redrawTimer = 0;
function redraw() {
  if (!panel) return;
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(async () => {
    if (!panel || sync.conflict || !emu.paused) return;
    emu.play(true);
    await nextFrame();
    await nextFrame();
    await nextFrame();
    if (panel) emu.pause(true);
  }, 120);
}

// ---------- fast-forward and filters (EmulatorJS "ff-ratio", "fastForward", "shader" settings) ----------

function applySpeedAndVideo() {
  if (!started) return;
  setCoreOption("ff-ratio", String(settings.get("speed.ff")));
  setCoreOption("shader", String(settings.get("video.upscale")));
  stage.dataset.upscale = settings.get("video.upscale") === "disabled" ? "off" : "on";
  redraw();
}

const fastForward = () => ffBtn.getAttribute("aria-pressed") === "true";

function setFastForward(on) {
  if (!started) return;
  setCoreOption("fastForward", on ? "enabled" : "disabled");
  const rate = Number(settings.get("speed.ff"));
  ffBtn.setAttribute("aria-pressed", String(on));
  ffBtn.setAttribute("aria-label", `Fast-forward ${rate} times. Hold for a burst.`);
  ffBtn.title = "Tap to keep it on, hold for a burst";
  $("ff-rate").textContent = `${rate}×`;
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

// ---------- the bar, pause, keyboard ----------

const hud = new Hud({
  hud: $("hud"),
  stage,
  canHide: () => started && !isTouch && !document.querySelector("dialog[open]") && !["conflict", "error"].includes(status.state),
});

/** EmulatorJS only hears the keyboard while its own box has the focus. */
const focusGame = () => emu?.elements.parent.focus({ preventScroll: true });

let panel = null;
let opening = false;

async function openPause(tab = "saves", full = false) {
  if (!started || leaving || opening || document.querySelector("dialog[open]")) return;
  opening = true;
  if (fastForward()) setFastForward(false);
  controls?.releaseAll();
  if (!emu.paused) {
    await nextFrame();
    const picture = statePicture();
    emu.pause();
    picture.then((p) => p && (lastShot = p));
    // Encoding takes a moment on a slow phone; the panel does not wait for it.
    frozen = { picture, url: picture.then((p) => p && URL.createObjectURL(p)) };
  }
  opening = false;
  if (sync.conflict) return resume();
  const closing = (fn) => () => (panel?.close(), fn());
  panel = new PausePanel(
    {
      rom,
      touch: isTouch,
      now: frozen?.url ?? Promise.resolve(null),
      saves: () => saves,
      refresh: refreshSaves,
      picture: async (slot) => {
        const blob = await slots.picture(slot);
        return blob && URL.createObjectURL(blob);
      },
      status: () => status,
      kept: () => sync.listKept(),
      layout: () => dsLayoutChoice(),
      keyFor: (id) => emu.keyMap?.[emu.controls?.[0]?.[id]?.value]?.replace(/^./, (c) => c.toUpperCase()),
      act: {
        save: saveState,
        load: loadState,
        remove: removeState,
        undoLoad: undoLoad && undoLastLoad,
        playKept,
        downloadKept: (k) => download(k.bytes, saveFileName("kept")),
        sync: syncNow,
        download: () => {
          const b = readSram();
          if (b) download(b, saveFileName("this device"));
          toast(b ? "Save file downloaded." : "There is no in-game save yet.", { tone: b ? "ok" : "bad" });
        },
        restart: closing(() => {
          emu.gameManager.restart();
          toast("The game restarted.");
        }),
        // EmulatorJS' own panels. Its menu bar is hidden, so these are the only way in (ADR-0012).
        keys: closing(() => (emu.controlMenu.style.display = "")),
        cheats: closing(() => (emu.cheatMenu.style.display = "")),
        manual: openManual,
        fullscreen: closing(() => fullscreen.toggle()),
        exit: exitToShelf,
        volume: () => ({ volume: emu.volume, muted: emu.muted }),
        mute: (on) => {
          emu.setVolume(on ? 0 : emu.volume || 0.5); // also sets emu.muted
          emu.muted = on;
        },
        setVolume: (v) => {
          emu.volume = v;
          if (!emu.muted) emu.setVolume(v);
        },
      },
    },
    { tab, full, onclose: resume },
  );
}

function resume() {
  panel = null;
  frozen?.url?.then((url) => url && URL.revokeObjectURL(url));
  if (leaving) return; // the picture is still wanted for "auto", and the game stays paused
  frozen = null;
  placeSaved = false;
  if (!sync.conflict) emu.play();
  focusGame();
  if (!isTouch) hud.show();
}

function syncNow() {
  const b = readSram();
  if (b) sync.noteLocal(b).then(() => sync.kick());
  toast(status.state === "offline" ? "Still offline. Your save is safe here." : b ? "Your in-game save goes to the cloud now." : "There is no in-game save yet.");
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Upload the in-game save, as far as the connection allows. */
async function settleSram(bytes) {
  if (bytes) await sync.noteLocal(bytes);
  while (sync.pending && !sync.conflict && !["offline", "error"].includes(status.state)) await wait(100);
}

/** The in-game save first, then "auto", so "auto" is never older than the save it holds. */
async function park() {
  const b = readSram();
  const place = rom.autosaveStateSeconds > 0 ? capture() : null;
  await settleSram(b);
  if (sync.conflict || !place) return;
  const { bytes, picture } = await place;
  await writeAuto(bytes, picture);
}

/**
 * The page went to the background (Home button, another app) and a phone may close it there: save your
 * place now, not at the next tick (ADR-0034). The state is taken at once; nothing waits for a frame.
 */
function saveAway(sram) {
  if (leaving || placeSaved || restoring || Date.now() < placeFrom || !(rom.autosaveStateSeconds > 0)) return;
  let bytes;
  try {
    bytes = emu.gameManager.getState().slice();
  } catch {
    return;
  }
  placeSaved = true;
  settleSram(sram)
    .then(() => (sync.conflict ? null : writeAuto(bytes, lastShot)))
    .catch(() => (placeSaved = false));
}

/** Back to the shelf: save your place, with a limit and a way out for slow connections. */
async function exitToShelf() {
  if (leaving) return;
  if (sync?.conflict) return;
  leaving = true;
  let frozenHere = null;
  if (!emu.paused) {
    await nextFrame();
    frozenHere = { picture: statePicture() };
    frozen = frozenHere;
    emu.pause();
  }
  panel?.close();
  await guard.release();
  const leave = btn("Leave anyway", () => {});
  const note = el("div", { class: "park", role: "status" }, icon("save"), el("b", {}, "Saving your place"), el("span", {}, "One moment."), leave);
  leave.hidden = true;
  stage.append(note);
  setTimeout(() => (leave.hidden = false), 2500);
  await Promise.race([park().catch((err) => console.warn("saving your place", err)), new Promise((r) => leave.addEventListener("click", r)), wait(PARK_MS)]);
  note.remove();
  if (sync.conflict) {
    // Another device saved meanwhile. The dialog is open; after it, the game goes on.
    leaving = false;
    frozen = null;
    guard.hold();
    return;
  }
  if (fullscreen.isActive()) await fullscreen.exit();
  await powerOff(game);
  location.assign(`/?from=${encodeURIComponent(romId)}`);
}

if (isTouch) stage.classList.add("is-touch");
$("menu-button").addEventListener("click", () => openPause());
chip.addEventListener("click", () => openPause());
$("hud-save").addEventListener("click", () => saveState());
$("hud-fullscreen").addEventListener("click", () => fullscreen.toggle());
// Clicked, not tabbed to: hand the keyboard back to the game.
$("hud").addEventListener("click", (e) => e.detail > 0 && focusGame());

// 2×: a tap keeps it on, holding it gives a burst.
let burst = 0;
let wasBurst = false;
ffBtn.addEventListener("pointerdown", () => {
  wasBurst = false;
  clearTimeout(burst);
  if (!fastForward()) burst = setTimeout(() => ((wasBurst = true), setFastForward(true)), 280);
});
for (const type of ["pointerup", "pointercancel"]) {
  addEventListener(type, () => {
    clearTimeout(burst);
    if (wasBurst && fastForward()) setFastForward(false);
  });
}
ffBtn.addEventListener("click", () => {
  if (!wasBurst) setFastForward(!fastForward());
  wasBurst = false;
});
ffBtn.addEventListener("contextmenu", (e) => e.preventDefault());

settings.subscribe("speed.ff", () => {
  applySpeedAndVideo();
  setFastForward(fastForward());
});
settings.subscribe("video.upscale", applySpeedAndVideo);
settings.subscribe("*", (key) => {
  if (/^(ds\.|scaling\.|controls\.|shell$)/.test(key)) scheduleLayout();
});

fullscreen.init(stage, { orientationFor: () => (isDs && (dsCore === "Top/Bottom" || dsCore === "Bottom/Top") ? "portrait" : "landscape") });
fullscreen.on("change", (e) => {
  $("hud-fullscreen").title = e.detail.active ? "Leave full screen (F)" : "Full screen (F)";
  $("hud-fullscreen").setAttribute("aria-pressed", String(e.detail.active));
  scheduleLayout();
});

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea, dialog")) return;
  if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    fullscreen.toggle();
  } else if (e.key === "Escape") openPause();
});
game.addEventListener("dblclick", () => {
  if (started && !isTouch) fullscreen.toggle();
});

// ---------- leaving / backgrounding ----------

/** Back pauses, and Back again goes on. Leaving stays a choice made in Pause (ADR-0034). */
const guard = createBackGuard(() => {
  const open = document.querySelector("dialog[open]");
  if (!open) return void openPause();
  if (open.id !== "conflict") open.close(); // two saves: one has to be picked
});

// Registered before EmulatorJS loads, so these run before its own beforeunload "exit" handler.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    if (started && !sync.conflict) {
      const b = readSram(); // flush first, exactly as before the revamp
      if (b) sync.noteLocal(b);
      saveAway(b);
    }
    if (started && emu && !emu.paused) {
      emu.pause();
      pausedForBackground = true;
    }
  } else if (pausedForBackground) {
    pausedForBackground = false;
    if (sync.conflict || panel || leaving) return;
    // On a phone, coming back should not drop you into the action: Pause waits for your Resume.
    if (isTouch) return void openPause();
    placeSaved = false;
    emu.play();
  }
});
const unloadFlush = () => {
  if (started) sync?.flushOnUnload(readSram());
};
addEventListener("pagehide", unloadFlush);
addEventListener("beforeunload", unloadFlush);

// ---------- boot ----------

/** Load EmulatorJS and build its page parts. It downloads the core and the game only once started. */
function loadEmulator() {
  const defaults = { "virtual-gamepad": "disabled", lockMouse: "disabled" };
  if (isDs) {
    Object.assign(defaults, {
      melonds_touch_mode: "Touch",
      melonds_screen_layout: dsCore,
      melonds_screen_gap: "0",
      melonds_hybrid_small_screen: "Top",
    });
  }
  return new Promise((resolve, reject) => {
    Object.assign(window, {
      EJS_player: "#game",
      EJS_core: rom.core,
      EJS_gameUrl: rom.fileUrl,
      EJS_gameName: rom.title,
      EJS_pathtodata: rom.ejsPath, // versioned, immutable-cached EmulatorJS folder
      EJS_biosUrl: rom.bios ? rom.bios.url : "",
      EJS_color: getComputedStyle(document.documentElement).getPropertyValue("--c-accent").trim() || "#ff6a3d",
      EJS_backgroundColor: "#000",
      EJS_threads: !!rom.threads,
      EJS_language: "en-US",
      EJS_disableAutoLang: false, // loader.js only skips auto language detection when this is exactly false
      EJS_defaultOptions: defaults,
      // Every EmulatorJS menu button is off: Qikade's own panel has the ones worth keeping, netplay needs a
      // third-party server, "exit emulation" unmounts the save FS mid-session, and "import save file"
      // replaces the in-game save without asking. player.css hides the empty bar itself.
      EJS_Buttons: Object.fromEntries(
        ["playPause", "restart", "mute", "volumeSlider", "settings", "fullscreen", "saveState", "loadState", "gamepad", "cheat", "saveSavFiles", "loadSavFiles", "cacheManager", "exitEmulation", "netplay", "diskButton"].map((b) => [b, false]),
      ),
      EJS_ready: resolve,
      EJS_onGameStart: onGameStart,
      // EmulatorJS' own quick-save hotkeys end up in the cloud slots too.
      EJS_onSaveState: () => saveState(),
      EJS_onLoadState: () => openPause("saves"),
    });
    const s = document.createElement("script");
    s.src = `${rom.ejsPath}loader.js`;
    s.onerror = reject;
    document.body.append(s);
  });
}

let romBytes = null; // downloaded by preload(), handed to EmulatorJS once

function hookEmulator() {
  emu = window.EJS_emulator;
  emu.on("saveDatabaseLoaded", onSaveDatabaseLoaded);
  // The "Power on" click is a user gesture: the one moment we may enter fullscreen automatically.
  emu.on("start-clicked", () => {
    unlockAudio();
    if (settings.get("autoFullscreen")) fullscreen.enter();
  });
  // EmulatorJS downloads the game after the start click. We already have it, so give it that. It asks
  // with HEAD first, to see whether its own copy in IndexedDB is the same size (downloadRom).
  const download = emu.downloadFile.bind(emu);
  emu.downloadFile = (path, progress, notWithPath, opts) => {
    const headers = { "content-length": String(rom.size) };
    if (path !== rom.fileUrl) return download(path, progress, notWithPath, opts);
    if (opts.method === "HEAD") return Promise.resolve({ data: "", headers });
    const bytes = romBytes;
    romBytes = null;
    return bytes ? Promise.resolve({ data: bytes.buffer, headers }) : download(path, progress, notWithPath, opts);
  };
  const failed = emu.startGameError.bind(emu);
  emu.startGameError = (message) => {
    failed(message);
    fail("The game didn’t start", `${message}. Your saves are safe.`, retryBtn(() => location.reload()));
  };
}

/** Download the game into one buffer of its size: a disc can be 500 MB, too much for a phone to hold twice. */
async function fetchGame(onBytes) {
  const res = await fetch(rom.fileUrl, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(rom.size);
  let at = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, at); // throws when there is more than expected
    onBytes((at += value.length));
  }
  if (at !== bytes.length) throw new Error(`got ${at} of ${bytes.length} bytes`);
  return bytes;
}

/** The core's file name, worked out like downloadGameCore() in emulator.js does. */
async function coreUrl() {
  const core = emu.getCore();
  const report = await fetch(`${rom.ejsPath}cores/reports/${core}.json`).then((r) => r.json()).catch(() => ({}));
  const webgl2 = emu.supportsWebgl2 && (emu.requiresWebGL2(core) || (emu.webgl2Enabled ?? !!report.options?.defaultWebGL2));
  const threads = typeof SharedArrayBuffer === "function" && rom.threads;
  return `${rom.ejsPath}cores/${core}${threads ? "-thread" : ""}${webgl2 ? "" : "-legacy"}-wasm.data`;
}

/** Everything big, before "Power on": the game (unless EmulatorJS kept it) and the core. */
async function preload() {
  const total = rom.size;
  const startedAt = Date.now();
  let loaded = 0;
  const show = () => boot.show(Date.now() - startedAt > SLOW_MS ? "slow" : "load", { loaded, total });
  show();
  const tick = setInterval(show, 1000); // "slow" must also show when nothing arrives at all
  // Only a head start through the browser's cache: if it fails, EmulatorJS downloads the core itself.
  const core = coreUrl().then(fetch).then((res) => res.arrayBuffer()).catch(() => {});
  try {
    const kept = await emu.storage.rom.get(rom.fileUrl.split("/").pop()).catch(() => null);
    if (kept?.["content-length"] !== String(total)) {
      romBytes = await fetchGame((n) => {
        loaded = n;
        show();
      });
    }
    loaded = total;
    show();
    await core;
  } finally {
    clearInterval(tick);
  }
}

const retryBtn = (fn) => btn("Try again", fn, { ic: "scan", cls: "pri" });

function fail(title, text, ...actions) {
  boot.show("broken", { title, text, actions });
}

/** Load, and say so when the server can't be reached. */
async function loadGame() {
  try {
    if (!emu) {
      await loadEmulator();
      hookEmulator();
    }
    await preload();
  } catch (err) {
    console.warn("loading the game", err);
    return boot.show("server", { actions: [retryBtn(loadGame)] });
  }
  await showReady();
}

/** Everything is here. Say what the game starts with, and offer to go on where you stopped. */
async function showReady() {
  relayout();
  const local = initialSavedAt;
  const auto = saves?.auto;
  const power = (label, resumeAuto) => powerBtn(label, () => start(resumeAuto));
  if (status.state === "offline") {
    const text = initialSram ? `You can still play with the save on this device${local ? ` from ${when(local)}` : ""}. It uploads later.` : "You can still play. Saves stay on this device and upload later.";
    boot.show("offline", { text, actions: [power("Power on", false)] });
  } else if (auto && !(local > auto.updatedAt + 5000)) { // "Continue" would hide newer progress
    const from = deviceName(auto.deviceLabel);
    const picture = await slots.picture("auto");
    boot.show("ready", {
      text: `You stopped ${when(auto.updatedAt).replace("Today, ", "at ").replace("Yesterday, ", "yesterday at ")}${from ? ` on ${/^[AEIOU]/.test(from) ? "an" : "a"} ${from}` : ""}.`,
      picture: picture && URL.createObjectURL(picture),
      actions: [power("Continue", true), btn("Start at the title screen", () => start(false))],
    });
  } else {
    const text = initialSram ? `Your in-game save${local ? ` from ${when(local)}` : ""} is in.` : rom.hasSram || auto ? "Have fun." : "First time on this shelf. Have fun.";
    boot.show("ready", { text, actions: [power("Power on", false)] });
  }
  $("power").focus({ preventScroll: true });
  if (isTouch && !settings.get("hint.manual")) {
    settings.set("hint.manual", true);
    openManual();
  }
}

/** Inside the click: EmulatorJS' own (hidden) start button, so sound and full screen are allowed. */
function start(resumeAuto) {
  const state = resumeAuto && slots.bytes("auto");
  state && state.catch(() => {}); // handled below, once the game runs
  boot.show("start");
  if (state) {
    restoring = true;
    emu.on("start", async () => {
      try {
        const { bytes } = await state;
        await wait(10); // as EmulatorJS does with its own EJS_loadStateURL
        const note = await applyState(bytes);
        if (note) toast(`Back where you stopped.${note}`);
      } catch {
        toast("Your last session didn’t load, so this is the title screen.", { tone: "bad" });
      }
      restoring = false;
    });
  }
  game.querySelector(".ejs_start_button").click();
}

function maybeShowIosHint() {
  const ios = /iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
  if (!ios || standalone || settings.get("hint.ios")) return;
  const hint = el(
    "div",
    { class: "ios" },
    icon("share"),
    el("p", {}, el("b", {}, "Want it full screen?"), " Tap Share, then Add to Home Screen, and open Qikade from there."),
    iconBtn("Close", () => (settings.set("hint.ios", true), hint.remove()), "close"),
  );
  boot.node.append(hint);
}

function setRom(r) {
  rom = r;
  document.title = `${rom.title} · Qikade`;
  stage.dataset.system = rom.system;
  stage.style.cssText += accent(rom.system);
  boot.setRom(rom);
}

async function main() {
  const known = launchedRom(romId);
  if (known) boot.setRom(known); // no blank console while the server answers
  const unknown = () => fail("This game isn’t on the shelf", "It was removed from the server, or its system is switched off.");
  if (!/^[0-9a-f]{40}$/.test(romId)) return unknown();
  let me;
  try {
    [me, rom] = await Promise.all([getJson("/api/auth/me"), getJson(`/api/roms/${romId}`)]);
  } catch (err) {
    if (err?.status === 404) return unknown();
    return boot.show("server", { actions: [retryBtn(() => location.reload())] });
  }
  setRom(rom);
  isDs = rom.system === "nds";
  if (isDs) {
    const layout = dsLayoutChoice();
    dsCore = coreLayoutName(layout, layout !== "bigBottom" && settings.get("ds.swap"));
    dsDims = CORE_DIMS[dsCore];
    new DsTouch({ overlay: dsOverlay, canvas: () => game.querySelector("canvas"), layout: () => ({ core: dsCore, dims: dsDims }) });
  }
  if (isTouch) {
    controls = new Controls({
      root: $("controls"),
      system: rom.system,
      send: (id, value) => started && emu.gameManager.simulateInput(0, id, value),
    });
  }
  relayout();
  maybeShowIosHint();
  if (rom.biosRequired && !rom.bios) {
    return fail("This game needs one more file", `The shelf owner has to add a system file to data/bios/${rom.system}/ on the server. Trying again won’t help yet.`);
  }

  slots = new StateSlots({ romId: rom.id, deviceLabel: deviceLabel() });
  sync = new SramSync({ romId: rom.id, userId: me.id, deviceLabel: deviceLabel(), onStatus: setChip, resolveConflict, applyCloud });
  const listed = refreshSaves();
  initialSram = await sync.prepare();
  initialSavedAt = sync.pending?.savedAt ?? status.savedAt;
  await listed;
  await loadGame();
}

main();
