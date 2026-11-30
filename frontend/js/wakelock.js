// Screen Wake Lock while a game is running (ADR-0021). Released when hidden or paused and
// re-acquired when visible again. Every call is best effort.

let sentinel = null;
let wanted = false;

async function acquire() {
  if (!wanted || sentinel || document.visibilityState !== "visible") return;
  try {
    sentinel = await navigator.wakeLock?.request("screen");
    sentinel?.addEventListener("release", () => {
      sentinel = null;
    });
  } catch {
    sentinel = null; // unsupported, denied, or not visible
  }
}

async function release() {
  const s = sentinel;
  sentinel = null;
  try {
    await s?.release();
  } catch {
    /* ignore */
  }
}

export function keepAwake(on) {
  wanted = on;
  if (on) acquire();
  else release();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") acquire();
  else release();
});
