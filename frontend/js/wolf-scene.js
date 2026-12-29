// Wolf Moon: Pine Hollow's places (ADR-0031): the houses the players live in, the town, the forest
// and the people in raincoats. Original art (ADR-0019), built from constants and numbers only.

import { BUDDIES, FACES } from "./arcade-cards.js";
import { C, PARK, c, firs, fog, fir, ln, p, r, rain, svg, wolfHead } from "./wolf-art.js";

const { K, f0, f1, f2, f3, sp, dp, nt, lamp, hi, red, rdk } = C;
const ASLEEP = "M14 24h7M27 24h7M20 33h8";

/** A player's buddy as shapes, in a 48 by 48 square. `buddy` is a number from the server. */
export function face(buddy, mood = "calm") {
  const b = BUDDIES[buddy] ?? BUDDIES[0];
  return `<path d="${b.body}" fill="${b.color}" stroke="${K}" stroke-width="3" stroke-linejoin="round"/><path d="${mood === "asleep" ? ASLEEP : (FACES[mood] ?? FACES.calm)}" fill="none" stroke="${K}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// ------------------------------------------------------------------ houses

const win = (fill) => `<rect x="44" y="48" width="52" height="48" fill="${fill}" stroke="${K}" stroke-width="4"/>`;
const ROOFS = [
  (a, b) => r(12, 44, 116, 74, a, `stroke="${K}" stroke-width="4"`) + r(100, 10, 14, 30, b, `stroke="${K}" stroke-width="4"`) + p("M2 48L70 6L138 48L130 56H10Z", b, 4),
  (a, b) => p("M22 118V42H118V118Z", a, 4) + p("M8 50L18 16H122L132 50Z", b, 4) + ln("M20 34H121", 3, K),
  (a, b) => p("M8 118V56L34 38H106L132 56V118Z", a, 4) + p("M0 60L34 24H106L140 60L132 66L104 36H36L8 66Z", b, 4) + r(26, 12, 12, 22, b, `stroke="${K}" stroke-width="4"`),
  (a, b) => p("M14 118V34L126 16V118Z", a, 4) + p("M4 40L134 12V24L4 52Z", b, 4),
];

/**
 * One house of four shapes. `state`: "lit" (somebody is up), "dark" (asleep, or away), "out" (boarded
 * up: its owner is out of the game) or "empty" (nobody yet).
 */
export function house(i, state, { buddy = 0, mood = "calm", day = false } = {}) {
  const wall = day ? sp : "#24434b";
  const roof = day ? dp : "#152b32";
  const glass = state === "lit" ? hi : state === "dark" ? "#0f2127" : state === "out" ? "#0c181c" : "#1a3138";
  const inside =
    state === "empty"
      ? ""
      : `<g transform="translate(48 52) scale(.92)"${state === "dark" ? ' opacity=".75"' : state === "out" ? ' opacity=".45"' : ""}>${face(buddy, state === "out" ? "blown" : state === "dark" ? "asleep" : mood)}</g>`;
  const front = state === "out" ? p("M36 56L104 80L101 90L33 66Z", f2, 3.5) + p("M36 86L104 62L107 72L39 96Z", f1, 3.5) : state === "empty" ? p("M36 62H104V84H36Z", f1, 3.5) : state === "lit" ? ln("M44 96H96", 5, K) : "";
  return svg("-2 0 144 122", ROOFS[i % ROOFS.length](wall, roof) + win(glass) + inside + front);
}

// ------------------------------------------------------------------ behind the table

export const moon = (x, y, rad) => c(x, y, rad, f0) + c(x - rad * 0.3, y - rad * 0.2, rad * 0.2, f1) + c(x + rad * 0.3, y + rad * 0.35, rad * 0.13, f1) + c(x + rad * 0.25, y - rad * 0.4, rad * 0.09, f1);

/** The woods around the square, by night or by day. The square itself is drawn by the page. */
export function backdrop(day) {
  const sky = day ? f1 : nt;
  const land = day ? "#93a89f" : "#1a363a";
  const bank = day ? "#c9d4cd" : "#20404a";
  return svg(
    "0 0 970 736",
    r(0, 0, 970, 736, sky) +
      (day ? "" : moon(790, 62, 34) + fog(710, 70, 190, 26, "#1c363e")) +
      firs(3, -10, 990, 190, 90, 170, 30, day ? f2 : dp) + fog(-60, 128, 620, 52, bank) + fog(520, 146, 560, 46, bank) + firs(8, -20, 990, 214, 50, 100, 24, day ? f3 : "#17303a") +
      p("M0 176Q485 150 970 176V736H0Z", land) +
      firs(41, -20, 110, 756, 190, 260, 40, day ? sp : K) + firs(43, 860, 1000, 756, 190, 260, 40, day ? sp : K) +
      rain(12, 970, 736, day ? 90 : 110, day ? f0 : f2, day ? 0.8 : 0.4, 30, 2),
    'preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"',
  );
}

/** The town from the road, 960 x 600. Windows are returned apart so that they can go out. */
const ROW = [[14, 0.96, 0], [150, 1.05, 2], [292, 0.92, 1], [560, 0.92, 3], [694, 1.08, 0], [838, 0.98, 2]];
export function townFace({ sky = nt, day = false } = {}) {
  const far = day ? f2 : dp, near = day ? f3 : "#17303a", wall = day ? sp : "#24434b", roof = day ? dp : "#152b32";
  return r(0, 0, 960, 600, sky) + firs(5, -10, 980, 330, 120, 230, 32, far) + firs(6, -20, 980, 370, 70, 140, 26, near) +
    p("M0 356H960V600H0Z", day ? "#93a89f" : "#1a363a") +
    // school on the rise
    p("M352 330V250H452L480 222L508 250H608V330Z", wall, 4) + c(480, 252, 11, f0, `stroke="${K}" stroke-width="4"`) + ln("M480 252V245M480 252H485", 2.5) + p("M466 330V296H494V330Z", K) + [370, 400, 430, 516, 546, 576].map((x) => r(x, 272, 16, 20, day ? f1 : "#0f2127", `stroke="${K}" stroke-width="3"`)).join("") +
    p("M0 468H960V600H0Z", day ? "#6d8386" : "#10242a") + ln("M30 540H150M230 540H350M430 540H550M630 540H750M830 540H940", 7, day ? f0 : f3) +
    ROW.map(([x, k, t]) => `<g transform="translate(${x} ${478 - 118 * k}) scale(${k})">${ROOFS[t](wall, roof)}${win(day ? f2 : "#0f2127")}${ln("M70 48V96M44 72H96", 4)}</g>`).join("") +
    // the diner
    p("M404 476V398H556V476Z", day ? f1 : f3, 4) + p("M394 400L402 382H558L566 400Z", roof, 4) + r(412, 410, 100, 34, "#0f2127", `stroke="${K}" stroke-width="4"`) + p("M522 476V410H546V476Z", dp, 4) + ln("M404 456H512", 5) +
    p("M424 382V346H536V382Z", K) + `<text x="480" y="373" text-anchor="middle" ${PARK} font-size="26" letter-spacing="5" fill="${lamp}">DINER</text>`;
}
export const townWindows = ROW.map(([x, k]) => ({ x: x + 44 * k, y: 478 - 118 * k + 48 * k, w: 52 * k, h: 48 * k })).concat([{ x: 412, y: 410, w: 100, h: 34, diner: true }, { x: 370, y: 272, w: 16, h: 20 }, { x: 546, y: 272, w: 16, h: 20 }]);
export const pane = (q, fill = lamp) => r(q.x, q.y, q.w, q.h, fill, `stroke="${K}" stroke-width="4"`) + (q.diner ? ln("M445 410V444M479 410V444", 4) : ln(`M${q.x + q.w / 2} ${q.y}V${q.y + q.h}M${q.x} ${q.y + q.h / 2}H${q.x + q.w}`, 4));

// ------------------------------------------------------------------ figures
/** A player before their card is turned: yellow slicker, buddy in the hood. 200 x 330, feet at 326. */
export const slicker = (i, mood = "calm", coat = lamp, shade = "#b97a1c", head = "") =>
  p("M66 286H94V322H54Q54 306 66 302ZM106 286H134V302Q146 306 146 322H106Z", K) +
  p("M62 128L30 214L52 224L74 172ZM138 128L170 214L148 224L126 172Z", coat, 5) + p("M64 118H136L166 292H34Z", coat, 5) + p("M108 118H136L166 292H122Z", shade) + ln("M100 124V290", 4) + ln("M56 226H80M120 226H144", 5) +
  (head || p("M100 8C58 8 42 44 44 80C46 112 66 130 100 134C134 130 154 112 156 80C158 44 142 8 100 8Z", coat, 5) + p("M100 8C142 8 158 44 156 80C154 112 134 130 100 134C128 112 140 90 138 66C136 38 122 16 100 8Z", shade) + p("M100 28C74 28 62 48 62 72C62 98 78 114 100 118C122 114 138 98 138 72C138 48 126 28 100 28Z", K) + `<g transform="translate(72 45) scale(1.16)">${face(i, mood)}</g>`);
export const redSlicker = () => slicker(0, "calm", red, rdk, `<g transform="translate(16 -34) scale(.56)"><clipPath id="hd"><rect x="0" y="0" width="300" height="263"/></clipPath><g clip-path="url(#hd)">${wolfHead()}</g></g>`);
/** Upright wolf, black, 420 x 520, feet at 516. */
export const bigWolf = (eyes = true, col = K) =>
  `<path d="M212 22L222 58L246 70L276 44L272 92L292 120L330 136L318 146L332 160L312 164L286 176L304 190L340 204L372 244L388 300L396 352L410 372L402 376L406 398L394 382L392 408L382 384L374 404L370 378L360 390L364 360L352 306L330 268L322 300L300 330L298 372L318 414L316 456L328 492L352 508V518H288L282 486L270 440L250 400L228 384L200 402L176 444L160 486L156 518H92V508L116 492L128 456L130 408L142 370L132 326L112 294L98 262L82 306L70 350L78 376L66 368L62 392L52 372L44 396L40 372L28 384L32 360L42 340L48 290L62 240L92 206L128 184L150 168L164 132L172 96L180 60Z" fill="${col}"/>` +
  (eyes ? p("M218 96L246 106L224 114Z", red) + p("M262 104L282 100L272 114Z", red) : "");
export const manShadow = (col = K) => `<g>${slicker(0).replace(/fill="#[0-9a-f]{6}"/g, `fill="${col}"`).replace(/stroke="#[0-9a-f]{6}"/g, `stroke="${col}"`)}</g>`;
/** Running wolf, 520 x 220. */
export const runWolf = (col = K) => `<path d="M4 96L44 84L84 92L120 74L170 56L214 62L262 54L316 40L352 26L372 6L384 30L412 40L452 58L486 66L480 82L448 88L468 96L432 104L404 104L390 122L420 142L462 146L500 166L488 176L450 170L404 168L364 148L330 140L268 148L214 142L176 160L148 190L104 206L72 220L62 208L92 188L116 158L122 128L92 122L54 116Z" fill="${col}"/>`;

/** Wet two-lane road into the trees, 960 x 600. */
export const forestRoad = () => r(0, 0, 960, 600, "#1a333b") + firs(61, -10, 980, 430, 260, 420, 50, "#234149") + fog(-60, 330, 640, 70, "#2c4d56") + fog(460, 350, 620, 64, "#2c4d56") + p("M0 420H960V600H0Z", "#13282f");
/** Driftwood beach with sea stacks, 960 x 600. Sky bands are given apart. */
export const beach = (dark = K) => p("M0 392H960V600H0Z", "#4d7277") + ln("M60 414H240M330 408H430M560 418H770M820 408H930M120 436H300M640 440H860", 5, "#e7c98d") +
  p("M96 400L108 300L122 272L136 262L150 282L172 300L186 356L196 400Z", dark) + fir(128, 274, 50, 3, dark) + fir(148, 290, 36, 4, dark) + p("M236 402L244 350L258 336L274 356L282 402Z", dark) + p("M842 404L854 320L870 286L896 280L918 312L934 404Z", dark) + fir(884, 288, 46, 9, dark) +
  p("M0 470Q300 440 620 462T960 452V600H0Z", "#2b4a50") + p("M0 474Q300 444 620 466T960 456V464Q720 454 600 474T0 486Z", hi) +
  p("M60 548L330 520L338 536L70 570Z", f2, 4) + c(334, 528, 9, f0, `stroke="${K}" stroke-width="4"`) + p("M700 560L902 534L906 548L704 578Z", f2, 4);

// ------------------------------------------------------------------ the box on the shelf
export const boxCover = () =>
  svg(
    "0 0 260 304",
    r(0, 0, 260, 304, nt) + firs(101, -10, 280, 262, 120, 190, 26, dp) + fog(-20, 190, 190, 34, "#24434b") + fog(130, 204, 180, 30, "#24434b") + p("M0 252H260V304H0Z", K) +
      `<g transform="translate(66 128) scale(.31)">${bigWolf(true)}</g><g transform="translate(112 226) scale(.2)">${slicker(3)}</g>` +
      firs(105, -10, 60, 320, 110, 170, 26, K) + firs(107, 206, 280, 320, 110, 170, 26, K) + rain(33, 260, 304, 34, f1, 0.45, 24, 1.6),
    'preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"',
  );
