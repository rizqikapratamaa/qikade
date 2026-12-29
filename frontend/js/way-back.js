// The way back to a table after its tab or the whole app was closed (ADR-0034). The device remembers the
// last seat; the server says whether it is still there before anything is offered.

import { el } from "./api.js";
import { showCode } from "./arcade-cards.js";
import { btn, iconBtn } from "./ui.js";

const KEY = "qikade:arcade:seat";
const TITLES = { lamps: "Seven Lamps", tycoon: "World Tycoon", ludo: "Ludo: Shadow Village", wolf: "Wolf Moon: Pine Hollow", poker: "Candlewick Poker" };

function kept() {
  try {
    const seat = JSON.parse(localStorage.getItem(KEY));
    return /^[A-Z0-9]{6}$/.test(seat?.code) && typeof seat.token === "string" ? seat : null;
  } catch {
    return null;
  }
}

export function keepSeat({ code, token }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, token }));
  } catch {
    /* storage off: only this tab can come back */
  }
}

/** Forget a seat that was given up or is gone. A newer one, taken in another tab, stays. */
export function dropSeat(seat) {
  try {
    if (seat && kept()?.token === seat.token) localStorage.removeItem(KEY);
  } catch {
    /* storage off */
  }
}

/** The remembered seat if it still exists, else null. Asks the server nothing when there is none. */
export async function findSeat() {
  const seat = kept();
  if (!seat) return null;
  try {
    const res = await fetch(`/api/arcade/rooms/${seat.code}/seat`, { headers: { "x-arcade-token": seat.token }, cache: "no-store" });
    if (res.status === 401) dropSeat(seat);
    if (!res.ok) return null;
    const { game, connected } = await res.json();
    return { ...seat, game, connected };
  } catch {
    return null;
  }
}

/** A card at the foot of the home page and the shelf, for a seat that nobody is on. */
export async function offerWayBack() {
  const table = await findSeat();
  if (!table || table.connected) return;
  const card = el(
    "aside",
    { class: "way-back", "aria-label": "Your table" },
    el("p", {}, el("b", {}, `Your ${TITLES[table.game] ?? "game"} table is still open`), el("span", {}, `Room ${showCode(table.code)}`)),
    btn("Go back", () => location.assign(`/arcade#${table.code}`), { cls: "pri" }),
    iconBtn("Not now", () => card.remove(), "close"),
  );
  document.body.append(card);
}
