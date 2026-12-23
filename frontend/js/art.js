// Everything drawn: icons, and the printed label a cartridge gets when its owner added no cover
// (ADR-0019). All original line art. The markup below is constant; nothing from a user or the
// server is ever put into it.

const P = (d, x = "") => `<path d="${d}" ${x}/>`;
const ICONS = {
  search: `<circle cx="11" cy="11" r="6.5"/>${P("M16 16l4.5 4.5")}`,
  pause: P("M8 5v14M16 5v14", 'stroke-width="3.4"'),
  play: P("M7 4.5l12 7.5-12 7.5z", 'fill="currentColor"'),
  ff: P("M3.5 6l8 6-8 6zM12.5 6l8 6-8 6z", 'fill="currentColor"'),
  save: P("M12 3.5v10M8 9.8l4 4 4-4M4.5 15.5v5h15v-5"),
  load: P("M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"),
  full: P("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"),
  dots: `<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>`,
  star: P("M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"),
  shelf: P("M4 5h4v9H4zM10 3h4v11h-4zM16 6h4v8h-4zM2.5 18.5h19"),
  stack: P("M4 5h16v3.6H4zM4 10.2h16v3.6H4zM4 15.4h16V19H4z"),
  sort: P("M7 5v14l-3-3m3 3l3-3M13 6h8M13 12h6M13 18h4"),
  user: `<circle cx="12" cy="8" r="3.8"/>${P("M4.5 20c1-4 4-5.6 7.5-5.6s6.5 1.6 7.5 5.6")}`,
  back: P("M15 5l-7 7 7 7"),
  next: P("M9 5l7 7-7 7"),
  close: P("M6 6l12 12M18 6L6 18"),
  check: P("M5 12.5l4.5 4.5L19 7.5", 'stroke-width="2.8"'),
  swap: P("M7 4v14l-3-3m3 3l3-3M17 20V6l-3 3m3-3l3 3"),
  book: P("M4 5.5c3-1.2 5.5-1 8 .7 2.5-1.7 5-1.9 8-.7v13c-3-1.2-5.5-1-8 .7-2.5-1.7-5-1.9-8-.7zM12 6.2v13"),
  share: P("M12 15V3.5M8 7l4-4 4 4M6 11H5v9.5h14V11h-1"),
  alert: P("M12 4v10M12 18.5v.5", 'stroke-width="3"'),
  cloud: P("M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.5a4 4 0 0 1-.5 8z"),
  trash: P("M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"),
  scan: P("M4 12a8 8 0 0 1 14-5.3M20 4v4.5h-4.5M20 12a8 8 0 0 1-14 5.3M4 20v-4.5h4.5"),
  gear: `${P("M4 7h10M18 7h2M4 17h4M12 17h8")}<circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>`,
  exit: P("M14 4H5v16h9M10 12h11M17 8l4 4-4 4"),
};

function svg(markup) {
  const t = document.createElement("template");
  t.innerHTML = markup;
  return t.content.firstElementChild;
}

export function icon(name) {
  return svg(`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);
}

/** Static pages mark where an icon goes with data-ic="name". */
export function fillIcons(root = document) {
  for (const n of root.querySelectorAll("[data-ic]")) n.prepend(icon(n.dataset.ic));
}

/** FNV-1a with a final mix, so ids that differ in one character land far apart. */
export function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Printed label art as an SVG string. The ROM id seeds it: the same picture on every device. */
export function labelMarkup(seed) {
  const r = (i) => (hash(`${seed}:${i}`) % 1000) / 1000;
  const pick = (i, list) => list[Math.floor(r(i) * list.length)];
  const ink = "#231c16";
  const ac = "var(--accent)";
  const hi = pick(2, ["#e8b04a", "#e0573d", "#3f8f86", "#6a5acd", "#f3ecdf"]);
  const bg = pick(4, ["var(--accent)", "#f0cf8e", "#9fc9c2", "#e9a58c", "#2f3550"]);
  const x = 25 + r(3) * 50;
  const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  const ray = (i) => `${x + Math.cos((i * Math.PI) / 11) * 110} ${62 - Math.sin((i * Math.PI) / 11) * 110}`;
  const art = pick(1, [
    // sun over stripes
    () => `<circle cx="${x}" cy="34" r="19" fill="${hi}"/>${[36, 42, 48, 54].map((y, i) => `<rect y="${y}" width="100" height="${2 + i}" fill="${ac}"/>`).join("")}`,
    // mountains
    () => `<path d="M${x - 60} 62l40-${26 + r(6) * 18} 16 14 24-${22 + r(7) * 18} 46 ${40 + r(8) * 14}v12z" fill="${ink}"/><path d="M0 60V50l30-14 26 16 24-12 20 10v10z" fill="${hi}"/>`,
    // skyline
    () => many(9, (i) => `<rect x="${i * 12 - 2}" y="${12 + r(i + 9) * 30}" width="10" height="60" fill="${i % 3 === 1 ? hi : ink}"/>`),
    // waves
    () => [18, 30, 42, 54].map((y, i) => `<path d="M-10 ${y}q10-9 20 0t20 0 20 0 20 0 20 0 20 0" fill="none" stroke="${i % 2 ? hi : ink}" stroke-width="5"/>`).join(""),
    // rays
    () => many(12, (i) => `<path d="M${x} 62L${ray(i)}L${ray(i + 0.5)}z" fill="${i % 2 ? hi : ink}"/>`),
    // ringed planet
    () => `<circle cx="${x}" cy="30" r="13" fill="${ink}"/>${[20, 28].map((q, i) => `<ellipse cx="${x}" cy="30" rx="${q * 1.5}" ry="${q * 0.5}" fill="none" stroke="${i ? ink : hi}" stroke-width="3" transform="rotate(${-20 + r(5) * 40} ${x} 30)"/>`).join("")}`,
    // stairs
    () => many(8, (i) => `<rect x="${i * 13}" y="${54 - i * 6}" width="13" height="60" fill="${i % 2 ? ink : hi}"/>`),
  ])();
  return `<svg class="art" viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="60" fill="${bg}"/>${art}</svg>`;
}

export const labelArt = (seed) => svg(labelMarkup(seed));
