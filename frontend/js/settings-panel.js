// Settings dialog shared by the library and the player. Every control is bound to settings.js.

import { el } from "./api.js";
import * as settings from "./settings.js";

function row(label, hint, control) {
  return el("label", { class: "setting" }, el("span", {}, label, hint ? el("small", {}, hint) : null), control);
}

function select(key, options) {
  const s = el("select", {}, options.map(([value, text]) => el("option", { value }, text)));
  s.value = String(settings.get(key));
  s.addEventListener("change", () => settings.set(key, s.value));
  return s;
}

function toggle(key) {
  const c = el("input", { type: "checkbox" });
  c.checked = !!settings.get(key);
  c.addEventListener("change", () => settings.set(key, c.checked));
  return c;
}

function range(key, min, max, step) {
  const r = el("input", { type: "range", min, max, step });
  r.value = String(settings.get(key));
  r.addEventListener("input", () => settings.set(key, Number(r.value)));
  return r;
}

/** EmulatorJS 4.2.3 bundled shaders (data/src/shaders.js, applied with the "shader" setting). */
export const UPSCALE_OPTIONS = [
  ["disabled", "Off (sharp pixels)"],
  ["2xScaleHQ.glslp", "2× HQ smoothing"],
  ["4xScaleHQ.glslp", "4× HQ smoothing"],
  ["crt-easymode.glslp", "CRT"],
  ["crt-aperture.glslp", "CRT aperture"],
];

let dialog = null;

export function openSettings() {
  if (!dialog) {
    const hasVibrate = "vibrate" in navigator;
    dialog = el(
      "dialog",
      { class: "dialog settings-dialog", "aria-labelledby": "settings-title" },
      el("h2", { id: "settings-title" }, "Settings"),
      el("p", { class: "muted" }, "Saved on this device only."),
      el("h3", { class: "setting-group" }, "Look and feel"),
      row("Theme", null, select("theme", [["dark", "Dark"], ["light", "Light"], ["system", "Match system"]])),
      row("Motion", "Reduce turns off the launch animation and all movement.", select("motion", [["system", "Match system"], ["reduce", "Reduce"]])),
      row("Interface sounds", "Short synthesized clicks. Never during play.", toggle("sounds")),
      el("h3", { class: "setting-group" }, "Playing"),
      row("Fullscreen on start", "Enter fullscreen when you power on a game.", toggle("autoFullscreen")),
      row("Fast-forward speed", "Used by the ⏩ button while playing.", select("speed.ff", [["2.0", "2×"], ["3.0", "3×"], ["4.0", "4×"]])),
      row(
        "Graphics upscaling",
        "Smoothing filters run on the GPU; Off keeps sharp pixels.",
        select("video.upscale", UPSCALE_OPTIONS),
      ),
      row("DS screen layout", "Auto: stacked in portrait, side by side in landscape.", select("ds.layout", [["auto", "Auto"], ["stacked", "Stacked"], ["side", "Side by side"], ["bigBottom", "Large touch screen"]])),
      row("Swap DS screens", null, toggle("ds.swap")),
      el("h3", { class: "setting-group" }, "Touch controls"),
      row("Size", null, range("controls.size", 0.8, 1.3, 0.05)),
      row("Opacity", null, range("controls.opacity", 0.3, 1, 0.05)),
      row("Left-handed", "Swap the D-pad and the buttons.", toggle("controls.leftHanded")),
      hasVibrate ? row("Haptic feedback", null, toggle("haptics")) : null,
      el("div", { class: "dialog-actions" }, el("button", { class: "btn btn-primary", type: "button", onclick: () => dialog.close() }, "Done")),
    );
    document.body.append(dialog);
  }
  dialog.showModal();
}
