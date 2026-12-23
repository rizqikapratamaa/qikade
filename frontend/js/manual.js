// The manual: three small pages, shown once before the first game on a touch screen and always one tap
// away in the account menu and in Pause (ADR-0023).

import { el } from "./api.js";
import { icon, labelArt } from "./art.js";
import { dsLayouts } from "./settings-panel.js";
import { btn, sheet } from "./ui.js";

const b = (t) => el("b", {}, t);

const PAGES = [
  () => [
    "Your buttons",
    el("div", { class: "fig fig-shell" }, el("span", { class: "k" }, icon("ff"), "2×"), el("span", { class: "k hot" }, icon("pause"), "Pause"), el("span", { class: "k" }, icon("save"), "Save")),
    [b("Pause"), " has everything else: your saves, the picture and the controls. Hold ", b("2×"), " to skip a slow bit. On a touch screen you can resize or swap the buttons in Pause, Controls."],
  ],
  () => [
    "Two ways to save",
    el(
      "div",
      { class: "fig two" },
      el("div", {}, el("i", {}, icon("cloud")), b("In-game save"), el("span", {}, "The game’s own Save menu. Goes to all your devices by itself.")),
      el("div", {}, el("i", { style: "--accent: var(--sys-gba)" }, labelArt("manual")), b("Save state"), el("span", {}, "The Save key. Freezes this exact moment in one of 9 slots.")),
    ),
    ["Use the ", b("in-game save"), " for real progress. Use a ", b("save state"), " right before a hard part."],
  ],
  () => [
    "Games with two screens",
    el("div", { class: "fig ds3" }, dsLayouts().map(([, content]) => el("span", {}, content))),
    ["The coral screen is the one you touch. Change the layout in Pause, Screen. The game keeps running where it was."],
  ],
];

export function openManual() {
  let page = 0;
  const d = sheet({ class: "sheet manual", "aria-label": "The manual" });
  const show = (p) => {
    page = p;
    const [title, figure, text] = PAGES[p]();
    const last = p === PAGES.length - 1;
    const next = btn(last ? "Got it" : "Next", () => (last ? d.close() : show(page + 1)), { cls: "pri" });
    d.replaceChildren(
      el("h2", {}, title),
      figure,
      el("p", {}, text),
      el(
        "footer",
        {},
        el("span", { class: "dots", role: "img", "aria-label": `Page ${p + 1} of ${PAGES.length}` }, PAGES.map((_, i) => el("i", { class: i === p ? "on" : "" }))),
        last ? btn("Back", () => show(page - 1)) : btn("Skip", () => d.close()),
        next,
      ),
    );
    next.focus();
  };
  show(0);
  return d;
}
