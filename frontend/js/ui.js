// Small controls shared by the settings dialog, the pause panel and the library. Each setting control
// is bound to one settings.js key and applies at once.

import { el } from "./api.js";
import { icon } from "./art.js";
import * as settings from "./settings.js";
import { follow } from "./toast.js";

/** A button with an icon and a label. `cls` is "", "pri" or "ghost". */
export const btn = (label, onclick, { ic, cls = "", ...attrs } = {}) => el("button", { type: "button", class: `btn ${cls}`, onclick, ...attrs }, ic && icon(ic), el("span", {}, label));

export const iconBtn = (label, onclick, ic, { cls = "", ...attrs } = {}) => el("button", { type: "button", class: `ibtn ${cls}`, "aria-label": label, title: label, onclick, ...attrs }, icon(ic));

/**
 * A modal dialog that closes on Escape and on a click beside it, and is gone once closed. Focus goes
 * back to where it was (the browser does that).
 */
export function sheet(attrs, ...children) {
  const d = el("dialog", { ...attrs, class: `dialog ${attrs.class || ""}` }, ...children);
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect(); // the padding is the dialog too, so look at the point
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.requestClose ? d.requestClose() : d.close();
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  follow();
  return d;
}

/** Arrow keys move along a row of radios or tabs, and pick. */
function arrows(group) {
  group.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const all = [...group.children];
    const i = all.indexOf(e.target);
    if (!step || i < 0) return;
    e.preventDefault();
    const next = all[(i + step + all.length) % all.length];
    next.focus();
    next.click();
  });
  return group;
}

/**
 * One choice out of a few buttons.
 * @param {{cls: string, label: string, value: string, options: [string, any, object?][], pick: (v: string) => void}} o
 *   options: [value, content, extra attributes]
 */
export function choice({ cls, label, value, options, pick }) {
  const group = el("span", { class: cls, role: "radiogroup", "aria-label": label });
  const show = (v) => {
    const known = options.some(([x]) => x === v);
    [...group.children].forEach((b, i) => {
      b.setAttribute("aria-checked", String(options[i][0] === v));
      b.tabIndex = options[i][0] === v || (!known && i === 0) ? 0 : -1;
    });
  };
  group.append(...options.map(([v, content, extra]) => el("button", { type: "button", role: "radio", ...extra, onclick: () => (show(v), pick(v)) }, content)));
  show(value);
  return arrows(group);
}

export const seg = (key, label, options, after) => choice({ cls: "seg", label, options, value: String(settings.get(key)), pick: (v) => (settings.set(key, v), after?.(v)) });

/** @param {[string, string][]} list @param {(id: string) => void} pick */
export function tabs(list, current, pick) {
  const bar = el("div", { class: "tabs", role: "tablist" });
  bar.show = (id) =>
    [...bar.children].forEach((b, i) => {
      b.setAttribute("aria-selected", String(list[i][0] === id));
      b.tabIndex = list[i][0] === id ? 0 : -1;
    });
  bar.append(...list.map(([id, text]) => el("button", { type: "button", role: "tab", onclick: () => (bar.show(id), pick(id)) }, text)));
  bar.show(current);
  return arrows(bar);
}

export function row(label, hint, control, cls = "") {
  return el("div", { class: `row ${cls}` }, el("span", { class: "row-t" }, label, hint ? el("small", {}, hint) : null), control);
}

export function switchBtn(label, on, change) {
  const b = el("button", { type: "button", class: "switch", role: "switch", "aria-checked": String(!!on), "aria-label": label }, el("i"));
  b.addEventListener("click", () => {
    const next = b.getAttribute("aria-checked") !== "true";
    b.setAttribute("aria-checked", String(next));
    change(next);
  });
  return b;
}
export const toggle = (key, label) => switchBtn(label, settings.get(key), (on) => settings.set(key, on));

/** A slider for a 0-1 value, shown in percent. */
export function slider(label, value, min, max, change) {
  const out = el("output", {}, `${Math.round(value * 100)}%`);
  const input = el("input", { type: "range", min, max, step: 0.05, "aria-label": label });
  input.value = String(value);
  input.addEventListener("input", () => {
    out.textContent = `${Math.round(input.value * 100)}%`;
    change(Number(input.value));
  });
  return el("span", { class: "slide" }, input, out);
}
export const range = (key, label, min, max) => slider(label, settings.get(key), min, max, (v) => settings.set(key, v));

export function select(key, label, options) {
  const s = el("select", { class: "select", "aria-label": label }, options.map(([value, text]) => el("option", { value }, text)));
  s.value = String(settings.get(key));
  s.addEventListener("change", () => settings.set(key, s.value));
  return s;
}
