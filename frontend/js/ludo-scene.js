// Ludo: Shadow Village, the places (ADR-0038): the logo, the village at dusk, the training ground that is the
// board, and the four spirits that are painted across the sky for a winner. Original line work (ADR-0019),
// made into pictures once and kept.

import { kept, uri, rng, r1, P, L, G, DOT, OV, crestIn, brush, lanternIn } from "./ludo-art.js";
import { CLANS, GOLD, INK, LANE, PAPER, SAFE, START, TRACK, YARD } from "./ludo-board.js";

// ---- the four spirits, painted stroke by stroke on 1200 x 520. col: ink, clan or paper ----
const SPIRIT = {
  crane: [
    { p: [[150, 402, 5], [290, 372, 7], [420, 336, 14]], dry: .1 }, { p: [[178, 436, 4], [310, 394, 7], [430, 346, 12]], dry: .1 },
    { p: [[380, 352, 30], [470, 332, 92], [570, 300, 84], [660, 270, 42]], dry: .06 },
    { p: [[640, 280, 46], [730, 270, 30], [780, 210, 24], [830, 150, 22], [890, 142, 30]], dry: .05 }, { p: [[892, 140, 20], [950, 146, 12], [1020, 160, 2]], dry: 0 },
    { p: [[590, 300, 40], [600, 200, 44], [660, 110, 34], [780, 40, 12]], dry: .12 }, { p: [[628, 214, 34], [720, 196, 26], [850, 60, 5]], dry: .3 }, { p: [[650, 170, 30], [760, 130, 24], [900, 12, 4]], dry: .3 },
    { p: [[530, 300, 50], [450, 200, 56], [340, 130, 44], [190, 96, 14]], dry: .12 }, { p: [[470, 230, 42], [360, 210, 34], [130, 156, 5]], dry: .32 }, { p: [[480, 262, 42], [350, 262, 34], [112, 226, 5]], dry: .32 }, { p: [[490, 292, 38], [370, 306, 28], [150, 296, 4]], dry: .32 },
    { p: [[400, 350, 46], [330, 362, 34], [250, 340, 6]], dry: .4 },
    { p: [[872, 128, 16], [892, 122, 20], [908, 128, 12]], dry: 0, col: 'clan' }, { p: [[900, 142, 7], [901, 142, 7]], dry: 0, col: 'paper' },
  ],
  koi: [
    { p: [[800, 180, 70], [700, 130, 140], [560, 150, 168], [430, 250, 120], [350, 370, 52]], dry: .05 },
    { p: [[352, 356, 44], [290, 420, 54], [180, 440, 6]], dry: .4 }, { p: [[350, 366, 42], [340, 440, 50], [270, 506, 6]], dry: .4 }, { p: [[352, 372, 32], [390, 440, 38], [400, 510, 5]], dry: .4 },
    { p: [[640, 74, 40], [560, 30, 46], [430, 60, 30], [350, 140, 5]], dry: .35 }, { p: [[690, 200, 40], [720, 290, 46], [690, 380, 6]], dry: .4 }, { p: [[520, 230, 36], [560, 320, 42], [530, 410, 5]], dry: .4 },
    { p: [[806, 176, 80], [850, 190, 58], [872, 206, 24]], dry: 0 }, { p: [[862, 214, 9], [900, 250, 8], [960, 240, 2]], dry: 0 }, { p: [[850, 226, 9], [860, 280, 8], [910, 310, 2]], dry: 0 },
    { p: [[720, 120, 8], [690, 170, 9], [712, 226, 3]], dry: 0, col: 'paper' }, { p: [[650, 100, 7], [620, 152, 9], [646, 210, 3]], dry: 0, col: 'paper' }, { p: [[580, 104, 7], [552, 162, 9], [576, 214, 3]], dry: 0, col: 'paper' }, { p: [[512, 140, 7], [494, 196, 8], [516, 238, 3]], dry: 0, col: 'paper' }, { p: [[452, 190, 6], [440, 240, 8], [460, 276, 3]], dry: 0, col: 'paper' },
    { p: [[800, 168, 22], [801, 168, 22]], dry: 0, col: 'paper' }, { p: [[806, 170, 11], [807, 170, 11]], dry: 0 },
    { p: [[640, 480, 26], [780, 420, 40], [940, 440, 30], [1060, 500, 6]], dry: .3, col: 'clan' }, { p: [[120, 500, 12], [220, 474, 24], [330, 500, 8]], dry: .3, col: 'clan' }, { p: [[930, 380, 12], [1000, 350, 18], [1080, 380, 4]], dry: .3, col: 'clan' },
  ],
  mantis: [
    { p: [[210, 330, 14], [330, 316, 88], [470, 300, 96], [600, 270, 40]], dry: .05 }, { p: [[250, 296, 14], [400, 236, 44], [590, 236, 14]], dry: .12 },
    { p: [[590, 276, 44], [660, 210, 36], [716, 130, 34]], dry: .05 }, { p: [[672, 96, 40], [722, 104, 62], [770, 112, 40]], dry: 0 }, { p: [[722, 110, 54], [734, 140, 34], [744, 164, 6]], dry: 0 },
    { p: [[700, 82, 7], [650, 20, 6], [540, 6, 2]], dry: 0 }, { p: [[748, 84, 7], [790, 24, 6], [900, 10, 2]], dry: 0 },
    { p: [[676, 206, 26], [770, 230, 34], [860, 160, 30]], dry: .04 }, { p: [[862, 150, 30], [900, 230, 24], [880, 330, 3]], dry: .1 }, { p: [[650, 232, 24], [720, 300, 32], [820, 282, 28]], dry: .04 }, { p: [[822, 274, 28], [850, 350, 22], [812, 440, 3]], dry: .1 },
    { p: [[884, 190, 10], [914, 214, 2]], dry: 0 }, { p: [[892, 230, 10], [924, 254, 2]], dry: 0 }, { p: [[842, 316, 9], [872, 336, 2]], dry: 0 }, { p: [[842, 352, 9], [872, 376, 2]], dry: 0 },
    { p: [[580, 300, 16], [610, 390, 13], [700, 500, 5]], dry: .1 }, { p: [[540, 310, 16], [500, 400, 13], [540, 504, 5]], dry: .1 }, { p: [[460, 330, 15], [400, 400, 12], [390, 504, 5]], dry: .1 }, { p: [[400, 336, 14], [300, 410, 11], [230, 500, 5]], dry: .1 },
    { p: [[680, 94, 17], [688, 98, 21], [694, 102, 13]], dry: 0, col: 'clan' }, { p: [[752, 104, 15], [760, 108, 19], [764, 112, 13]], dry: 0, col: 'clan' }, { p: [[290, 300, 5], [420, 286, 9], [560, 268, 3]], dry: 0, col: 'clan' },
    { p: [[960, 512, 16], [1000, 330, 20], [1050, 150, 10]], dry: .2, col: 'clan' }, { p: [[1010, 300, 8], [1080, 250, 34], [1160, 270, 3]], dry: .1, col: 'clan' }, { p: [[1030, 220, 8], [960, 170, 30], [900, 186, 3]], dry: .1, col: 'clan' },
  ],
  ibex: [
    { p: [[330, 300, 90], [440, 270, 128], [570, 250, 132], [660, 216, 84]], dry: .04 }, { p: [[650, 226, 90], [710, 170, 66], [752, 118, 50]], dry: .03 }, { p: [[742, 112, 54], [800, 140, 46], [850, 176, 24]], dry: .02 },
    { p: [[756, 96, 40], [730, 20, 38], [620, -4, 30], [520, 50, 20], [496, 130, 4]], dry: .06 }, { p: [[780, 100, 32], [784, 30, 30], [700, -20, 20]], dry: .06 },
    { p: [[812, 170, 22], [806, 206, 16], [784, 246, 3]], dry: .3 }, { p: [[730, 118, 20], [690, 112, 20], [650, 130, 4]], dry: 0 },
    { p: [[640, 280, 60], [730, 320, 34], [800, 280, 20], [850, 300, 14]], dry: .04 }, { p: [[600, 290, 60], [650, 370, 34], [740, 380, 18], [776, 420, 13]], dry: .04 },
    { p: [[340, 310, 90], [300, 390, 44], [350, 440, 22], [320, 506, 15]], dry: .04 }, { p: [[390, 320, 70], [400, 400, 36], [450, 450, 20], [440, 508, 14]], dry: .04 }, { p: [[300, 270, 26], [262, 230, 22], [236, 236, 4]], dry: .3 },
    { p: [[706, 22, 4], [716, 48, 8]], dry: 0, col: 'paper' }, { p: [[662, 6, 4], [660, 34, 8]], dry: 0, col: 'paper' }, { p: [[612, 4, 4], [602, 34, 8]], dry: 0, col: 'paper' }, { p: [[566, 24, 4], [548, 46, 7]], dry: 0, col: 'paper' }, { p: [[792, 132, 13], [793, 132, 13]], dry: 0, col: 'paper' },
    { p: [[240, 514, 18], [460, 524, 34], [640, 506, 6]], dry: .3 }, { p: [[1040, -20, 40], [960, 120, 34], [1000, 130, 26]], dry: 0, col: 'clan' }, { p: [[1010, 116, 32], [1040, 122, 26], [900, 330, 3]], dry: .1, col: 'clan' }, { p: [[170, 10, 24], [120, 100, 20], [150, 106, 16]], dry: 0, col: 'clan' }, { p: [[152, 98, 18], [168, 104, 16], [90, 230, 2]], dry: .1, col: 'clan' },
  ],
};
const spiritStrokes = (i) => {
  const c = CLANS[i]; return SPIRIT[c.beast].map((s, k) => {
    const pad = Math.max(...s.p.map((q) => q[2])) / 2 + 14, xs = s.p.map((q) => q[0]), ys = s.p.map((q) => q[1]), x = Math.floor(Math.min(...xs) - pad), y = Math.floor(Math.min(...ys) - pad), w = Math.ceil(Math.max(...xs) + pad - x), h = Math.ceil(Math.max(...ys) + pad - y);
    const col = s.col === 'clan' ? c.base : s.col === 'paper' ? PAPER : INK, a = s.p[0], z = s.p[s.p.length - 1];
    return { x, y, w, h, len: Math.hypot(w, h), dir: Math.abs(z[0] - a[0]) > Math.abs(z[1] - a[1]) ? (z[0] >= a[0] ? 'r' : 'l') : (z[1] >= a[1] ? 'd' : 'u'), path: P(brush(s.p, { seed: k * 7 + 3, dry: s.dry }), col) };
  });
};
// ---- logo: our own chiselled letters, cut by one slash, under a dojo roof ----
const BIG = { L: ['M0 6L28 0V72H68L60 100H0Z', 72], U: ['M0 6L28 0V68L35 75H47L54 68V6L82 0V80L62 100H20L0 80Z', 90], D: ['M0 0H58L82 22V78L58 100H0ZM28 26V74H46L54 66V34L46 26Z', 90], O: ['M20 0H64L84 20V80L64 100H20L0 80V20ZM35 26L28 33V67L35 74H49L56 67V33L49 26Z', 84] };
const SM = { S: ['M64 0H14L0 14V46L14 60H42V78H4L0 100H50L64 86V54L50 40H22V22H60Z', 64], H: ['M0 0H22V39H42V0H64V100H42V61H22V100H0Z', 64], A: ['M0 100V22L22 0H42L64 22V100H42V76H22V100ZM22 55H42V30L35 22H29L22 30Z', 64], D: ['M0 0H46L64 18V82L46 100H0ZM22 22V78H36L42 72V28L36 22Z', 64], O: ['M16 0H48L64 16V84L48 100H16L0 84V16ZM28 22L22 28V72L28 78H36L42 72V28L36 22Z', 64], W: ['M0 0H22V74H36V24H58V74H72V0H94V84L78 100H16L0 84Z', 94], V: ['M0 0H23L33 60L43 0H66L46 100H20Z', 66], I: ['M0 0H22V100H0Z', 22], L: ['M0 0H22V78H54V100H0Z', 54], G: ['M62 0H16L0 16V84L16 100H64V46H34V64H42V78H28L22 72V28L28 22H62Z', 64], E: ['M0 0H56V22H22V39H50V60H22V78H56V100H0Z', 56], ' ': ['', 30] };
const setType = (word, font, gap, fill) => { let x = 0; const out = [...word].map((ch, k) => { const [d, w] = font[ch], g = d ? '<path transform="translate(' + r1(x) + ' 0)" d="' + d + '" fill="' + (typeof fill === 'function' ? fill(k) : fill) + '" fill-rule="evenodd"/>' : ''; x += w + gap; return g; }).join(''); return { out, w: x - gap }; };
const logoIn = (id = 'a') => {
  const face = setType('LUDO', BIG, 12, (k) => CLANS[k].base), w = face.w, line = '<g stroke="' + INK + '" stroke-width="22" stroke-linejoin="round">' + setType('LUDO', BIG, 12, INK).out + '</g>', rim = '<g stroke="' + PAPER + '" stroke-width="9" stroke-linejoin="round">' + setType('LUDO', BIG, 12, PAPER).out + '</g>';
  const lo = G('translate(0 0)', '<g clip-path="url(#dn' + id + ')">' + setType('LUDO', BIG, 12, (k) => CLANS[k].dark).out + '</g>');
  const all = line + rim + face.out + lo, sub = setType('SHADOW VILLAGE', SM, 11, PAPER), k = .33, sw = sub.w * k;
  return '<defs><clipPath id="up' + id + '"><path d="M-40 -40H' + (w + 40) + 'V18L-40 88Z"/></clipPath><clipPath id="lw' + id + '"><path d="M-40 88L' + (w + 40) + ' 18V160H-40Z"/></clipPath><clipPath id="dn' + id + '"><path d="M-20 90L' + (w + 20) + ' 76V130H-20Z"/></clipPath></defs>'
    + P('M-52 -44C-36 -34 -16 -30 6 -30H' + (w - 6) + 'C' + (w + 16) + ' -30 ' + (w + 36) + ' -34 ' + (w + 52) + ' -44C' + (w + 46) + ' -22 ' + (w + 34) + ' -10 ' + (w + 14) + ' -8H-14C-34 -10 -46 -22 -52 -44Z', '#4b3a86', 7) + P('M34 -30L62 -62H' + (w - 62) + 'L' + (w - 34) + ' -30Z', '#4b3a86', 7) + L('M66 -46H' + (w - 66) + 'M-26 -20H' + (w + 26), '#8a76cf', 5) + P('M52 -72H' + (w - 52) + 'V-60H52Z', GOLD, 6)
    + '<g clip-path="url(#up' + id + ')">' + all + '</g>' + '<g clip-path="url(#lw' + id + ')">' + G('translate(7 5)', all) + '</g>' + P('M-34 84L' + (w + 40) + ' 13L-30 91Z', PAPER)
    + G('translate(' + r1((w - sw) / 2) + ' 122)', P('M-24 -9H' + r1(sw + 32) + 'L' + r1(sw + 22) + ' 42H-34Z', INK) + G('scale(' + k + ')', sub.out));
};
const LOGO_BOX = [-62, -84, 508, 256];
const lineArt = (h) => { const a = setType('LUDO', BIG, 12, (k) => CLANS[k].base), b = setType('SHADOW VILLAGE', SM, 12, PAPER); const w = a.w + 34 + b.w * .56 + 22; return { src: uri(Math.round(w * h / 116), h, '<g stroke="' + PAPER + '" stroke-width="7" stroke-linejoin="round">' + setType('LUDO', BIG, 12, PAPER).out + '</g>' + a.out + G('translate(' + (a.w + 34) + ' 22) scale(.56)', b.out), '-8 -8 ' + r1(w) + ' 116'), h, w: Math.round(w * h / 116) }; };

// ---- dusk scene, flat bands ----
const roofHouse = (x, y, s, lit) => G('translate(' + x + ' ' + y + ') scale(' + s + ')', P('M-30 0H30V34H-30Z', '#2a1c3f') + P('M-46 6C-34 2 -26 -10 -20 -22H20C26 -10 34 2 46 6Z', '#1d1430') + P('M-22 -26H22V-21H-22Z', '#4b3a86') + (lit ? P('M-20 12H-6V26H-20ZM6 12H20V26H6Z', '#ffc861') + L('M-13 12V26M13 12V26', '#2a1c3f', 2) : ''));
const ridge = (w, y, amp, seed, h, fill) => { const R = rng(seed); let d = 'M0 ' + h + 'V' + y, x = 0, up = 1; while (x < w) { const s = 50 + R() * 90; x += s; d += 'L' + Math.round(x) + ' ' + Math.round(up ? y - amp * (.4 + R() * .6) : y - amp * R() * .25); up = !up; } return P(d + 'V' + h + 'Z', fill); };
const pine = (x, y, s, f) => P('M' + x + ' ' + (y - 60 * s) + 'L' + (x + 20 * s) + ' ' + (y - 22 * s) + 'H' + (x + 11 * s) + 'L' + (x + 28 * s) + ' ' + y + 'H' + (x - 28 * s) + 'L' + (x - 11 * s) + ' ' + (y - 22 * s) + 'H' + (x - 20 * s) + 'Z', f);
const sceneIn = (w, h, o = {}) => {
  const R = rng(5), hz = o.hz || h * .56, sun = o.sun || [w * .5, hz - 40, 150]; let s = '<rect width="' + w + '" height="' + h + '" fill="#2a1a4c"/>';
  [['#43235f', .22], ['#6b2c67', .4], ['#a83c5f', .58], ['#e0604a', .76], ['#ff9a4d', .9]].forEach(([f, k]) => { s += '<rect y="' + r1(hz * k) + '" width="' + w + '" height="' + r1(h - hz * k) + '" fill="' + f + '"/>'; });
  s += DOT(sun[0], sun[1], sun[2], '#ffd27a');
  for (let k = 0; k < 7; k++) { const x = R() * w, y = hz * (.12 + R() * .5), l = 90 + R() * 170; s += P('M' + r1(x) + ' ' + r1(y) + 'h' + r1(l) + 'a7 7 0 0 1 0 14h-' + r1(l * .4) + 'a5 5 0 0 0 0 10h' + r1(l * .2) + 'a6 6 0 0 1 0 12h-' + r1(l * .8) + 'a6 6 0 0 1 0 -12h' + r1(l * .1) + 'a5 5 0 0 0 0 -10h-' + r1(l * .1) + 'a7 7 0 0 1 0 -14Z', k % 2 ? '#f58a5a' : '#c9505f', 0, 'opacity=".55"'); }
  s += ridge(w, hz - 30, 150, 11, h, '#7d3767') + ridge(w, hz + 10, 105, 23, h, '#532a62') + ridge(w, hz + 50, 70, 37, h, '#382152');
  if (!o.bare) for (let k = 0; k < w / 74; k++) s += roofHouse(Math.round(20 + k * 74 + R() * 30), Math.round(hz + 62 + R() * 34), r1(.7 + R() * .5), R() > .25);
  s += '<rect y="' + r1(hz + 104) + '" width="' + w + '" height="' + h + '" fill="#231838"/>';
  for (let k = 0; k < w / 34; k++) s += pine(Math.round(R() * w), Math.round(hz + 126 + R() * 26), r1(.7 + R() * .7), k % 3 ? '#1d142f' : '#2d1f47');
  return s + '<rect y="' + r1(hz + 146) + '" width="' + w + '" height="' + h + '" fill="#1d142f"/>';
};

// ---- the training ground: 600 x 600 plus a 50 px rim for trees, cliff and waterfall ----
const stone = (x, y, fill, hi, lo, R) => { const j = () => r1((R() - .5) * 2.4), w = 17.5; return P('M' + (x - w + 4 + j()) + ' ' + (y - w + j()) + 'L' + (x + w - 5 + j()) + ' ' + (y - w + j()) + 'L' + (x + w + j()) + ' ' + (y - w + 5) + 'L' + (x + w + j()) + ' ' + (y + w - 5) + 'L' + (x + w - 4) + ' ' + (y + w + j()) + 'L' + (x - w + 5) + ' ' + (y + w + j()) + 'L' + (x - w + j()) + ' ' + (y + w - 4) + 'L' + (x - w + j()) + ' ' + (y - w + 5) + 'Z', fill, 3) + P('M' + (x - 15) + ' ' + (y + 9) + 'H' + (x + 15) + 'V' + (y + 13) + 'L' + (x + 12) + ' ' + (y + 15.5) + 'H' + (x - 12) + 'L' + (x - 15) + ' ' + (y + 13) + 'Z', lo) + P('M' + (x - 13) + ' ' + (y - 14.5) + 'H' + (x + 11) + 'L' + (x + 14) + ' ' + (y - 11.5) + 'H' + (x - 15) + 'Z', hi); };
const plank = (x, y) => { let s = P('M' + (x - 21) + ' ' + (y - 18) + 'H' + (x + 21) + 'V' + (y + 18) + 'H' + (x - 21) + 'Z', '#a9713f', 3); for (let k = 0; k < 4; k++) s += '<rect x="' + (x - 19.5 + k * 10) + '" y="' + (y - 16.5) + '" width="8.5" height="33" fill="' + (k % 2 ? '#c08a4f' : '#b57d46') + '"/>'; return s + L('M' + (x - 9.5) + ' ' + (y - 17) + 'v34M' + (x + .5) + ' ' + (y - 17) + 'v34M' + (x + 10.5) + ' ' + (y - 17) + 'v34', INK, 1.8) + L('M' + (x - 20) + ' ' + (y - 12) + 'h40M' + (x - 20) + ' ' + (y + 12) + 'h40', '#6e4526', 2); };
const bamboo = (x, y, h, s = 1) => { let g = ''; const n = Math.round(h / 22); g += L('M' + x + ' ' + y + 'V' + (y - h), INK, 11 * s) + L('M' + x + ' ' + y + 'V' + (y - h), '#4fa24f', 6 * s) + L('M' + (x - 1.5) + ' ' + y + 'V' + (y - h), '#8fd36b', 2 * s); for (let k = 1; k < n; k++) g += L('M' + (x - 5 * s) + ' ' + (y - k * 22) + 'h' + 10 * s, INK, 2); const lf = (a, f, t) => G('translate(' + x + ' ' + (y - t) + ') rotate(' + a + ') scale(' + s + ')', P('M0 0C10 -8 24 -8 34 0C24 5 10 5 0 0Z', f, 2)); return g + lf(-28, '#5fb35a', h) + lf(-150, '#3f8f4a', h) + lf(-75, '#7fca62', h) + lf(-8, '#3f8f4a', h * .7) + lf(-168, '#5fb35a', h * .6); };
const maple = (x, y, s) => G('translate(' + x + ' ' + y + ') scale(' + s + ')', OV(4, 2, 24, 6, INK, 0, 'opacity=".3"') + P('M-5 2C-3 -12 -6 -20 -14 -28L-8 -32L0 -20L8 -34L14 -30C6 -20 5 -10 6 2Z', '#6b3b26', 3) + P('M-34 -34C-42 -52 -26 -64 -14 -60C-10 -76 14 -78 18 -62C34 -66 44 -50 34 -38C30 -24 8 -26 2 -30C-8 -22 -28 -22 -34 -34Z', '#e0452f', 3) + P('M34 -38C30 -24 8 -26 2 -30C-8 -22 -28 -22 -34 -34C-20 -30 -10 -34 -4 -40C6 -34 22 -34 34 -38Z', '#a11f22') + P('M-22 -48l6 -5 6 5 -6 4ZM6 -58l6 -5 6 5 -6 4ZM-2 -46l5 -4 5 4 -5 4Z', '#ff9a5c'));
const crag = (x, y, s) => G('translate(' + x + ' ' + y + ') scale(' + s + ')', P('M-34 4L-26 -26L-12 -20L-2 -52L14 -24L24 -34L36 4Z', '#8a7a6c', 3) + P('M-2 -52L14 -24L24 -34L36 4H8L2 -20Z', '#5d5057') + P('M-2 -52L-7 -36L0 -40L5 -34L8 -36Z', '#fff4dc'));
const drum = (x, y) => G('translate(' + x + ' ' + y + ')', OV(0, 14, 20, 5, INK, 0, 'opacity=".3"') + P('M-17 -10C-21 0 -21 6 -17 14H17C21 6 21 0 17 -10Z', '#b5371f', 3) + OV(0, -10, 17, 7, PAPER, 3) + L('M-4 -10h8', INK, 2) + DOT(-12, -1, 1.8, GOLD) + DOT(-4, 1, 1.8, GOLD) + DOT(4, 1, 1.8, GOLD) + DOT(12, -1, 1.8, GOLD));
const post = (x, y, s = .62) => L('M' + x + ' ' + (y + 22) + 'V' + (y - 20), INK, 7) + L('M' + x + ' ' + (y + 22) + 'V' + (y - 20), '#7a4a2b', 3) + G('translate(' + x + ' ' + (y - 14) + ') scale(' + s + ')', lanternIn(1));
const water = (x, y0, y1, w, seed) => { const R = rng(seed); let a = 'M' + x + ' ' + y0, b = ''; for (let y = y0 + 40; y <= y1; y += 40) a += 'Q' + r1(x - 5 + R() * 6) + ' ' + (y - 20) + ' ' + x + ' ' + y; for (let y = y1 - 40; y >= y0; y -= 40) b += 'Q' + r1(x + w + R() * 5) + ' ' + (y + 20) + ' ' + (x + w) + ' ' + y; let s = P(a + 'H' + (x + w) + b + 'Z', '#2d7fb0', 3); for (let y = y0 + 12; y < y1; y += 26) s += L('M' + r1(x + 5 + R() * 8) + ' ' + y + 'q3 7 0 13', R() > .4 ? '#a9e2f2' : '#1c5c8a', 2.5); return s; };
const dojoIn = () => {
  const T = [[[236, 364], [364, 364]], [[236, 236], [236, 364]], [[236, 236], [364, 236]], [[364, 236], [364, 364]]]; let s = '<rect x="236" y="242" width="134" height="134" rx="10" fill="' + INK + '" opacity=".4"/>';
  T.forEach(([a, b], i) => { const c = CLANS[i], q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m = [q[0] + (300 - q[0]) * -.02, q[1] + (300 - q[1]) * -.02]; s += P('M' + a + 'Q' + [q[0] + (300 - q[0]) * .14, q[1] + (300 - q[1]) * .14] + ' ' + b + 'L300 300Z', c.base, 3.5); for (let k = 1; k < 5; k++) { const f = k * .19, A = [a[0] + (300 - a[0]) * f, a[1] + (300 - a[1]) * f], B = [b[0] + (300 - b[0]) * f, b[1] + (300 - b[1]) * f]; s += L('M' + A.map(r1) + 'L' + B.map(r1), c.dark, 2.6); } });
  [[230, 230], [370, 230], [370, 370], [230, 370]].forEach((q) => { s += L('M' + q + 'L300 300', INK, 10) + L('M' + q + 'L300 300', GOLD, 4.5) + DOT(q[0], q[1], 6, GOLD, 3); });
  s += '<rect x="276" y="280" width="54" height="54" rx="6" fill="' + INK + '" opacity=".45"/>'; const U = [[[272, 328], [328, 328]], [[272, 272], [272, 328]], [[272, 272], [328, 272]], [[328, 272], [328, 328]]];
  U.forEach(([a, b], i) => { s += P('M' + a + 'L' + b + 'L300 300Z', CLANS[i].light, 3) + L('M' + [a[0] + (300 - a[0]) * .35, a[1] + (300 - a[1]) * .35] + 'L' + [b[0] + (300 - b[0]) * .35, b[1] + (300 - b[1]) * .35], CLANS[i].base, 2.4); });
  [[268, 268], [332, 268], [332, 332], [268, 332]].forEach((q) => { s += L('M' + q + 'L300 300', INK, 8) + L('M' + q + 'L300 300', GOLD, 3.5) + DOT(q[0], q[1], 4, GOLD, 2.5); });
  return s + DOT(300, 300, 10, GOLD, 3) + DOT(297.5, 297.5, 3, '#fff4c4');
};
const boardIn = () => {
  const R = rng(9), E = '#4d3b45'; let s = P('M-22 -8C-20 -20 -8 -24 6 -22L300 -26L596 -22C612 -22 622 -12 622 4L626 300L622 612C620 636 606 642 590 642L300 646L8 642C-10 642 -22 634 -22 614L-26 300Z', '#120c19') + P('M-22 -8C-20 -20 -8 -24 6 -22L300 -26L596 -22C612 -22 622 -12 622 4L626 300L622 600C620 616 606 622 590 622L300 626L8 622C-10 622 -22 614 -22 598L-26 300Z', '#5b4a4f', 4) + P('M-22 598C-22 614 -10 622 8 622L300 626L590 622C606 622 620 616 622 600V612C620 632 606 640 590 640L300 644L8 640C-10 640 -22 632 -22 612Z', '#2f2330', 4);
  s += '<rect x="-12" y="-12" width="624" height="624" rx="14" fill="#3f6b48"/>'; for (let k = 0; k < 40; k++) { const e = k % 4, t = R() * 610, x = e === 0 ? t : e === 1 ? t : e === 2 ? -8 + R() * 6 : 602 + R() * 6, y = e === 0 ? -8 + R() * 6 : e === 1 ? 602 + R() * 6 : t; s += L('M' + r1(x) + ' ' + r1(y + 4) + 'l-2 -5M' + r1(x) + ' ' + r1(y + 4) + 'l2 -6', '#8fc06a', 1.8); }
  YARD.forEach(([x, y], i) => { const c = CLANS[i]; s += '<rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="236" height="236" rx="12" fill="' + c.base + '" stroke="' + INK + '" stroke-width="4"/>' + P('M' + (x + 4) + ' ' + (y + 216) + 'H' + (x + 236) + 'V' + (y + 228) + 'A10 10 0 0 1 ' + (x + 226) + ' ' + (y + 236) + 'H' + (x + 14) + 'A10 10 0 0 1 ' + (x + 4) + ' ' + (y + 228) + 'Z', c.dark); });
  s += '<path d="M240 -12H360V240H612V360H360V612H240V360H-12V240H240Z" fill="' + E + '" stroke="' + INK + '" stroke-width="4"/>';
  s += water(-8, -12, 612, 24, 3) + water(586, -12, 612, 24, 8);
  YARD.forEach(([x, y], i) => { const c = CLANS[i]; s += '<rect x="' + (x + 30) + '" y="' + (y + 34) + '" width="180" height="180" rx="16" fill="' + INK + '" opacity=".35"/><rect x="' + (x + 30) + '" y="' + (y + 30) + '" width="180" height="180" rx="16" fill="#eadcb8" stroke="' + INK + '" stroke-width="4"/>'; for (let k = 0; k < 8; k++) s += L('M' + (x + 38) + ' ' + (y + 44 + k * 22) + 'q20 -7 41 0t41 0t41 0t41 0', '#d3bf92', 2); s += crestIn(i, c.base, 'translate(' + (x + 107) + ' ' + (y + 107) + ') scale(.65)'); [[80, 80], [160, 80], [80, 160], [160, 160]].forEach(([a, b]) => { s += OV(x + a, y + b + 3, 25, 25, INK, 0, 'opacity=".3"') + DOT(x + a, y + b, 25, '#b9a88a', 3) + DOT(x + a, y + b - 2, 21, c.light) + crestIn(i, c.dark, 'translate(' + (x + a - 13) + ' ' + (y + b - 15) + ') scale(.65)'); }); });
  TRACK.forEach(([x, y], k) => { const st = START.indexOf(k); if (x === 580 || x === 20) s += plank(x, y); else if (st >= 0) { const c = CLANS[st]; s += stone(x, y, c.base, c.light, c.dark, R) + crestIn(st, PAPER, 'translate(' + (x - 12) + ' ' + (y - 13) + ') scale(.6)'); } else if (SAFE.includes(k)) s += stone(x, y, '#ffcf6b', '#fff0bd', '#c98a2c', R) + G('translate(' + x + ' ' + y + ') scale(.62)', lanternIn(0)); else { s += stone(x, y, '#d8cab0', '#f1e7d0', '#a89778', R); const q = R(); if (q > .72) s += L('M' + (x - 8) + ' ' + (y - 5) + 'l6 4l-2 6', '#a89778', 2); else if (q < .2) s += P('M' + (x + 4) + ' ' + (y + 15) + 'c0 -7 10 -9 12 -3v2Z', '#7fae62'); } });
  LANE.forEach(([x, y, dx, dy], i) => { const c = CLANS[i], a = i === 0 ? 0 : i === 1 ? 90 : i === 2 ? 180 : 270; for (let k = 0; k < 5; k++) s += stone(x + dx * k, y + dy * k, c.base, c.light, c.dark, R) + G('translate(' + (x + dx * k) + ' ' + (y + dy * k) + ') rotate(' + a + ')', P('M-9 4L0 -7L9 4L9 9L0 -1L-9 9Z', PAPER)); });
  s += dojoIn();
  // red: maples and a brazier; green: bamboo; blue: waterfall; yellow: crags and a drum
  s += maple(26, 392, .86) + maple(222, 622, .7) + G('translate(222 396)', OV(0, 12, 13, 4, INK, 0, 'opacity=".3"') + P('M-13 -2H13L8 12H-8Z', '#5d5057', 3) + P('M-9 -3C-12 -14 -3 -16 -2 -26C6 -20 12 -12 8 -3Z', '#ff8a1f', 2.5) + P('M-4 -3C-5 -9 0 -11 1 -16C5 -11 6 -7 4 -3Z', '#ffe27a'));
  [[6, 66, 84], [22, 36, 70], [44, 26, 62], [70, 20, 58], [96, 22, 46], [16, 216, 74], [220, 28, 54]].forEach(([x, y, h], k) => { s += bamboo(x, y, h, .82 + (k % 3) * .1); });
  s += P('M536 -34L548 -46L620 -48L632 -30L634 20L616 26L608 14L584 14L574 24L540 10Z', '#6f6470', 4) + P('M608 14L616 26L634 20L632 -30L620 -48L614 -20Z', '#453a4c') + P('M572 -40H608L610 34C602 40 582 40 574 34Z', '#4fb2dc', 3.5) + L('M581 -36V26M590 -36V30M600 -36V26', '#dff6fb', 3.5) + P('M562 38C566 28 574 32 578 28C584 34 592 28 598 30C606 26 612 32 618 38C612 46 570 46 562 38Z', '#fff', 3);
  s += crag(596, 402, .74) + crag(380, 614, .62) + drum(572, 590) + post(378, 388) + post(222, 214) + post(378, 214) + G('translate(0 0)', '');
  return s;
};

const skyArt = (w, h) => { let s = '<rect width="' + w + '" height="' + h + '" fill="#d9453f"/>'; [['#ee6a3f', .16], ['#ff8f45', .34], ['#ffb35a', .56]].forEach(([f, k]) => { s += '<rect y="' + r1(h * k) + '" width="' + w + '" height="' + h + '" fill="' + f + '"/>'; }); return uri(w, h, s); };
const hillsArt = (w, h) => uri(w, h, ridge(w, h * .82, h * .1, 41, h, '#7d3767') + ridge(w, h * .87, h * .07, 53, h, '#46265c') + Array.from({ length: Math.ceil(w / 90) }, (_, k) => roofHouse(24 + k * 90, Math.round(h * .9 + (k * 37) % 20), .95, k % 3 !== 1)).join('') + '<rect y="' + r1(h * .93) + '" width="' + w + '" height="' + h + '" fill="#231838"/>');

// ---- the pictures, each made when it is first asked for ----

const drawn = kept(boardIn);
/** The whole board with its rim: 700 x 700, the 600-unit board starting at 50, 50. */
export const ground = kept(() => uri(1400, 1400, drawn(), "-50 -50 700 700"));
/** A piece of the board, `k` times as large. */
export const groundPart = kept((x, y, w, h, k = 2) => uri(Math.round(w * k), Math.round(h * k), drawn(), [x, y, w, h].join(" ")));
/** The village at dusk. `o`: hz the horizon, sun [x, y, r]. */
export const village = kept((w, h, o) => uri(w, h, sceneIn(w, h, o)));
export const logo = kept(() => uri(600, 302, logoIn(), LOGO_BOX.join(" ")));
/** The logo on one line, for a bar: { src, w, h }. */
export const logoLine = kept(lineArt);
export const sky = kept(skyArt);
export const hills = kept(hillsArt);
/** The strokes a clan's spirit is painted with, in order, on 1200 x 520. */
export const spirit = kept((i) => spiritStrokes(i).map((d) => ({ ...d, src: uri(d.w, d.h, d.path, [d.x, d.y, d.w, d.h].join(" ")) })));
/** The finished painting over the hills, for behind the results. */
export const victorySky = kept((i) => {
  const art = (src) => decodeURIComponent(src.slice(src.indexOf(",") + 1)).replace("<svg ", '<svg x="0" y="0" ');
  return uri(1280, 800, art(sky(1280, 800)) + DOT(835, 255, 235, "#ffe9ae") + art(hills(1280, 800)) + G("translate(330 4) scale(.86)", spiritStrokes(i).map((d) => d.path).join("")));
});
