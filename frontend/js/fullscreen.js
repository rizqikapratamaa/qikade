// One fullscreen state machine for the player (ADR-0021).
//   enter() / exit() / toggle() / isActive() / mode() and "change" events ({active, mode}).
// Native: the Fullscreen API on the player container (desktop, Android, recent iPad).
// Pseudo: everywhere else (iPhone Safari): the stage is already position:fixed over the whole
// dynamic viewport with safe-area padding; pseudo mode adds the immersive class (HUD hidden,
// page scrolling and gestures locked). Orientation lock is attempted only in native fullscreen.

const events = new EventTarget();
let target = null;
let pseudo = false;
let orientation = null; // "landscape" | "portrait" | null

function nativeElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

export function init(el, { orientationFor } = {}) {
  target = el;
  const onChange = () => {
    if (!nativeElement() && !pseudo) unlockOrientation();
    emit();
  };
  document.addEventListener("fullscreenchange", onChange);
  document.addEventListener("webkitfullscreenchange", onChange);
  if (orientationFor) orientation = orientationFor;
}

export function nativeSupported() {
  if (!target) return false;
  const can = target.requestFullscreen || target.webkitRequestFullscreen;
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false;
  return !!can && !!enabled;
}

export function isActive() {
  return !!nativeElement() || pseudo;
}

export function mode() {
  return nativeElement() ? "native" : pseudo ? "pseudo" : null;
}

function emit() {
  document.documentElement.classList.toggle("is-fullscreen", isActive());
  document.documentElement.classList.toggle("is-pseudo-fullscreen", pseudo);
  events.dispatchEvent(new CustomEvent("change", { detail: { active: isActive(), mode: mode() } }));
}

async function lockOrientation() {
  const want = typeof orientation === "function" ? orientation() : orientation;
  if (!want) return;
  try {
    await screen.orientation?.lock?.(want);
  } catch {
    /* only works in fullscreen on some platforms; rejection is expected elsewhere */
  }
}

function unlockOrientation() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* ignore */
  }
}

// Safari (macOS/iPadOS) showed a white screen when the stage element itself, which contains the
// emulator's WebGL canvas, was put in native fullscreen. The stage already covers the viewport, so
// on WebKit we fullscreen the whole document instead: same look, no element moved to the top layer.
const isWebKitSafari = /^((?!chrome|chromium|crios|fxios|android).)*safari/i.test(navigator.userAgent);

function fullscreenTarget() {
  return isWebKitSafari ? document.documentElement : target;
}

/** Must be called from a user gesture (click, key press, tap). */
export async function enter() {
  if (isActive()) return;
  if (nativeSupported()) {
    const el = fullscreenTarget();
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else el.webkitRequestFullscreen();
      await lockOrientation();
      return;
    } catch {
      /* fall through to pseudo fullscreen */
    }
  }
  pseudo = true;
  window.scrollTo(0, 0);
  emit();
}

export async function exit() {
  if (pseudo) {
    pseudo = false;
    emit();
    return;
  }
  if (!nativeElement()) return;
  unlockOrientation();
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else document.webkitExitFullscreen?.();
  } catch {
    /* already left */
  }
}

export function toggle() {
  return isActive() ? exit() : enter();
}

/** Re-apply the orientation lock (e.g. after the DS layout changed) when in native fullscreen. */
export function relockOrientation() {
  if (nativeElement()) lockOrientation();
}

export function on(type, fn) {
  events.addEventListener(type, fn);
}
