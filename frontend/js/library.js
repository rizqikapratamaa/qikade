// The library (ADR-0019): shelves of cartridges, or stacks of them lying flat. Everything is drawn from
// one answer of /api/library plus the settings on this device (sort, view, favourites).

import { day, deviceName, el, getJson, logout, postJson, when } from "./api.js";
import { fillIcons, icon } from "./art.js";
import { accent, cartBody } from "./carts.js";
import * as settings from "./settings.js";
import { systemUi } from "./systems.js";
import { openSettings } from "./settings-panel.js";
import { openManual } from "./manual.js";
import { toast } from "./toast.js";
import { sounds } from "./sounds.js";
import { btn, choice, iconBtn, select, sheet } from "./ui.js";
import { offerWayBack } from "./way-back.js";
import { launchCartridge, returnToShelf, installViewTransitionGuards } from "./transitions.js";
import "./zoom-guard.js";

settings.applyDocumentPrefs();
installViewTransitionGuards();
fillIcons();
offerWayBack();

const main = document.getElementById("library");
const jump = document.getElementById("jump");
const search = document.getElementById("search");
const searchBox = search.closest(".search");
const LINKS = ".cart, .resume, .spine";
const HOLD_MS = 450;

let me = null;
let data = { systems: [], roms: [] };
let rendered = false;

const query = () => search.value.trim().toLowerCase();
const isFavourite = (rom) => settings.get("favourites").includes(rom.id);
const behavior = () => (settings.reducedMotion() ? "auto" : "smooth");
const scan = (rom) => `${rom.title} ${rom.filename} ${systemUi(rom.system).tag}`.toLowerCase();
const collate = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function sorted() {
  const byName = (a, b) => collate.compare(a.title, b.title);
  const recent = settings.get("library.sort") === "recent";
  return [...data.roms].sort((a, b) => (recent && (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)) || byName(a, b));
}

// ---------- pieces ----------

function linkLabel(rom) {
  const parts = [rom.title, systemUi(rom.system).tag];
  if (rom.lastPlayedAt) parts.push(`played ${day(rom.lastPlayedAt)}`);
  if (rom.hasSram) parts.push("cloud save");
  if (isFavourite(rom)) parts.push("favourite");
  return parts.join(", ");
}

const link = (cls, rom, attrs, ...children) => el("a", { class: cls, href: `/play/${rom.id}`, "data-id": rom.id, "aria-label": linkLabel(rom), draggable: "false", style: accent(rom.system), ...attrs }, ...children);
const more = (rom) => iconBtn(`More about ${rom.title}`, () => turnOver(rom), "dots", { "data-more": rom.id });

/** A cartridge on its place on the shelf edge. Only a cover needs the title written below it. */
function item(rom) {
  return el(
    "span",
    { class: "item", role: "listitem" },
    link("cart", rom, {}, el("span", { class: "tilt" }, cartBody(rom), isFavourite(rom) ? el("span", { class: "sticker" }, icon("star")) : null)),
    el("span", { class: "edge" }, el("span", { class: "cap", "aria-hidden": "true" }, rom.coverUrl ? el("b", {}, rom.title) : null, rom.lastPlayedAt ? el("i", {}, day(rom.lastPlayedAt)) : null), more(rom)),
  );
}

/** The little screen at the front of Continue: the picture of where you stopped. */
function resumeTile(rom) {
  const img = el("img", { src: `/api/saves/${rom.id}/state/auto/thumb`, alt: "" });
  img.addEventListener("error", () => img.remove()); // saved before pictures were kept
  const at = el("i", {}, rom.lastPlayedAt ? day(rom.lastPlayedAt) : "");
  const a = link("resume", rom, { "aria-label": `Continue ${rom.title}` }, img, el("span", { class: "resume-go" }, icon("play"), "Continue"));
  getJson(`/api/saves/${rom.id}`)
    .then(({ saves }) => {
      const auto = saves.find((s) => s.kind === "state" && s.slot === "auto");
      if (!auto) return;
      const from = deviceName(auto.deviceLabel);
      at.textContent = [when(auto.updatedAt), from].filter(Boolean).join(", ");
      a.setAttribute("aria-label", `Continue ${rom.title}, ${when(auto.updatedAt)}${from ? `, from ${from}` : ""}`);
    })
    .catch(() => {}); // the day is there already
  return el("span", { class: "item", role: "listitem" }, a, el("span", { class: "edge" }, el("span", { class: "cap", "aria-hidden": "true" }, el("b", {}, rom.title), at), more(rom)));
}

function group(cls, id, name, count, arrows, body) {
  return el(
    "section",
    { class: cls, id: `on-${id}`, "aria-labelledby": `name-${id}` },
    el("div", { class: "shelf-head" }, el("h2", { class: "plate", id: `name-${id}` }, name), el("span", { class: "count" }, String(count)), arrows),
    body,
  );
}

function shelf(id, name, roms, first) {
  if (!roms.length && !first) return null;
  const row = el("div", { class: "shelf-row", role: "list" }, first, roms.map(item));
  const by = (dir) => () => row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: behavior() });
  const arrows = el("span", { class: "arrows" }, iconBtn(`Scroll ${name} left`, by(-1), "back"), iconBtn(`Scroll ${name} right`, by(1), "next"));
  return group("shelf", id, name, roms.length + (first ? 1 : 0), arrows, row);
}

function stack(id, name, roms) {
  if (!roms.length) return null;
  const spine = (rom) =>
    el(
      "span",
      { class: "spine-row", role: "listitem" },
      link("spine", rom, { "data-shape": systemUi(rom.system).shape }, el("span", { class: "spine-label" }, el("b", {}, rom.title), isFavourite(rom) ? icon("star") : null, el("i", {}, rom.lastPlayedAt ? day(rom.lastPlayedAt) : ""))),
      more(rom),
    );
  return group("stack", id, name, roms.length, null, el("div", { class: "stack-grid", role: "list" }, roms.map(spine)));
}

const bareRow = () => el("div", { class: "shelf-row", "aria-hidden": "true" }, el("span", { class: "item" }, el("span", { class: "edge" })));

/** Bare shelves with a message on the first: nothing here yet, no match, or no server. */
function notice(title, text, action, cls = "") {
  jump.hidden = true;
  main.removeAttribute("aria-busy");
  main.replaceChildren(
    el("section", { class: `shelf bare ${cls}` }, el("div", { class: "note" }, el("h2", {}, title), el("p", {}, text), action), bareRow()),
    ...Array.from({ length: 3 }, () => el("section", { class: "shelf bare-more", "aria-hidden": "true" }, bareRow())),
  );
}

// ---------- the page ----------

function render() {
  const q = query();
  search.placeholder = `Search ${data.roms.length} games`;
  if (!data.roms.length) {
    const text = ["Copy a game into ", el("code", {}, "data/roms/gba/"), " on the server, or the folder for its system. It shows up here a few seconds later."];
    return notice("Your shelf is empty", text, me?.isAdmin ? btn("Scan again", rescan, { ic: "scan" }) : null);
  }
  const found = sorted().filter((r) => !q || scan(r).includes(q));
  if (!found.length) {
    const clear = () => {
      search.value = "";
      render();
      search.focus();
    };
    return notice(`No game called “${search.value.trim()}”`, "Check the spelling, or search by system, like GBA.", btn("Clear search", clear));
  }

  const stacked = settings.get("library.view") === "stack";
  const draw = stacked ? stack : shelf;
  const favourites = found.filter(isFavourite);
  const systems = data.systems.map((s) => [s.id, systemUi(s.id).tag, found.filter((r) => r.system === s.id)]);
  const parts = [];
  if (q) parts.push(el("p", { class: "found", role: "status" }, `${found.length} found`));
  else if (!stacked) {
    const recent = found.filter((r) => r.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 8);
    const resume = recent[0]?.stateSlots.includes("auto") ? resumeTile(recent.shift()) : null;
    parts.push(shelf("now", "Continue", recent, resume));
  }
  if (!q) parts.push(draw("fav", "Favourites", favourites));
  parts.push(...systems.map(([id, tag, roms]) => draw(id, tag, roms)));
  main.replaceChildren(...parts.filter(Boolean));
  main.removeAttribute("aria-busy");

  const jumps = [...(q ? [] : [["fav", "Favourites", favourites]]), ...systems].filter(([, , roms]) => roms.length);
  jump.hidden = false;
  jump.replaceChildren(
    ...jumps.map(([id, name, roms]) =>
      el(
        "button",
        { type: "button", style: id === "fav" ? "" : accent(id), onclick: () => document.getElementById(`on-${id}`).scrollIntoView({ block: "start", behavior: behavior() }) },
        id === "fav" ? icon("star") : el("i"),
        name,
        el("small", {}, String(roms.length)),
      ),
    ),
  );
  rendered = true;
}

let retry = 0;
async function load() {
  clearTimeout(retry);
  try {
    [me, data] = await Promise.all([getJson("/api/auth/me"), getJson("/api/library")]);
  } catch {
    retry = setTimeout(load, 5000);
    if (rendered) return void toast("Can’t reach the shelf. Trying again.", { tone: "bad" });
    if (main.querySelector(".offline")) return; // already said, keep the focus where it is
    notice("Can’t reach the shelf", "The server isn’t answering. Check your connection. We try again every 5 seconds.", btn("Try now", load, { ic: "scan", cls: "pri" }), "offline");
    main.querySelector(".note").setAttribute("role", "alert");
    return;
  }
  render();
  const from = new URLSearchParams(location.search).get("from");
  if (from) {
    history.replaceState(null, "", "/");
    returnToShelf(shelfLink(from));
  }
}

/** The game's own place, not the copy on Continue or Favourites. */
const shelfLink = (id) => [...main.querySelectorAll(`:is(.cart, .spine)[data-id="${CSS.escape(id)}"]`)].pop();

async function rescan() {
  try {
    const r = await postJson("/api/admin/rescan", {});
    toast(r.added || r.updated || r.removed ? `Scan done. ${r.added} added, ${r.updated} updated, ${r.removed} removed.` : "Scan done. No new games.");
    await load();
  } catch {
    toast("The scan didn’t work. Try again in a moment.", { tone: "bad" });
  }
}

// ---------- turn a cartridge over, and the account menu ----------

function launch(from, rom) {
  sounds.tick();
  const { id, title, system, coverUrl } = rom;
  launchCartridge(from, { id, title, system, coverUrl }, `/play/${id}`, () => {
    sounds.insert();
    setTimeout(sounds.power, 160);
  });
}

function turnOver(rom) {
  if (document.querySelector("dialog[open]")) return;
  const ui = systemUi(rom.system);
  const size = rom.size < 1048576 ? `${Math.round(rom.size / 1024)} KB` : `${Math.round(rom.size / 1048576)} MB`;
  const slots = rom.stateSlots.filter((s) => s !== "auto").slice(0, 4);
  const played = rom.lastPlayedAt ? `played ${day(rom.lastPlayedAt).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}` : "not played yet";
  const label = () => (isFavourite(rom) ? "Remove from Favourites" : "Add to Favourites");
  const favourite = btn(label(), () => {
    const list = settings.get("favourites");
    settings.set("favourites", isFavourite(rom) ? list.filter((id) => id !== rom.id) : [...list, rom.id]);
    favourite.lastChild.textContent = label();
  }, { ic: "star" });
  const play = btn("Play", () => {
    d.close();
    launch(shelfLink(rom.id), rom);
  }, { ic: "play", cls: "pri" });
  const d = sheet(
    { class: "sheet turn", "aria-label": rom.title, style: accent(rom.system) },
    el("div", { class: "turn-cart" }, cartBody(rom)),
    el(
      "div",
      { class: "turn-t" },
      el("h2", {}, rom.title),
      el("p", {}, [ui.tag, size, played].join(", ")),
      rom.hasSram ? el("p", { class: "ok" }, icon("check"), "In-game save in the cloud") : null,
      slots.length
        ? el("div", { class: "mini" }, slots.map((n) => {
            const img = el("img", { src: `/api/saves/${rom.id}/state/${n}/thumb`, alt: `Slot ${n}` });
            img.addEventListener("error", () => img.remove());
            return img;
          }))
        : null,
    ),
    el("div", { class: "acts" }, play, favourite, btn("Close", () => d.close())),
  );
  // Back to the cartridge's dots. The shelves were redrawn if the favourite changed, and the button that
  // opened this with them; and WebKit gives a clicked button no focus, so it hands focus back to the shelves.
  d.addEventListener("close", () => [document.body, main].includes(document.activeElement) && main.querySelector(`[data-more="${CSS.escape(rom.id)}"]`)?.focus({ preventScroll: true }));
}

document.getElementById("account").addEventListener("click", () => {
  const entry = (label, ic, fn, cls = "") => el("button", { type: "button", class: cls, onclick: () => (d.close(), fn()) }, icon(ic), label);
  const recent = settings.get("library.sort") === "recent";
  const d = sheet(
    { class: "menu", "aria-label": "Account and settings" },
    el("p", { class: "who" }, icon("user"), el("span", {}, "Signed in as ", el("b", {}, me?.username ?? "…"))),
    entry(recent ? "Sort A to Z" : "Sort by last played", "sort", () => settings.set("library.sort", recent ? "az" : "recent"), "only-s"),
    entry("Settings", "gear", openSettings),
    entry("The manual", "book", openManual),
    me?.isAdmin && entry("Scan for new games", "scan", rescan),
    entry("Sign out", "exit", logout),
  );
});

// ---------- search, sort, view ----------

const actions = document.getElementById("top-actions");
actions.prepend(
  iconBtn("Search", () => {
    const open = searchBox.classList.toggle("is-open");
    if (open) search.focus();
    else if (search.value) ((search.value = ""), render());
  }, "search", { cls: "only-s" }),
  el("label", { class: "sort" }, select("library.sort", "Sort by", [["az", "A to Z"], ["recent", "Last played"]])),
  choice({
    cls: "seg icons",
    label: "View",
    value: settings.get("library.view"),
    options: [["shelf", "Shelves"], ["stack", "Stacks"]].map(([v, t]) => [v, icon(v), { "aria-label": t, title: t }]),
    pick: (v) => settings.set("library.view", v),
  }),
);
for (const key of ["library.sort", "library.view", "favourites"]) {
  settings.subscribe(key, () => {
    const sort = actions.querySelector(".sort select");
    sort.value = settings.get("library.sort"); // also changed from the menu
    if (rendered) render();
  });
}
search.addEventListener("input", () => rendered && render());
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !e.target.closest?.("input, select, dialog")) {
    e.preventDefault();
    searchBox.classList.add("is-open");
    search.focus();
  }
});

// ---------- cartridges: keys, tilt, press and hold, launch ----------

/** Arrow keys: along a shelf or stack, and to the nearest cartridge on the next one. */
main.addEventListener("keydown", (e) => {
  const from = e.target.closest?.(LINKS);
  if (!from || !e.key.startsWith("Arrow")) return;
  let next;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    const row = [...from.closest("[role=list]").querySelectorAll(LINKS)];
    next = row[row.indexOf(from) + (e.key === "ArrowRight" ? 1 : -1)];
  } else {
    const down = e.key === "ArrowDown" ? 1 : -1;
    const at = from.getBoundingClientRect();
    let best = Infinity;
    for (const l of main.querySelectorAll(LINKS)) {
      const r = l.getBoundingClientRect();
      const away = (r.bottom - at.bottom) * down;
      const score = away * 10_000 + Math.abs(r.left - at.left); // the closest row first, then the closest in it
      if (away > 20 && score < best) [best, next] = [score, l];
    }
  }
  if (!next) return;
  e.preventDefault();
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest", inline: "nearest" });
});

// Pointer tilt: one style write per frame, transform only, mouse only.
let tiltFrame = 0;
main.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || tiltFrame || settings.reducedMotion()) return;
  const cart = e.target.closest?.(".cart");
  if (!cart) return;
  tiltFrame = requestAnimationFrame(() => {
    tiltFrame = 0;
    const r = cart.getBoundingClientRect();
    cart.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width - 0.5) * 14).toFixed(1)}deg`);
    cart.style.setProperty("--rx", `${(-((e.clientY - r.top) / r.height - 0.5) * 10).toFixed(1)}deg`);
  });
});

// Press and hold, or the right mouse button, turns a cartridge over; the dots button does the same.
const romOf = (node) => data.roms.find((r) => r.id === node?.dataset.id);
let hold = 0;
let held = false;
let downAt = null;
main.addEventListener("pointerdown", (e) => {
  held = false;
  const rom = romOf(e.target.closest?.(LINKS));
  if (!rom || e.pointerType === "mouse") return;
  downAt = e;
  hold = setTimeout(() => {
    held = true;
    turnOver(rom);
  }, HOLD_MS);
});
main.addEventListener("pointermove", (e) => {
  if (hold && downAt && Math.hypot(e.clientX - downAt.clientX, e.clientY - downAt.clientY) > 10) clearTimeout(hold);
});
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => clearTimeout(hold));
main.addEventListener("contextmenu", (e) => {
  const rom = romOf(e.target.closest?.(LINKS));
  if (!rom) return;
  e.preventDefault();
  clearTimeout(hold);
  held = e.pointerType !== "mouse"; // the finger is still down; lifting it must not start the game
  turnOver(rom);
});

// Launch on click or Enter. Modified clicks keep normal link behaviour.
main.addEventListener("click", (e) => {
  const a = e.target.closest?.(LINKS);
  if (!a) return;
  if (held) return e.preventDefault();
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  launch(a, romOf(a));
});

// Back from a game through the browser's own back button: the page may be a stored copy.
addEventListener("pageshow", (e) => e.persisted && load());

load();
