import { mount } from "./q.js";
import { STATES, FLAT, DEVICES } from "./states.js";
import { specHtml } from "./specs.js";
import { B } from "./direction-b.js";

const $ = (q, r = document) => r.querySelector(q);
const make = (st, dev, theme, live) => {
  const d = DEVICES[dev], el = document.createElement("div");
  Object.assign(el.style, { width: `${d.w}px`, height: `${d.h}px` });
  if (d.safe) for (const k of "trbl") el.style.setProperty(`--s${k}`, `${d.safe[k]}px`);
  const run = () => mount(el, { touch: d.touch, safe: d.safe, ios: st.ios, live, demo: live, onStep: st.onStep, state: { ...st.state, set: { ...st.state.set, theme } } });
  return { el, d, run };
};

// Bare mode: one state on an empty page, for screenshots.
if (location.search === "?bare") {
  document.body.innerHTML = '<div id="bare"></div>';
  document.body.style.cssText = "margin:0;background:#777";
  let cur;
  window.stateIds = FLAT.map((s) => s.id);
  window.showState = (id, dev, theme) => {
    const st = FLAT.find((s) => s.id === id);
    if (!st || (st.only && !st.only.includes(dev))) return false;
    cur?.destroy();
    const m = make(st, dev, theme, false);
    $("#bare").replaceChildren(m.el);
    cur = m.run();
    return true;
  };
} else page();

function page() {
  // ---------- frames that mount when they come into view and unmount when far away ----------
  const frames = new Map();
  const io = new IntersectionObserver((es) => es.forEach((e) => { const f = frames.get(e.target); if (f) e.isIntersecting ? f.on() : f.off(); }), { rootMargin: "500px 0px" });
  let theme = "dark";
  function frame(box) {
    const st = FLAT.find((s) => s.id === box.dataset.state), dev = box.dataset.dev, d = DEVICES[dev];
    box.style.aspectRatio = `${d.w} / ${d.h}`;
    let app = null;
    const scale = () => box.firstElementChild && (box.firstElementChild.style.transform = `scale(${box.clientWidth / d.w})`);
    const f = {
      on() { if (app) return; const m = make(st, dev, box.dataset.theme || theme, false); m.el.inert = true; m.el.style.transformOrigin = "0 0"; box.prepend(m.el); app = m.run(); scale(); },
      off() { if (!app) return; app.destroy(); app = null; box.firstElementChild.remove(); },
      re() { if (app) { f.off(); f.on(); } },
    };
    frames.set(box, f);
    new ResizeObserver(scale).observe(box);
    io.observe(box);
  }
  const shell = (id, dev, extra = "") => `<div class="frame f-${dev}" data-state="${id}" data-dev="${dev}" ${extra}><button type="button" class="open" aria-label="Open ${FLAT.find((s) => s.id === id).title}, ${DEVICES[dev].name}, full size"></button></div>`;

  // ---------- gallery ----------
  $("#gallery").innerHTML = STATES.map(([group, list]) => `<h3>${group}</h3>${list.map(([id, title, note, , x = {}]) => `<article class="state"><header><h4>${title}</h4>${note ? `<p>${note}</p>` : ""}</header><div class="trio">${Object.keys(DEVICES).filter((d) => !x.only || x.only.includes(d)).map((d) => shell(id, d)).join("")}</div></article>`).join("")}`).join("");
  document.querySelectorAll("[data-slot]").forEach((e) => { const [id, dev] = e.dataset.slot.split(":"); e.outerHTML = shell(id, dev, 'data-theme="dark"'); });
  document.querySelectorAll(".frame").forEach(frame);
  document.querySelectorAll("[data-b]").forEach((box) => {
    const [dev, name, html] = B[box.dataset.b], d = DEVICES[dev];
    box.className = `frame f-${dev}`; box.style.aspectRatio = `${d.w} / ${d.h}`;
    box.setAttribute("role", "img"); box.setAttribute("aria-label", `Direction B: ${name}`);
    box.innerHTML = `<div class="q b b-${box.dataset.b.split("-")[0]} b-${dev}" data-theme="dark" inert style="width:${d.w}px;height:${d.h}px;transform-origin:0 0">${html()}</div>`;
    const fit = () => (box.firstElementChild.style.transform = `scale(${box.clientWidth / d.w})`);
    new ResizeObserver(fit).observe(box); fit();
  });
  $("#theme").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    theme = b.value;
    $("#theme").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    frames.forEach((f, box) => !box.dataset.theme && f.re());
  });

  // ---------- full-size viewer ----------
  const view = $("#viewer");
  let big = null;
  document.addEventListener("click", (e) => {
    const box = e.target.closest(".open")?.parentElement; if (!box) return;
    const st = FLAT.find((s) => s.id === box.dataset.state), m = make(st, box.dataset.dev, box.dataset.theme || theme, false);
    $("#viewer h2").textContent = `${st.title}, ${m.d.name}`;
    $("#viewer .hold").replaceChildren(m.el);
    view.showModal();
    m.el.inert = true;
    big = m.run();
  });
  view.addEventListener("close", () => { big?.destroy(); big = null; $("#viewer .hold").replaceChildren(); });
  $("#viewer button").addEventListener("click", () => view.close());

  // ---------- live prototype ----------
  const steps = ["signin", "pick", "play", "save", "load", "conflict", "resolve", "exit"], holder = $("#live");
  let app = null, dev = matchMedia("(max-width: 900px)").matches ? "portrait" : "landscape";
  const tick = (n) => $(`[data-step="${n}"]`)?.classList.add("done");
  function start() {
    app?.destroy();
    const m = make({ state: { screen: "login" }, onStep: tick }, dev, theme, true);
    holder.replaceChildren(m.el);
    holder.dataset.dev = dev;
    m.el.style.transformOrigin = "0 0";
    app = m.run();
    fit();
    steps.forEach((n) => $(`[data-step="${n}"]`).classList.remove("done"));
    $("#dev").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.value === dev));
  }
  function fit() {
    const el = holder.firstElementChild, d = DEVICES[dev]; if (!el) return;
    const k = Math.min(1, holder.parentElement.clientWidth / d.w, (innerHeight * 0.86) / d.h);
    el.style.transform = `scale(${k})`;
    Object.assign(holder.style, { width: `${d.w * k}px`, height: `${d.h * k}px` });
  }
  addEventListener("resize", fit);
  $("#dev").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { dev = b.value; start(); } });
  $("#d-conflict").addEventListener("click", () => app.demo("conflict"));
  $("#d-offline").addEventListener("click", (e) => { const on = app.demo("offline"); e.currentTarget.textContent = on ? "Go back online" : "Go offline"; });
  $("#d-reset").addEventListener("click", start);
  start();

  // ---------- token swatches, read from the real stylesheet ----------
  const names = ["bg", "surface", "surface-2", "line", "control", "text", "text-2", "muted", "accent", "accent-text", "ok", "warn", "danger", "wall", "shelf-top", "shelf-face", "shelf-ink", "shell", "shell-2", "key", "key-ink", "paper"];
  $("#swatches").innerHTML = ["dark", "light"].map((t) => `<div data-theme="${t}" class="swset"><b>${t === "dark" ? "Dark" : "Light"}</b>${names.map((n) => `<span><i style="background:var(--c-${n})"></i><code>--c-${n}</code></span>`).join("")}</div>`).join("");
  // ---------- live component specimens ----------
  $("#specs").innerHTML = specHtml();
  $("#leds").innerHTML = ["synced", "saving", "idle", "offline", "conflict", "error"].map((s) => `<div class="cell" data-sync="${s}"></div>`).join("");
  document.querySelectorAll("[data-sync]").forEach((c) => {
    const el = document.createElement("div"); el.className = "tmp"; el.style.cssText = "width:1200px;height:300px;position:absolute;visibility:hidden"; document.body.append(el);
    const a = mount(el, { touch: true, state: { screen: "play", sync: c.dataset.sync } });
    const chip = el.querySelector(".chip"); c.innerHTML = `<span class="chip" data-state="${c.dataset.sync}">${chip.innerHTML.replace(' role="status"', "")}</span><p>${chip.title}</p>`; a.destroy(); el.remove();
  });
  $("#copytok").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText($("#tokcss").textContent); b.textContent = "Copied"; } catch { b.textContent = "Select the text to copy it"; }
  });
  fetch("css/tokens.css").then((r) => r.text()).then((t) => ($("#tokcss").textContent = t)).catch(() => ($("#tokcss").textContent = "See css/tokens.css"));
}
