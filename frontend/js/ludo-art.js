// Ludo: Shadow Village, drawn (ADR-0038): the clans' masks and crests, the numbered ninjas, the die and its cup,
// and everything the effects throw about. All of it is original line work (ADR-0019): flat fills and ink
// outlines, made into pictures once and kept. ludo-scene.js has the village, the board and the logo.

import { CLANS, GOLD, INK, PAPER, PAPER2 } from "./ludo-board.js";

/** Make a picture once for each set of arguments. */
export const kept = (make) => {
  const made = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!made.has(key)) made.set(key, make(...args));
    return made.get(key);
  };
};

/** A finished drawing as the address of a picture. */
export const uri = (w, h, inner, box) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="' + (box || '0 0 ' + w + ' ' + h) + '">' + inner + '</svg>');
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const r1 = (n) => Math.round(n * 10) / 10;
export const P = (d, fill, sw = 0, extra = '') => '<path d="' + d + '" fill="' + (fill || 'none') + '"' + (sw ? ' stroke="' + INK + '" stroke-width="' + sw + '" stroke-linejoin="round" stroke-linecap="round"' : '') + ' ' + extra + '/>';
export const L = (d, stroke, sw, extra = '') => '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" ' + extra + '/>';
export const G = (t, inner) => '<g transform="' + t + '">' + inner + '</g>';
export const DOT = (x, y, r, f, sw = 0) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (sw ? ' stroke="' + INK + '" stroke-width="' + sw + '"' : '') + '/>';
export const OV = (x, y, a, b, f, sw = 0, extra = '') => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '" fill="' + f + '"' + (sw ? ' stroke="' + INK + '" stroke-width="' + sw + '"' : '') + ' ' + extra + '/>';
const MIR = (inner, w = 120) => G('translate(' + w + ' 0) scale(-1 1)', inner);
const both = (inner) => inner + MIR(inner);
const DIGIT = { 1: 'M4 0H14V26H5V9H1V4Z', 2: 'M1 0H19V16H9.5V19H19V26H1V10H11V7H1Z', 3: 'M1 0H19V26H1V19H10.5V16H4V10H10.5V7H1Z', 4: 'M1 0H9.5V11H11V0H19V26H11V18H1Z' };

// ---- clan masks, on a 120 square, drawn to stay readable from 20 px to 600 px ----
const HEAD = {
  crane: (c) => {
    const eye = P('M29 57L55 67C54 76 47 80 40 78C32 76 28 67 29 57Z', INK) + P('M36 64L50 69C49 74 45 76 41 75C38 73 36 69 36 64Z', GOLD) + DOT(44, 70, 2.6, INK);
    return both(P('M50 26C38 10 24 0 6 -6C8 14 18 32 36 44Z', c.base, 5) + L('M14 2C24 14 32 24 42 32', c.dark, 3)) + P('M46 30C42 8 48 -12 60 -26C72 -12 78 8 74 30Z', c.base, 5) + P('M60 -26C72 -12 78 8 74 30L62 30Z', c.dark) + P('M46 30C42 8 48 -12 60 -26C72 -12 78 8 74 30Z', 'none', 5)
      + P('M60 18C90 18 107 38 107 65C107 93 86 111 60 111C34 111 13 93 13 65C13 38 30 18 60 18Z', c.base, 6) + P('M86 28C100 36 104 50 104 65C104 91 85 108 60 108C78 100 92 84 93 62C94 48 92 38 86 28Z', c.dark)
      + P('M22 58C24 44 42 42 60 52C78 42 96 44 98 58C99 82 82 100 60 100C38 100 21 82 22 58Z', PAPER, 4.5) + P('M98 58C99 82 82 100 60 100C76 94 86 80 88 48C94 50 97 53 98 58Z', PAPER2)
      + P('M60 24L74 42L60 56L46 42Z', PAPER, 4) + P('M60 31L67 42L60 49L53 42Z', c.dark)
      + both(L('M27 74C30 86 38 93 47 96', c.base, 5) + eye)
      + P('M60 60L73 76L60 118L47 76Z', GOLD, 5) + P('M60 60L73 76L60 118Z', '#d98512') + P('M60 60L73 76L60 118L47 76Z', 'none', 5) + L('M52 77L60 82L68 77', INK, 3);
  },
  koi: (c) => both(P('M22 50L-12 24C-22 42 -22 72 -8 92L22 84Z', c.light, 5) + L('M16 58L-8 38M14 67L-14 58M15 76L-10 78', c.dark, 3.5))
    + P('M34 26C38 4 62 -14 96 -8C86 0 82 12 84 26Z', c.base, 5) + L('M50 18C56 6 66 0 78 -3M66 20C70 10 76 4 84 0', c.dark, 3.5)
    + P('M60 17C91 17 108 38 108 65C108 93 86 111 60 111C34 111 12 93 12 65C12 38 29 17 60 17Z', c.base, 6) + P('M88 28C101 37 105 50 105 65C105 91 85 108 60 108C79 101 93 86 94 62C95 48 93 37 88 28Z', c.dark)
    + L('M38 34C42 42 50 42 54 34C58 42 66 42 70 34C74 42 80 42 84 36M46 25C50 32 57 32 61 25C65 32 72 32 76 26', c.light, 3.5)
    + P('M24 64C24 50 40 46 60 50C80 46 96 50 96 64C96 86 82 102 60 102C38 102 24 86 24 64Z', PAPER, 4.5) + P('M60 50C80 46 96 50 96 64C96 72 94 78 90 84C76 82 68 70 68 60Z', c.base) + P('M24 64C24 50 40 46 60 50C80 46 96 50 96 64C96 86 82 102 60 102C38 102 24 86 24 64Z', 'none', 4.5)
    + both(DOT(41, 67, 12.5, '#fff', 4.5) + DOT(43, 69, 6, INK) + DOT(45, 66.5, 2, '#fff') + P('M26 55L56 62L55 55L30 50Z', INK) + L('M50 92C40 98 30 100 20 114', INK, 6.5) + L('M50 92C40 98 30 100 20 114', PAPER, 2.5))
    + OV(60, 89, 10, 7, INK) + OV(60, 90, 5, 3, c.light),
  mantis: (c) => both(L('M48 26C42 4 28 -14 4 -18', INK, 10) + L('M48 26C42 4 28 -14 4 -18', c.light, 4.5))
    + P('M4 36C22 12 98 12 116 36C114 64 88 98 60 117C32 98 6 64 4 36Z', c.base, 6) + P('M100 25C110 29 113 33 113 37C111 62 86 95 60 113C82 88 100 60 100 25Z', c.dark)
    + P('M44 24L60 44L76 24L76 33L60 54L44 33Z', c.light) + P('M34 66C46 58 74 58 86 66C80 82 70 96 60 105C50 96 40 82 34 66Z', PAPER, 4.5) + P('M86 66C80 82 70 96 60 105C68 92 72 78 72 61C78 62 82 64 86 66Z', PAPER2)
    + both(G('rotate(-28 27 44)', OV(27, 44, 17, 23, '#f4ff9c', 5) + OV(27, 46, 5, 16, INK) + OV(23, 36, 3, 5, '#fff')) + P('M12 24L52 46L50 54L20 40Z', INK))
    + L('M60 72V88M50 78L56 92M70 78L64 92', INK, 4),
  ibex: (c) => both(P('M54 32C50 -6 18 -34 -14 -18C-36 -6 -38 26 -24 44C-22 22 -12 4 6 6C20 8 28 20 28 40Z', '#ecd9ac', 5.5) + P('M-24 44C-22 22 -12 4 6 6C20 8 28 20 28 40L36 37C36 14 22 -4 4 -4C-14 -4 -26 14 -24 44Z', '#b98f4e')
      + L('M42 6L28 16M28 -11L18 4M8 -20L4 -3M-12 -16L-10 1M-28 0L-18 10', INK, 4) + P('M28 48C12 40 -2 46 -8 58C4 66 18 66 30 60Z', c.dark, 5))
    + P('M22 44C32 24 88 24 98 44L94 80C90 101 76 113 60 113C44 113 30 101 26 80Z', c.base, 6) + P('M84 30C92 34 96 40 95 46L91 80C87 98 74 110 60 110C74 100 84 84 85 62C86 50 86 40 84 30Z', c.dark)
    + P('M52 112L68 112L60 134Z', PAPER, 5) + P('M42 70C48 64 72 64 78 70L75 98C72 108 48 108 45 98Z', PAPER, 4.5) + P('M78 70L75 98C73 105 66 107 60 107C68 98 71 82 71 66C74 67 76 68 78 70Z', PAPER2) + L('M52 88L56 92M68 88L64 92M60 94V100', INK, 4.5)
    + P('M64 30L48 52H58L54 70L74 46H63Z', '#fff', 4) + both(P('M26 52L52 63C50 73 44 75 38 73C31 70 27 61 26 52Z', INK) + P('M32 60L47 66C45 70 42 71 39 70C35 68 33 64 32 60Z', '#fff') + P('M37 63L46 66.5L44 69L37 66Z', INK)),
};
const headIn = (i) => HEAD[CLANS[i].beast](CLANS[i]);
const headArt = (i, s = 160) => uri(s, s, headIn(i), '-40 -40 200 180');

// ---- crest: the clan's shape as one flat sign, on a 40 square ----
const CREST = {
  crane: 'M37 1C22 1 7 11 6 27L1 38L5 40L10 31C27 31 38 18 37 1ZM10.5 27.5L28 9.5L29.5 11L12 29ZM14 12L19 16L17 18L11.5 15.5ZM26 24L22 20L24 18L29 21Z',
  mantis: 'M20 39C10 32 2 22 2 13C5 9 10 7 14 8C12 5 9 3 5 2L6 0C12 0 16 3 18 8H22C24 3 28 0 34 0L35 2C31 3 28 5 26 8C30 7 35 9 38 13C38 22 30 32 20 39ZM8 14C9 19 12 21 16 21C15 16 12 14 8 14ZM32 14C28 14 25 16 24 21C28 21 31 19 32 14Z',
  koi: 'M2 21C8 11 19 8 27 14L38 6C36 13 36 27 38 34L27 27C19 34 8 31 2 21ZM10 18A2.5 2.5 0 1 0 10.1 18ZM18 14C21 18 21 23 18 28L21 27C23 23 23 18 21 14Z',
  ibex: 'M18 38V22C18 12 12 7 7 10C3 12 4 19 9 20C3 23 -1 17 0 10C2 0 17 -1 20 12C23 -1 38 0 40 10C41 17 37 23 31 20C36 19 37 12 33 10C28 7 22 12 22 22V38Z',
};
export const crestIn = (i, fill, t = '') => '<path d="' + CREST[CLANS[i].beast] + '" fill="' + fill + '" fill-rule="evenodd" ' + (t ? 'transform="' + t + '"' : '') + '/>';

// ---- the ninja: 84 x 96, feet at 36,90 ----
export const ninjaIn = (i, n, o = {}) => {
  const c = CLANS[i];
  return (o.flat ? '' : OV(36, 90, 21, 5, INK, 0, 'opacity=".38"'))
    + P('M26 60C14 60 6 66 0 62C2 70 0 74 4 80C12 78 20 76 28 70Z', c.base, 3) + P('M4 80C12 78 20 76 28 70L27 66C18 72 10 74 3 74Z', c.dark)
    + P('M24 82H34V90H20C20 85 21 83 24 82ZM38 82H48C51 83 52 85 52 90H38Z', PAPER, 3) + P('M22 60H50L54 84H18Z', '#38315e', 3) + P('M44 60H50L54 84H42Z', '#241d42') + P('M19.5 73H52.5L53.2 78H18.8Z', c.base, 2)
    + G('translate(9.5 10.5) scale(.442)', headIn(i))
    + (n ? L('M55 91V47', INK, 6) + L('M55 90V48', '#b57d46', 2.5) + P('M55 48H83V79L69 74L55 79Z', PAPER, 3) + P('M56.5 49.5H81.5V54H56.5Z', c.base) + G('translate(60.5 55) scale(.8 .74)', P(DIGIT[n], INK)) : '');
};
const ninjaArt = (i, n, o) => uri(84, 100, ninjaIn(i, n, o), '-4 -6 92 104');

// ---- brush: a stroke with a wet start and a dry, split end ----
const spline = (p, t) => { const n = p.length - 1, k = Math.min(n - 1, Math.floor(t * n)), u = t * n - k, a = p[Math.max(0, k - 1)], b = p[k], c = p[k + 1], d = p[Math.min(n, k + 2)]; return b.map((_, j) => .5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u)); };
export const brush = (pts, o = {}) => {
  const { seed = 1, dry = .28, rough = 1 } = o, R = rng(seed), long = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0), N = Math.max(8, Math.min(70, Math.round(long / 9)));
  const at = (t) => { const q = spline(pts, Math.min(1, Math.max(0, t))), e = spline(pts, Math.min(1, t + .012)), s = spline(pts, Math.max(0, t - .012)), l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1; return { x: q[0], y: q[1], w: Math.max(.6, q[2]), nx: -(e[1] - s[1]) / l, ny: (e[0] - s[0]) / l }; };
  const A = [], B = []; let ja = 0, jb = 0;
  for (let k = 0; k <= N; k++) { const t = k / N, q = at(t), rag = (t > 1 - dry ? .3 : .09) * rough; ja = ja * .5 + (R() - .5) * rag; jb = jb * .5 + (R() - .5) * rag; const h = q.w / 2 * (t > 1 - dry ? 1 - .42 * (t - 1 + dry) / dry : 1); A.push([q.x + q.nx * h * (1 + ja), q.y + q.ny * h * (1 + ja)]); B.push([q.x - q.nx * h * (1 + jb), q.y - q.ny * h * (1 + jb)]); }
  let d = 'M' + A.concat(B.reverse()).map((q) => r1(q[0]) + ' ' + r1(q[1])).join('L') + 'Z';
  const s = at(0); d += 'M' + r1(s.x - s.w / 2) + ' ' + r1(s.y) + 'a' + r1(s.w / 2) + ' ' + r1(s.w / 2) + ' 0 1 0 ' + r1(s.w) + ' 0a' + r1(s.w / 2) + ' ' + r1(s.w / 2) + ' 0 1 0 -' + r1(s.w) + ' 0Z';
  if (dry > 0) for (let j = 0, m = Math.min(9, 3 + Math.round(at(.8).w / 9)); j < m; j++) { const f = (j / (m - 1) * 2 - 1) * .92, a = 1 - dry * (.5 + R() * .8), b = 1 + R() * .02, w = (.05 + R() * .07); const up = [], dn = []; for (let k = 0; k <= 8; k++) { const t = a + (b - a) * k / 8, q = at(t), h = q.w / 2, z = Math.max(.5, q.w * w * (1 - k / 9)); up.push([q.x + q.nx * (h * f + z), q.y + q.ny * (h * f + z)]); dn.push([q.x + q.nx * (h * f - z), q.y + q.ny * (h * f - z)]); } d += 'M' + up.concat(dn.reverse()).map((q) => r1(q[0]) + ' ' + r1(q[1])).join('L') + 'Z'; }
  return d;
};
const splat = (seed, r = 60, drops = 12) => {
  const R = rng(seed), n = 26, pts = []; for (let k = 0; k < n; k++) { const a = k / n * 6.283, q = r * (k % 2 ? .62 + R() * .16 : .8 + R() * .55); pts.push([Math.cos(a) * q, Math.sin(a) * q]); }
  let d = 'M' + r1((pts[0][0] + pts[n - 1][0]) / 2) + ' ' + r1((pts[0][1] + pts[n - 1][1]) / 2); pts.forEach((q, k) => { const z = pts[(k + 1) % n]; d += 'Q' + r1(q[0]) + ' ' + r1(q[1]) + ' ' + r1((q[0] + z[0]) / 2) + ' ' + r1((q[1] + z[1]) / 2); }); d += 'Z';
  for (let k = 0; k < drops; k++) { const a = R() * 6.283, q = r * (1.1 + R() * .8), s = r * (.03 + R() * .09), x = Math.cos(a) * q, y = Math.sin(a) * q; d += 'M' + r1(x - s) + ' ' + r1(y) + 'a' + r1(s) + ' ' + r1(s) + ' 0 1 0 ' + r1(2 * s) + ' 0a' + r1(s) + ' ' + r1(s) + ' 0 1 0 -' + r1(2 * s) + ' 0Z'; }
  return d;
};

// ---- props and effects ----
export const lanternIn = (lit = 1) => (lit ? DOT(0, 0, 44, '#ffb347') .replace('/>', ' opacity=".16"/>') + DOT(0, 0, 29, '#ffc861').replace('/>', ' opacity=".22"/>') : '') + L('M0 -26V-17', INK, 3) + P('M-12 -15C-20 -6 -20 7 -12 15H12C20 7 20 -6 12 -15Z', '#ffd77a', 3) + P('M3 -15C9 -6 9 7 3 15H12C20 7 20 -6 12 -15Z', '#f79a35') + L('M-16 -6H16M-17 2H17M-15 9H15', INK, 1.3, 'opacity=".55"') + P('M-9 -19H9V-14H-9ZM-9 14H9V19H-9Z', '#5a2f22', 2.5) + L('M0 19V27', '#e8392d', 3);
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const dieFace = (n, shade) => uri(120, 120, '<rect width="120" height="120" rx="5" fill="' + INK + '"/><rect x="3" y="3" width="114" height="114" rx="17" fill="' + (shade ? '#e3d0a4' : '#fdf5e0') + '" stroke="' + INK + '" stroke-width="6"/>' + PIPS[n].map(([x, y]) => DOT(60 + x * 28, 60 + y * 28, n === 1 ? 23 : 11, n === 1 ? '#e8392d' : INK)).join(''));
const cupIn = () => OV(60, 142, 46, 9, INK, 0, 'opacity=".35"') + P('M16 26C16 70 20 104 24 132C34 144 86 144 96 132C100 104 104 70 104 26Z', '#7db457', 5) + P('M78 34C80 76 76 116 70 140C84 139 92 136 96 132C100 104 104 70 104 26Z', '#4b8040') + P('M28 34C28 76 32 108 35 134', 'none') + L('M30 40C31 76 34 104 37 130', '#b9e287', 5) + L('M18 62C40 74 80 74 102 62M21 100C42 112 78 112 99 100', INK, 4) + L('M19 68C40 80 80 80 101 68M22 106C42 118 78 118 98 106', '#4b8040', 4) + OV(60, 26, 44, 15, '#d8e7a4', 5) + OV(60, 28, 34, 10, '#2d3b24', 3) + P('M22 78C44 88 76 88 98 78L96 92C76 101 44 101 24 92Z', '#b5371f', 3.5);
const cupArt = () => uri(120, 156, cupIn());
const talisman = (k) => uri(40, 78, '<path d="M4 4H36L34 74L6 73Z" fill="#f6df9a" stroke="' + INK + '" stroke-width="3.5" stroke-linejoin="round"/>' + P(['M12 14H28M20 14V34M12 24H28M14 40L26 52M26 40L14 52M20 56V66', 'M12 16L28 16L14 32H28M20 38V64M13 46H27M14 56H26', 'M20 12V30M12 20L28 28M28 20L12 28M12 38H28V50H12ZM20 50V66'][k % 3], 'none') + L(['M12 14H28M20 14V34M12 24H28M14 40L26 52M26 40L14 52M20 56V66', 'M12 16L28 16L14 32H28M20 38V64M13 46H27M14 56H26', 'M20 12V30M12 20L28 28M28 20L12 28M12 38H28V50H12ZM20 50V66'][k % 3], '#c22a20', 3.2));
const paperCrane = (i) => { const c = CLANS[i]; return uri(150, 120, P('M66 74L18 30L58 100Z', c.dark, 4) + P('M66 76L134 34L144 22L128 28L78 62Z', c.base, 4) + P('M134 34L144 22L152 34Z', c.dark) + P('M50 78L78 60L104 84L76 104Z', c.base, 4) + P('M50 78L76 104L78 60Z', c.dark, 3) + P('M58 76L14 8L92 66Z', c.light, 4) + P('M70 72L96 2L104 78Z', '#fff4dc', 4) + P('M84 40L96 2L104 78Z', c.light, 3), '4 -4 150 114'); };
const paperSheet = (i, k) => { const c = CLANS[i]; return uri(100, 100, k ? P('M50 8L92 50L50 92L8 50Z', c.light, 5) + P('M50 8L92 50L50 92Z', c.base, 4) + L('M8 50H92', c.dark, 3) : P('M12 12H88V88H12Z', c.light, 5) + P('M12 12L88 88H12Z', c.base, 4) + G('translate(30 26)', crestIn(i, PAPER))); };
const splatArt = (seed, fill = INK) => uri(260, 260, P(splat(seed, 74, 16), fill), '-130 -130 260 260');
const puffArt = () => uri(80, 60, P('M10 44C0 40 4 24 16 26C18 10 38 8 44 20C56 12 72 22 66 34C76 38 72 50 60 50H18C14 50 12 48 10 44Z', PAPER, 4) + P('M60 50H18C14 50 12 48 10 44C24 48 48 48 68 36C74 42 70 50 60 50Z', '#c9b78e'));
const slashArt = (fill, seed, thin) => uri(1500, 260, P(brush([[20, 150, 4], [260, 132, thin ? 34 : 96], [760, 120, thin ? 52 : 150], [1200, 122, thin ? 30 : 92], [1490, 140, 3]], { seed, dry: .45, rough: 1.3 }), fill));
const burstArt = (w, h, cx, cy, rx, ry, fill, seed, n = 90) => { const R = rng(seed), far = Math.hypot(w, h); let d = ''; for (let k = 0; k < n; k++) { const a = (k + R() * .8) / n * 6.283, t = .002 + R() * .011, q = 1 + R() * .55; d += 'M' + r1(cx + Math.cos(a) * rx * q) + ' ' + r1(cy + Math.sin(a) * ry * q) + 'L' + r1(cx + Math.cos(a - t) * far) + ' ' + r1(cy + Math.sin(a - t) * far) + 'L' + r1(cx + Math.cos(a + t) * far) + ' ' + r1(cy + Math.sin(a + t) * far) + 'Z'; } return uri(w, h, P(d, fill)); };
const rushArt = (w, h, bg, a, b, seed) => { const R = rng(seed); let s = bg ? '<rect width="' + w + '" height="' + h + '" fill="' + bg + '"/>' : ''; for (let k = 0; k < 34; k++) { const y = R() * h, t = 2 + R() * R() * 26, x = R() * w - w * .2, l = w * (.3 + R() * .9); s += P('M' + r1(x) + ' ' + r1(y) + 'L' + r1(x + l * .3) + ' ' + r1(y - t / 2) + 'L' + r1(x + l) + ' ' + r1(y) + 'L' + r1(x + l * .3) + ' ' + r1(y + t / 2) + 'Z', k % 3 ? a : b); } return uri(w, h, s); };
const bannerArt = (i) => { const c = CLANS[i]; return uri(130, 230, P('M8 0H122V214L65 194L8 214Z', c.base, 6) + P('M96 3H119V209L96 201Z', c.dark) + P('M11 3H119V20H11ZM11 26H119V31H11Z', PAPER) + DOT(65, 88, 42, PAPER, 5) + crestIn(i, c.dark, 'translate(33 55) scale(1.6)')); };
const barrierArt = (front) => { let s = ''; const w = 88, h = 96; if (front) { s += P('M4 34C4 56 84 56 84 34V74C84 96 4 96 4 74Z', '#ffcf5a', 0, 'opacity=".42"') + L('M4 34C4 56 84 56 84 34M4 74C4 96 84 96 84 74', '#fff0b8', 3.5) + L('M22 47V87M44 51V91M66 47V87', '#fff0b8', 2.5) + G('translate(13 50) scale(.4)', lanternIn(0)) + G('translate(75 50) scale(.4)', lanternIn(0)); } else s += P('M4 34C4 12 84 12 84 34V74C84 52 4 52 4 74Z', '#f79a35', 0, 'opacity=".5"') + L('M4 34C4 12 84 12 84 34M4 34V74M84 34V74', '#ffe08a', 3.5); return uri(w * 2, h * 2, s, '0 0 ' + w + ' ' + h); };
const ringArt = (f, w = 14) => uri(200, 200, '<circle cx="100" cy="100" r="86" fill="none" stroke="' + f + '" stroke-width="' + w + '"/>');
const starArt = (f) => uri(40, 40, P('M20 0L25 15L40 20L25 25L20 40L15 25L0 20L15 15Z', f));
const boomArt = (f, g) => { let s = ''; for (let k = 0; k < 14; k++) s += G('rotate(' + k * 360 / 14 + ' 100 100)', P('M100 ' + (k % 2 ? 8 : 24) + 'L105 70L100 84L95 70Z', k % 2 ? f : g) + DOT(100, k % 2 ? 6 : 20, 5, k % 2 ? g : f)); return uri(200, 200, s); };
const burnerArt = () => uri(44, 34, OV(22, 30, 18, 4, INK, 0, 'opacity=".35"') + P('M3 8H41C40 22 34 29 22 29C10 29 4 22 3 8Z', '#6b4f8f', 3.5) + P('M30 10C30 20 26 26 20 29C34 29 40 22 41 8H30Z', '#443063') + OV(22, 8, 19, 5, '#cbb78d', 3.5));
const smokeArt = () => uri(24, 40, L('M12 38C2 30 20 24 12 16C6 10 14 6 12 2', '#efe3ff', 3.5));

// ---- the pictures, each made when it is first asked for ----

/** A clan's mask on its own. */
export const head = kept((i) => headArt(i));
/** Ninja `n` (1 to 4, on its banner) of clan `i`; without a number it carries none. */
export const ninja = kept((i, n) => ninjaArt(i, n));
/** The clan's sign on a 40 square. */
export const crest = kept((i, fill) => uri(40, 40, crestIn(i, fill)));
export const pips = kept((n) => dieFace(n));
export const cup = kept(cupArt);
export const paper = kept(talisman);
export const crane = kept(paperCrane);
/** The folded ninja: `k` 0 is the open sheet, 1 the first fold. */
export const sheet = kept(paperSheet);
export const splash = kept(splatArt);
export const puff = kept(puffArt);
export const slash = kept(slashArt);
export const burst = kept(burstArt);
export const rush = kept((w, h, i, seed) => rushArt(w, h, CLANS[i].base, CLANS[i].dark, CLANS[i].light, seed));
export const banner = kept(bannerArt);
export const barrier = kept(barrierArt);
export const ring = kept(ringArt);
export const star = kept(starArt);
export const boom = kept(boomArt);
export const burner = kept(burnerArt);
export const smoke = kept(smokeArt);
