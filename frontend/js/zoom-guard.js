// iOS Safari ignores `user-scalable=no` and, in practice, `touch-action: none` for double-tap zoom
// and pinch zoom (ADR-0021). Block both here. Imported by every page module. Touch events exist in
// every touch browser (Safari and Chrome/Firefox on iOS are all WebKit; Chrome, Firefox, Samsung
// Internet on Android), so this guard is not browser-specific; `touch-action: manipulation` in
// base.css is the declarative second layer.

const WINDOW_MS = 350;
const NEAR_PX = 40; // a double-tap zoom needs both taps on roughly the same spot

let last = { t: 0, x: -1e3, y: -1e3 };

document.addEventListener(
  "touchend",
  (e) => {
    const now = Date.now();
    const p = e.changedTouches?.[0] ?? { clientX: 0, clientY: 0 };
    const editable = e.target instanceof Element && e.target.closest("input, textarea, select");
    // A second nearby tap within 350 ms is what Safari turns into a zoom. This also drops the
    // synthesized click of that second tap. Taps elsewhere (a game button, then a HUD button) are
    // left alone so menu clicks right after a button press still work.
    const near = Math.hypot(p.clientX - last.x, p.clientY - last.y) < NEAR_PX;
    if (now - last.t < WINDOW_MS && near && !editable) e.preventDefault();
    last = { t: now, x: p.clientX, y: p.clientY };
  },
  { passive: false, capture: true }, // capture: runs even if a page handler stops propagation
);

// Safari-only pinch events.
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (e) => e.preventDefault(), { capture: true });
}
