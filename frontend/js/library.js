import { getJson, postJson, logout, el, timeAgo } from "./api.js";

const SYSTEM_HUE = { gba: 265, gb: 95, gbc: 175, nes: 0, snes: 285, genesis: 215, nds: 200, n64: 140, psx: 230 };

const main = document.getElementById("library");
const search = document.getElementById("search");
const status = document.getElementById("library-status");
document.getElementById("logout").addEventListener("click", logout);

let data = { systems: [], roms: [] };

function initials(title) {
  const words = title.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
}

function card(rom) {
  const hue = SYSTEM_HUE[rom.system] ?? 220;
  const badges = [];
  if (rom.hasSram) badges.push(el("span", { class: "badge badge-cloud", title: "Cloud save" }, "☁ Save"));
  if (rom.stateSlots.length) badges.push(el("span", { class: "badge", title: `States: ${rom.stateSlots.join(", ")}` }, `${rom.stateSlots.length} state${rom.stateSlots.length > 1 ? "s" : ""}`));
  return el(
    "a",
    { class: "card", href: `/play/${rom.id}`, style: `--hue:${hue}` },
    el("div", { class: "card-art", "aria-hidden": "true" }, el("span", {}, initials(rom.title))),
    el(
      "div",
      { class: "card-body" },
      el("div", { class: "card-title" }, rom.title),
      el("div", { class: "card-meta" }, rom.systemLabel, rom.lastPlayedAt ? ` · ${timeAgo(rom.lastPlayedAt)}` : ""),
      badges.length ? el("div", { class: "badges" }, badges) : null,
    ),
  );
}

function render() {
  const q = search.value.trim().toLowerCase();
  const roms = q ? data.roms.filter((r) => r.title.toLowerCase().includes(q) || r.filename.toLowerCase().includes(q)) : data.roms;
  main.replaceChildren();

  if (!data.roms.length) {
    main.append(
      el(
        "div",
        { class: "empty" },
        el("h2", {}, "No games yet"),
        el("p", {}, "Copy ROMs to ", el("code", {}, "data/roms/<system>/"), " on the server. New files are picked up automatically, or an admin can trigger a rescan."),
      ),
    );
    return;
  }

  const recent = q ? [] : data.roms.filter((r) => r.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 6);
  if (recent.length) {
    main.append(el("section", { class: "shelf" }, el("h2", {}, "Continue"), el("div", { class: "grid grid-continue" }, recent.map(card))));
  }
  for (const sys of data.systems) {
    const list = roms.filter((r) => r.system === sys.id);
    if (!list.length) continue;
    main.append(el("section", { class: "shelf" }, el("h2", {}, sys.label, el("span", { class: "count" }, String(list.length))), el("div", { class: "grid" }, list.map(card))));
  }
  if (q && !roms.length) main.append(el("p", { class: "empty" }, `Nothing matches “${search.value}”.`));
}

search.addEventListener("input", render);
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== search) {
    e.preventDefault();
    search.focus();
  }
});

async function load() {
  try {
    const [me, lib] = await Promise.all([getJson("/api/auth/me"), getJson("/api/library")]);
    document.getElementById("whoami").textContent = me.username;
    if (me.isAdmin) document.getElementById("rescan").hidden = false;
    data = lib;
    status.textContent = "";
    render();
  } catch (err) {
    status.textContent = "Could not load the library. Retrying…";
    setTimeout(load, 5000);
  }
}

document.getElementById("rescan").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  status.textContent = "Scanning…";
  try {
    const r = await postJson("/api/admin/rescan", {});
    status.textContent = `Scan done: ${r.added} added, ${r.updated} updated, ${r.removed} removed.`;
    await load();
  } catch {
    status.textContent = "Rescan failed.";
  } finally {
    btn.disabled = false;
  }
});

load();
