// Toast notifications: one polite live region, stacked bottom-centre, auto-dismissed.

let region = null;

function ensureRegion() {
  if (region && document.body.contains(region)) return region;
  region = document.createElement("div");
  region.className = "toasts";
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  document.body.append(region);
  return region;
}

/** @param {string} text @param {{type?: "info"|"ok"|"warn"|"error", ms?: number}} [opts] */
export function toast(text, { type = "info", ms = 3500 } = {}) {
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = text;
  ensureRegion().append(el);
  const close = () => {
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 250);
  };
  setTimeout(close, ms);
  el.addEventListener("click", close);
  return close;
}
