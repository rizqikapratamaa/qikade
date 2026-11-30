// iOS Safari ignores `user-scalable=no` and, in practice, `touch-action: none` for double-tap zoom
// and pinch zoom (ADR-0021). Block both here. Imported by every page module.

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
  { passive: false },
);

// Safari-only pinch events.
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (e) => e.preventDefault());
}
