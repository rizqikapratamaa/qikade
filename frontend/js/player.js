// Player page: fetch the user's cloud SRAM, decide what to boot with, start EmulatorJS with that
// save already in its virtual filesystem, then keep the SRAM and save states synced.
//
// EmulatorJS 4.2.3 integration points used (all from its loader.js / emulator.js):
//   EJS_player, EJS_core, EJS_gameUrl, EJS_pathtodata, EJS_biosUrl, EJS_gameName, EJS_Buttons,
//   EJS_ready, EJS_onGameStart, EJS_onSaveState, EJS_onLoadState,
//   emulator.on("saveDatabaseLoaded", FS)  -> fires after /data/saves is mounted, before the core boots
//   gameManager.getSaveFilePath() / getSaveFile() / loadSaveFiles() / getState() / loadState() / restart()

import { getJson, request, el } from "./api.js";
import { SramSync } from "./sync.js";

const romId = decodeURIComponent(location.pathname.split("/").pop() || "");
const chip = document.getElementById("sync-chip");
const overlay = document.getElementById("boot-overlay");
const overlayText = document.getElementById("boot-text");
const menuBtn = document.getElementById("menu-button");
const menu = document.getElementById("menu");
const slotSelect = document.getElementById("slot");
const POLL_MS = 10_000;

let rom;
let emu = null; // window.EJS_emulator once ready
let sync;
let started = false;
let autoEtag = null;
let injectedPath = null;
let initialSram = null;

// ---------- status chip ----------

function setChip(state, detail) {
  chip.dataset.state = state;
  const time = (ms) => new Date(ms || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  chip.textContent =
    {
      idle: "No cloud save yet",
      synced: `Synced ${time(detail)} ✓`,
      saving: "Saving…",
      offline: "Offline, will retry",
      conflict: "Conflict",
      error: detail || "Sync error",
    }[state] || state;
  chip.title = state === "synced" ? "In-game save is stored on the server" : chip.textContent;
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

// ---------- conflict dialog ----------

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

// ---------- emulator save file plumbing ----------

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
  // Any copy EmulatorJS' own IndexedDB already holds for this game, in whatever folder.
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
  // Overwrite whatever EmulatorJS' own IndexedDB copy holds for this game (it may be stale, or another
  // user's on a shared browser) with the save we decided on. Removing it when we have none is safe: any
  // unsynced bytes of ours live in Qikade's own IndexedDB store.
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
  overlay.hidden = true;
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
    // First run of this core in this browser: the save folder was unknown before boot.
    // Put the save where the core actually looks, reload it into the core and reset the game.
    console.info("qikade: injecting save at", actual);
    writeFsFile(gm.FS, actual, initialSram);
    if (initialSram) {
      gm.loadSaveFiles();
      gm.restart();
    }
  }
  request(`/api/roms/${rom.id}/played`, { method: "POST" }).catch(() => {});
  setInterval(() => {
    if (!sync.conflict) {
      const b = readSram();
      if (b) sync.noteLocal(b);
    }
  }, POLL_MS);
  if (rom.autosaveStateSeconds > 0) setInterval(autosaveState, rom.autosaveStateSeconds * 1000);
  updateMenu();
}

// ---------- save states ----------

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

// ---------- menu ----------

async function updateMenu() {
  const slot = slotSelect.value;
  document.getElementById("save-state").textContent = `Save state to cloud (slot ${slot})`;
  document.getElementById("load-state").textContent = `Load state from cloud (slot ${slot})`;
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
  if (open) updateMenu();
}

menuBtn.addEventListener("click", () => toggleMenu());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) toggleMenu(false);
});
slotSelect.addEventListener("change", () => {
  try {
    emu?.changeSettingOption?.("save-state-slot", slotSelect.value);
  } catch {
    /* settings menu not built yet */
  }
  updateMenu();
});
document.getElementById("save-state").addEventListener("click", () => {
  toggleMenu(false);
  saveStateToCloud(slotSelect.value);
});
document.getElementById("load-state").addEventListener("click", () => {
  toggleMenu(false);
  loadStateFromCloud(slotSelect.value);
});
document.getElementById("resume").addEventListener("click", () => {
  toggleMenu(false);
  loadStateFromCloud("auto");
});
document.getElementById("sync-now").addEventListener("click", () => {
  if (started) {
    const b = readSram();
    if (b) sync.noteLocal(b);
  }
  sync.kick();
  toggleMenu(false);
});

// ---------- flush on leave ----------

// Registered before EmulatorJS loads, so these run before its own beforeunload "exit" handler
// unmounts the save filesystem.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && started && !sync.conflict) {
    const b = readSram();
    if (b) sync.noteLocal(b);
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
  Object.assign(window, {
    EJS_player: "#game",
    EJS_core: rom.core,
    EJS_gameUrl: rom.fileUrl,
    EJS_gameName: rom.title,
    EJS_pathtodata: "/vendor/emulatorjs/data/",
    EJS_biosUrl: rom.bios ? rom.bios.url : "",
    EJS_color: "#8b7bff",
    EJS_backgroundColor: "#0b0d12",
    EJS_threads: !!rom.threads,
    EJS_language: "en-US",
    EJS_disableAutoLang: false, // loader.js only skips auto language detection when this is exactly false
    // No netplay (third-party server) and no "exit emulation" (unmounts the save FS mid-session).
    EJS_Buttons: { netplay: false, exitEmulation: false },
    EJS_ready() {
      emu = window.EJS_emulator;
      emu.on("saveDatabaseLoaded", onSaveDatabaseLoaded);
      overlay.hidden = true;
    },
    EJS_onGameStart: onGameStart,
    // EmulatorJS' own Save/Load State buttons go to the cloud slot selected in its settings.
    EJS_onSaveState() {
      saveStateToCloud(emuSlot());
    },
    EJS_onLoadState() {
      loadStateFromCloud(emuSlot());
    },
  });
  const s = document.createElement("script");
  s.src = "/vendor/emulatorjs/data/loader.js";
  s.onerror = () => fail("EmulatorJS is missing on the server (run scripts/fetch-emulatorjs.sh).");
  document.body.append(s);
}

function fail(text) {
  overlay.hidden = false;
  overlay.classList.add("error");
  overlayText.textContent = text;
}

async function main() {
  if (!/^[0-9a-f]{40}$/.test(romId)) return fail("Unknown game.");
  let me;
  try {
    [me, rom] = await Promise.all([getJson("/api/auth/me"), getJson(`/api/roms/${romId}`)]);
  } catch (err) {
    return fail(err?.status === 404 ? "This game is not in the library (or its system is disabled)." : "Could not reach the server.");
  }
  document.title = `${rom.title} · Qikade`;
  document.getElementById("game-title").textContent = rom.title;
  if (rom.biosRequired && !rom.bios) {
    return fail(`${rom.systemLabel} needs a BIOS file in data/bios/${rom.system}/ on the server.`);
  }

  sync = new SramSync({ romId: rom.id, userId: me.id, deviceLabel: deviceLabel(), onStatus: setChip, resolveConflict, applyCloud });
  overlayText.textContent = "Checking cloud save…";
  initialSram = await sync.prepare();
  bootEmulator();
}

main();
