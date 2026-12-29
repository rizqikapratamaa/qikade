// Candlewick Poker's room and everything that flies through it (ADR-0035): the library under a glass dome,
// the round table, lanterns, the logo, and the pieces of the effects. Original line work, like poker-art.js.

import { BRASS, C, CREAM, E, G, GOLD, INK, P, PAPER, S, SUIT, both, candle, emblem, flame, pip, uri } from "./poker-art.js";
import { GLYPH } from "./poker-glyphs.js";

// The same room every time: a small generator with a fixed seed puts the books on the shelves.
const rnd = (seed) => {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
};
const BOOKS = ['#6d2b34', '#29456f', '#235443', '#6e5426', '#45346b', '#7a4227', '#3a2b52', '#1f4f5c'];
const TRIM = ['#c98f2f', '#d9c79c', '#b8563a', '#6f86c9'];
const shelves = (x, y, w, h, seed, gap) => {
  const r = rnd(seed);
  gap = gap || 66;
  let s = P('M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'z', '#150f1c');
  for (let top = y; top < y + h; top += gap) {
    const base = top + gap - 7;
    let at = x + 5;
    while (at < x + w - 8) {
      const k = r();
      if (k < .07 && at < x + w - 34) {
        const c = at + 14;
        s += P('M' + (c - 4) + ' ' + (base - 26) + 'h8v9l8 14q0 3-3 3h-18q-3 0-3-3l8-14z', '#38587a') + P('M' + (c - 9) + ' ' + (base - 6) + 'l3-5h12l3 5q1 6-3 6h-12q-4 0-3-6z', r() < .5 ? '#c9582f' : '#3f9a72');
        at += 32;
        continue;
      }
      if (k < .11 && at < x + w - 34) {
        const c = at + 14;
        s += P('M' + (c - 8) + ' ' + base + 'v-4h16v4z', '#7a5a2c') + C(c, base - 17, 12, '#29456f') + S('M' + (c - 11) + ' ' + (base - 20) + 'q11 6 22 2M' + (c - 3) + ' ' + (base - 28) + 'q-6 11 1 22', '#5d83b8', 1.5);
        at += 32;
        continue;
      }
      const bw = 8 + r() * 11, bh = gap * (.5 + r() * .27), c = BOOKS[r() * BOOKS.length | 0], t = TRIM[r() * TRIM.length | 0], lean = r() < .1 ? ' transform="rotate(' + (7 + r() * 5) + ' ' + at + ' ' + base + ')"' : '';
      if (at + bw > x + w - 4) break;
      s += '<g' + lean + '>' + P('M' + at.toFixed(1) + ' ' + (base - bh).toFixed(1) + 'h' + bw.toFixed(1) + 'v' + bh.toFixed(1) + 'h' + (-bw).toFixed(1) + 'z', c) + P('M' + at.toFixed(1) + ' ' + (base - bh + 6).toFixed(1) + 'h' + bw.toFixed(1) + 'v2.5h' + (-bw).toFixed(1) + 'zM' + at.toFixed(1) + ' ' + (base - 11) + 'h' + bw.toFixed(1) + 'v2h' + (-bw).toFixed(1) + 'z', t, ' opacity=".7"') + '</g>';
      at += bw + (lean ? 9 : 1.2);
    }
    s += P('M' + x + ' ' + base + 'h' + w + 'v7h' + -w + 'z', '#4b3126');
  }
  return s + P('M' + x + ' ' + y + 'h7v' + h + 'h-7zM' + (x + w - 7) + ' ' + y + 'h7v' + h + 'h-7z', '#5a3b2b');
};
const STARMAP = [[[-.62, -.2], [-.5, -.42], [-.33, -.5], [-.27, -.3], [-.44, -.18]], [[.3, -.62], [.42, -.45], [.6, -.36], [.66, -.14]], [[.42, -.45], [.36, -.25]], [[-.12, -.72], [.02, -.6], [.14, -.7]]];
const dome = (x, y, r, base) => {
  const q = rnd(77);
  let s = '<clipPath id="d"><path d="M' + (x - r) + ' ' + base + 'V' + y + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + 'V' + base + 'z"/></clipPath><g clip-path="url(#d)">' + P('M' + (x - r) + ' ' + (y - r) + 'h' + 2 * r + 'V' + base + 'h' + -2 * r + 'z', '#141d4d') + E(x, base + 30, r * 1.2, r * .8, '#1b2866') + E(x, base + 60, r * 1.05, r * .52, '#243479');
  for (let k = 0; k < 70; k++) {
    const a = x - r + q() * 2 * r, b = y - r + q() * (base - y + r);
    s += C(a.toFixed(1), b.toFixed(1), (.7 + q() * 1.3).toFixed(1), q() < .2 ? '#ffe2a0' : '#8fa2e6');
  }
  for (const line of STARMAP) {
    const pt = line.map(([a, b]) => [(x + a * r).toFixed(1), (y + b * r).toFixed(1)]);
    s += S('M' + pt.map((p) => p.join(' ')).join('L'), '#5b70c4', 1.3) + pt.map((p) => C(p[0], p[1], 3, '#dfe6ff')).join('');
  }
  const mx = x + r * .62, my = y - r * .62;
  s += C(mx, my, r * .115, '#ffe9b8') + C(mx - r * .045, my - r * .025, r * .098, '#141d4d');
  const rib = '#8a6530';
  s += S('M' + x + ' ' + (y - r) + 'V' + base, rib, 4);
  for (const k of [.36, .7]) s += S('M' + (x - r * k) + ' ' + base + 'V' + y + 'A' + r * k + ' ' + r + ' 0 0 1 ' + (x + r * k) + ' ' + y + 'V' + base, rib, 4);
  for (const k of [.52, .1]) {
    const half = Math.sqrt(1 - k * k) * r;
    s += S('M' + (x - half) + ' ' + (y - k * r) + 'Q' + x + ' ' + (y - k * r + r * .1) + ' ' + (x + half) + ' ' + (y - k * r), rib, 4);
  }
  return s + '</g>' + S('M' + (x - r) + ' ' + base + 'V' + y + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + 'V' + base, '#4b3126', 20) + S('M' + (x - r) + ' ' + base + 'V' + y + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + 'V' + base, '#b07f38', 5);
};
const fireplace = (x, y, k) => {
  let br = '';
  for (let i = 0; i < 6; i++) br += P('M' + (4 + (i % 2) * 3) + ' ' + (42 + i * 21) + 'h22v16h-22zM' + (138 - (i % 2) * 3) + ' ' + (42 + i * 21) + 'h22v16h-22z', '#77687f');
  return G('translate(' + x + ' ' + y + ') scale(' + k + ')', P('M0 30H164V172H0z', '#5a4d66') + br + P('M34 172V96A48 48 0 0 1 130 96V172z', '#120b12') + P('M42 172V100A40 40 0 0 1 122 100V172z', '#2a1218') + P('M-10 18H174V34H-10z', '#6e452d') + P('M-10 30H174V36H-10z', '#4b2e1f') + P('M48 164l66-10 3 9-66 10zM50 154l66 11-2 8-66-10z', '#7a4a2c') + candle(16, 18, 24, 6) + candle(34, 18, 14, 6) + P('M118 18v-14q12-10 24 0v14z', '#29456f') + P('M118 10h24v3h-24z', '#c98f2f'));
};
const drawFire = () => uri(80, 80, P('M40 2C60 24 72 36 68 56 64 72 52 78 40 78S16 72 12 56C8 40 22 34 26 18 34 24 38 16 40 2z', '#e8482a') + P('M42 26C54 40 62 46 58 60 54 72 48 76 40 76S26 72 22 60C20 50 30 46 32 38 38 40 42 34 42 26z', '#ff8a2b') + P('M40 46C46 54 50 58 48 66 46 74 42 76 40 76S34 74 32 66C32 60 38 56 40 46z', '#ffe08a'));
const astrolabe = (x, y, k) => {
  let t = '';
  for (let i = 0; i < 36; i++) t += '<path d="M0-62V' + (i % 3 ? -57 : -53) + '" stroke="#5e4015" stroke-width="2" transform="rotate(' + i * 10 + ')"/>';
  let ray = '';
  for (let i = 0; i < 8; i++) ray += P(i % 2 ? 'M0-18L4-6H-4z' : 'M0-26L5-6H-5z', '#ffc861', ' transform="rotate(' + i * 45 + ')"');
  return G('translate(' + x + ' ' + y + ') scale(' + k + ')', P('M-34 124H34L24 108H-24z', '#7d571f') + P('M-6 70h12v40H-6z', '#a87729') + E(0, 90, 12, 6, '#c98f2f') + C(0, 0, 70, '#a87729') + C(0, 0, 64, '#e0a93b') + t + C(0, 0, 49, '#a87729') + C(0, 0, 45, '#16204f') + '<ellipse cx="0" cy="10" rx="33" ry="33" fill="none" stroke="#e0a93b" stroke-width="5"/><circle cx="0" cy="-14" r="20" fill="none" stroke="#c98f2f" stroke-width="4"/>' + S('M-30 14L-12-6 10 24 30-2', '#8fa2e6', 1.6) + C(-30, 14, 3, CREAM) + C(-12, -6, 3, CREAM) + C(10, 24, 3, CREAM) + C(30, -2, 3, CREAM) + ray + C(0, 0, 7, '#ffc861') + P('M-66-3L0-6 66-3V3L0 6-66 3z', '#ffd98a', ' transform="rotate(-32)"') + C(0, 0, 5, '#5e4015') + '<circle cx="0" cy="-80" r="9" fill="none" stroke="#c98f2f" stroke-width="5"/>');
};
const drawLantern = () => uri(60, 100, S('M30 2V14', '#c98f2f', 2) + '<circle cx="30" cy="8" r="6" fill="none" stroke="#c98f2f" stroke-width="3"/>' + P('M30 12L48 28H12z', '#a87729') + P('M12 28H48L44 76H16z', '#ffd98a') + P('M22 28h16l-2 48H24z', '#fff0c2') + flame(30, 58, 1.25) + S('M12 28L16 76M48 28L44 76M30 28V36', '#7d571f', 3) + P('M10 25h40v6H10zM14 74h32v7H14z', '#c98f2f') + P('M24 81h12l-6 10z', '#a87729'));
const drawGlow = () => uri(200, 200, C(100, 100, 98, 'rgba(255,200,97,.1)') + C(100, 100, 70, 'rgba(255,200,97,.14)') + C(100, 100, 42, 'rgba(255,224,150,.22)'));
/**
 * The library around the table, w by h.
 * @param {{w: number, h: number, dome: {x: number, y: number, r: number}, floor: number, gap?: number, fire?: number[], astro?: number[]}} o
 */
const room = ({ w, h, dome: d, floor, gap, fire, astro }) => {
  const left = d.x - d.r + 8;
  const right = d.x + d.r - 8;
  const above = d.y - d.r - 14;
  let s = P('M0 0H' + w + 'V' + h + 'H0z', '#1c1428');
  if (above > 30) s += shelves(left - 7, above - Math.ceil(above / 66) * 66, 2 * d.r - 2, Math.ceil(above / 66) * 66, 41);
  s += shelves(0, 0, left, floor, 5, gap) + shelves(right, 0, w - right, floor, 23, gap) + dome(d.x, d.y, d.r, floor);
  s += P('M0 ' + floor + 'H' + w + 'V' + h + 'H0z', '#2b1c1c');
  for (let k = 0; k < 9; k++) s += S('M' + (d.x + (k - 4) * w * .1) + ' ' + floor + 'L' + (d.x + (k - 4) * w * .24) + ' ' + h, '#1f1315', 2.5);
  s += P('M0 ' + floor + 'H' + w + 'v7H0z', '#4b3126');
  if (fire) s += fireplace(...fire);
  if (astro) s += astrolabe(...astro);
  return uri(w, h, s);
};
// The round table, seen from a chair.
const tableArt = ({ w, h, x, y, a, b, deep }) => {
  let t = '';
  for (let k = 0; k < 48; k++) {
    const g = k / 48 * 6.2832, i = k % 4 ? .9 : .86;
    t += 'M' + (x + a * .94 * Math.cos(g)).toFixed(1) + ' ' + (y + b * .94 * Math.sin(g)).toFixed(1) + 'L' + (x + a * i * Math.cos(g)).toFixed(1) + ' ' + (y + b * i * Math.sin(g)).toFixed(1);
  }
  const el = (k, c, sw) => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a * k + '" ry="' + b * k + '" fill="none" stroke="' + c + '" stroke-width="' + sw + '"/>';
  return uri(w, h, E(x, y + deep + 14, a + 26, b + 22, '#120b14', ' opacity=".55"') + E(x, y + deep, a + 20, b + 18, '#2e1a14') + E(x, y, a + 20, b + 18, '#7a4a2c') + E(x, y - 2, a + 12, b + 11, '#95603a') + E(x, y, a + 4, b + 4, '#c98f2f') + E(x, y, a, b, '#174a45') + E(x, y, a * .8, b * .8, '#1b554e') + el(.94, '#2b7067', 2) + S(t, '#2b7067', 2) + el(.8, '#2b7067', 1.5));
};
const RUNE = ['M20 4V36M20 12L32 4M20 12L8 4M12 28L20 36 28 28', 'M8 6H32L20 20 32 34H8L20 20z', 'M20 4L34 20 20 36 6 20zM20 14V26M14 20H26', 'M8 34V12L20 4 32 12V34M8 22H32M20 22V34', 'M20 4V14M20 26V36M4 20H14M26 20H36M20 14A6 6 0 1 0 20 26 6 6 0 1 0 20 14M9 9L13 13M31 9L27 13M9 31L13 27M31 31L27 27'];
const runeArt = (k, on) => uri(40, 40, S(RUNE[k], on ? '#ffe08a' : '#3a8579', on ? 3.4 : 2.6));

/* ---------- the logo ---------- */
/** The logo on two lines, or on one for a narrow bar. */
const logoArt = (o = {}) => {
  const I = GLYPH.L1.w + 4, W2 = I + 30, letters = (f) => '<path d="' + GLYPH.L1.d + '" fill="' + f + '"/><path transform="translate(' + W2 + ')" d="' + GLYPH.L2.d + '" fill="' + f + '"/>';
  const wax = P('M' + I + ' 0V-50q12-7 24 0V0z', CREAM), drip = P('M' + I + '-50q12-7 24 0v17q-3 6-6 0v-5q-3 5-6 0v14q-3.5 6-7 0v-13q-2.5 3-5-1z', '#e8b45a'), foot = P('M' + (I - 7) + ' 0h38v-7h-38z', '#ffc861');
  const row1 = G('translate(0 7)', letters('#8a4a1c') + P('M' + (I - 7) + '-7h38v7h-38z', '#8a4a1c')) + letters(CREAM) + wax + drip + foot + S('M' + (I + 12) + '-53v-7', INK, 2.6) + flame(I + 12, -72, 1.7);
  if (o.line) {
    const k = .8;
    const lw = Math.ceil(W2 + GLYPH.L2.w + 26 + GLYPH.PK.w * k + 12);
    return { w: lw, h: 104, src: uri(lw, 104, '<g transform="translate(6 94)">' + row1 + '<g transform="translate(' + (W2 + GLYPH.L2.w + 26) + ' 0) scale(' + k + ')"><path d="' + GLYPH.PK.d + '" fill="#ffc861"/></g></g>') };
  }
  const w = W2 + GLYPH.L2.w, mid = w / 2, pk = .56, pw = GLYPH.PK.w * pk;
  const bar = (a, b) => S('M' + a + ' 38H' + b, '#c98f2f', 3.5);
  return { w: Math.ceil(w + 20), h: 176, src: uri(Math.ceil(w + 20), 176, G('translate(10 104)', row1 + bar(4, mid - pw / 2 - 70) + bar(mid + pw / 2 + 70, w - 4) + pip(0, mid - pw / 2 - 50, 39, .95, '#ff6a4d') + pip(1, mid - pw / 2 - 24, 39, .95, '#6fb1ff') + pip(2, mid + pw / 2 + 24, 39, .95, '#6fcf8a') + pip(3, mid + pw / 2 + 50, 39, .95, '#cbbdf0') + '<path transform="translate(' + (mid - pw / 2) + ' 56) scale(' + pk + ')" d="' + GLYPH.PK.d + '" fill="#ffc861"/>')) };
};

/* ---------- pieces for the effects ---------- */
const PIECES = {
  wand: () => uri(120, 30, P('M8 12L96 9V21L8 18Q2 15 8 12z', '#7a4a2c') + P('M8 11h22v8H8Q2 15 8 11z', '#4b2e1f') + P('M34 10.8l5-.2v9l-5-.2z', '#c98f2f') + P('M106 0l3.5 11L120 15l-10.5 4L106 30l-3.5-11L92 15l10.5-4z', '#ffe08a')),
  puff: () => uri(80, 80, C(30, 46, 22, '#8d86a6') + C(50, 44, 24, '#a49dbd') + C(40, 28, 20, '#b9b2d0') + C(24, 34, 12, '#a49dbd')),
  comet: () => uri(220, 60, P('M190 6A24 24 0 0 1 190 54L0 32z', '#ff8a2b') + P('M192 14A16 16 0 0 1 192 46L50 32z', '#ffc861') + C(192, 30, 14, '#fff4d6')),
  book: () => [0, 1, 2, 3].map((k) => uri(110, 74, P('M6 10H104V66H6z', ['#a8332a', '#23559e', '#1f6e42', '#4b3f6b'][k]) + P('M12 16H98V62H12z', PAPER) + P('M53 14h4v50h-4z', '#cbb98f') + S('M18 26H46M18 34H46M18 42H40M64 26H92M64 34H92M64 42H84', '#b9a57c', 2.4) + P('M2 8h50q3 2 3 6 0-4 3-6h50v6H58q-3 1-3 4 0-3-3-4H2z', ['#d3563a', '#4b86d8', '#4a9c68', '#7a6aa6'][k]))),
  crown: () => uri(120, 80, P('M8 72L2 18 34 42 60 4 86 42 118 18 112 72z', '#ffc861') + P('M8 72L6 58H114L112 72z', '#c98f2f') + C(60, 50, 7, '#d3341f') + C(32, 54, 5, '#1d62c9') + C(88, 54, 5, '#17703d') + C(2, 17, 5, '#ffe08a') + C(60, 5, 5, '#ffe08a') + C(118, 17, 5, '#ffe08a')),
  em: () => [0, 1, 2, 3].map((k) => uri(110, 110, C(55, 55, 54, SUIT[k].tint) + '<circle cx="55" cy="55" r="51" fill="none" stroke="' + SUIT[k].ink + '" stroke-width="3"/>' + emblem(k, 55, 56, .86))),
  pip: () => [0, 1, 2, 3].map((k) => uri(40, 40, pip(k, 20, 20, 1.6, ['#ff6a4d', '#6fb1ff', '#6fcf8a', '#cbbdf0'][k]))),
};
// The dragon: a head, a wing and scales that follow each other along one path.
const DR = { a: '#2b3c9c', b: '#4a62d0', c: '#ffe08a', d: '#141d4d' };
PIECES.head = () => uri(150, 110, P('M40 34C28 22 14 18 2 20 14 26 20 34 26 46zM56 24C48 10 36 2 22 0 32 10 38 20 42 34z', DR.c) + P('M14 60C18 34 46 20 74 26L122 40C140 44 148 52 148 60L118 66 100 64C88 66 90 72 104 76L132 82C124 94 104 96 84 90 56 98 20 90 14 60z', DR.a) + P('M74 26L122 40C140 44 148 52 148 60 120 52 96 50 78 40z', DR.b) + P('M104 65l4 9 5-9zM120 64l3 8 5-9zM108 77l3-8 5 9z', CREAM) + P('M66 40Q80 36 86 48 74 52 66 40z', DR.c) + P('M75 40l4 9-6-2z', DR.d) + C(136, 52, 2.6, DR.d) + P('M18 70C4 74 0 86 4 98 12 88 22 86 32 88zM36 88C28 96 28 104 34 110 38 100 48 96 58 94z', DR.b) + C(40, 58, 3, DR.c) + C(52, 74, 2.4, DR.c) + C(30, 44, 2, DR.c) + S('M40 58L52 74 66 62', DR.c, 1.2));
PIECES.scale = () => uri(80, 80, P('M40 0L52 18H28z', DR.c) + C(40, 44, 31, DR.a) + P('M12 56A31 31 0 0 0 68 56Q40 44 12 56z', '#8fa2f0') + S('M20 60Q40 50 60 60', DR.b, 3) + C(32, 32, 2.8, DR.c) + C(48, 38, 2, DR.c) + S('M32 32L48 38', DR.c, 1.2));
PIECES.tail = () => uri(90, 60, P('M90 18V42L40 38 0 58 18 30 0 2 40 22z', DR.a) + P('M40 22L0 2 18 30z', DR.c));
PIECES.wing = () => uri(190, 150, P('M176 146C150 96 120 70 96 62L4 4C16 34 22 50 20 78 34 72 44 74 52 100 66 90 78 92 90 122 106 110 122 114 140 142z', DR.b) + S('M176 146L96 62 4 4M96 62L20 78M100 66L52 100M110 74L90 122M124 86L140 140', DR.a, 7) + C(96, 62, 5, DR.c) + C(20, 78, 3.5, DR.c) + C(52, 100, 3.5, DR.c) + C(90, 122, 3.5, DR.c) + C(5, 5, 4, DR.c));
// The same dragon as a constellation, in six groups that light one after another (600 x 260).
const DRACO = [[[70, 196], [112, 214], [158, 196], [186, 158]], [[186, 158], [226, 134], [270, 146], [300, 178]], [[300, 178], [342, 190], [382, 168], [398, 128]], [[270, 146], [236, 92], [180, 58], [214, 104], [168, 112], [226, 134]], [[342, 190], [372, 118], [352, 52], [404, 92], [430, 56], [398, 128]], [[398, 128], [430, 104], [468, 96], [520, 112], [488, 128], [512, 142], [456, 146], [430, 134], [398, 128]]];
PIECES.draco = () => DRACO.map((l) => uri(600, 260, S('M' + l.map((p) => p.join(' ')).join('L'), '#ffe08a', 3) + l.map((p) => P('M' + p[0] + ' ' + (p[1] - 10) + 'l3 7 7 3-7 3-3 7-3-7-7-3 7-3z', '#fff4d6')).join('')));

/* ---------- pictures, made when they are first asked for ---------- */

const made = new Map();
const keep = (name, draw) => {
  if (!made.has(name)) made.set(name, draw());
  return made.get(name);
};
/** A piece of an effect: one picture, or a list of them. */
export const piece = (name) => keep(name, PIECES[name]);
export const fire = () => keep("fire", drawFire);
export const lantern = () => keep("lantern", drawLantern);
export const glow = () => keep("glow", drawGlow);
export const flamePicture = () => keep("flame", () => uri(24, 32, flame(12, 18, 1.2)));
/** One of the five signs on the felt, dark or lit. */
export const rune = (k, on = false) => keep(`rune${k}${on}`, () => runeArt(k, on));

export { DRACO, logoArt, room, tableArt };
