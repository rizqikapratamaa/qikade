// Wolf Moon: Pine Hollow's big moments (ADR-0031, ADR-0020). Each scene's base style is its finished
// picture; the keyframes in wolf.css only say where things come from, and only move transform and
// opacity. No words and no names in here: the page writes those as text. No DOM, so node can test it.

import { C, c, firs, fog, p, ln, r, rain, svg, wolfHead, rangerHead, guardFigure } from "./wolf-art.js";
import { bigWolf, beach, forestRoad, manShadow, moon, pane, redSlicker, runWolf, slicker, townFace, townWindows } from "./wolf-scene.js";

const { K, f0, f1, f2, f3, sp, dp, nt, lamp, hi, red } = C;

/** How long each scene lasts, in milliseconds. Every seat gets the same ones. */
export const LENGTHS = { nightfall: 5000, hunt: 2200, guard: 2600, morning: 4000, headlights: 3400, verdict: 4600, shot: 3000, ending: 8000 };

/** One moving piece. a: "in" | "out" | "go" | "run" | "flash" | "ring". */
function m(inner, { a = "in", d = 0.6, t = 0, e = "cubic-bezier(.2,.8,.3,1)", x, y, s, o, rot, x2, org } = {}) {
  const vars = [["--x", x, "px"], ["--y", y, "px"], ["--s", s, ""], ["--o", o, ""], ["--r", rot, "deg"], ["--x2", x2, "px"]].filter(([, v]) => v !== undefined).map(([k, v, unit]) => `${k}:${v}${unit}`);
  const gone = a === "go" || a === "run" || a === "flash" || a === "out" || a === "ring";
  return `<g class="wf-fx${gone ? " wf-gone" : ""}" style="animation:wf-${a} ${d}s ${e} ${t}s both;${vars.join(";")}${org ? `;transform-origin:${org}` : ""}">${inner}</g>`;
}
const at = (x, y, k, inner) => `<g transform="translate(${x} ${y}) scale(${k})">${inner}</g>`;
/** The inner svg clips, so that a scene letterboxed on a narrow screen shows nothing from its wings. */
const stage = (inner) => svg("0 0 960 600", `<svg width="960" height="600" viewBox="0 0 960 600">${inner}</svg>`, 'class="wf-stage" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"');
/** Rain that falls for as long as its scene, and no longer: nothing here loops for ever. */
const drops = (ms, seed, n = 70, opacity = 0.4, col = f1) => `<g class="wf-fx" style="animation:wf-rain .5s linear ${Math.ceil(ms / 500)}">${rain(seed, 1000, 640, n, col, opacity, 30, 2)}</g>`;

// ---------- night ----------

export function nightfall() {
  return stage(
    townFace({ sky: nt }) +
      m(townFace({ sky: f2, day: true }), { a: "out", d: 1.8, t: 0.2, e: "linear" }) +
      m(moon(210, 120, 54), { y: 70, d: 1.8, t: 0.4 }) +
      m(fog(70, 92, 300, 70, "#1c363e"), { x: -380, o: 1, d: 2.2, t: 1.6, e: "ease-out" }) +
      m(fog(150, 60, 260, 60, "#24434b"), { x: 520, o: 1, d: 2.4, t: 1.4, e: "ease-out" }) +
      townWindows.map((q, i) => m(pane(q), { a: "out", d: 0.12, t: 1.7 + [0, 3, 1, 5, 2, 4, 7, 6, 6.5][i] * 0.32, e: "linear" })).join("") +
      drops(LENGTHS.nightfall, 3),
  );
}

const eyes = (x, y, k, t) => m(`<g class="wf-fx" style="animation:wf-blink 1.6s linear ${t + 0.3}s both">${at(x, y, k, p("M0 0L34 10L6 18Z", red) + p("M84 0L50 10L78 18Z", red))}</g>`, { d: 0.12, t, e: "linear" });
export function hunt() {
  return stage(
    r(0, 0, 960, 600, dp) + firs(81, -20, 1000, 560, 380, 520, 74, "#17303a") + eyes(150, 300, 0.8, 0.1) + eyes(700, 250, 0.7, 0.35) + fog(-40, 420, 620, 90, "#24434b") + fog(480, 440, 600, 80, "#24434b") + firs(84, -40, 1020, 640, 520, 680, 190, K) + eyes(424, 330, 1.25, 0.6) +
      p("M0 540H960V600H0Z", K) +
      [[0, 0.2], [0.05, 0.4], [0.1, 1]].map(([dt, opacity]) => `<g opacity="${opacity}">${m(at(180, 270, 1.35, runWolf(K)), { a: "run", x: -1150, x2: 1150, d: 0.5, t: 1.2 + dt, e: "linear" })}</g>`).join("") +
      drops(LENGTHS.hunt, 5, 90),
  );
}

/** Claws rake a door that no house is named by, then the lantern floods it. */
export function guard() {
  const planks = r(0, 0, 960, 600, "#24434b") + [0, 120, 240, 360, 480, 600, 720, 840].map((x) => ln(`M${x} 0V600`, 5, dp)).join("");
  return stage(
    planks + r(250, 40, 330, 560, sp, `stroke="${K}" stroke-width="10"`) + ln("M332 40V600M415 40V600M498 40V600", 5, "#24434b") + c(545, 330, 13, lamp, `stroke="${K}" stroke-width="5"`) +
      m(p("M960 0V600H420L540 330L460 0Z", lamp), { d: 0.12, t: 1.05, e: "linear" }) +
      m(p("M960 60V520H600L670 300L620 60Z", hi), { d: 0.12, t: 1.05, e: "linear" }) +
      m([0, 50, 100, 150].map((x) => p(`M${262 + x} 150L${292 + x} 146L${236 + x} 430L${220 + x} 434Z`, K)).join(""), { y: -160, d: 0.16, t: 0.62, e: "linear" }) +
      m(at(-40, 40, 1.5, p("M0 0L170 60L190 96L176 176L160 118L150 190L132 124L118 194L104 122L84 176L82 104L0 90Z", K)), { a: "go", x: -60, y: 260, d: 0.5, t: 0.35, e: "ease-in" }) +
      m(at(360, 66, 1.56, guardFigure()), { x: 520, o: 1, d: 0.42, t: 0.8, e: "cubic-bezier(.2,1.3,.4,1)" }),
  );
}

// ---------- morning ----------

/** The fog lifts off the street. `gone` shows one house with its window open. */
export function morning({ gone = true } = {}) {
  const missing = gone
    ? `<g transform="translate(150 354) scale(1.05)">${r(12, 44, 116, 74, sp, `stroke="${K}" stroke-width="4"`)}</g>` + r(196, 404, 55, 50, "#0c181c", `stroke="${K}" stroke-width="4"`) + p("M196 404L176 396V462L196 454Z", f2, 4) + p("M251 404L270 398V460L251 454Z", f2, 4)
    : "";
  return stage(
    townFace({ sky: f1, day: true }) +
      townWindows.filter((_, i) => !gone || i !== 1).map((q) => pane(q)).join("") +
      missing +
      drops(LENGTHS.morning, 4, 60, 0.8, f0) +
      m(fog(-60, 60, 760, 200, f0), { a: "go", x: -900, d: 2.2, t: 0.5, e: "ease-in" }) +
      m(fog(280, 240, 820, 200, "#cfd9d2"), { a: "go", x: 900, d: 2.2, t: 0.8, e: "ease-in" }) +
      m(fog(-120, 420, 1000, 220, f0), { a: "go", x: -1000, d: 2.2, t: 1, e: "ease-in" }),
  );
}

// ---------- the verdict ----------

/** A barn wall at the end of the road, where the headlights land. */
const barn = () =>
  r(0, 0, 960, 600, nt) + firs(91, -10, 980, 470, 200, 330, 46, "#17303a") + p("M170 470V150L480 34L790 150V470Z", "#24434b", 6) + ln("M250 470V122M330 470V92M410 470V62M550 470V62M630 470V92M710 470V122", 4, dp) + p("M150 162L480 38L810 162L816 142L480 14L144 142Z", K) + p("M0 468H960V600H0Z", "#10242a");
const beam = () => `<circle cx="480" cy="270" r="218" fill="${lamp}"/><circle cx="480" cy="270" r="186" fill="${hi}"/>` + ln("M330 158V388M410 98V446M550 98V446M630 158V388", 4, lamp) + `<ellipse cx="480" cy="520" rx="330" ry="44" fill="#b97a1c"/><ellipse cx="480" cy="520" rx="250" ry="30" fill="${lamp}"/>`;
const accused = (figure) => at(392, 226, 0.92, figure);

/** The ballots give way to a car's headlamps, and the accused is standing in them. */
export function headlights(buddy) {
  return stage(barn() + m(beam(), { d: 0.1, t: 2.35, e: "linear" }) + m(accused(slicker(buddy)), { o: 0, d: 0.1, t: 2.35, e: "linear" }) + drops(LENGTHS.headlights, 6));
}

/** The shadow on the wall tells. A wolf's and anybody else's take exactly as long. */
export function unmask(wolf, buddy) {
  const human = at(380, 80, 1.02, manShadow());
  const glow = p("M218 96L246 106L224 114Z", red) + p("M262 104L282 100L272 114Z", red);
  return stage(
    barn() +
      beam() +
      `<g class="wf-fx" style="animation:wf-in 1.2s ease-out .3s both;--o:1;--s:.6;transform-origin:50% 100%">${wolf ? m(human, { a: "out", d: 0.5, t: 1.5, e: "linear" }) : human}</g>` +
      (wolf ? m(at(258, -16, 1.06, bigWolf(false)), { s: 0.7, o: 0, d: 1, t: 1.5, e: "cubic-bezier(.2,1.2,.4,1)", org: "50% 100%" }) + m(at(258, -16, 1.06, glow), { d: 0.1, t: 2.4, e: "linear" }) : "") +
      (wolf ? m(accused(slicker(buddy)), { a: "out", d: 0.1, t: 2.9, e: "linear" }) + m(accused(redSlicker()), { d: 0.1, t: 2.9, e: "linear" }) : accused(slicker(buddy))) +
      drops(LENGTHS.verdict, 6),
  );
}

// ---------- the last shot ----------

export function shot(buddy) {
  const arms =
    p("M196 432L300 398H372V424H318L292 446L210 484Z", "#5f3a22", 5) + r(368, 398, 190, 13, K) + r(300, 384, 74, 12, K) + p("M372 398H452V420H372Z", "#5f3a22", 5) + p("M70 560L120 470Q180 420 286 414L306 446Q240 470 190 600H60Z", "#59653f", 6) + p("M282 408L322 402L330 438L296 450Z", C.skin, 5) + p("M250 600L330 500L396 424L426 446L390 520L330 600Z", "#3a4429", 6) + p("M390 408L444 404L452 436L408 448Z", C.skin, 5) + ln("M404 410L408 430M420 408L424 428M436 407L440 426", 3.5);
  return stage(
    forestRoad() +
      `<g transform="translate(690 288)"><g class="wf-fx" style="animation:wf-in .5s cubic-bezier(.5,0,.8,.4) 1.24s both;--o:1;--r:-78deg;transform-origin:62px 200px;transform-box:view-box"><g transform="rotate(78 62 200) scale(.62)">${slicker(buddy, "blown")}</g></g></g>` +
      drops(LENGTHS.shot, 7) +
      at(-30, 120, 1.36, rangerHead()) +
      `<g class="wf-fx" style="animation:wf-in .18s ease-out 1.1s both;--o:1;--x:16px">${arms}</g>` +
      m(p("M560 404L612 366L602 394L668 390L612 406L660 436L602 420L606 454L578 422L556 412Z", hi, 4), { a: "flash", d: 0.4, t: 1.08, e: "linear" }) +
      m(r(610, 402, 130, 5, hi), { a: "flash", d: 0.26, t: 1.12, e: "linear" }) +
      m(`<g transform="rotate(20 350 330)">${r(340, 316, 34, 15, lamp, `stroke="${K}" stroke-width="4"`)}</g>`, { x: -30, y: 76, d: 0.4, t: 1.2, rot: -160 }),
  );
}

// ---------- the endings ----------

const redEyes = (q) => at(q.x + q.w / 2 - 21, q.y + q.h / 2 - 6, 0.5, p("M0 0L34 10L6 18Z", red) + p("M84 0L50 10L78 18Z", red));

export function wolvesWin() {
  const town = townFace({ sky: "none" });
  return stage(
    r(0, 0, 960, 600, "#2a0b12") +
      m(c(480, 250, 226, red), { y: 240, o: 1, d: 2.6, t: 2.4, e: "ease-out" }) +
      m(at(262, 6, 1.04, bigWolf(false)), { y: 420, o: 1, d: 2.4, t: 3.2, e: "cubic-bezier(.2,.7,.2,1)" }) +
      m(at(262, 6, 1.04, p("M218 96L246 106L224 114Z", hi) + p("M262 104L282 100L272 114Z", hi)), { d: 0.1, t: 5.6, e: "linear" }) +
      town +
      townWindows.map((q, i) => m(redEyes(q), { d: 0.1, t: 2.2 + i * 0.34, e: "linear" }) + m(pane(q), { a: "out", d: 0.1, t: 0.4 + i * 0.2, e: "linear" })).join("") +
      drops(LENGTHS.ending, 3),
  );
}

/** `buddies`: those of the village who are still there to see it, four at most are drawn. */
export function villageWins(buddies = []) {
  const spots = [236, 344, 486, 594];
  return stage(
    r(0, 0, 960, 600, "#dd8e4c") + r(0, 0, 960, 150, "#7f9896") + r(0, 150, 960, 90, "#b79c78") + r(0, 300, 960, 110, lamp) +
      m(c(480, 356, 150, hi), { y: 220, o: 1, d: 3.4, t: 2, e: "cubic-bezier(.2,.6,.2,1)" }) +
      m(r(0, 0, 960, 600, sp), { a: "out", d: 2.6, t: 0.8, e: "linear" }) +
      m(fog(-120, 30, 620, 110, f1), { x: 260, o: 1, d: 4, t: 0.4, e: "ease-in-out" }) +
      m(fog(560, 70, 560, 90, f1), { x: -260, o: 1, d: 4, t: 0.4, e: "ease-in-out" }) +
      beach() +
      buddies.slice(0, 4).map((buddy, i) => m(at(spots[i], 340, 0.66, slicker(buddy, "happy")), { x: i < 2 ? -420 : 420, o: 1, d: 2.2, t: 3.4 + i * 0.15, e: "ease-out" })).join("") +
      m(drops(3000, 3, 90), { a: "out", d: 1.6, t: 1.6, e: "linear" }),
  );
}

// ---------- the Seer's mirror, for the Seer alone ----------

let mirrors = 0;

/** A hand mirror. With `answer` it ripples and then shows the truth; without, it only shows rain. */
export function mirror({ wolf, buddy } = {}, answer = true) {
  const id = `wf-mirror-${++mirrors}`;
  const seen = !answer ? "" : wolf ? `<rect width="300" height="360" fill="${sp}"/><g transform="translate(24 40) scale(.84)">${wolfHead()}</g>` : `<rect width="300" height="360" fill="${f3}"/><g transform="translate(24 24) scale(1.26)">${slicker(buddy, "happy")}</g>`;
  const before = answer ? `<g transform="translate(24 24) scale(1.26)">${slicker(buddy)}</g>` : "";
  const ripples = answer ? [0, 0.22, 0.44].map((t) => m(`<ellipse cx="150" cy="180" rx="150" ry="182" fill="none" stroke="${f0}" stroke-width="12"/>`, { a: "ring", d: 0.9, t: 0.35 + t, e: "ease-out" })).join("") : "";
  return svg(
    "0 0 300 440",
    p("M128 338H172V436H128Z", f2, 6) + `<ellipse cx="150" cy="180" rx="146" ry="176" fill="${f1}" stroke="${K}" stroke-width="7"/><clipPath id="${id}"><ellipse cx="150" cy="180" rx="122" ry="152"/></clipPath><g clip-path="url(#${id})"><rect width="300" height="360" fill="${f3}"/>${before}${answer ? m(seen, { d: 0.35, t: 0.9, e: "linear" }) : ""}${ripples}${ln("M70 60l-10 46M112 34l-8 38M214 70l-12 54M246 150l-9 40M64 214l-8 36M232 262l-8 34", 6, f0, 'opacity=".75"')}</g><ellipse cx="150" cy="180" rx="122" ry="152" fill="none" stroke="${K}" stroke-width="6"/>`,
  );
}
