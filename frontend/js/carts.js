// The cartridge, drawn the same way on the shelf, in the launch and on the boot screen (ADR-0019).

import { el } from "./api.js";
import { labelArt } from "./art.js";
import { systemUi } from "./systems.js";

export const accent = (system) => `--accent: var(--sys-${system}, var(--c-muted))`;

/** Cover art; once loaded, its aspect ratio sizes the label window (see .cart-label.has-cover). */
function coverImg(src) {
  const img = el("img", { src, alt: "", loading: "lazy", decoding: "async", draggable: "false" });
  const fit = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ratio = Math.min(2, Math.max(0.5, img.naturalWidth / img.naturalHeight));
    img.parentElement?.style.setProperty("--cov", ratio.toFixed(3));
  };
  img.addEventListener("load", fit, { once: true });
  return img;
}

/** @param {{id: string, title: string, system: string, coverUrl?: string | null}} rom */
export function cartBody(rom) {
  const ui = systemUi(rom.system);
  return el(
    "span",
    { class: "cart-body", "data-shape": ui.shape, "aria-hidden": "true" },
    el(
      "span",
      { class: `cart-label${rom.coverUrl ? " has-cover" : ""}` },
      rom.coverUrl ? coverImg(rom.coverUrl) : labelArt(rom.id),
      el("span", { class: "cart-tag" }, ui.tag),
      rom.coverUrl ? null : el("span", { class: "cart-title" }, rom.title),
    ),
  );
}
