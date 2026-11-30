// Nintendo DS touch screen (ADR-0022).
//
// Verified against EmulatorJS 4.2.3 + its melonDS core with a homebrew test cartridge:
// - core option melonds_touch_mode = "Touch" makes the core read absolute RetroArch *pointer*
//   input, which the web input driver takes from touch events on the canvas
//   (touchstart/touchmove/touchend listeners registered by the core's Emscripten glue);
// - the core maps canvas coordinates to the bottom screen itself, honouring the screen layout
//   and RetroArch's letterboxing; touches on the top screen are ignored;
// - mouse events do not drive the pointer in "Touch" mode, and "Mouse" mode is a relative cursor.
// So this module turns every Pointer Event (mouse, pen, touch) over the bottom screen into a
// synthetic touch event on the canvas, clamped to the bottom screen while dragging. The
// Emscripten handler only reads `touches`, `changedTouches`, `targetTouches` and the
// identifier/client/screen/page coordinates, so a plain Event works in every browser.

export const DS_W = 256;
export const DS_H = 192;

/** Our layout names -> melonDS `melonds_screen_layout` values. */
export const DS_LAYOUTS = {
  stacked: { core: "Top/Bottom", swapped: "Bottom/Top" },
  side: { core: "Left/Right", swapped: "Right/Left" },
  bigBottom: { core: "Hybrid Bottom", swapped: "Hybrid Bottom" }, // swap is not offered for this one
};

/** Core output size per melonDS layout (screen gap 0), as measured with getVideoDimensions(). */
export const CORE_DIMS = {
  "Top/Bottom": { w: 256, h: 384 },
  "Bottom/Top": { w: 256, h: 384 },
  "Left/Right": { w: 512, h: 192 },
  "Right/Left": { w: 512, h: 192 },
  "Hybrid Bottom": { w: 772, h: 384 },
};

export function coreLayoutName(layout, swap) {
  const l = DS_LAYOUTS[layout] || DS_LAYOUTS.stacked;
  return swap ? l.swapped : l.core;
}

/** Native geometry of the whole DS picture for a core layout, for the stage layout math. */
export function dsVideo(coreLayout, dims = CORE_DIMS[coreLayout]) {
  const d = dims || CORE_DIMS["Top/Bottom"];
  return { h: d.h, dar: d.w / d.h };
}

/** The core letterboxes its picture inside the canvas: the fitted, centred content rectangle. */
export function contentRect(rect, dims) {
  const s = Math.min(rect.width / dims.w, rect.height / dims.h);
  const width = dims.w * s;
  const height = dims.h * s;
  return { left: rect.left + (rect.width - width) / 2, top: rect.top + (rect.height - height) / 2, width, height };
}

/** Where the bottom (touch) screen is, in client coordinates, or null if it is not shown. */
export function bottomScreenRect(rect, layout) {
  const dims = layout.dims || CORE_DIMS[layout.core];
  if (!dims) return null;
  const c = contentRect(rect, dims);
  const sx = c.width / dims.w;
  const sy = c.height / dims.h;
  let r; // in core pixels
  switch (layout.core) {
    case "Top/Bottom":
      r = { x: 0, y: dims.h / 2, w: dims.w, h: dims.h / 2 };
      break;
    case "Bottom/Top":
      r = { x: 0, y: 0, w: dims.w, h: dims.h / 2 };
      break;
    case "Left/Right":
      r = { x: dims.w / 2, y: 0, w: dims.w / 2, h: dims.h };
      break;
    case "Right/Left":
      r = { x: 0, y: 0, w: dims.w / 2, h: dims.h };
      break;
    case "Hybrid Bottom": {
      // Big screen fills the height on the left; melonDS pads the extra width evenly around it
      // (772 = 2 + 512 + 2 + 256 for the 2x hybrid), measured with the DS test cartridge.
      const scale = dims.h / DS_H;
      r = { x: Math.max(0, (dims.w - DS_W * scale - DS_W) / 2), y: 0, w: DS_W * scale, h: dims.h };
      break;
    }
    case "Bottom Only":
      r = { x: 0, y: 0, w: dims.w, h: dims.h };
      break;
    default:
      return null;
  }
  return { left: c.left + r.x * sx, top: c.top + r.y * sy, width: r.w * sx, height: r.h * sy };
}

/**
 * Map a client point to DS touch-screen pixel coordinates.
 * @param {{left:number,top:number,width:number,height:number}} rect canvas bounding rect (after CSS transforms)
 * @param {{core:string, dims?:{w:number,h:number}}} layout
 * @param {number} x clientX  @param {number} y clientY
 * @param {{clamp?: boolean}} [opts] clamp: keep a drag that leaves the screen on its edge
 * @returns {{x:number,y:number}|null} null when the point is not on the touch screen
 */
export function mapPointerToDsTouch(rect, layout, x, y, opts = {}) {
  const b = bottomScreenRect(rect, layout);
  if (!b || b.width <= 0 || b.height <= 0) return null;
  let u = ((x - b.left) / b.width) * DS_W;
  let v = ((y - b.top) / b.height) * DS_H;
  const inside = u >= 0 && u < DS_W && v >= 0 && v < DS_H;
  if (!inside && !opts.clamp) return null;
  u = Math.min(DS_W - 1, Math.max(0, Math.floor(u)));
  v = Math.min(DS_H - 1, Math.max(0, Math.floor(v)));
  return { x: u, y: v };
}

/** Inverse of mapPointerToDsTouch: client coordinates of the centre of a DS pixel. */
export function dsTouchToClient(rect, layout, p) {
  const b = bottomScreenRect(rect, layout);
  if (!b) return null;
  return { x: b.left + ((p.x + 0.5) / DS_W) * b.width, y: b.top + ((p.y + 0.5) / DS_H) * b.height };
}

/**
 * RetroArch's web input turns a touch into pointer coordinates as
 * targetX * devicePixelRatio / canvas.width (and likewise for y), i.e. it assumes the canvas
 * backing store is exactly CSS size x DPR. Verified with the DS test cartridge. When the backing
 * store lags behind (first frames after a resize/rotation, emulated DPRs), compensate so the core
 * still lands on the intended pixel. With a correctly sized canvas this is the identity.
 */
export function coreClientPoint(rect, backing, dpr, p) {
  const kx = backing.width / (rect.width * dpr);
  const ky = backing.height / (rect.height * dpr);
  const ok = (k) => Number.isFinite(k) && k > 0;
  return {
    x: rect.left + (p.x - rect.left) * (ok(kx) ? kx : 1),
    y: rect.top + (p.y - rect.top) * (ok(ky) ? ky : 1),
  };
}

function touchEvent(type, canvas, point, id, active) {
  const t = { identifier: id, target: canvas, clientX: point.x, clientY: point.y, pageX: point.x + scrollX, pageY: point.y + scrollY, screenX: point.x, screenY: point.y };
  const list = active ? [t] : [];
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(e, {
    touches: { value: list },
    targetTouches: { value: list },
    changedTouches: { value: [t] },
  });
  return e;
}

/**
 * Pointer layer over the bottom screen. One stylus at a time (the first pointer down); other
 * pointers on the overlay are ignored, so a finger on the virtual D-pad never interferes.
 */
export class DsTouch {
  /**
   * @param {object} o
   * @param {HTMLElement} o.overlay  element positioned over the bottom screen (outside EmulatorJS' DOM)
   * @param {() => HTMLCanvasElement|null} o.canvas
   * @param {() => {core:string, dims?:{w:number,h:number}}} o.layout
   */
  constructor(o) {
    Object.assign(this, o);
    this.active = null; // { pointerId, touchId }
    this.nextId = 1;
    const ov = o.overlay;
    ov.addEventListener("pointerdown", (e) => this.down(e));
    ov.addEventListener("pointermove", (e) => this.move(e));
    ov.addEventListener("pointerup", (e) => this.up(e));
    ov.addEventListener("pointercancel", (e) => this.up(e));
    ov.addEventListener("lostpointercapture", (e) => this.up(e));
    ov.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  send(type, e) {
    const canvas = this.canvas();
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const layout = this.layout();
    const ds = mapPointerToDsTouch(rect, layout, e.clientX, e.clientY, { clamp: type !== "touchstart" });
    if (!ds) return false;
    const p = coreClientPoint(rect, canvas, devicePixelRatio || 1, dsTouchToClient(rect, layout, ds));
    canvas.dispatchEvent(touchEvent(type, canvas, p, this.active.touchId, type !== "touchend"));
    return true;
  }

  down(e) {
    if (this.active || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    this.active = { pointerId: e.pointerId, touchId: this.nextId++ };
    if (!this.send("touchstart", e)) {
      this.active = null;
      return;
    }
    try {
      this.overlay.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best effort */
    }
  }

  move(e) {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    e.preventDefault();
    this.send("touchmove", e);
  }

  up(e) {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    this.send("touchend", e);
    this.active = null;
  }
}
