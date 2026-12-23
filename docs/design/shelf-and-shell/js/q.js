// Qikade redesign prototype: one vanilla module that draws every screen from a small state object.
// The mockups on the review page and the clickable prototype are the same code, so they cannot drift.
// In production each screen stays its own page (login, library, player) and these views map onto
// login.js, library.js, player.js, hud.js, controls.js and settings-panel.js.

import { ic, MARK, labelArt, draw, drawMap, shot, LAMPS } from "./art.js";
import { SYSTEMS, GAMES, game, NOW, PLAYED, FAVS, SLOTS, when, day } from "./data.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const accent = (g) => `--accent:var(--sys-${g.sys})`;
export const cartBody = (g, extra = "") => {
  const ui = SYSTEMS[g.sys];
  const cov = g.cover ? `<img src="${shot(g, 260, g.cover < 1 ? 108 : 150, Math.round((g.cover < 1 ? 108 : 150) / g.cover))}" alt="">` : labelArt(g.seed);
  return `<span class="cart-body" data-shape="${ui.shape}" style="${g.cover ? `--cov:${g.cover}` : ""}"><span class="cart-label ${g.cover ? "has-cover" : ""}">${cov}<span class="cart-tag">${ui.tag}</span>${g.cover ? "" : `<span class="cart-title">${g.title}</span>`}</span>${extra}</span>`;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SYNC = {
  synced: ["Saved", "check", "Your in-game save is in the cloud."],
  saving: ["Saving", "cloud", "Sending your in-game save to the cloud."],
  idle: ["No save", "", "Save inside the game and it goes to the cloud by itself."],
  offline: ["Offline", "swap", "Your save is safe on this device. It uploads when you are back online."],
  conflict: ["Two saves", "alert", "Two devices saved this game. Pick one to go on."],
  error: ["Not saved", "alert", "The cloud refused this save. It is still on this device."],
};
const DEFAULTS = {
  screen: "library", login: "idle", lib: { view: "shelf", sort: "az", q: "", status: "ok", search: false },
  gid: "gba-0", boot: { phase: "ready", pct: 1 }, over: null, toast: null,
  sync: "synced", syncAt: NOW - 2 * 6e4, ff: false, mute: false, hud: true, kept: 0, tips: false,
  set: { theme: "dark", motion: "system", sounds: false, full: true, ffx: "2", filter: "off", scale: "fit", layout: "auto", swap: false, size: 1, opacity: 85, lefty: false, haptics: true, shell: "theme" },
};

export function mount(root, opts = {}) {
  const s = { ...structuredClone(DEFAULTS), ...opts.state, set: { ...DEFAULTS.set, ...opts.state?.set }, lib: { ...DEFAULTS.lib, ...opts.state?.lib }, boot: { ...DEFAULTS.boot, ...opts.state?.boot } };
  s.slots = structuredClone(opts.state?.slots || SLOTS);
  s.favs = new Set(FAVS);
  s.pos = { x: s.x ?? 520, y: 0, vy: 0 };
  const live = !!opts.live;
  const step = (n) => opts.onStep?.(n);
  let W = 0, H = 0, touch = !!opts.touch, L = null, raf = 0, armed = false, offline = false, timer = 0, hudTimer = 0, undoLoad = null, back = null, dead = false;
  const held = new Set();
  const t0 = Date.now(), now = () => NOW + (live ? Date.now() - t0 : 0);
  const reduced = () => s.set.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;

  root.classList.add("q");
  root.innerHTML = ["base", "ctl", "hud", "over", "toast"].map((n) => `<div class="q-${n}"></div>`).join("");
  const layer = Object.fromEntries(["base", "ctl", "hud", "over", "toast"].map((n) => [n, root.querySelector(`.q-${n}`)]));
  layer.toast.setAttribute("aria-live", "polite");
  const html = {};

  // ---------- shared pieces ----------
  const btn = (label, a, { v = "", icon = "", cls = "", attrs = "" } = {}) => `<button type="button" class="btn ${cls}" data-a="${a}" data-v="${v}" data-k="${a}${v}" ${attrs}>${icon ? ic(icon) : ""}<span>${label}</span></button>`;
  const ibtn = (label, a, icon, { v = "", cls = "", attrs = "" } = {}) => `<button type="button" class="ibtn ${cls}" data-a="${a}" data-v="${v}" data-k="${a}${v}" aria-label="${label}" title="${label}" ${attrs}>${ic(icon)}</button>`;
  const chip = () => {
    const [word, icon, long] = SYNC[s.sync];
    const act = s.sync === "conflict" || s.sync === "error" ? "syncfix" : "pause";
    return `<button type="button" class="chip" data-state="${s.sync}" data-a="${act}" data-v="saves" data-k="chip" title="${long}"><span class="lamp">${icon ? ic(icon) : ""}</span><span role="status">${word}${s.sync === "synced" && !touch ? ` ${when(s.syncAt).split(", ")[1]}` : ""}</span></button>`;
  };
  const seg = (key, options, label) => `<span class="seg" role="radiogroup" aria-label="${label}">${options.map(([v, t]) => `<button type="button" role="radio" aria-checked="${String(s.set[key]) === v}" data-a="set" data-v="${key}:${v}" data-k="set${key}${v}">${t}</button>`).join("")}</span>`;
  const row = (label, hint, ctl, cls = "") => `<div class="row ${cls}"><span class="row-t">${label}${hint ? `<small>${hint}</small>` : ""}</span>${ctl}</div>`;
  const sw = (key, label) => `<button type="button" class="switch" role="switch" aria-checked="${!!s.set[key]}" aria-label="${label}" data-a="toggle" data-v="${key}" data-k="t${key}"><i></i></button>`;
  const slider = (key, min, max, st, label, unit) => `<span class="slide"><input type="range" min="${min}" max="${max}" step="${st}" value="${s.set[key]}" data-range="${key}" aria-label="${label}"><output>${key === "size" ? Math.round(s.set[key] * 100) : s.set[key]}${unit}</output></span>`;
  const dsIcon = (t) => `<span class="dsi dsi-${t}"><i></i><b></b></span>`;

  // ---------- settings, shared by the library dialog and the pause panel ----------
  const G = () => game(s.gid);
  const panes = {
    look: () => row("Theme", "", seg("theme", [["dark", "Dark"], ["light", "Light"], ["system", "System"]], "Theme"), "wide") + row("Motion", "Reduce turns off the launch and all movement.", seg("motion", [["system", "System"], ["reduce", "Reduce"]], "Motion"), "wide") + row("Interface sounds", "Short clicks on the shelf. Never during play.", sw("sounds", "Interface sounds")),
    play: () => row("Full screen on Power on", "", sw("full", "Full screen on Power on")) + row("Fast-forward speed", "Tap the key to keep it on. Hold it for a burst.", seg("ffx", [["2", "2×"], ["3", "3×"], ["4", "4×"]], "Fast-forward speed"), "wide"),
    screen: (inGame) => (inGame && G().sys === "nds" ? row("Screens", "", `<span class="pick" role="radiogroup" aria-label="Screen layout">${[["stacked", "Stacked"], ["side", "Side by side"], ["large", "Large touch"]].map(([v, t]) => `<button type="button" role="radio" aria-checked="${dsLayout() === v}" data-a="set" data-v="layout:${v}" data-k="setlayout${v}">${dsIcon(v)}${t}</button>`).join("")}</span>`, "wide") + row("Swap screens", dsLayout() === "large" ? "Not available with Large touch." : "", sw("swap", "Swap screens")) : "") +
      row("Picture size", { fit: "As big as it goes, true shape.", sharp: "Whole pixels only. Crisp, a little smaller.", fill: "Stretches to the edges." }[s.set.scale], seg("scale", [["fit", "Fit"], ["sharp", "Sharp"], ...(inGame && G().sys === "nds" ? [] : [["fill", "Fill"]])], "Picture size"), "wide") +
      row("Filter", "", `<select data-sel="filter" data-k="filter" aria-label="Filter">${[["off", "Off, sharp pixels"], ["2x", "Smooth 2×"], ["4x", "Smooth 4×"], ["crt", "CRT"], ["ap", "CRT aperture"]].map(([v, t]) => `<option value="${v}" ${s.set.filter === v ? "selected" : ""}>${t}</option>`).join("")}</select>`),
    controls: () => row("Button size", "", slider("size", 0.8, 1.2, 0.05, "Button size", "%"), "wide") + row("Left-handed", "Swaps the D-pad and the buttons.", sw("lefty", "Left-handed")) + (live && touch && "vibrate" in navigator ? row("Haptics", "A light tap on every press.", sw("haptics", "Haptics")) : "") + row("Shell", "The body around the game.", `<span class="swatches" role="radiogroup" aria-label="Shell colour">${[["theme", "Match theme"], ["coral", "Coral"], ["cart", "Match cartridge"]].map(([v, t]) => `<button type="button" role="radio" aria-checked="${s.set.shell === v}" aria-label="${t}" title="${t}" data-a="set" data-v="shell:${v}" data-k="setshell${v}" class="sw-${v}" style="${accent(G())}"></button>`).join("")}</span>`) + row("Edge opacity", "Only when buttons sit over the picture.", slider("opacity", 30, 100, 5, "Edge opacity", "%"), "wide"),
  };
  const tabs = (list, cur, a) => `<div class="tabs" role="tablist">${list.map(([v, t]) => `<button type="button" role="tab" aria-selected="${cur === v}" data-a="${a}" data-v="${v}" data-k="${a}${v}">${t}</button>`).join("")}</div>`;

  // ---------- views ----------
  const views = {
    login() {
      const belt = ["gb-0", "gba-1", "nes-1", "nds-0", "snes-0", "genesis-0", "gbc-1", "gba-2"].map((id) => `<span style="${accent(game(id))}">${cartBody({ ...game(id), cover: 0 })}</span>`).join("");
      return `<div class="login ${s.login === "ok" ? "is-on" : ""}"><div class="belt-wall" aria-hidden="true"><div class="belt">${belt}${belt}</div></div>
      <main class="login-rig"><div class="login-cart" style="--accent:var(--c-accent)" aria-hidden="true"><span class="cart-body" data-shape="wide"></span></div>
      <form class="console login-front" data-form="login"><h1 class="wordmark">${MARK}<span>Qikade</span></h1>
      <label>Username<input name="u" autocomplete="off" autocapitalize="none" spellcheck="false" value="${live ? "" : "sam"}" data-k="u"></label>
      <label>Password<input name="p" type="password" autocomplete="off" value="${live ? "" : "longpassword"}" data-k="p"></label>
      ${s.login === "error" ? `<p class="err" role="alert">${ic("alert")}That name and password don’t match. Try again.</p>` : ""}
      ${s.login === "limit" ? `<p class="err" role="alert">${ic("alert")}Too many tries. Wait a minute, then try again.</p>` : ""}
      <button type="submit" class="btn power" data-k="power" ${s.login === "busy" ? 'aria-busy="true"' : ""}><i class="led"></i><span>${s.login === "busy" ? "Checking" : "Power on"}</span></button>
      <p class="fine">Invite only. Ask the shelf owner for an account.</p></form></main></div>`;
    },

    library() {
      const bareShelves = `<section class="shelf bare-more" aria-hidden="true"><div class="shelf-row"><span class="item"><span class="edge"></span></span></div></section>`.repeat(3);
      const l = s.lib, q = l.q.trim().toLowerCase();
      const sorted = [...GAMES].sort((a, b) => (l.sort === "recent" ? (PLAYED[b.id] || 0) - (PLAYED[a.id] || 0) || a.title.localeCompare(b.title) : a.title.localeCompare(b.title)));
      const hit = (g) => !q || `${g.title} ${SYSTEMS[g.sys].tag}`.toLowerCase().includes(q);
      const favs = sorted.filter((g) => s.favs.has(g.id) && hit(g)), found = sorted.filter(hit);
      const bar = `<header class="top"><a class="wordmark" href="#" data-a="noop" aria-label="Qikade home">${MARK}<span>Qikade</span></a>
        <label class="search ${l.search || q ? "is-open" : ""}"><span class="sr">Search games</span>${ic("search")}<input type="search" placeholder="Search ${GAMES.length} games" value="${esc(l.q)}" data-in="q" data-k="q"><kbd aria-hidden="true">/</kbd></label>
        <span class="top-act">${ibtn("Search", "search", "search", { cls: "only-s" })}
        <label class="sort"><span class="sr">Sort by</span><select data-sel="sort" data-k="sort"><option value="az" ${l.sort === "az" ? "selected" : ""}>A to Z</option><option value="recent" ${l.sort === "recent" ? "selected" : ""}>Last played</option></select></label>
        <span class="seg icons" role="radiogroup" aria-label="View">${[["shelf", "Shelves"], ["stack", "Stacks"]].map(([v, t]) => `<button type="button" role="radio" aria-checked="${l.view === v}" aria-label="${t}" title="${t}" data-a="view" data-v="${v}" data-k="view${v}">${ic(v)}</button>`).join("")}</span>
        ${ibtn("Account and settings", "menu", "user", { attrs: `aria-haspopup="menu" aria-expanded="${s.over?.k === "menu"}"` })}</span></header>`;
      if (l.status === "loading") return `${bar}<main class="lib" aria-busy="true"><p class="sr" role="status">Loading your shelf</p>${[5, 6].map((c) => `<section class="shelf"><div class="shelf-head"><span class="sk plate"></span></div><div class="shelf-row">${`<span class="item"><span class="sk sk-cart"></span><span class="edge"></span></span>`.repeat(c)}</div></section>`).join("")}</main>`;
      if (l.status === "empty") return `${bar}<main class="lib"><section class="shelf bare"><div class="note"><h2>Your shelf is empty</h2><p>Copy a game into <code>data/roms/gba/</code> on the server, or the folder for its system. It shows up here a few seconds later.</p>${btn("Scan again", "toast", { v: "Scan done. No new games.", icon: "scan" })}</div><div class="shelf-row"><span class="item"><span class="edge"></span></span></div></section>${bareShelves}</main>`;
      if (l.status === "offline") return `${bar}<main class="lib"><section class="shelf bare"><div class="note"><h2>Can’t reach the shelf</h2><p>The server isn’t answering. Check your connection. We try again every 5 seconds.</p>${btn("Try now", "retrylib", { icon: "scan", cls: "pri" })}</div><div class="shelf-row"><span class="item"><span class="edge"></span></span></div></section>${bareShelves}</main>`;
      if (q && !found.length) return `${bar}<main class="lib"><section class="shelf bare"><div class="note"><h2>No game called “${esc(l.q)}”</h2><p>Check the spelling, or search by system, like GBA.</p>${btn("Clear search", "clear")}</div><div class="shelf-row"><span class="item"><span class="edge"></span></span></div></section>${bareShelves}</main>`;
      const item = (g, cap) => `<span class="item"><a class="cart" href="#" data-a="launch" data-v="${g.id}" data-k="c${cap || ""}${g.id}" aria-label="${g.title}, ${SYSTEMS[g.sys].tag}${PLAYED[g.id] ? `, played ${day(PLAYED[g.id])}` : ""}${s.favs.has(g.id) ? ", favourite" : ""}" style="${accent(g)}"><span class="tilt">${cartBody(g)}${s.favs.has(g.id) ? `<span class="sticker">${ic("star")}</span>` : ""}</span></a>
        <span class="edge"><span class="cap" aria-hidden="true">${g.cover ? `<b>${g.title}</b>` : ""}${PLAYED[g.id] ? `<i>${day(PLAYED[g.id])}</i>` : ""}</span>${ibtn(`More about ${g.title}`, "turn", "dots", { v: g.id })}</span></span>`;
      const shelf = (id, name, list, first = "", cap = "") => (list.length || first ? `<section class="shelf" data-shelf="${id}"><div class="shelf-head"><h2 class="plate">${name}</h2><span class="count">${list.length + (first ? 1 : 0)}</span><span class="arrows">${ibtn(`Scroll ${name} left`, "scroll", "back", { v: `${id}:-1` })}${ibtn(`Scroll ${name} right`, "scroll", "next", { v: `${id}:1` })}</span></div><div class="shelf-row" data-row>${first}${list.map((g) => item(g, cap)).join("")}</div></section>` : "");
      const spine = (g) => `<span class="spine-row"><a class="spine" href="#" data-a="launch" data-v="${g.id}" data-k="c${g.id}" style="${accent(g)}" data-shape="${SYSTEMS[g.sys].shape}"><span class="spine-label"><b>${g.title}</b>${s.favs.has(g.id) ? ic("star") : ""}<i>${PLAYED[g.id] ? day(PLAYED[g.id]) : ""}</i></span></a>${ibtn(`More about ${g.title}`, "turn", "dots", { v: g.id })}</span>`;
      const stack = (id, name, list) => (list.length ? `<section class="stack" data-shelf="${id}"><div class="shelf-head"><h2 class="plate">${name}</h2><span class="count">${list.length}</span></div><div class="stack-grid">${list.map(spine).join("")}</div></section>` : "");
      const recent = Object.keys(PLAYED).map(game), [last, ...rest] = recent;
      const tv = `<span class="item"><a class="resume" href="#" data-a="launch" data-v="${last.id}:go" data-k="resume" aria-label="Continue ${last.title}, ${when(s.slots.auto.at)}, from ${s.slots.auto.dev}"><img src="${shot(last, s.slots.auto.x)}" alt=""><span class="resume-go">${ic("play")}Continue</span></a><span class="edge"><span class="cap" aria-hidden="true"><b>${last.title}</b><i>${when(s.slots.auto.at)}, ${s.slots.auto.dev}</i></span></span></span>`;
      const jump = `<nav class="jump" aria-label="Jump to a shelf">${[["fav", "Favourites", favs.length], ...Object.entries(SYSTEMS).map(([k, v]) => [k, v.tag, found.filter((g) => g.sys === k).length])].filter((x) => x[2]).map(([k, t, c]) => `<button type="button" data-a="jump" data-v="${k}" data-k="jump${k}" ${k !== "fav" ? `style="--accent:var(--sys-${k})"` : ""}>${k === "fav" ? ic("star") : "<i></i>"}${t}<small>${c}</small></button>`).join("")}</nav>`;
      const mk = l.view === "stack" ? stack : shelf;
      return `${bar}${jump}<main class="lib ${l.view}">${q ? `<p class="found" role="status">${found.length} found</p>` : l.view === "shelf" ? shelf("now", "Continue", rest, tv, "r") : ""}${q ? "" : mk("fav", "Favourites", favs, "", "f")}${Object.entries(SYSTEMS).map(([k, v]) => mk(k, v.tag, found.filter((g) => g.sys === k))).join("")}</main>`;
    },

    boot() {
      const g = G(), b = s.boot, bad = b.phase.startsWith("err"), ready = b.phase === "ready" || b.phase === "fresh", mb = g.sys === "nds" ? 64 : 16;
      const text = {
        check: ["Checking your save", "Looking for a newer save in the cloud."],
        load: ["Loading the game", `${(b.pct * mb).toFixed(1)} of ${mb} MB`],
        slow: ["Still loading", `${(b.pct * mb).toFixed(1)} of ${mb} MB. Mobile data can take a minute. It is quicker next time.`],
        ready: ["Ready", `You stopped ${when(s.slots.auto.at).replace("Today, ", "at ").replace("Yesterday, ", "yesterday at ")} on ${s.slots.auto.dev}.`],
        fresh: ["Ready", "First time on this shelf. Have fun."],
        offline: ["You’re offline", "You can still play with the save on this device from Today, 6:40 PM. It uploads later."],
        "err-server": ["Can’t reach the server", "The game didn’t load. Your saves are safe. Check your connection and try again."],
        "err-file": ["This game needs one more file", "The shelf owner has to add a system file to data/bios/ on the server. Trying again won’t help yet."],
      }[b.phase];
      const on = Math.round((ready || b.phase === "offline" ? 1 : b.pct) * 12);
      const acts = bad ? (b.phase === "err-server" ? btn("Try again", "reboot", { cls: "pri", icon: "scan" }) : "") + btn("Back to the shelf", "exit", { icon: "shelf" })
        : b.phase === "ready" ? `<button type="button" class="btn power big" data-a="power" data-v="go" data-k="power"><i class="led"></i><span>Continue</span></button>${btn("Start at the title screen", "power")}`
        : ready || b.phase === "offline" ? `<button type="button" class="btn power big" data-a="power" data-k="power"><i class="led"></i><span>Power on</span></button>` : btn("Cancel", "exit");
      return `<div class="boot ${bad ? "bad" : ""}" style="${accent(g)}">${ibtn("Back to the shelf", "exit", "back", { cls: "boot-back" })}
        <div class="rig"><span class="rig-back"></span><span class="rig-cart">${cartBody(g)}</span><span class="rig-front console"><i class="rig-led ${ready ? "on" : ""}"></i><span class="meter" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((on / 12) * 100)}">${Array.from({ length: 12 }, (_, i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span><i class="rig-vents"></i></span></div>
        <div class="boot-info">${b.phase === "ready" ? `<img class="boot-shot" src="${shot(g, s.slots.auto.x)}" alt="Where you stopped">` : ""}<div><h1>${g.title}</h1><p role="status"><b>${text[0]}.</b> ${text[1]}</p></div><div class="acts">${acts}</div></div>
        ${opts.ios ? `<div class="ios">${ic("share")}<p><b>Want it full screen?</b> Tap Share, then Add to Home Screen, and open Qikade from there.</p>${ibtn("Close", "noop", "close")}</div>` : ""}</div>`;
    },

    play() {
      const g = G(), v = L.video;
      const px = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
      const cv = g.sys === "nds" ? L.ds.map((r, i) => `<canvas data-c="${i}" width="256" height="192" style="${px(r)}" ${i ? 'class="pen" aria-label="Touch screen"' : ""}></canvas>`).join("") : `<canvas data-c="0" width="${SYSTEMS[g.sys].w}" height="${SYSTEMS[g.sys].h}" style="${px({ x: 0, y: 0, w: v.w, h: v.h })}"></canvas>`;
      return `<div class="stage ${touch ? "shell" : ""}" data-shell="${s.set.shell}" style="${accent(g)}">${touch ? `<div class="well" style="${px(L.well)}"></div>` : ""}<div class="tv" data-filter="${s.set.filter}" style="${px(v)}">${cv}</div></div>`;
    },
  };

  const ctlView = () => {
    if (s.screen !== "play" || !touch) return "";
    const g = G(), ui = SYSTEMS[g.sys], c = L.ctl, k = s.set.size * (c.mode === "below" && c.h - L.safe.b < 88 + 60 + 150 * s.set.size ? 0.84 : 1);
    const key = (t, id, cls) => `<button type="button" class="ctl ${cls}" data-in="${id}" tabindex="-1">${t}</button>`;
    const pad = `<div class="dpad" data-pad><i class="u"></i><i class="d"></i><i class="l"></i><i class="r"></i><b></b></div>`;
    const face = `<div class="face f${ui.face.length}">${ui.face.map((f) => key(f, f, `f-${f}`)).join("")}</div>`;
    const sh = (t) => (ui.sh ? key(t, t, `sh sh-${t}`) : "<span></span>");
    const [m1, m2] = ui.meta || ["Select", "Start"], a = s.set.lefty ? face : pad, b = s.set.lefty ? pad : face;
    const st = `--k:${k};--op:${s.set.opacity / 100}`;
    if (c.mode === "below") return `<div class="below" style="${st};top:${c.y}px;height:${c.h}px;padding-bottom:${L.safe.b}px"><div class="r-sh">${sh("L")}${sh("R")}</div><div class="r-main">${a}${b}</div><div class="r-meta">${key(m1, m1, "pill")}${key(m2, m2, "pill")}</div></div>`;
    return [["l", a, "L", m1], ["r", b, "R", m2]].map(([side, main, S, m]) => `<div class="grip grip-${side} ${c.mode}" style="${st};width:${c.w}px;${side === "l" ? "left" : "right"}:${side === "l" ? L.safe.l : L.safe.r}px;padding-bottom:${L.safe.b}px">${sh(S)}${main}${key(m, m, "pill")}</div>`).join("");
  };
  const sysKey = (label, a, icon, attrs = "") => `<button type="button" class="syskey" data-a="${a}" data-k="${a}" ${attrs}>${ic(icon)}<span>${label}</span></button>`;
  const hudView = () => {
    if (s.screen !== "play") return "";
    const ff = sysKey(`${s.set.ffx}×`, "ff", "ff", `aria-pressed="${s.ff}" aria-label="Fast-forward ${s.set.ffx} times. Hold for a burst."`), save = sysKey("Save", "quick", "save", 'aria-label="Save state"'), pause = sysKey("Pause", "pause", "pause", 'data-v="saves"');
    if (!touch) return `<div class="hud ${s.hud || s.sync === "conflict" || s.sync === "error" ? "" : "is-hidden"}" role="toolbar" aria-label="Game">${chip()}${save}${ff}${sysKey("Full screen", "full", "full")}${pause}</div>`;
    if (L.ctl.mode === "below") return `<div class="strip" role="toolbar" aria-label="Game" style="top:${L.ctl.y}px"><div class="strip-1">${chip()}</div><div class="strip-2">${ff}${pause}${save}</div></div>`;
    return `<div class="corner" role="toolbar" aria-label="Game" style="left:${L.safe.l}px;width:${L.ctl.w}px">${chip()}${pause}</div><div class="corner" role="toolbar" aria-label="Speed and save" style="right:${L.safe.r}px;width:${L.ctl.w}px">${ff}${save}</div>`;
  };

  // ---------- overlays ----------
  const slotCard = (n) => {
    const d = s.slots[n];
    return d ? `<button type="button" class="slot" data-a="slot" data-v="${n}" data-k="slot${n}" aria-label="Slot ${n}, ${when(d.at, now())}, ${d.dev}"><img src="${shot(G(), d.x)}" alt=""><b>${n}</b><span>${when(d.at, now())}<small>${d.dev}</small></span></button>`
      : `<button type="button" class="slot empty" data-a="saveto" data-v="${n}" data-k="slot${n}" aria-label="Slot ${n} is empty. Save here."><span class="hole">${ic("save")}</span><b>${n}</b><span>Empty<small>Tap to save here</small></span></button>`;
  };
  const over = {
    menu: () => `<div class="veil" data-a="close"></div><div class="pop menu" role="menu" aria-label="Account"><p class="who">${ic("user")}Signed in as <b>sam</b></p><button type="button" class="m-sort" role="menuitem" data-a="sort" data-k="msort">${ic("sort")}${s.lib.sort === "az" ? "Sort by last played" : "Sort A to Z"}</button>${[["settings", "Settings", "gear"], ["manual", "The manual", "book"], ["rescan", "Scan for new games", "scan"], ["signout", "Sign out", "exit"]].map(([a, t, i]) => `<button type="button" role="menuitem" data-a="${a}" data-k="m${a}">${ic(i)}${t}</button>`).join("")}</div>`,
    turn: () => {
      const g = game(s.over.id), mine = g.id === "gba-0", fav = s.favs.has(g.id);
      return `<div class="veil dim" data-a="close"></div><div class="sheet turn" role="dialog" aria-modal="true" aria-label="${g.title}" style="${accent(g)}"><div class="turn-cart">${cartBody(g)}</div><div class="turn-t"><h2>${g.title}</h2><p>${SYSTEMS[g.sys].tag}, 16 MB${PLAYED[g.id] ? `, played ${day(PLAYED[g.id]).toLowerCase()}` : ", not played yet"}</p>${mine ? `<p class="ok">${ic("check")}In-game save in the cloud</p><div class="mini">${[5, 3, 2, 1].map((n) => `<img src="${shot(g, s.slots[n]?.x || 100)}" alt="Slot ${n}">`).join("")}</div>` : ""}</div><div class="acts">${btn("Play", "launch", { v: g.id, cls: "pri", icon: "play" })}${btn(fav ? "Remove from Favourites" : "Add to Favourites", "fav", { v: g.id, icon: "star" })}${btn("Close", "close")}</div></div>`;
    },
    settings: () => {
      const t = s.over.tab || "look";
      return `<div class="veil dim" data-a="close"></div><div class="sheet settings" role="dialog" aria-modal="true" aria-label="Settings"><header><h2>Settings</h2>${ibtn("Close", "close", "close")}</header>${tabs([["look", "Look"], ["play", "Play"], ["screen", "Screen"], ["controls", "Touch"]], t, "stab")}<div class="pane" role="tabpanel" data-scroll>${panes[t]()}</div><p class="fine">Saved on this device only.</p></div>`;
    },
    manual: () => {
      const p = s.over.page || 0, pages = [
        ["Your buttons", `<div class="fig fig-shell"><span class="k">${ic("ff")}2×</span><span class="k hot">${ic("pause")}Pause</span><span class="k">${ic("save")}Save</span></div>`, "<b>Pause</b> has everything else: your saves, the picture and the controls. Hold <b>2×</b> to skip a slow bit. You can resize or swap the buttons in Pause, Controls."],
        ["Two ways to save", `<div class="fig two"><div><i class="paper">${ic("cloud")}</i><b>In-game save</b><span>The game’s own Save menu. Goes to all your devices by itself.</span></div><div><img src="${shot(game("gba-0"), 420, 120, 80)}" alt=""><b>Save state</b><span>The Save key. Freezes this exact moment in one of 9 slots.</span></div></div>`, "Use the <b>in-game save</b> for real progress. Use a <b>save state</b> right before a hard part."],
        ["Games with two screens", `<div class="fig ds3">${[["stacked", "Stacked"], ["side", "Side by side"], ["large", "Large touch"]].map(([v, t]) => `<span>${dsIcon(v)}${t}</span>`).join("")}</div>`, "The coral screen is the one you touch. Change the layout in Pause, Screen. The game keeps running where it was."],
      ], [t, fig, txt] = pages[p];
      return `<div class="veil dim" data-a="close"></div><div class="sheet manual" role="dialog" aria-modal="true" aria-label="The manual"><h2>${t}</h2>${fig}<p>${txt}</p><footer><span class="dots" aria-label="Page ${p + 1} of 3">${[0, 1, 2].map((i) => `<i class="${i === p ? "on" : ""}"></i>`).join("")}</span>${btn(p < 2 ? "Skip" : "Back", p < 2 ? "close" : "page", { v: p < 2 ? "" : 1 })}${btn(p < 2 ? "Next" : "Got it", p < 2 ? "page" : "close", { v: p < 2 ? p + 1 : "", cls: "pri" })}</footer></div>`;
    },
    conflict: () => {
      const o = s.over, me = touch ? "iPhone" : "Mac", other = touch ? "Mac" : "iPhone", pick = o.pick || "device";
      const cards = [["device", `This ${me}`, o.pre ? "Yesterday, 11:02 PM" : when(NOW), "128 KB", !o.pre], ["cloud", `Cloud, from ${other}`, o.pre ? "Today, 8:47 PM" : "Today, 6:40 PM", "128 KB", o.pre]];
      return `<div class="veil dim"></div><div class="sheet conflict" role="alertdialog" aria-modal="true" aria-labelledby="cft" aria-describedby="cfd"><h2 id="cft">Two saves. Which one do you want to play?</h2><p id="cfd">${o.pre ? `This ${me} has a save that never reached the cloud, and your ${other} saved since.` : `Your ${other} saved this game while you were playing here. The game is paused.`} <b>You keep both:</b> the one you don’t pick stays on this device.</p>
      <div class="versus" role="radiogroup" aria-label="Pick a save">${cards.map(([v, t, at, size, newer]) => `<button type="button" role="radio" aria-checked="${pick === v}" class="memcard" data-a="cpick" data-v="${v}" data-k="cp${v}"><span class="tick">${ic("check")}</span><b>${t}</b><span class="at">${at}</span><small>${size}</small>${newer ? `<em>Newer</em>` : ""}</button>`).join("")}</div>
      <p class="fine">${pick === "cloud" && !o.pre ? "The game restarts with this save." : pick === "cloud" ? "The game starts with this save." : "You go on right where you are."}</p>
      <div class="acts">${btn(pick === "device" ? `Play this ${me}’s save` : `Play the ${other}’s save`, "cdone", { cls: "pri" })}${btn("Download both", "toast", { v: "Two files saved to your downloads." })}</div></div>`;
    },
    parking: () => `<div class="park" role="status">${ic("save")}<b>Saving your place</b><span>One moment.</span></div>`,
    pause: () => {
      const o = s.over, t = o.tab, g = G(), n = o.slot, d = n && s.slots[n], used = Object.keys(s.slots).filter((k) => k !== "auto").length, free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => !s.slots[i]);
      let body, foot = btn("Resume", "resume", { cls: "pri", icon: "play" }) + btn("Back to the shelf", "exit", { icon: "shelf" });
      if (t === "saves" && o.step === "replace") body = `<div class="detail">${btn("Don’t replace", "slot", { v: n, icon: "back", cls: "ghost" })}<h3>Replace slot ${n}?</h3><div class="swapfig"><figure><img src="${shot(g, d.x)}" alt=""><figcaption>Slot ${n}, ${when(d.at, now())}</figcaption></figure>${ic("next")}<figure><img src="${shot(g, Math.round(s.pos.x))}" alt=""><figcaption>Now</figcaption></figure></div></div>`, foot = btn(`Replace slot ${n}`, "replace", { v: n, cls: "pri" }) + (free ? btn(`Use empty slot ${free}`, "saveto", { v: free }) : "");
      else if (t === "saves" && d) body = `<div class="detail">${btn("All slots", "ptab", { v: "saves", icon: "back", cls: "ghost" })}<div class="detail-in"><img class="big" src="${shot(g, d.x)}" alt=""><div><h3>Slot ${n}</h3><p>${when(d.at, now())}<br>${d.dev}, ${d.size}</p></div></div></div>`, foot = btn("Load", "load", { v: n, cls: "pri", icon: "load" }) + btn("Save over it", "ask", { v: n, icon: "save" }) + ibtn(`Delete slot ${n}`, "del", "trash", { v: n });
      else if (t === "saves") body = `${undoLoad ? `<div class="undo">${ic("load")}<span>You loaded a state. Want to go back to where you were?</span>${btn("Undo load", "undoload")}</div>` : ""}${o.full ? `<p class="full" role="status">All 9 slots are full. Pick one to save over.</p>` : ""}<button type="button" class="last" data-a="load" data-v="auto" data-k="last"><img src="${shot(g, s.slots.auto.x)}" alt=""><span><b>Last session</b>${when(s.slots.auto.at, now())}, ${s.slots.auto.dev}</span>${ic("load")}</button><div class="slots">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(slotCard).join("")}</div>${s.kept ? `<div class="undo">${ic("cloud")}<span><b>Kept save.</b> The in-game save you didn’t pick is on this device.</span>${btn("Use it", "toast", { v: "Switched to the kept save. The game restarted." })}</div>` : ""}`;
      else if (t === "screen") body = panes.screen(true);
      else if (t === "controls") body = touch ? panes.controls() : `${row("Keyboard and gamepad", "Change which key does what.", btn("Change keys", "noop"))}<div class="keys">${[["Arrows", "D-pad"], ["X", "A"], ["Z", "B"], ["Enter", "Start"], ["V", "Select"], ["F", "Full screen"], ["Esc", "Pause"]].map(([a, b]) => `<span><kbd>${a}</kbd>${b}</span>`).join("")}</div>`;
      else body = row("Sound", "", sw("mute", "Mute").replace('data-a="toggle"', 'data-a="mute"').replace(/aria-checked="[^"]*"/, `aria-checked="${!s.mute}"`).replace('aria-label="Mute"', 'aria-label="Sound"')) + panes.play() + `<div class="list">${[["sync", "Sync in-game save now", "cloud"], ["toast", "Download in-game save", "save", "Save file downloaded."], ["manual", "The manual", "book"], ["toast", "Restart the game", "scan", "The game restarted."]].map(([a, tt, i, v]) => `<button type="button" data-a="${a}" data-v="${v || ""}" data-k="l${tt}">${ic(i)}${tt}</button>`).join("")}${opts.demo ? `<button type="button" data-a="demo" data-v="conflict" data-k="demo">${ic("alert")}Prototype: save on another device</button>` : ""}</div>`;
      const [, icn, long] = SYNC[s.sync];
      return `<div class="veil ${touch ? "" : "dim"}" data-a="resume"></div><div class="pause" role="dialog" aria-modal="true" aria-label="Paused" style="${accent(g)};${L.pause}"><header><div><h2>Paused</h2><p class="syncline" data-state="${s.sync}"><span class="lamp">${icn ? ic(icn) : ""}</span>${long}</p></div>${ibtn("Resume", "resume", "close")}</header>${tabs([["saves", "Saves"], ["screen", "Screen"], ["controls", "Controls"], ["more", "More"]], t, "ptab")}<div class="pane" role="tabpanel" data-scroll>${body}</div><footer>${foot}</footer></div>`;
    },
  };
  const toastView = () => (s.toast ? `<div class="toast" data-tone="${s.toast.tone || "ok"}">${ic(s.toast.tone === "bad" ? "alert" : "check")}<span>${s.toast.t}</span>${s.toast.undo ? `<button type="button" data-a="undo" data-k="undo">Undo</button>` : ""}</div>` : "");

  // ---------- layout ----------
  const dsLayout = () => (s.set.layout !== "auto" ? s.set.layout : W < H ? "stacked" : touch ? "large" : "side");
  function layout() {
    const S = opts.safe || {}, safe = { t: S.t || 0, r: S.r || 0, b: S.b || 0, l: S.l || 0 };
    const g = G(), ui = SYSTEMS[g.sys], ds = g.sys === "nds", port = W < H, mode = dsLayout();
    const nat = ds ? { stacked: [256, 384], side: [512, 192], large: [772, 384] }[mode] : [ui.h * ui.dar, ui.h];
    const dpr = opts.touch ? 3 : devicePixelRatio || 1;
    const fit = (a, top) => {
      let k = Math.min(a.w / nat[0], a.h / nat[1]);
      if (s.set.scale === "sharp") k = Math.max(1, Math.floor(k * dpr)) / dpr;
      const w = Math.round(nat[0] * k), h = Math.round(nat[1] * k), fill = s.set.scale === "fill" && !ds;
      return fill ? { x: a.x, y: a.y, w: a.w, h: top ? Math.min(a.h, Math.round(h * 1.2)) : a.h } : { x: Math.round(a.x + (a.w - w) / 2), y: Math.round(top ? a.y : a.y + (a.h - h) / 2), w, h };
    };
    let video, ctl = null, well = null, pause;
    if (!touch) {
      video = fit({ x: 0, y: 0, w: W, h: H });
      pause = "right:24px;top:24px;bottom:24px;width:min(480px,calc(100cqw - 48px))";
    } else if (port) {
      const min = 88 + 60 + (ds ? 122 : 170) * s.set.size + safe.b;
      video = fit({ x: 0, y: safe.t, w: W, h: H - safe.t - min }, true);
      const y = video.y + video.h;
      ctl = { mode: "below", y, h: H - y };
      well = { x: 0, y: 0, w: W, h: y };
      const top = Math.min(y, H - 500);
      pause = `left:0;right:0;bottom:0;top:${top}px;padding-bottom:${safe.b}px`;
    } else {
      const aw = W - safe.l - safe.r, w = Math.min(150 * s.set.size, aw / 4);
      video = fit({ x: safe.l + w, y: 0, w: aw - 2 * w, h: H });
      let m = "sides";
      if (!ds && video.h < H * 0.68) { video = fit({ x: safe.l, y: 0, w: aw, h: H }); m = "overlay"; }
      ctl = { mode: m, w };
      well = { x: safe.l + w, y: 0, w: aw - 2 * w, h: H };
      pause = `right:0;top:0;bottom:0;width:${Math.round(W * 0.62)}px;padding-right:${safe.r}px;padding-bottom:${Math.max(0, safe.b - 9)}px`;
    }
    const { w, h } = video, k = w / nat[0], sc = (x, y, z) => ({ x: Math.round(x * k), y: Math.round(y * k), w: Math.round(256 * z * k), h: Math.round(192 * z * k) });
    const two = { stacked: [sc(0, 0, 1), sc(0, 192, 1)], side: [sc(0, 0, 1), sc(256, 0, 1)], large: [sc(516, 0, 1), sc(2, 0, 2)] }[mode];
    L = { video, ctl, well, pause, safe, ds: s.set.swap && mode !== "large" ? [two[1], two[0]] : two };
  }

  // ---------- render ----------
  function put(name, h) {
    if (html[name] === h) return false;
    const box = layer[name], active = document.activeElement, k = box.contains(active) ? active.dataset.k : null, sel = active?.selectionStart;
    const y = [...box.querySelectorAll("[data-scroll],[data-row],.lib")].map((e) => [e.scrollTop, e.scrollLeft]);
    html[name] = h;
    box.innerHTML = h;
    [...box.querySelectorAll("[data-scroll],[data-row],.lib")].forEach((e, i) => y[i] && ((e.scrollTop = y[i][0]), (e.scrollLeft = y[i][1])));
    if (k) {
      const f = box.querySelector(`[data-k="${CSS.escape(k)}"]`);
      f?.focus({ preventScroll: true });
      if (f?.type === "search") f.setSelectionRange(sel, sel);
    }
    return true;
  }
  function render() {
    if (dead) return;
    W = root.clientWidth; H = root.clientHeight;
    root.dataset.theme = s.set.theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : s.set.theme;
    root.dataset.motion = reduced() ? "reduce" : "full";
    root.classList.toggle("touch", touch);
    layout();
    put("base", views[s.screen]());
    put("ctl", ctlView());
    put("hud", hudView());
    const was = !!html.over;
    if (put("over", s.over ? over[s.over.k]() : "") && live) {
      if (s.over && !layer.over.contains(document.activeElement)) {
        if (!was) back = document.activeElement?.dataset?.k;
        const f = layer.over.querySelector('[aria-checked="true"].memcard, .manual .pri, .turn .pri, .menu [role="menuitem"], [role="tab"][aria-selected="true"], button');
        f?.focus({ preventScroll: true });
      } else if (!s.over && was && back) root.querySelector(`[data-k="${CSS.escape(back)}"]`)?.focus({ preventScroll: true });
    }
    for (const n of ["base", "ctl", "hud"]) layer[n].inert = !!s.over;
    put("toast", toastView());
    paint();
  }
  function paint() {
    if (s.screen !== "play") return;
    const g = G();
    layer.base.querySelectorAll("canvas").forEach((c, i) => (i ? drawMap : draw)(c.getContext("2d"), c.width, c.height, s.pos, g));
  }
  const up = (o) => (Object.assign(s, o), render());
  const toast = (t, x = {}) => {
    clearTimeout(timer);
    up({ toast: { t, ...x } });
    if (live) timer = setTimeout(() => up({ toast: null }), x.undo ? 10000 : 4000);
  };

  // ---------- the stand-in game loop (only while playing) ----------
  let lastT = 0;
  function loop(t) {
    raf = 0;
    if (dead || s.screen !== "play" || s.over) return;
    const dt = Math.min(3, (t - lastT) / 16.7) * (s.ff ? +s.set.ffx : 1), p = s.pos, dir = (held.has("r") ? 1 : 0) - (held.has("l") ? 1 : 0);
    lastT = t;
    const old = p.x;
    if (dir) { p.x = Math.max(20, Math.min(1700, p.x + dir * 1.7 * dt)); p.left = dir < 0; }
    if ((held.has("A") || held.has("u")) && !p.y) p.vy = 4.4;
    p.y = Math.max(0, (p.y || 0) + (p.vy || 0) * dt); p.vy = p.y ? (p.vy || 0) - 0.26 * dt : 0;
    if (LAMPS.some((x) => old < x && p.x >= x)) inGameSave();
    if (p.x !== old || p.y || held.size) paint();
    raf = requestAnimationFrame(loop);
  }
  const run = () => { if (live && !raf && s.screen === "play" && !s.over) { lastT = performance.now(); raf = requestAnimationFrame(loop); } };
  async function inGameSave() {
    if (s.sync === "conflict") return;
    up({ sync: "saving" });
    await wait(700);
    if (dead || s.screen !== "play") return;
    if (armed) { armed = false; held.clear(); step("conflict"); return up({ sync: "conflict", over: { k: "conflict" } }); }
    up(offline ? { sync: "offline" } : { sync: "synced", syncAt: now() });
    run();
  }
  function pokeHud() {
    if (touch || s.screen !== "play") return;
    clearTimeout(hudTimer);
    if (!s.hud) up({ hud: true });
    hudTimer = setTimeout(() => (!s.over && !layer.hud.contains(document.activeElement) ? up({ hud: false }) : pokeHud()), 2500);
  }

  // ---------- motion ----------
  async function launch(id, from) {
    const g = game(id), rect = from?.getBoundingClientRect();
    up({ gid: id, over: null, screen: "boot", boot: { phase: "check", pct: 0 }, pos: { x: 40, y: 0, vy: 0 }, sync: g.id === "gba-0" ? "synced" : "idle" });
    step("pick");
    undoLoad = null;
    const cart = layer.base.querySelector(".rig-cart"), rig = layer.base.querySelector(".rig");
    if (rect && live && !reduced()) {
      const r = cart.getBoundingClientRect(), z = rect.width / r.width, dx = rect.left + rect.width / 2 - (r.left + r.width / 2), dy = rect.top + rect.height / 2 - (r.top + r.height / 2), scale = r.width / cart.offsetWidth;
      const E = "cubic-bezier(0.2,0.8,0.2,1)";
      cart.animate([{ transform: `translate(${dx / scale}px,${dy / scale}px) scale(${z})`, easing: E }, { transform: "translate(0,-58%) scale(1)", offset: 0.68, easing: "linear" }, { transform: "translate(0,-58%) scale(1)", offset: 0.78, easing: "cubic-bezier(0.55,0,0.8,0.45)" }, { transform: "none" }], { duration: 620 });
      rig.querySelectorAll(".rig-front,.rig-back").forEach((e) => e.animate([{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: E }));
      layer.base.querySelector(".boot-info").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 420, fill: "backwards" });
    }
    bootRun();
  }
  async function bootRun() {
    const my = (s.run = (s.run || 0) + 1), ok = () => !dead && s.run === my && s.screen === "boot";
    await wait(700);
    for (let i = 1; i <= 10 && ok(); i++) { bootSet({ phase: "load", pct: i / 10 }); await wait(130); }
    if (ok()) { bootSet({ phase: s.gid === "gba-0" ? "ready" : "fresh", pct: 1 }); if (touch && !s.tips) up({ tips: true, over: { k: "manual", page: 0 } }); layer.base.querySelector('[data-k="power"]')?.focus({ preventScroll: true }); }
  }
  // Only the meter and the text change while loading, so the cartridge animation is not restarted.
  function bootSet(b) {
    s.boot = b;
    const tmp = document.createElement("div");
    tmp.innerHTML = views.boot();
    for (const q of [".meter", ".boot-info"]) layer.base.querySelector(q)?.replaceWith(tmp.querySelector(q));
    layer.base.querySelector(".rig-led")?.classList.toggle("on", b.phase === "ready" || b.phase === "fresh");
    html.base = null;
  }
  async function exit() {
    held.clear();
    if (s.screen === "play") {
      s.slots.auto = { x: Math.round(s.pos.x), at: now(), dev: touch ? "iPhone" : "Mac", size: "430 KB" };
      up({ over: { k: "parking" }, ff: false });
      await wait(live ? 500 : 0);
      up({ over: null });
      const tv = layer.base.querySelector(".tv");
      if (!reduced()) await tv.animate([{ transform: "none" }, { transform: "scale(1,.008)", offset: 0.55 }, { transform: "scale(0,.008)", opacity: 0 }], { duration: 320, easing: "cubic-bezier(0.5,0,0.75,0)", fill: "forwards" }).finished.catch(() => {});
      step("exit");
    }
    const id = s.gid;
    PLAYED[id] = now();
    up({ screen: "library", over: null, toast: null });
    const c = layer.base.querySelector(`.cart[data-v="${id}"], .spine[data-v="${id}"]`);
    if (!reduced()) c?.querySelector(".tilt")?.animate([{ transform: "translateY(-46px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(0.34,1.4,0.64,1)" });
    c?.focus({ preventScroll: true });
  }

  // ---------- actions ----------
  const nextFree = () => [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !s.slots[n]);
  function saveTo(n) {
    const old = s.slots[n];
    s.slots[n] = { x: Math.round(s.pos.x), at: now(), dev: touch ? "iPhone" : "Mac", size: "430 KB" };
    s.undo = () => { if (old) s.slots[n] = old; else delete s.slots[n]; };
    step("save");
    if (s.over) s.over = { k: "pause", tab: "saves" };
    toast(old ? `Slot ${n} replaced.` : `Saved to slot ${n}.`, { undo: true });
  }
  const act = {
    noop() {}, close: () => up({ over: null }),
    toast: (v) => { if (s.over?.k === "menu") s.over = null; toast(v); },
    sort: () => up({ over: null, lib: { ...s.lib, sort: s.lib.sort === "az" ? "recent" : "az" } }),
    menu: () => up({ over: s.over ? null : { k: "menu" } }), settings: () => up({ over: { k: "settings" } }), stab: (v) => up({ over: { k: "settings", tab: v } }),
    manual: () => { s.manualBack = s.over?.k === "pause" ? s.over : null; up({ over: { k: "manual", page: 0 } }); }, page: (v) => up({ over: { k: "manual", page: +v } }),
    rescan: () => { s.over = null; toast("Scan done. 2 added, 0 removed."); }, signout: () => up({ over: null, screen: "login", login: "idle" }),
    view: (v) => up({ lib: { ...s.lib, view: v } }), clear: () => up({ lib: { ...s.lib, q: "", search: false } }),
    search: () => { up({ lib: { ...s.lib, search: !s.lib.search } }); if (s.lib.search) layer.base.querySelector('[data-in="q"]')?.focus(); },
    retrylib: () => { up({ lib: { ...s.lib, status: "loading" } }); setTimeout(() => up({ lib: { ...s.lib, status: "ok" } }), 900); },
    turn: (v) => up({ over: { k: "turn", id: v } }), fav: (v) => { s.favs.has(v) ? s.favs.delete(v) : s.favs.add(v); render(); },
    jump: (v) => { const m = layer.base.querySelector(".lib"), e = m.querySelector(`[data-shelf="${v}"]`); m.scrollTo({ top: e.offsetTop - 8, behavior: reduced() ? "auto" : "smooth" }); },
    scroll: (v) => { const [id, d] = v.split(":"), r = layer.base.querySelector(`[data-shelf="${id}"] [data-row]`); r.scrollBy({ left: d * r.clientWidth * 0.8, behavior: reduced() ? "auto" : "smooth" }); },
    launch: (v, el) => { const id = v.replace(":go", ""); launch(id, el.querySelector?.(".tilt") || (el.classList.contains("btn") ? null : el)); },
    reboot: () => { up({ boot: { phase: "check", pct: 0 } }); bootRun(); },
    async power(v) {
      s.pos = { x: v === "go" ? s.slots.auto.x : 40, y: 0, vy: 0 };
      up({ screen: "play", ff: false, hud: true });
      step("play");
      if (!reduced()) layer.base.querySelector(".tv").animate([{ transform: "scale(1,.008)" }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.2,0.8,0.2,1)" });
      document.activeElement?.blur?.();
      run(); pokeHud();
    },
    pause: (v) => { held.clear(); up({ ff: false, over: { k: "pause", tab: v || "saves" } }); }, ptab: (v) => up({ over: { k: "pause", tab: v } }),
    resume: () => { up({ over: null }); run(); pokeHud(); },
    slot: (v) => up({ over: { k: "pause", tab: "saves", slot: +v } }), ask: (v) => up({ over: { k: "pause", tab: "saves", slot: +v, step: "replace" } }),
    saveto: (v) => saveTo(+v), replace: (v) => saveTo(+v),
    quick: () => { const n = nextFree(); n ? saveTo(n) : up({ over: { k: "pause", tab: "saves", full: true } }); },
    del: (v) => { const old = s.slots[v]; delete s.slots[v]; s.undo = () => (s.slots[v] = old); s.over = { k: "pause", tab: "saves" }; toast(`Slot ${v} deleted.`, { undo: true }); },
    load: (v) => { undoLoad = { ...s.pos }; s.pos = { x: s.slots[v].x, y: 0, vy: 0 }; s.undo = act.undoload; s.over = null; step("load"); toast(v === "auto" ? "Back to your last session." : `Loaded slot ${v}.`, { undo: true }); run(); },
    undoload: () => { if (undoLoad) s.pos = undoLoad; undoLoad = null; s.over = null; toast("Back to where you were."); run(); },
    undo: () => { const f = s.undo; s.undo = null; if (f === act.undoload) return f(); f?.(); toast("Undone."); },
    ff: () => up({ ff: !s.ff }), mute: () => up({ mute: !s.mute }), full: () => { const e = opts.fullscreenEl; if (!e) return; document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen?.().catch(() => {}); },
    sync: () => toast(offline ? "Still offline. Your save is safe here." : "In-game save is up to date."),
    syncfix: () => (s.sync === "conflict" ? up({ over: { k: "conflict" } }) : act.pause("saves")),
    cpick: (v) => up({ over: { ...s.over, pick: v } }),
    cdone: () => { const cloud = s.over.pick === "cloud"; if (cloud) s.pos = { x: 400, y: 0, vy: 0 }; s.kept = 1; s.over = null; s.sync = "synced"; s.syncAt = now(); step("resolve"); toast("Done. The other save is in Pause, Saves."); run(); },
    set: (v) => { const [k, x] = v.split(":"); s.set[k] = x; render(); }, toggle: (k) => { s.set[k] = !s.set[k]; render(); },
    exit, demo: (v) => api.demo(v),
  };

  const on = (t, f, o) => root.addEventListener(t, f, o);
  if (live) {
    on("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b || !root.contains(b)) return;
      e.preventDefault();
      if (b.dataset.a === "close" && s.manualBack) { const m = s.manualBack; s.manualBack = null; return up({ over: m }); }
      act[b.dataset.a]?.(b.dataset.v, b);
    });
    on("submit", async (e) => {
      e.preventDefault();
      const name = e.target.elements.u.value.trim();
      up({ login: "busy" });
      await wait(500);
      if (name.toLowerCase() === "wrong") return up({ login: "error" });
      up({ login: "ok" });
      await wait(reduced() ? 0 : 360);
      up({ screen: "library", login: "idle" });
      step("signin");
    });
    on("input", (e) => {
      const r = e.target.dataset;
      if (r.in === "q") up({ lib: { ...s.lib, q: e.target.value, search: true } });
      if (r.range) { s.set[r.range] = +e.target.value; e.target.nextElementSibling.textContent = `${r.range === "size" ? Math.round(s.set.size * 100) : s.set[r.range]}%`; layout(); put("ctl", ctlView()); }
    });
    on("change", (e) => { const r = e.target.dataset; if (r.sel === "sort") up({ lib: { ...s.lib, sort: e.target.value } }); else if (r.sel) { s.set[r.sel] = e.target.value; render(); } else if (r.range) render(); });
    on("pointermove", (e) => {
      if (e.pointerType === "mouse") pokeHud();
      const c = e.pointerType === "mouse" && !reduced() && e.target.closest?.(".cart");
      if (c) { const r = c.getBoundingClientRect(); c.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width - 0.5) * 14).toFixed(1)}deg`); c.style.setProperty("--rx", `${(-((e.clientY - r.top) / r.height - 0.5) * 10).toFixed(1)}deg`); }
    });
    // touch controls: every finger is tracked, sliding between buttons works
    const ptr = new Map();
    const read = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY), k = el?.closest?.(".q-ctl [data-in]"), pad = el?.closest?.("[data-pad]"), out = [];
      if (k) out.push(k.dataset.in);
      if (pad) { const r = pad.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - 0.5, dy = (e.clientY - r.top) / r.height - 0.5; if (Math.abs(dx) > 0.17) out.push(dx < 0 ? "l" : "r"); if (Math.abs(dy) > 0.17) out.push(dy < 0 ? "u" : "d"); }
      return out;
    };
    const syncKeys = () => {
      held.clear(); for (const a of ptr.values()) a.forEach((k) => held.add(k));
      layer.ctl.querySelectorAll("[data-in]").forEach((b) => b.classList.toggle("on", held.has(b.dataset.in)));
      layer.ctl.querySelector("[data-pad]")?.setAttribute("data-on", [...held].join(" "));
      if (held.has("Start")) { ptr.clear(); }
    };
    layer.ctl.addEventListener("pointerdown", (e) => { e.preventDefault(); layer.ctl.setPointerCapture(e.pointerId); ptr.set(e.pointerId, read(e)); if (s.set.haptics) navigator.vibrate?.(10); syncKeys(); });
    layer.ctl.addEventListener("pointermove", (e) => { if (ptr.has(e.pointerId)) { ptr.set(e.pointerId, read(e)); syncKeys(); } });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) layer.ctl.addEventListener(t, (e) => { ptr.delete(e.pointerId); syncKeys(); });
    layer.ctl.addEventListener("contextmenu", (e) => e.preventDefault());
    // hold fast-forward for a burst, tap to keep it on
    let ffDown = 0;
    layer.hud.addEventListener("pointerdown", (e) => { if (e.target.closest('[data-a="ff"]')) ffDown = setTimeout(() => { ffDown = -1; up({ ff: true }); }, 280); });
    addEventListener("pointerup", () => { if (ffDown === -1) { up({ ff: false }); setTimeout(() => (ffDown = 0)); } else clearTimeout(ffDown); });
    layer.hud.addEventListener("click", (e) => { if (ffDown === -1 && e.target.closest('[data-a="ff"]')) e.stopPropagation(); }, true);
    // draw on the lower DS screen
    on("pointerdown", (e) => { if (e.target.classList?.contains("pen")) { s.pos.ink = []; pen(e); e.target.setPointerCapture(e.pointerId); } });
    on("pointermove", (e) => { if (e.buttons && e.target.classList?.contains("pen")) pen(e); });
    const pen = (e) => { const r = e.target.getBoundingClientRect(); s.pos.ink.push([((e.clientX - r.left) / r.width) * 256, ((e.clientY - r.top) / r.height) * 192]); paint(); };
    // hold a cartridge to turn it over
    let hold = 0;
    on("pointerdown", (e) => { const c = e.pointerType === "touch" && e.target.closest(".cart,.spine"); clearTimeout(hold); if (c) hold = setTimeout(() => act.turn(c.dataset.v), 450); });
    for (const t of ["pointerup", "pointercancel", "scroll"]) on(t, () => clearTimeout(hold), true);
    on("contextmenu", (e) => { const c = e.target.closest(".cart,.spine"); if (c) { e.preventDefault(); act.turn(c.dataset.v); } });
  }
  const KEYS = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d", x: "A", X: "A", z: "B", " ": "A" };
  function key(e) {
    if (!live || dead || !(root.contains(document.activeElement) || document.activeElement === document.body)) return;
    const typing = e.target.closest?.("input:not([type=range]),select");
    if (e.type === "keydown" && e.key === "Tab" && s.over) {
      const f = [...layer.over.querySelectorAll('button:not([disabled]),input,select,a[href]')].filter((x) => x.offsetParent), i = f.indexOf(document.activeElement);
      if (f.length && (e.shiftKey ? i <= 0 : i === f.length - 1)) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0).focus(); }
      return;
    }
    if (e.type === "keydown" && e.key === "Escape") {
      if (s.over?.k === "conflict" || s.over?.k === "parking") return e.preventDefault();
      if (s.over?.k === "pause") return act.resume();
      if (s.over) return layer.over.querySelector('[data-a="close"]')?.click() ?? up({ over: null });
      if (s.screen === "play") return act.pause("saves");
    }
    const el = document.activeElement;
    if (e.type === "keydown" && /^Arrow/.test(e.key) && el?.matches?.('[role="radio"],[role="tab"]')) {
      const all = [...el.parentElement.querySelectorAll('[role="radio"],[role="tab"]')], n = all[(all.indexOf(el) + (/Right|Down/.test(e.key) ? 1 : -1) + all.length) % all.length];
      e.preventDefault(); const k = n.dataset.k; n.click(); root.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(); return;
    }
    if (s.screen === "library" && !s.over && !typing && e.type === "keydown") {
      if (e.key === "/") { e.preventDefault(); up({ lib: { ...s.lib, search: true } }); return layer.base.querySelector('[data-in="q"]').focus(); }
      const c = el?.closest?.(".cart,.resume,.spine");
      if (c && /^Arrow/.test(e.key)) {
        const sh = c.closest("[data-shelf]"), list = [...sh.querySelectorAll(".cart,.resume,.spine")], all = [...layer.base.querySelectorAll("[data-shelf]")], stack = c.matches(".spine");
        let n = null;
        if (e.key === "ArrowRight" || (stack && e.key === "ArrowDown")) n = list[list.indexOf(c) + 1]; else if (e.key === "ArrowLeft" || (stack && e.key === "ArrowUp")) n = list[list.indexOf(c) - 1];
        else n = all[all.indexOf(sh) + (e.key === "ArrowDown" ? 1 : -1)]?.querySelector(".cart,.resume,.spine");
        if (n) { e.preventDefault(); n.focus(); n.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      }
    }
    if (s.screen === "play" && !s.over && !typing) {
      const k = KEYS[e.key];
      if (k && !(e.key === " " && el?.matches?.("button"))) { e.preventDefault(); e.type === "keydown" ? held.add(k) : held.delete(k); }
    }
  }
  addEventListener("keydown", key); addEventListener("keyup", key);
  const blur = () => held.clear(); addEventListener("blur", blur);
  let ro = 0;
  const obs = new ResizeObserver(() => { cancelAnimationFrame(ro); ro = requestAnimationFrame(() => { if (root.clientWidth !== W || root.clientHeight !== H) render(); }); });
  obs.observe(root);

  const api = {
    state: s, render, up,
    setTouch: (t, safe) => { touch = t; opts.touch = t; opts.safe = safe; render(); },
    demo(v) {
      if (v === "offline") { offline = !offline; if (s.screen === "play") up({ sync: offline ? "offline" : "synced" }); toast(offline ? "You’re offline. Keep playing, saves stay on this device." : "Back online. Everything is saved."); return offline; }
      if (v === "conflict") { if (s.screen !== "play") return toast("Start a game first."); s.over = null; armed = true; inGameSave(); }
    },
    destroy() { dead = true; cancelAnimationFrame(raf); obs.disconnect(); clearTimeout(timer); removeEventListener("keydown", key); removeEventListener("keyup", key); removeEventListener("blur", blur); root.replaceChildren(); },
  };
  render();
  return api;
}
