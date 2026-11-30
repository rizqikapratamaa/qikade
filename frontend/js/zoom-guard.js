// iOS Safari ignores `user-scalable=no` and, in practice, `touch-action: none` for double-tap zoom
// and pinch zoom (ADR-0021). Block both here. Imported by every page module. Touch events exist in
// every touch browser (Safari and Chrome/Firefox on iOS are all WebKit; Chrome, Firefox, Samsung
// Internet on Android), so this guard is not browser-specific; `touch-action: manipulation` in
// base.css is the declarative second layer.

let lastTouchEnd = 0;

document.addEventListener(
  "touchend",
  (e) => {
    const now = Date.now();
    const editable = e.target instanceof Element && e.target.closest("input, textarea, select");
    // A second tap within 350 ms is what Safari turns into a zoom. This also drops the synthesized
    // click of that second tap, which is the price of not zooming.
    if (now - lastTouchEnd < 350 && !editable) e.preventDefault();
    lastTouchEnd = now;
  },
  { passive: false, capture: true }, // capture: runs even if a page handler stops propagation
);

// Safari-only pinch events.
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (e) => e.preventDefault(), { capture: true });
}
