// Component specimens for the review page. Each cell is [markup, state name, rule].
import { cartBody, accent } from "./q.js";
import { game } from "./data.js";
import { ic, shot } from "./art.js";

const g = game("gba-0"), h = game("nes-0");
const btn = (t, c = "", a = "") => `<button type="button" class="btn ${c}" ${a}>${t}</button>`;
const key = (i, t, c = "", a = "") => `<button type="button" class="syskey ${c}" ${a}>${ic(i)}<span>${t}</span></button>`;
const cart = (x, c = "", star = "") => `<button type="button" class="cart ${c}" aria-label="${x.title}" style="${accent(x)}"><span class="tilt">${cartBody(x)}${star}</span></button>`;
const slot = (n, img, t, d, c = "") => `<button type="button" class="slot ${c}">${img}<b>${n}</b><span>${t}<small>${d}</small></span></button>`;
const mem = (on, t, at, newer) => `<button type="button" role="radio" aria-checked="${on}" class="memcard"><span class="tick">${ic("check")}</span><b>${t}</b><span class="at">${at}</span><small>128 KB</small>${newer ? "<em>Newer</em>" : ""}</button>`;
const sw = (on) => `<button type="button" role="switch" class="switch" aria-checked="${on}" aria-label="Example"><i></i></button>`;
const toast = (tone, i, t, undo) => `<div class="toast" data-tone="${tone}">${ic(i)}<span>${t}</span>${undo ? '<button type="button">Undo</button>' : ""}</div>`;

export const SPECS = [
  ["Cartridge", "Height comes from --cart-h, width from the system’s shape. A cover is never cropped; its title then prints on the shelf edge. Tap plays. Hold, right-click or the dots turn it over.", [
    [cart(h), "Resting", "Base touches the wood"], [cart(h, "up"), "Hover", "Lifts 12 px"], [cart(h, "up force-focus"), "Focus", "Same lift plus a ring"], [cart(h, "down"), "Pressed", "4 px, 98%"],
    [cart(g, "", `<span class="sticker">${ic("star")}</span>`), "Favourite", "Star sticker"], [cart(game("gba-1")), "With a cover", "Whole picture, any ratio"]]],
  ["Button", "44 px high. One coral button per view, and it names what happens.", [
    [btn("Load", "pri"), "Main", ""], [btn("Save over it"), "Second", ""], [btn("Load", "pri force-focus"), "Focus", "3 px ring, 2 px gap"], [btn("Load", "pri pressed"), "Pressed", ""], [btn("Checking", "pri", 'aria-busy="true"'), "Busy", "Word changes, size doesn’t"], [btn("Load", "pri off", "disabled"), "Disabled", "Only when the reason is on screen"], [btn('<i class="led"></i>Power on', "power"), "Power", "Starts a game or signs in"]]],
  ["Shell key", "54 × 50 px on the shell, always with a word. 2× also works as a hold.", [
    [key("save", "Save"), "Resting", ""], [key("save", "Save", "pressed"), "Pressed", "Travels 2 px"], [key("save", "Save", "force-focus"), "Focus", ""], [key("ff", "2×", "", 'aria-pressed="true"'), "Latched", "Stays coral while on"], [key("save", "Save", "off", "disabled"), "Disabled", "While a save is running"]]],
  ["Save slot", "Picture, number, time, device. A filled slot opens its detail; an empty one saves at once.", [
    [slot(2, `<img src="${shot(g, 610)}" alt="">`, "Yesterday, 5:14 PM", "iPhone"), "Filled", "Opens detail"], [slot(4, `<span class="hole">${ic("save")}</span>`, "Empty", "Tap to save here", "empty"), "Empty", "Saves in one tap"], [slot(2, `<img src="${shot(g, 610)}" alt="">`, "Yesterday, 5:14 PM", "iPhone", "force-focus"), "Focus", ""], [slot(3, `<span class="hole">${ic("alert")}</span>`, "No picture", "Mac"), "Picture missing", "Still loads"]]],
  ["Memory card", "One side of a conflict. The newer one starts picked. Time and size always show.", [
    [mem(true, "This iPhone", "Today, 9:14 PM", true), "Picked", ""], [mem(false, "Cloud, from Mac", "Today, 6:40 PM"), "Not picked", "Kept on this device afterwards"]]],
  ["Switch", "The dot moves and the track fills, so it never relies on colour alone.", [[sw(false), "Off", ""], [sw(true), "On", ""]]],
  ["Message", "One at a time. Read out to screen readers. Undo stays for 10 seconds.", [[toast("", "check", "Saved to slot 4.", 1), "With Undo", ""], [toast("bad", "alert", "Couldn’t save. Your slots haven’t changed."), "Failed", "Says what is still safe"]]],
];
export const specHtml = () => SPECS.map(([n, d, cells]) => `<div class="comp"><h3>${n}</h3><p>${d}</p><div class="q spec">${cells.map(([m, s, r]) => `<div class="cell">${m}<p><b>${s}</b>${r ? `<br>${r}` : ""}</p></div>`).join("")}</div></div>`).join("");
