// Keeps the phone's Back button (and a back swipe) inside a running game (ADR-0034). While a game is
// held there is one extra history entry on top of the page: Back steps off it, the page stays where it
// is, the entry is put back and the game says what Back means there.

export function createBackGuard(onBack) {
  let held = false;
  let unwinding = null; // set while our own step back is on its way

  // Chrome may skip an entry added without a tap or a key, so both also add it when it is missing.
  const push = () => {
    if (held && !unwinding && !history.state?.guard) history.pushState({ guard: true }, "");
  };
  addEventListener("popstate", () => {
    if (unwinding) return unwinding();
    if (!held || history.state?.guard) return;
    push();
    onBack();
  });
  addEventListener("click", push, true);
  addEventListener("keydown", push, true);

  return {
    hold() {
      held = true;
      push();
    },
    /** Let go, and take the extra entry away. Wait for it before navigating somewhere else. */
    release() {
      held = false;
      if (unwinding || !history.state?.guard) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          unwinding = null;
          resolve();
          push(); // held again meanwhile
        };
        const timer = setTimeout(done, 500);
        unwinding = done;
        history.back();
      });
    },
  };
}
