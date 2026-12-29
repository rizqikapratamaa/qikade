// Wolf Moon: Pine Hollow's drawings (ADR-0031): the palette, the rain, fog and firs, the five cards
// and the wordmark. Original art (ADR-0019), written as markup by these functions from constants only:
// nothing a player typed ever goes into it. No DOM, so that node can test it.

export const C = { K: "#0b1316", f0: "#dfe6dd", f1: "#b9c8c2", f2: "#8ea4a1", f3: "#5f7a7b", sp: "#35535a", dp: "#1d363d", nt: "#12242a", lamp: "#f6b73c", hi: "#ffe3a1", red: "#b3202f", rdk: "#6f101d", skin: "#ead9c4", sk2: "#b98f77" };
const { K, f0, f1, f2, f3, sp, dp, nt, lamp, hi, red, rdk, skin, sk2 } = C;

export const svg = (vb, inner, attrs = 'aria-hidden="true" focusable="false"') => `<svg viewBox="${vb}" ${attrs}>${inner}</svg>`;
export const p = (d, fill, sw = 0, extra = "") => `<path d="${d}" fill="${fill}"${sw ? ` stroke="${K}" stroke-width="${sw}" stroke-linejoin="round"` : ""} ${extra}/>`;
export const ln = (d, sw = 4, col = K, extra = "") => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const c = (x, y, r, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
export const r = (x, y, w, h, fill, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;

const n1 = (v) => Math.round(v * 10) / 10;
/** The same seed draws the same picture. */
export function rng(seed) {
  let s = seed * 9301 + 49297;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/** A Douglas fir: ragged, narrow, uneven. */
export function fir(x, base, h, seed, fill) {
  const R = rng(seed + 3);
  const w = h * (0.17 + R() * 0.05);
  const tiers = Math.max(5, Math.round(h / 26));
  const right = [];
  const left = [];
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    const y = base - h + h * 0.94 * t;
    const out = () => w * Math.pow(t, 0.85) * (0.8 + R() * 0.35);
    const a = out();
    const b = out();
    right.push(`L${n1(x + a)} ${n1(y + h * 0.018)}L${n1(x + a * 0.42)} ${n1(y - h * 0.012)}`);
    left.unshift(`L${n1(x - b * 0.42)} ${n1(y - h * 0.012)}L${n1(x - b)} ${n1(y + h * 0.018)}`);
  }
  const trunk = Math.max(2, h * 0.022);
  const foot = `L${n1(x + trunk)} ${n1(base - h * 0.06)}L${n1(x + trunk)} ${n1(base)}L${n1(x - trunk)} ${n1(base)}L${n1(x - trunk)} ${n1(base - h * 0.06)}`;
  return `<path d="M${n1(x)} ${n1(base - h)}${right.join("")}${foot}${left.join("")}Z" fill="${fill}"/>`;
}

/** A stand of firs from x0 to x1. */
export function firs(seed, x0, x1, base, hMin, hMax, step, fill) {
  const R = rng(seed);
  let out = "";
  for (let x = x0, i = 0; x < x1; x += step * (0.6 + R() * 0.8)) out += fir(x, base + R() * 6, hMin + R() * (hMax - hMin), seed * 31 + i++, fill);
  return out;
}

/** Slanted rain: one path, a few lengths, always the same angle. */
export function rain(seed, w, h, n, col = f1, op = 0.4, len = 26, sw = 1.6) {
  const R = rng(seed);
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = R() * w;
    const y = R() * h;
    const l = len * (0.5 + R());
    d += `M${n1(x)} ${n1(y)}l${n1(-l * 0.22)} ${n1(l)}`;
  }
  return ln(d, sw, col, `opacity="${op}"`);
}

/** Flat fog: a long bar with a stepped top, never a gradient. */
export const fog = (x, y, w, h, fill) =>
  `<path d="M${x} ${y + h}V${y + h * 0.55}H${x + w * 0.08}V${y + h * 0.3}H${x + w * 0.2}V${y + h * 0.08}H${x + w * 0.42}V${y}H${x + w * 0.63}V${y + h * 0.18}H${x + w * 0.8}V${y + h * 0.42}H${x + w * 0.93}V${y + h * 0.62}H${x + w}V${y + h}Z" fill="${fill}" stroke="${fill}" stroke-width="${h * 0.12}" stroke-linejoin="round"/>`;

// ---------------------------------------------------------------- role art, 300 x 360
const S = 5;
const eyesOpen = (x1, x2, y, w = 12) => [x1, x2].map((x) => p(`M${x - w} ${y}Q${x} ${y - w * 0.8} ${x + w} ${y}Q${x} ${y + w * 0.62} ${x - w} ${y}Z`, f0) + c(x, y - 0.5, w * 0.42, K)).join("");

const wolf = (bg = true) => (bg ? r(0, 0, 300, 360, sp) + c(204, 104, 84, f0) + firs(11, -10, 320, 372, 130, 210, 34, dp) + rain(4, 300, 360, 26, f1, 0.35) : "") +
  // coat
  p("M8 372L26 300Q48 262 104 250H196Q252 262 274 300L292 372Z", red, S) + p("M176 250H196Q252 262 274 300L292 372H206Z", rdk) + ln("M150 268V372", 4) +
  // hood with ears pushing it up
  p("M58 14L66 104C52 124 48 150 52 178C56 214 76 246 104 262H196C224 246 244 214 248 178C252 150 248 124 234 104L242 14L186 62Q150 46 114 62Z", red, S) +
  p("M242 14L186 62Q180 60 172 57L208 120L222 196L186 262H196C224 246 244 214 248 178C252 150 248 124 234 104Z", rdk) + ln("M58 14L66 104M242 14L234 104", S) + ln("M76 44L88 92M224 44L212 92", 4, K) +
  // the dark inside
  p("M150 84C104 84 78 118 78 162C78 210 108 250 150 262C192 250 222 210 222 162C222 118 192 84 150 84Z", K) +
  // fur, brow and snout
  p("M96 116L112 126L118 110L134 128L150 108L166 128L182 110L188 126L204 116L198 150L170 158L150 148L130 158L102 150Z", sp) +
  p("M130 158L150 148L170 158L180 204L166 216H134L120 204Z", f3) + p("M150 148L170 158L180 204L166 216H150Z", sp) +
  p("M128 192L150 186L172 192L162 210L150 214L138 210Z", K) +
  p("M94 144L136 164L112 172Q98 162 94 144Z", lamp) + p("M206 144L164 164L188 172Q202 162 206 144Z", lamp) + ln("M118 158v10M182 158v10", 5) +
  // grin
  p("M92 196L120 210L150 218L180 210L208 196Q206 238 176 254L150 262L124 254Q94 238 92 196Z", rdk) +
  p("M92 196L104 222L112 207L122 228L132 213L141 232L150 218L159 232L168 213L178 228L188 207L196 222L208 196L180 210L150 218L120 210Z", f0) +
  p("M112 246L118 232L126 252L134 238L142 258L150 242L158 258L166 238L174 252L182 232L188 246L176 254L150 262L124 254Z", f0) +
  // fur over the rim
  p("M78 162L58 186L80 186L66 214L92 206L86 232L108 224Q82 200 78 162Z", K) + p("M222 162L242 186L220 186L234 214L208 206L214 232L192 224Q218 200 222 162Z", K);

const seer = (bg = true) => (bg ? r(0, 0, 300, 360, dp) + [22, 74, 126, 178, 230, 282].map((x) => r(x, 0, 20, 360, nt)).join("") + rain(9, 300, 360, 40, f2, 0.6, 34) : "") +
  p("M136 26C70 26 46 92 42 168L16 372H206L222 168C220 88 200 26 136 26Z", K) +
  p("M46 372Q58 306 108 288H168Q220 306 234 372Z", f3, S) + p("M150 288H168Q220 306 234 372H176Z", sp) + p("M112 240H164V292L138 312L112 292Z", sk2, S) +
  p("M88 112Q136 74 186 112L182 190Q172 232 138 254Q102 232 92 190Z", skin, S) + p("M138 100L186 112L182 190Q172 232 138 254L150 196L138 176Z", sk2) +
  p("M138 58C98 66 78 104 82 160L88 214C64 190 60 90 138 40Z", K) + p("M138 58C178 66 196 104 194 160L188 214C216 190 214 90 138 40Z", K) + p("M138 40L82 150Q92 118 138 88Q184 118 194 150Z", K) +
  ln("M98 164Q110 176 124 166M152 166Q166 176 178 164", 6) + ln("M100 168l-5 7M110 172l-2 8M168 172l3 8M176 167l5 7", 3.5) + ln("M138 178L130 204L140 206", 4) + p("M122 224Q138 216 154 224Q138 234 122 224Z", "#7a4a48", 3) +
  // the mirror, with the eye that is open
  p("M216 380L230 214H270L292 380Z", f3, S) + `<g transform="translate(82 -50) scale(.8)">` + p("M198 286H222V356H198Z", f2, S) + `<ellipse cx="210" cy="230" rx="62" ry="74" fill="${f1}" stroke="${K}" stroke-width="${S}"/><ellipse cx="210" cy="230" rx="49" ry="61" fill="${sp}" stroke="${K}" stroke-width="${S}"/>` +
  p("M166 206L196 176L252 210L240 262Z", f3, 0, 'opacity=".55"') +
  p("M168 232Q210 192 252 232Q210 268 168 232Z", f0, 4) + c(210, 230, 17, lamp) + c(210, 230, 8, K) + ln("M184 184l-5 22M232 180l-6 26M196 268l-4 14M238 262l-3 12", 4, f0) +
  p("M182 318Q176 304 190 302H226Q240 304 236 318Q240 324 234 332Q238 340 230 346H192Q180 344 184 332Q178 326 182 318Z", skin, S) + ln("M190 318H230M190 332H228", 3.5) + "</g>";

const guard = (bg = true) => (bg ? r(0, 0, 300, 360, "#4a6a6c") + [60, 120, 180, 240].map((x) => ln(`M${x} 0V360`, 4, sp)).join("") + ln("M0 46H300", 12, sp) + p("M300 0V270L176 150L214 0Z", lamp) + p("M300 0V190L212 130L242 0Z", hi) : "") +
  // coat
  p("M-6 372L4 290Q22 244 96 232H188Q252 242 274 286L290 372Z", dp, S) + p("M150 232H188Q252 242 274 286L290 372H172Z", nt) + ln("M52 262L64 372M96 250L100 372M10 306H140M4 340H140", 4, sp) +
  p("M84 232L70 262L140 302L210 262L196 232Z", f1, S) + p("M140 302L210 262L196 232H140Z", f2) +
  // face
  p("M86 104H196L194 178Q190 214 140 230Q92 214 88 178Z", skin, S) + p("M86 104H128L118 152L132 184L88 178Z", sk2) +
  // beard
  p("M84 158L98 172L118 170Q140 182 164 170L184 172L198 158L200 214Q190 270 140 290Q92 270 82 214Z", "#5b3a2e", S) + p("M84 158L98 172L118 170L132 178L128 288Q92 270 82 214Z", "#3b241d") + ln("M118 200Q140 192 164 200", 5) + ln("M112 226l8 22M140 232v26M168 226l-8 22", 4) +
  // brow, eyes, nose
  p("M96 126L132 134L130 142L98 138Z", K) + p("M188 126L152 134L154 142L186 138Z", K) + c(116, 148, 5, K) + c(168, 148, 5, K) + p("M142 134L156 172Q142 180 130 172Z", skin, 4) +
  // cap
  p("M82 106Q78 34 141 30Q204 34 200 106Z", f2, S) + p("M82 106Q78 34 141 30Q118 60 116 106Z", f3) + p("M74 88H208V118H74Z", f0, S) + ln("M96 88v30M118 88v30M141 88v30M164 88v30M186 88v30", 3.5) +
  // arm and lantern
  p("M218 372L226 250L238 172H276L282 262L290 372Z", dp, S) + p("M232 148Q230 126 256 126Q282 126 280 150L276 182H238Z", skin, S) + ln("M246 134v18M258 132v20M270 134v18", 3.5) +
  ln("M256 126Q216 96 230 74M256 126Q296 96 282 74", 5) + p("M226 34H286V46H226Z", f3, 4) + p("M240 34L256 16L272 34Z", f3, 4) + p("M230 46H282V94H230Z", hi, S) + p("M256 54Q272 74 256 88Q240 74 256 54Z", lamp, 3) + p("M224 94H288V106H224Z", f3, 4);

const hunter = (bg = true) => (bg ? r(0, 0, 300, 360, f1) + firs(21, -10, 320, 330, 190, 300, 42, f2) + firs(24, -20, 330, 372, 110, 170, 34, f3) : "") +
  p("M232 -10L248 -6L212 236L186 230Z", K) + p("M234 40L246 42L240 78L229 76Z", f3) +
  p("M10 372L26 296Q44 254 106 242H196Q250 252 268 296L286 372Z", "#59653f", S) + p("M160 242H196Q250 252 268 296L286 372H190Z", "#3a4429") + p("M112 238L98 262L150 316L202 262L188 238Z", "#3a4429", S) + p("M126 250L150 316L174 250Z", lamp, S) +
  p("M94 128H206L202 196Q192 232 150 246Q108 232 98 196Z", skin, S) + p("M150 128H206L202 196Q192 232 150 246L162 190Z", sk2) +
  p("M92 122H208L206 152L172 146L150 154L128 146L94 152Z", K) + ln("M112 146h16M172 146h16", 4, f0) + p("M150 150L160 186Q150 194 138 186Z", skin, 4) +
  p("M104 206Q126 184 150 198Q174 184 196 206Q206 224 198 246Q176 232 150 226Q124 232 102 246Q94 224 104 206Z", f0, S) + p("M150 198Q174 184 196 206Q206 224 198 246Q176 232 150 226Z", f1) + ln("M150 198V226M126 206l-10 20M174 206l10 20", 3.5) +
  p("M108 104L112 44Q122 28 136 38L150 26L164 38Q178 28 188 44L192 104Z", "#8d7a50", S) + p("M150 26L164 38Q178 28 188 44L192 104H158Z", "#5f5236") + ln("M136 38L142 62M164 38L158 62", 4) + p("M106 88H194V108H106Z", K) +
  p("M30 116Q90 96 150 96Q210 96 270 116Q276 128 262 130Q206 120 150 120Q94 120 38 130Q24 128 30 116Z", "#8d7a50", S) +
  p("M74 296L96 288L118 296Q118 326 96 338Q74 326 74 296Z", lamp, 4) + fir(96, 330, 34, 5, K) + p("M206 244L224 250L176 372H154Z", "#2a1b12", 4);

const slicker = (hood, dark) => p("M14 372L30 300Q48 262 104 250H196Q252 262 270 300L286 372Z", lamp, S) + p("M172 250H196Q252 262 270 300L286 372H200Z", "#b97a1c") + ln("M150 268V372", 4) + hood + (dark || "");
const student = (bg = true) => (bg ? r(0, 0, 300, 360, f3) + firs(31, -10, 320, 372, 180, 300, 40, sp) + p("M-10 -10V190L30 176L64 -10Z", hi) : "") +
  slicker(p("M150 34C86 34 54 88 54 150C54 206 80 246 108 262H192C220 246 246 206 246 150C246 88 214 34 150 34Z", lamp, S) + p("M150 34C214 34 246 88 246 150C246 206 220 246 192 262H180C206 230 222 196 220 148C218 92 190 48 150 34Z", "#b97a1c")) +
  p("M150 76C106 76 84 110 84 154C84 200 112 238 150 250C188 238 216 200 216 154C216 110 188 76 150 76Z", K) +
  p("M150 100C118 100 102 126 102 160C102 196 124 224 150 234C176 224 198 196 198 160C198 126 176 100 150 100Z", skin) + p("M150 100C176 100 198 126 198 160C198 196 176 224 150 234L160 186L150 150Z", sk2) +
  p("M96 128Q118 92 150 96Q184 92 204 128Q176 112 158 128Q150 108 134 130Q116 116 96 128Z", "#2a1b18") +
  eyesOpen(127, 173, 160, 13) + ln("M112 140L136 144M188 140L164 144", 5) + ln("M150 164L145 184L153 186", 4) + ln("M138 208Q150 200 162 208", 5) +
  p("M10 372L18 286L44 256L78 268L70 372Z", lamp, S) + p("M4 196L40 180L62 236L34 250Z", K) + p("M-10 176L36 152L46 184L4 204Z", f2, S) + p("M20 236Q14 222 30 218L60 214Q72 218 68 232L72 256Q64 268 44 268Q24 268 20 236Z", skin, S) + ln("M34 232L62 226M36 246L66 240", 3.5);
const fisher = (bg = true) => (bg ? r(0, 0, 300, 360, f2) + p("M0 214H300V360H0Z", f3) + ln("M0 238H70M110 252H220M240 236H300M20 280H90", 5, f2) + r(236, -5, 8, 260, K) + r(210, 96, 60, 7, K) : "") +
  p("M14 372L30 300Q48 262 104 250H196Q252 262 270 300L286 372Z", dp, S) + p("M172 250H196Q252 262 270 300L286 372H200Z", nt) + p("M100 236H200L210 274Q150 300 90 274Z", f0, S) + ln("M116 244v34M138 248v38M162 248v38M184 244v34", 4) +
  p("M98 112H202L198 196Q188 232 150 244Q112 232 102 196Z", skin, S) + p("M150 112H202L198 196Q188 232 150 244L162 184Z", sk2) +
  p("M100 172Q124 200 150 194Q176 200 200 172L196 212Q182 252 150 262Q118 252 104 212Z", f1, S) + p("M150 194Q176 200 200 172L196 212Q182 252 150 262Z", f2) + ln("M132 214H168", 5) +
  ln("M112 152Q124 144 136 154M164 154Q176 144 188 152", 6) + p("M150 148L162 184Q150 192 138 184Z", skin, 4) +
  p("M92 108Q92 34 150 30Q208 34 208 108Z", lamp, S) + p("M150 30Q208 34 208 108H166Q176 62 150 30Z", "#b97a1c") + p("M56 142Q72 104 150 100Q228 104 244 142Q200 122 150 122Q100 122 56 142Z", lamp, S) + p("M56 142Q60 134 68 128L74 176Q58 168 56 142Z", "#b97a1c", 4) + p("M244 142Q240 134 232 128L226 176Q242 168 244 142Z", "#b97a1c", 4);
const nurse = (bg = true) => (bg ? r(0, 0, 300, 360, f1) + r(24, 30, 92, 130, f0) + ln("M24 30H116V160H24ZM70 30V160M24 95H116", 6, f2) + rain(6, 116, 160, 8, f2, 0.9) + r(0, 250, 300, 120, f2) : "") +
  p("M22 372L38 300Q54 264 108 252H192Q246 264 262 300L278 372Z", sp, S) + p("M168 252H192Q246 264 262 300L278 372H196Z", dp) + p("M110 250L150 330L190 250L174 240H126Z", f0, S) +
  p("M150 28A34 34 0 1 1 149.9 28Z", "#241614", S) + p("M150 66C96 66 82 108 86 168L104 196H196L214 168C218 108 204 66 150 66Z", "#241614", S) +
  p("M104 124H196L194 186Q186 226 150 242Q114 226 106 186Z", "#a9775c", S) + p("M150 124H196L194 186Q186 226 150 242L160 186Z", "#7a4f3c") + p("M100 136Q120 98 172 104Q198 108 200 138Q170 116 142 124Q116 126 100 136Z", "#241614") +
  eyesOpen(128, 172, 160, 11) + ln("M114 146Q126 140 138 147M186 146Q174 140 162 147", 5) + ln("M150 164L145 186L153 188", 4) + ln("M136 208Q150 214 164 208", 5) +
  ln("M112 258Q104 320 138 326M188 258Q194 300 172 312", 6) + c(140, 330, 10, f1, `stroke="${K}" stroke-width="4"`) + p("M198 290L266 282L276 372H206Z", hi, S) + p("M220 276H246V294H221Z", K) + ln("M216 312H258M217 328H260M218 344H250", 4);
const mechanic = (bg = true) => (bg ? r(0, 0, 300, 360, sp) + [40, 90, 140].map((y) => ln(`M0 ${y}H300`, 5, dp)).join("") + p("M0 190H300V360H0Z", dp) : "") +
  p("M18 372L32 300Q50 262 106 250H194Q250 262 268 300L282 372Z", f3, S) + p("M168 250H194Q250 262 268 300L282 372H196Z", sp) + p("M112 244L150 292L188 244Z", f0, S) + r(74, 306, 50, 24, f0, `stroke="${K}" stroke-width="4"`) + ln("M84 318H114", 4) +
  p("M100 116H200L198 190Q188 230 150 242Q112 230 102 190Z", skin, S) + p("M150 116H200L198 190Q188 230 150 242L162 186Z", sk2) + p("M100 150L108 196Q112 226 150 242Q188 226 192 196L202 150L190 186Q176 200 150 196Q124 200 110 186Z", "#4a3029", 3) +
  eyesOpen(128, 172, 156, 11) + p("M112 140L140 146L139 153L112 148Z", K) + p("M188 140L160 146L161 153L188 148Z", K) + p("M150 156L160 184Q150 190 140 184Z", skin, 4) + ln("M136 212H164", 5) + p("M176 170L190 166L184 184Z", K) +
  p("M96 116Q92 48 150 44Q208 48 204 116Z", "#5f3f2c", S) + p("M150 44Q208 48 204 116H164Q172 76 150 44Z", "#3f281b") + p("M84 112Q120 98 150 100Q206 100 236 124Q200 126 150 122Q110 122 84 112Z", "#5f3f2c", S) + c(150, 44, 6, K) +
  p("M206 372L222 236L206 214L212 180L230 194L246 190L252 172L272 198L264 224L248 238L240 372Z", f1, S) + p("M232 240L248 238L240 372H222Z", f2) + p("M196 300H250Q258 312 248 322Q256 332 246 342H198Q186 336 194 324Q184 312 196 300Z", skin, S) + ln("M200 322H246", 4);

/** The villagers come in four trades; which one a player wears is only a matter of their buddy. */
export const VILLAGERS = ["student", "fisher", "nurse", "mechanic"];
const LOOKS = { student, fisher, nurse, mechanic };
const ROLE_ART = { werewolf: wolf, seer, guard, hunter };

/** The picture on a role card. `buddy` picks a villager's trade. */
export function portrait(role, buddy = 0, attrs) {
  const draw = ROLE_ART[role] ?? LOOKS[VILLAGERS[buddy % VILLAGERS.length]];
  return svg("0 0 300 360", draw(true), `preserveAspectRatio="xMidYMin slice" ${attrs ?? 'aria-hidden="true" focusable="false"'}`);
}
/** The wolf's head alone, and the ranger without the rifle on his back, for the big moments. */
export const wolfHead = () => wolf(false);
export const rangerHead = () => hunter(false).replace(/^<path d="M232 -10[^>]*>\s*<path d="M234 40[^>]*>/, "").replace(/<path d="M206 244[^>]*>/, "");
export const guardFigure = () => guard(false);

/** A card face down: two lamps among the firs. */
export const cardBack = () =>
  svg(
    "0 0 300 420",
    r(0, 0, 300, 420, dp) + firs(71, -10, 320, 430, 180, 330, 40, "#152b32") + c(105, 170, 42, lamp) + c(195, 170, 42, lamp) + c(105, 170, 27, hi) + c(195, 170, 27, hi) + firs(75, -10, 320, 436, 90, 150, 30, K) + rain(8, 300, 420, 30, f2, 0.6) + `<rect x="5" y="5" width="290" height="410" fill="none" stroke="${K}" stroke-width="10"/>`,
  );

// ---------------------------------------------------------------- the wordmark
const L = {
  W: [126, "M0 0H29L41 60L52 16H74L85 60L97 0H126L105 100H75L63 52L51 100H21Z"], L: [62, "M0 0H29V73H62V100H0Z"], F: [66, "M0 0H66V27H29V41H60V67H29V100H0Z"],
  M: [122, "M0 100V0H31L61 48L91 0H122V100H93V46L69 84H53L29 46V100Z"], N: [90, "M0 100V0H28L61 50V0H90V100H63L29 48V100Z"],
};
const O = (x, col) => `<path d="M${x} 50a50 50 0 1 0 100 0a50 50 0 1 0 -100 0ZM${x + 28} 50a22 22 0 1 1 44 0a22 22 0 1 1 -44 0Z" fill="${col}" fill-rule="evenodd"/>`;
const lampO = (x) => c(x + 50, 50, 50, lamp) + c(x + 50, 50, 33, hi) + `<path d="M${x + 30} 32l40 36M${x + 24} 46l38 32M${x + 40} 24l36 32" stroke="${lamp}" stroke-width="5"/>`;
function word(w, col, x0 = 0) {
  let x = x0, out = "";
  for (const [i, ch] of [...w].entries()) {
    if (ch === "O") { out += w === "MOON" ? lampO(x) : O(x, col); x += 100; } else { out += `<path transform="translate(${x} 0)" d="${L[ch][1]}" fill="${col}"/>`; x += L[ch][0]; }
    if (i < w.length - 1) x += 9;
  }
  return [out, x - x0];
}
export const PARK = `font-family="'National Park', sans-serif" font-weight="800"`;
/** WOLF over MOON over the town's name; MOON's two O's are headlamps. */
export const logo = (col = f0, sub = lamp) => {
  const [m, mw] = word("MOON", col); const [w, ww] = word("WOLF", col); const k = mw / ww;
  return svg(`0 0 ${mw} ${100 * k + 14 + 100 + 58}`, `<g transform="scale(${k})">${w}</g><g transform="translate(0 ${100 * k + 14})">${m}<text x="0" y="146" ${PARK} font-size="45" textLength="${mw}" lengthAdjust="spacing" fill="${sub}">PINE HOLLOW</text></g>`, 'aria-hidden="true" focusable="false"');
};
