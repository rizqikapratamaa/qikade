import { mount } from "./q.js";
const cs = getComputedStyle(document.getElementById("probe")), px = (k) => parseFloat(cs[k]) || 0;
const safe = () => ({ t: px("paddingTop"), r: px("paddingRight"), b: px("paddingBottom"), l: px("paddingLeft") });
const touch = matchMedia("(pointer: coarse)").matches;
const app = mount(document.getElementById("app"), { live: true, demo: true, touch, safe: safe(), ios: /iPhone/.test(navigator.userAgent) && !navigator.standalone, fullscreenEl: document.documentElement, state: { screen: "login" } });
addEventListener("resize", () => app.setTouch(touch, safe()));
window.qikade = app; // for poking at states from the console
