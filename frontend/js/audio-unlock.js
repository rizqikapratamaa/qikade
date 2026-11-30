// iPhone/iPad Safari audio fixes for the emulator (ADR-0021).
//  1. WebAudio is muted by the ringer (silent) switch unless the page's audio session is "playback".
//     Safari 16.4+ has navigator.audioSession; older versions need an HTML <audio> element playing,
//     so a looping silent clip (frontend/audio/silence.wav, generated, not from any game) is used.
//  2. EmulatorJS' AudioContext (OpenAL in the core) is created after async work, outside the click,
//     so it starts "suspended" and only a user gesture can resume it. We retry on every gesture
//     (touchend and click count as gestures on iOS; pointerdown does not) and when the tab returns.

export function installAudioUnlock(getEmulator) {
  let silent = null;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    else {
      silent = new Audio("/audio/silence.wav");
      silent.loop = true;
      silent.setAttribute("playsinline", "");
    }
  } catch {
    /* not supported: nothing else to do */
  }

  function unlock() {
    try {
      const ctx = getEmulator()?.Module?.AL?.currentCtx?.audioCtx;
      if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
      if (silent?.paused) silent.play().catch(() => {});
    } catch {
      /* emulator not ready yet */
    }
  }

  for (const type of ["touchend", "click", "keydown"]) document.addEventListener(type, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) unlock();
  });
  return unlock;
}
