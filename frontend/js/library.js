import { getJson, postJson, logout, el, timeAgo } from "./api.js";
import { applyDocumentPrefs, reducedMotion } from "./settings.js";
import { systemUi } from "./systems.js";
import { openSettings } from "./settings-panel.js";
import { toast } from "./toast.js";
import { sounds } from "./sounds.js";
import { launchCartridge, returnToShelf, installViewTransitionGuards } from "./transitions.js";
import "./zoom-guard.js";

applyDocumentPrefs();
installViewTransitionGuards();

const main = document.getElementById("library");
const search = document.getElementById("search");
document.getElementById("logout").addEventListener("click", logout);
document.getElementById("open-settings").addEventListener("click", openSettings);

let data = { systems: [], roms: [] };
let rendered = false;

function cartLabel(rom) {
  const parts = [rom.title, systemUi(rom.system).tag];
  if (rom.hasSram) parts.push("cloud save");
  if (rom.stateSlots.length) parts.push(`${rom.stateSlots.length} save state${rom.stateSlots.length > 1 ? "s" : ""}`);
  if (rom.lastPlayedAt) parts.push(`played ${timeAgo(rom.lastPlayedAt)}`);
  return parts.join(", ");
}

/** Cover art; once loaded, its aspect ratio sizes the label window (see .cart-label.has-cover). */
function coverImg(src) {
  const img = el("img", { class: "cart-cover", src, alt: "", loading: "lazy", decoding: "async", draggable: "false" });
  const fit = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ratio = Math.min(2, Math.max(0.5, img.naturalWidth / img.naturalHeight));
    img.parentElement?.style.setProperty("--cov", ratio.toFixed(3));
  };
  img.addEventListener("load", fit, { once: true });
  return img;
}

function cart(rom, index) {
  const ui = systemUi(rom.system);
  const meta = [];
  if (rom.hasSram) meta.push(el("span", { class: "led" }, "Cloud save"));
  if (rom.stateSlots.length) meta.push(el("span", {}, `${rom.stateSlots.length} state${rom.stateSlots.length > 1 ? "s" : ""}`));
  if (!meta.length && rom.lastPlayedAt) meta.push(el("span", {}, timeAgo(rom.lastPlayedAt)));
  const a = el(
    "a",
    { class: `cart${rom.coverUrl ? " has-caption" : ""}`, href: `/play/${rom.id}`, "data-id": rom.id, "aria-label": cartLabel(rom), style: `--i:${index}; --accent: var(--sys-${rom.system}, var(--c-muted))` },
    el("span", { class: "cart-shadow", "aria-hidden": "true" }),
    el(
      "span",
      { class: "cart-tilt", "aria-hidden": "true" },
      el(
        "span",
        { class: "cart-body", "data-shape": ui.shape },
        el(
          "span",
          { class: `cart-label${rom.coverUrl ? " has-cover" : ""}` },
          rom.coverUrl ? coverImg(rom.coverUrl) : null,
          el("span", { class: "cart-tag" }, ui.tag),
          el("span", { class: "cart-title" }, rom.title),
        ),
      ),
    ),
    rom.coverUrl ? el("span", { class: "cart-caption", "aria-hidden": "true" }, rom.title) : null,
    el("span", { class: "cart-meta", "aria-hidden": "true" }, meta),
  );
  a.dataset.search = `${rom.title} ${rom.filename} ${ui.tag}`.toLowerCase();
  return a;
}

function shelf(title, roms, { cls = "", startIndex = 0 } = {}) {
  const id = `shelf-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return el(
    "section",
    { class: `shelf ${cls}`, "aria-labelledby": id },
    el("div", { class: "shelf-head" }, el("h2", { id }, title), el("span", { class: "count" }, `${roms.length} cartridge${roms.length === 1 ? "" : "s"}`)),
    el("div", { class: "shelf-row", role: "list" }, roms.map((r, i) => {
      const c = cart(r, startIndex + i);
      c.setAttribute("role", "listitem");
      return c;
    })),
    el("div", { class: "plank", "aria-hidden": "true" }),
  );
}

function emptyState() {
  return el(
    "div",
    { class: "empty" },
    el("span", { class: "cart-body", "data-shape": "block", "aria-hidden": "true" }),
    el("h2", {}, "The shelf is empty."),
    el("p", {}, "Drop a ROM in ", el("code", {}, "data/roms/<system>/"), " on the server. It shows up here a few seconds later."),
  );
}

function render() {
  main.replaceChildren();
  main.removeAttribute("aria-busy");
  if (!data.roms.length) {
    main.append(emptyState());
    return;
  }
  let i = 0;
  const recent = data.roms.filter((r) => r.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 8);
  if (recent.length) {
    main.append(shelf("Continue", recent, { cls: "shelf-continue", startIndex: i }));
    i += recent.length;
  }
  for (const sys of data.systems) {
    const list = data.roms.filter((r) => r.system === sys.id);
    if (!list.length) continue;
    main.append(shelf(systemUi(sys.id).tag, list, { startIndex: i }));
    i += list.length;
  }
  main.append(el("p", { class: "empty no-results", hidden: true }, "No cartridge matches that search."));
  if (!rendered && !reducedMotion()) {
    main.classList.add("is-entering");
    setTimeout(() => main.classList.remove("is-entering"), 1200);
  }
  rendered = true;
}

function applySearch() {
  const q = search.value.trim().toLowerCase();
  let any = false;
  for (const s of main.querySelectorAll(".shelf")) {
    let visible = 0;
    for (const c of s.querySelectorAll(".cart")) {
      const show = !q || c.dataset.search.includes(q);
      c.hidden = !show;
      if (show) visible++;
    }
    s.hidden = visible === 0;
    if (visible) any = true;
  }
  const none = main.querySelector(".no-results");
  if (none) none.hidden = any;
}
search.addEventListener("input", applySearch);
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== search && !e.target.closest?.("dialog")) {
    e.preventDefault();
    search.focus();
  }
});

// Arrow keys move between cartridges on a shelf, and between shelves with up/down.
main.addEventListener("keydown", (e) => {
  const current = e.target.closest?.(".cart");
  if (!current) return;
  const carts = [...current.parentElement.querySelectorAll(".cart:not([hidden])")];
  const shelves = [...main.querySelectorAll(".shelf:not([hidden])")];
  let next = null;
  if (e.key === "ArrowRight") next = carts[carts.indexOf(current) + 1];
  else if (e.key === "ArrowLeft") next = carts[carts.indexOf(current) - 1];
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const s = shelves[shelves.indexOf(current.closest(".shelf")) + (e.key === "ArrowDown" ? 1 : -1)];
    next = s?.querySelector(".cart:not([hidden])");
  }
  if (next) {
    e.preventDefault();
    next.focus();
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
});

// Pointer tilt: throttled to one style write per frame, transform-only, mouse/pen with hover only.
let tiltFrame = 0;
let tiltTarget = null;
let tiltEvent = null;
const canHover = matchMedia("(hover: hover)").matches;
main.addEventListener("pointermove", (e) => {
  if (!canHover || reducedMotion() || e.pointerType === "touch") return;
  tiltTarget = e.target.closest?.(".cart");
  tiltEvent = e;
  if (!tiltFrame) {
    tiltFrame = requestAnimationFrame(() => {
      tiltFrame = 0;
      if (!tiltTarget) return;
      const r = tiltTarget.getBoundingClientRect();
      const px = (tiltEvent.clientX - r.left) / r.width - 0.5;
      const py = (tiltEvent.clientY - r.top) / r.height - 0.5;
      tiltTarget.style.setProperty("--ry", `${(px * 16).toFixed(2)}deg`);
      tiltTarget.style.setProperty("--rx", `${(-py * 12).toFixed(2)}deg`);
    });
  }
});
main.addEventListener("pointerout", (e) => {
  const c = e.target.closest?.(".cart");
  if (c && !c.contains(e.relatedTarget)) {
    c.style.removeProperty("--rx");
    c.style.removeProperty("--ry");
  }
});

// Launch sequence on activation (click, Enter). Modified clicks keep normal link behaviour.
main.addEventListener("click", (e) => {
  const c = e.target.closest?.(".cart");
  if (!c || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  sounds.tick();
  launchCartridge(c, c.getAttribute("href"), () => {
    sounds.insert();
    setTimeout(sounds.power, 160);
  });
});

async function load() {
  try {
    const [me, lib] = await Promise.all([getJson("/api/auth/me"), getJson("/api/library")]);
    document.getElementById("whoami").textContent = me.username;
    if (me.isAdmin) document.getElementById("rescan").hidden = false;
    data = lib;
    render();
    applySearch();
    const from = new URLSearchParams(location.search).get("from");
    if (from) {
      history.replaceState(null, "", "/");
      returnToShelf(main.querySelector(`.cart[data-id="${CSS.escape(from)}"]`));
    }
  } catch {
    toast("Could not load the shelf. Retrying…", { type: "warn" });
    setTimeout(load, 5000);
  }
}

document.getElementById("rescan").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const r = await postJson("/api/admin/rescan", {});
    toast(`Scan done: ${r.added} added, ${r.updated} updated, ${r.removed} removed.`, { type: "ok" });
    rendered = true;
    await load();
  } catch {
    toast("Rescan failed.", { type: "error" });
  } finally {
    btn.disabled = false;
  }
});

load();
