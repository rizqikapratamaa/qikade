// The settings (ADR-0023) in four groups. The library shows them in a dialog; the pause panel of the
// player shows the ones that matter during a game (pause.js), so a change shows behind the panel.

import { el } from "./api.js";
import * as settings from "./settings.js";
import { choice, iconBtn, range, row, seg, select, sheet, tabs, toggle } from "./ui.js";
import { SYSTEMS_UI } from "./systems.js";

/** EmulatorJS 4.2.3 bundled shaders (data/src/shaders.js, applied with the "shader" setting). */
const FILTERS = [
  ["disabled", "Off, sharp pixels"],
  ["2xScaleHQ.glslp", "Smooth 2×"],
  ["4xScaleHQ.glslp", "Smooth 4×"],
  ["crt-easymode.glslp", "CRT"],
  ["crt-aperture.glslp", "CRT aperture"],
];

const LAYOUTS = [
  ["stacked", "Stacked"],
  ["side", "Side by side"],
  ["bigBottom", "Large touch"],
];
/** A small drawing of a two-screen layout; the coral screen is the one you touch. */
const dsIcon = (layout) => el("span", { class: `dsi dsi-${layout}`, "aria-hidden": "true" }, el("i"), el("b"));
export const dsLayouts = () => LAYOUTS.map(([v, t]) => [v, [dsIcon(v), t]]);

const SIZE_HINT = {
  fit: "As big as it goes, true shape.",
  integer: "Whole pixels only. Crisp, a little smaller.",
  stretch: "Stretches to the edges.",
  "": "Different for some systems.",
};

/** @param {string[]} systems the systems this choice is for: the running one, or all of them */
function pictureSize(systems) {
  const values = new Set(systems.map((s) => settings.get(`scaling.${s}`)));
  const value = values.size === 1 ? [...values][0] : "";
  const options = [["fit", "Fit"], ["integer", "Sharp"]];
  if (systems.some((s) => s !== "nds")) options.push(["stretch", "Fill"]); // two screens never stretch (ADR-0022)
  const r = row(
    "Picture size",
    SIZE_HINT[value],
    choice({
      cls: "seg",
      label: "Picture size",
      value,
      options,
      pick: (v) => {
        for (const s of systems) settings.set(`scaling.${s}`, v);
        r.querySelector("small").textContent = SIZE_HINT[v];
      },
    }),
    "wide",
  );
  return r;
}

export const panes = {
  look: () => [
    row("Theme", "", seg("theme", "Theme", [["dark", "Dark"], ["light", "Light"], ["system", "System"]]), "wide"),
    row("Motion", "Reduce turns off the launch and all movement.", seg("motion", "Motion", [["system", "System"], ["reduce", "Reduce"]]), "wide"),
    row("Interface sounds", "Short clicks on the shelf. Never during play.", toggle("sounds", "Interface sounds")),
  ],
  play: () => [
    row("Full screen on Power on", "", toggle("autoFullscreen", "Full screen on Power on")),
    row("Fast-forward speed", "Tap the key to keep it on. Hold it for a burst.", seg("speed.ff", "Fast-forward speed", [["2.0", "2×"], ["3.0", "3×"], ["4.0", "4×"]]), "wide"),
  ],
  /** @param {{system: string, layout: () => string}} [game] the running game, in the pause panel */
  screen: (game) => {
    const rows = [];
    if (!game) {
      rows.push(row("Games with two screens", "Automatic follows how you hold the device.", select("ds.layout", "Games with two screens", [["auto", "Automatic"], ...LAYOUTS]), "wide"));
    } else if (game.system === "nds") {
      const swap = toggle("ds.swap", "Swap screens");
      const swapRow = row("Swap screens", " ", swap);
      const show = (layout) => {
        swap.disabled = layout === "bigBottom";
        swapRow.querySelector("small").textContent = swap.disabled ? "Not available with Large touch." : "";
      };
      show(game.layout());
      rows.push(
        row("Screens", "", choice({ cls: "pick", label: "Screens", value: game.layout(), options: dsLayouts(), pick: (v) => (settings.set("ds.layout", v), show(v)) }), "wide"),
        swapRow,
      );
    }
    rows.push(pictureSize(game ? [game.system] : Object.keys(SYSTEMS_UI)), row("Filter", "", select("video.upscale", "Filter", FILTERS), "wide"));
    return rows;
  },
  touch: () => [
    row("Button size", "", range("controls.size", "Button size", 0.8, 1.2), "wide"),
    row("Left-handed", "Swaps the D-pad and the buttons.", toggle("controls.leftHanded", "Left-handed")),
    "vibrate" in navigator ? row("Haptics", "A light tap on every press.", toggle("haptics", "Haptics")) : null,
    row(
      "Shell",
      "The body around the game.",
      choice({
        cls: "swatches",
        label: "Shell colour",
        value: settings.get("shell"),
        options: [["theme", "Match theme"], ["coral", "Coral"], ["cart", "Match cartridge"]].map(([v, t]) => [v, null, { "aria-label": t, title: t, class: `sw-${v}` }]),
        pick: (v) => settings.set("shell", v),
      }),
    ),
    row("Edge opacity", "Only when buttons sit over the picture.", range("controls.opacity", "Edge opacity", 0.3, 1), "wide"),
  ],
};

export function openSettings() {
  const pane = el("div", { class: "pane", role: "tabpanel" });
  const show = (id) => {
    pane.replaceChildren(...panes[id]().filter(Boolean));
    pane.scrollTop = 0;
  };
  const d = sheet(
    { class: "sheet settings", "aria-labelledby": "settings-title" },
    el("header", {}, el("h2", { id: "settings-title" }, "Settings"), iconBtn("Close", () => d.close(), "close")),
    tabs([["look", "Look"], ["play", "Play"], ["screen", "Screen"], ["touch", "Touch"]], "look", show),
    pane,
    el("p", { class: "fine" }, "Saved on this device only."),
  );
  show("look");
}
