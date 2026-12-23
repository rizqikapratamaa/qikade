// Direction B, "The counter". Still compositions only: enough to judge the idea, not a second build.
import { cartBody, accent } from "./q.js";
import { SYSTEMS, GAMES, game } from "./data.js";
import { ic, MARK, shot } from "./art.js";

const DIAL = Object.values(SYSTEMS).map((v) => v.tag);
const cart = (id, cls) => `<span class="b-cart ${cls}" style="${accent(game(id))}">${cartBody(game(id))}</span>`;
const library = (wide) => `<div class="b-top"><span class="wordmark">${MARK}<span>Qikade</span></span><span class="b-tools">${ic("search")}${ic("user")}</span></div>
  <div class="b-crate">${wide ? cart("snes-2", "far l") : ""}${cart("nds-0", "near l")}${cart("gba-0", "mid")}${cart("gbc-0", "near r")}${wide ? cart("nes-0", "far r") : ""}</div>
  <div class="b-counter"><div class="b-now"><h3>Ember Vale</h3><p>Today, 9:12 PM, iPhone</p><span class="btn power">${ic("play")}Continue</span></div>
  <div class="b-dial"><i></i>${DIAL.map((t) => `<span class="${t === "GBA" ? "on" : ""}">${t}</span>`).join("")}</div><p class="b-count">Game 7 of ${GAMES.filter((g) => g.sys === "gba").length}</p></div>`;

const ghost = `<span class="b-pad"><i></i><i></i></span><span class="b-ab"><b>B</b><b>A</b></span>`;
const wheel = `<span class="b-wheel">${[["save", "Save"], ["load", "Load"], ["ff", "2×"], ["shelf", "Shelf"], ["gear", "More"]].map(([i, t], n) => `<span style="--n:${n}">${ic(i)}${t}</span>`).join("")}<em>${ic("pause")}</em></span>`;
const player = (w, h) => `<img class="b-game" src="${shot(game("gba-0"), 460, w, h)}" alt="">${ghost}${wheel}`;

export const B = {
  "lib-desktop": ["desktop", "Library on a desktop", () => library(true)],
  "lib-portrait": ["portrait", "Library on a phone", () => library(false)],
  "play-portrait": ["portrait", "Player on a phone, wheel open", () => player(240, 160)],
  "play-landscape": ["landscape", "Player sideways, wheel open", () => player(240, 160)],
};
