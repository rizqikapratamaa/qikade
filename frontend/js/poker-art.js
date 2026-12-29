// Candlewick Poker, drawn (ADR-0035): the 52 cards and their back, the chip, and Snuff the jerboa. Every
// suit is an animal of the academy (hearts a fox, diamonds an octopus, clubs a stag, spades a moth) and
// every court card is a person of our own. All of it is original line work (ADR-0019), made into pictures
// once and kept.
//
// A card is suit * 13 + rank, as on the server (poker.ts): hearts, diamonds, clubs, spades, from Two to Ace.

import { BUDDIES } from "./arcade-cards.js";
import { artNode } from "./art-node.js";
import { RANKS } from "./poker-cards.js";
import { GLYPH } from "./poker-glyphs.js";

/** A finished drawing as the address of a picture. */
const uri = (w, h, inner, vb) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="' + (vb || '0 0 ' + w + ' ' + h) + '">' + inner + '</svg>');
const P = (d, f, x) => '<path d="' + d + '" fill="' + f + '"' + (x || '') + '/>';
const S = (d, c, w, x) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (x || '') + '/>';
const C = (x, y, r, f, e) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (e || '') + '/>';
const E = (x, y, a, b, f, e) => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '" fill="' + f + '"' + (e || '') + '/>';
const G = (t, s) => '<g transform="' + t + '">' + s + '</g>';
const both = (s) => s + G('scale(-1 1)', s);
const INK = '#1a1526', PAPER = '#fbf3e2', GOLD = '#ffc861', BRASS = '#c98f2f', CREAM = '#fff4d6';
const SUIT = [
  { name: 'Hearts', ink: '#d3341f', deep: '#8e1d14', soft: '#ffb27a', tint: '#ffe0c2', pip: 'M0 10.5C-4 6-11-.5-11-5A5.7 5.7 0 0 1 0-6.5 5.7 5.7 0 0 1 11-5C11-.5 4 6 0 10.5z' },
  { name: 'Diamonds', ink: '#1d62c9', deep: '#123a86', soft: '#8cc6ff', tint: '#cfe6ff', pip: 'M0-11.5Q3.8-4.5 9.6 0 3.8 4.5 0 11.5-3.8 4.5-9.6 0-3.8-4.5 0-11.5z' },
  { name: 'Clubs', ink: '#17703d', deep: '#0d4426', soft: '#a5d68a', tint: '#d9efca', pip: 'M0-11a5.3 5.3 0 0 1 4.6 8A5.3 5.3 0 1 1 1.7 4.6Q2 8.5 4.6 10.5H-4.6Q-2 8.5-1.7 4.6A5.3 5.3 0 1 1-4.6-3 5.3 5.3 0 0 1 0-11z' },
  { name: 'Spades', ink: '#1a1526', deep: '#0d0a15', soft: '#b9add6', tint: '#dcd5ea', pip: 'M0-11C3-6 10.5-2 10.5 3.2A5 5 0 0 1 1.7 6Q2 9 4.6 10.5H-4.6Q-2 9-1.7 6A5 5 0 0 1-10.5 3.2C-10.5-2-3-6 0-11z' },
];
// A rank glyph fitted in a box, centred on cx with its top at y.
const rank = (r, cx, y, h, maxW, fill) => {
  const g = GLYPH.R[r], w = g[2] - g[0], k = Math.min(h / 61, maxW / w), top = r === 'J' || r === 'Q' ? -62 : g[1];
  return '<path transform="translate(' + (cx - (g[0] + w / 2) * k).toFixed(2) + ' ' + (y - top * k).toFixed(2) + ') scale(' + k.toFixed(4) + ')" d="' + g[4] + '" fill="' + fill + '"/>';
};
const pip = (s, x, y, k, f, turn) => '<path transform="translate(' + x + ' ' + y + ') scale(' + k + (turn ? ' ' + -k : '') + ')" d="' + SUIT[s].pip + '" fill="' + (f || SUIT[s].ink) + '"/>';
// Order emblems in a 100 box around 0,0. Each animal is drawn inside its suit.
const EMBLEM = [
  (a, b, p) => P('M0 47C-10 35-46 14-46-12L-40-47-15-27Q0-32 15-27L40-47 46-12C46 14 10 35 0 47z', a) + both(P('M-37-37l3 16 11-3z', b)) + P('M0 47C-10 35-43 16-45-6-32-8-14 2-7 21L0 27 7 21C14 2 32-8 45-6 43 16 10 35 0 47z', p) + both(P('M-29 0q10-9 17 5-11 3-17-5z', INK) + C(-20, 1.5, 1.8, p)) + P('M-6 39Q0 34 6 39L0 47z', INK) + P('M0-25C5-19 6-15 3-10H-3C-6-15-5-19 0-25z', b),
  (a, b, p) => both(S('M-15 8C-30 10-40 2-38-7-36-15-26-13-28-6', a, 9) + S('M-12 12C-22 24-32 24-34 17', a, 8.5) + S('M-6 14C-6 28-16 34-20 30', a, 8)) + P('M-7 10H7Q6 34 0 48-6 34-7 10z', a) + P('M0-48C12-40 25-28 25-9 25 8 13 17 0 17S-25 8-25-9C-25-28-12-40 0-48z', a) + P('M0-48C12-40 25-28 25-9 25 8 13 17 0 17 14 2 14-28 0-48z', b, ' opacity=".55"') + both(C(-11, -5, 8, p) + E(-11, -4, 5, 3, INK)) + S('M-4 9Q0 12 4 9', INK, 2.2) + C(-8, -28, 2.6, p) + C(1, -34, 2, p) + C(6, -25, 1.7, p) + both(C(-35, 1, 1.7, p) + C(-26, 19, 1.6, p)),
  (a, b, p) => both(S('M-7-6C-10-18-24-10-34-15-46-22-44-38-34-42', a, 6.5) + S('M-22-13C-26-22-24-30-20-35M-37-19C-34-26-33-28-30-31M-13-12C-16-20-12-28-9-33', a, 5.5) + P('M-9 2C-20-6-31-4-35 3-28 10-18 11-9 8z', a) + P('M-13 4C-20 0-26 0-30 3-25 7-19 8-13 6z', b)) + P('M0-10C9-10 14-3 13 6L8 32Q7 46 0 46T-8 32L-13 6C-14-3-9-10 0-10z', a) + P('M0 8L6 32Q5 43 0 43T-6 32z', p) + both(E(-7.5, 8, 2.6, 3.4, INK) + C(-7, 7, .9, p)) + P('M-5 35Q0 31 5 35 4 41 0 42-4 41-5 35z', INK) + P('M0-7L3.5-1 0 5-3.5-1z', b),
  (a, b, p) => both(P('M-2-26C-16-34-32-20-41-2-49 14-44 27-32 27-20 28-8 16-2 4z', a) + P('M-3 4C-10 12-20 20-26 28-18 40-6 32-2 22z', b) + C(-27, 9, 8.5, p) + C(-27, 9, 5, a) + C(-25.5, 7.5, 1.6, p) + S('M-8-20Q-24-20-34-4M-8-12Q-18-10-24-2', b, 2.4) + S('M-3-29C-6-38-13-43-20-41', a, 3) + S('M-7-37l-4 3M-11-40l-3 4M-15-42l-2 4', a, 2)) + P('M0-31C5-31 7-27 6-22 8-14 7 24 0 47-7 24-8-14-6-22-7-27-5-31 0-31z', b) + S('M-5-8H5M-5 2H5M-5 12H5M-3.5 22H3.5', p, 2.2) + both(C(-3.4, -24, 2, p)),
];
const emblem = (s, x, y, k, o) => {
  const u = SUIT[s];
  o = o || {};
  return G('translate(' + x + ' ' + y + ') scale(' + k + ')', EMBLEM[s](o.a || u.ink, o.b || (s === 3 ? '#4b3f6b' : u.soft), o.p || PAPER));
};

/* ---------- the twelve court figures, in card units ---------- */
const eyes = (y, d, mood) => both(mood === 'shut' ? S('M' + (-d - 2.2) + ' ' + y + 'q2.2 2 4.4 0', INK, 1.3) : C(-d, y, 1.5, INK)) + both(S('M' + (-d - 2.6) + ' ' + (y - 4) + 'q2.4-1.6 4.8' + (mood === 'stern' ? ' .9' : ' 0'), INK, 1.2));
const face = (skin, o) => G('translate(48 ' + (o.y || 60) + ')', both(C(-13.5, 1, 3.2, skin)) + P('M-13-8C-13-18 13-18 13-8V3C13 12 6 17.5 0 17.5S-13 12-13 3z', skin) + P('M-4.5 17Q0 19 4.5 17L5 26H-5z', skin) + eyes(-.5, 5.5, o.mood) + S('M0 0q1.8 3.5-.8 4.2', o.shade, 1.2) + (o.cheek ? both(E(-8.5, 5.5, 2.4, 1.6, o.cheek)) : '') + (o.mouth ? S(o.mouth, o.lip || INK, 1.4) : ''));
const smile = 'M-4 9q4 3.6 8 0', smirk = 'M-3 10q4 1.5 6.5-1.5', calm = 'M-2.8 10h5.6';
const robe = (c, d, w) => P('M' + (48 - w) + ' 134C' + (48 - w) + ' 104 ' + (48 - w + 9) + ' 88 48 84C' + (48 + w - 9) + ' 88 ' + (48 + w) + ' 104 ' + (48 + w) + ' 134z', c) + (d ? P('M41 86L48 106 55 86 60 92 53 134H43L36 92z', d) : '');
const hand = (x, y, skin) => C(x, y, 4.6, skin);
const flame = (x, y, k) => G('translate(' + x + ' ' + y + ') scale(' + k + ')', P('M0-14C6-6 8-2 6 4 5 8 2 9 0 9S-5 8-6 4C-8-2-3-5 0-14z', '#ff8a2b') + P('M0-5C3-1 4 1 3 4 2 7 1 7.5 0 7.5S-2 7-3 4C-4 1-1 0 0-5z', '#ffe08a'));
const keyShape = (x, y, r, c) => G('translate(' + x + ' ' + y + ') rotate(' + r + ')', '<circle cx="0" cy="-15" r="6" fill="none" stroke="' + c + '" stroke-width="3.4"/>' + S('M0-9V15M0 14h6M0 8h5', c, 3.4));
const tower = (y, c, d) => P('M33 ' + y + 'V' + (y - 16) + 'H38.5V' + (y - 11) + 'H44V' + (y - 16) + 'H52V' + (y - 11) + 'H57.5V' + (y - 16) + 'H63V' + y + 'z', c) + P('M33 ' + (y - 5) + 'H63V' + y + 'H33z', d) + P('M45.5 ' + (y - 5) + 'v-2.5a2.5 2.5 0 0 1 5 0v2.5z', d);
const leaf = (x, y, r, c) => P('M0 0C-5-3-5-9 0-13 5-9 5-3 0 0z', c, ' transform="translate(' + x + ' ' + y + ') rotate(' + r + ')"');
const COURT = {
  // J: the apprentice, young, each with a first piece of magic in hand.
  J0: () => {
  const k = '#f2b98d';
  return robe('#d3341f', '#fff4d6', 27) + P('M48 26C28 26 24 48 27 66 29 80 36 88 48 88S67 80 69 66C72 48 68 26 48 26z', '#a8261a') + P('M29 40L24 15 43 27zM67 40L72 15 53 27z', '#d3341f') + P('M30 33L28 22 37 28zM66 33L68 22 59 28z', '#ffb27a') + face(k, { shade: '#c9805a', cheek: '#f0906a', mouth: smile }) + P('M34 54C34 38 62 38 62 54 56 50 54 44 50 45 44 45 38 47 34 54z', '#ff8a3d') + G('translate(-45 2)', P('M60 108h13v24H60z', '#fff4d6') + P('M60 108h13v5q-3 5-5 0-3 7-8-1z', '#ffdf9a') + flame(66.5, 98, .95) + hand(70, 122, k)) + P('M40 88q8 6 16 0l3 6q-11 8-22 0z', '#ffb27a');
},
  J1: () => {
  const k = '#8d5a3b';
  let h = '';
  for (const [x, y, r] of [[33, 50, 6], [34, 41, 6.5], [41, 36, 6], [49, 35, 6.5], [57, 37, 6], [62, 43, 6.5], [63, 52, 5.5]]) h += C(x, y, r, '#241b3a');
  return robe('#1d62c9', '#cfe6ff', 27) + h + face(k, { shade: '#65391f', cheek: '#a85f43', mouth: smirk }) + P('M29 40Q30 25 48 24T67 40Q48 32 29 40z', '#123a86') + P('M29 40Q48 32 67 40L66 44Q48 37 30 44z', '#8cc6ff') + S('M48 24C48 14 57 12 58 17 59 21 54 21 55 18', '#123a86', 3.6) + G('rotate(-8 34 112)', P('M20 102h30v22H20z', '#fff4d6') + P('M35 102h2v22h-2z', '#cbb98f') + S('M24 108h8M24 113h8M24 118h6M40 108h7M40 113h7', '#7f9fd0', 1.3)) + hand(51, 120, k) + P('M56 116C60 100 68 92 76 88 76 100 68 112 59 119z', '#8cc6ff') + S('M54 122L72 94', '#fff4d6', 1.4);
},
  J2: () => {
  const k = '#d9a273';
  return robe('#17703d', '#d9efca', 27) + S('M36 32C32 24 27 24 25 16M31 24L24 25M60 32C64 24 69 24 71 16M65 24L72 25', '#7a5230', 3.2) + P('M48 23C31 25 25 46 27 66 29 80 36 87 48 87S67 80 69 66C71 46 65 25 48 23z', '#0d4426') + leaf(48, 30, 0, '#a5d68a') + leaf(44, 31, -48, '#6fb35f') + leaf(52, 31, 48, '#6fb35f') + face(k, { shade: '#a86e42', cheek: '#e08a63', mouth: smile }) + P('M35 54Q36 41 48 41T61 54Q57 46 50 47 46 52 42 47 37 48 35 54z', '#6b3f22') + C(41, 64, .8, '#a86e42') + C(55, 64, .8, '#a86e42') + P('M36 112h24l-3 20H39z', '#b5573a') + P('M34 108h28v6H34z', '#cf6d4a') + S('M48 108V98', '#2f8a4b', 2.6) + leaf(48, 100, -52, '#a5d68a') + leaf(48, 100, 52, '#6fb35f') + leaf(48, 98, 0, '#8ccf72') + hand(36, 122, k) + hand(60, 122, k);
},
  J3: () => {
  const k = '#e8c6a8';
  return robe('#2b2340', '#b9add6', 27) + P('M31 50C30 30 66 30 65 50L68 78H28z', '#1a1526') + S('M42 35C38 24 32 18 25 20M54 35C58 24 64 18 71 20', '#4b3f6b', 2.2) + S('M37 26l-5 2M33 22l-4 4M28 20l-2 4M59 26l5 2M63 22l4 4M68 20l2 4', '#4b3f6b', 1.7) + face(k, { shade: '#b58a68', cheek: '#e39a86', mouth: calm }) + P('M33 56V46Q36 40 48 40T63 46V56Q58 52 57 48H39Q38 52 33 56z', '#1a1526') + P('M22 100Q34 86 48 98 62 86 74 100L70 110Q58 100 48 108 38 100 26 110z', '#4b3f6b') + C(33, 100, 3, GOLD) + C(63, 100, 3, GOLD) + P('M39 112h18v20H39z', '#d5ecff', ' opacity=".9"') + P('M38 108h20v5H38z', BRASS) + G('translate(48 122) scale(.15)', EMBLEM[3](BRASS, '#e8b04a', CREAM)) + hand(38, 124, k) + hand(58, 124, k);
},
  // Q: the potion master, a tall silhouette and a brew that suits the order.
  Q0: () => {
  const k = '#f7cfa8';
  return P('M30 52C22 74 24 96 32 104L36 60zM66 52C74 74 72 96 64 104L60 60z', '#ff8a3d') + robe('#8e1d14', '#ffb27a', 29) + face(k, { y: 62, shade: '#cf946c', cheek: '#f29a78', mouth: smirk, lip: '#a8261a' }) + P('M34 56C34 46 62 46 62 56 54 52 42 52 34 56z', '#ff8a3d') + P('M20 50Q48 38 76 50 62 53 48 50 34 53 20 50z', '#d3341f') + P('M33 46C38 32 44 26 60 14 56 24 60 34 64 46 48 40 40 42 33 46z', '#d3341f') + P('M33.5 45Q48 38 63.5 45L62 39Q48 33 36 39z', GOLD) + P('M44 100h8v10c8 3 12 9 12 14 0 6-5 10-16 10s-16-4-16-10c0-5 4-11 12-14z', '#e8f4ff') + P('M33 121H63C65 130 58 133 48 133S31 130 33 121z', '#ff8a2b') + C(42, 126, 1.8, '#ffe08a') + C(52, 124, 1.3, '#ffe08a') + C(49, 129, 1.5, '#ffe08a') + P('M43 97h10v4H43z', '#9a6a35') + flame(48, 92, .55) + hand(33, 120, k) + hand(64, 122, k);
},
  Q1: () => {
  const k = '#5f3a26';
  const t = '#8cc6ff';
  return S('M34 46C22 48 20 62 26 70 31 76 24 84 19 80M36 42C24 36 16 44 18 52M62 46C74 48 76 62 70 70 65 76 72 84 77 80M60 42C72 36 80 44 78 52M40 38C36 26 26 24 24 30M56 38C60 26 70 24 72 30', '#1d62c9', 6) + robe('#123a86', t, 29) + face(k, { y: 62, shade: '#3d2212', mouth: smile, lip: '#c9574a' }) + P('M33 58C31 36 42 32 48 32S65 36 63 58C60 46 54 44 48 44S36 46 33 58z', '#1d62c9') + C(48, 39, 3.2, GOLD) + C(41, 41, 1.9, t) + C(55, 41, 1.9, t) + P('M44.5 98h7v11L64 130Q64 134 60 134H36Q32 134 32 130L44.5 109z', '#e8f4ff') + P('M39 119H57L63 130Q63 133 60 133H36Q33 133 33 130z', '#37c2c9') + C(44, 126, 2, CREAM) + C(51, 123, 1.5, CREAM) + C(54, 129, 1.7, CREAM) + C(48, 94, 2.2, '#37c2c9') + C(52, 88, 1.6, '#37c2c9') + P('M43 96h10v3.5H43z', BRASS) + hand(35, 122, k) + hand(62, 122, k);
},
  Q2: () => {
  const k = '#c98d5e';
  return S('M37 40C32 30 28 32 25 22M31 30L22 32M59 40C64 30 68 32 71 22M65 30L74 32M44 36L42 24M52 36L54 24', '#7a5230', 3) + leaf(25, 23, -20, '#6fb35f') + leaf(71, 23, 20, '#6fb35f') + leaf(42, 25, -8, '#a5d68a') + leaf(54, 25, 8, '#a5d68a') + C(23, 33, 2.2, '#d3341f') + C(73, 33, 2.2, '#d3341f') + P('M32 52C26 70 26 92 34 100H62C70 92 70 70 64 52z', '#3b2216') + robe('#0d4426', '#a5d68a', 29) + face(k, { y: 62, shade: '#955f36', cheek: '#dc7e58', mouth: calm, lip: '#8e3a26', mood: 'shut' }) + P('M33 60C32 40 42 38 48 38S64 40 63 60C62 50 56 48 48 45 40 48 34 50 33 60z', '#3b2216') + P('M34 45Q48 36 62 45L61 41Q48 32 35 41z', '#6fb35f') + P('M31 112H65C65 126 58 131 54 132V134H42V132C38 131 31 126 31 112z', '#d8c39a') + P('M29 109H67V114H29z', '#f3e3bd') + S('M56 110L66 94', '#9a6a35', 4.6) + leaf(42, 110, -28, '#6fb35f') + leaf(49, 110, 12, '#a5d68a') + hand(33, 122, k) + hand(63, 104, k);
},
  Q3: () => {
  const k = '#c99c84';
  return P('M20 134C14 100 18 78 27 66 32 82 40 90 48 92 56 90 64 82 69 66 78 78 82 100 76 134z', '#4b3f6b') + C(27, 88, 5, GOLD) + C(27, 88, 2.6, INK) + C(69, 88, 5, GOLD) + C(69, 88, 2.6, INK) + robe('#1a1526', '#b9add6', 23) + P('M32 60C28 40 38 26 48 22 58 26 68 40 64 60L62 78H34z', '#1a1526') + face(k, { y: 62, shade: '#96684f', mouth: smirk, lip: '#6a2c6e', mood: 'shut' }) + P('M33 60C33 46 40 42 48 46 56 42 63 46 63 60 60 52 54 50 48 52 42 50 36 52 33 60z', '#1a1526') + P('M43 33A7 7 0 1 0 54 37 5.5 5.5 0 0 1 43 33z', GOLD, ' transform="rotate(-38 48 34)"') + P('M45 96h6v8c6 3 2 8 4 12 5 4 4 17-7 17s-12-13-7-17c2-4-2-9 4-12z', '#e8f4ff') + P('M41 120H55C58 128 54 132 48 132S38 128 41 120z', '#a678e8') + P('M44 93h8v3.5h-8z', BRASS) + C(48, 88, 1.6, '#a678e8') + C(51, 84, 1.2, '#a678e8') + hand(39, 118, k) + hand(57, 120, k);
},
  // K: the tower keeper, crowned with a tower and holding what opens or guards it.
  K0: () => {
  const k = '#eeb48a';
  return robe('#d3341f', '#8e1d14', 31) + P('M20 134C18 108 24 94 34 88L40 134zM76 134C78 108 72 94 62 88L56 134z', '#8e1d14') + face(k, { y: 58, shade: '#c07c52', mood: 'stern' }) + P('M33 60C30 84 40 98 48 116 56 98 66 84 63 60 60 66 56 66 48 65 40 66 36 66 33 60z', '#ff8a3d') + P('M40 98Q44 95 48 98 52 95 56 98L48 116z', CREAM) + P('M38 67Q44 62 48 66 52 62 58 67 52 71 48 69 44 71 38 67z', '#d96a24') + P('M31 44L27 28 38 35zM65 44L69 28 58 35z', '#ff8a3d') + tower(46, GOLD, '#8e1d14') + keyShape(21, 106, 0, GOLD) + hand(21, 112, k);
},
  K1: () => {
  const k = '#b98a72';
  return robe('#1d62c9', '#123a86', 31) + S('M21 104Q30 92 40 90M75 104Q66 92 56 90', GOLD, 3) + S('M38 66C32 82 40 92 33 100 28 105 24 100 28 97M43 68C40 86 46 98 42 108 39 115 33 113 35 109M58 66C64 82 56 92 63 100 68 105 72 100 68 97M53 68C56 86 50 98 54 108 57 115 63 113 61 109M48 68V112', '#5fa6ee', 6.5) + face(k, { y: 58, shade: '#87594a', mood: 'stern' }) + P('M34 59Q36 62 48 63T62 59C64 74 60 88 48 88S32 74 34 59z', '#8cc6ff') + P('M37 65Q43 60 48 64 53 60 59 65 54 70 48 67 42 70 37 65z', '#d6ebff') + S('M45 71h6', INK, 1.3) + tower(46, CREAM, '#123a86') + P('M44 30L46 22H50L52 30z', GOLD) + P('M41 26L22 20V32zM55 26L74 20V32z', GOLD, ' opacity=".75"') + G('rotate(24 24 116)', P('M20 98h8v16h-8z', BRASS) + P('M19 112h10v16H19z', GOLD) + P('M18 126h12v4H18z', BRASS)) + hand(23, 116, k);
},
  K2: () => {
  const k = '#7c4f34';
  return S('M36 38C26 34 18 30 18 14M26 32C20 34 14 32 11 26M20 24C24 20 25 16 26 11M60 38C70 34 78 30 78 14M70 32C76 34 82 32 85 26M76 24C72 20 71 16 70 11', '#d8b07a', 3.8) + robe('#17703d', '#0d4426', 31) + face(k, { y: 58, shade: '#55321d', mood: 'stern' }) + P('M33 60C30 82 38 96 48 108 58 96 66 82 63 60 58 68 38 68 33 60z', '#e9e2cf') + leaf(40, 88, -160, '#a5d68a') + leaf(48, 94, 180, '#6fb35f') + leaf(56, 88, 160, '#a5d68a') + leaf(44, 78, -170, '#6fb35f') + leaf(53, 77, 170, '#8ccf72') + P('M38 67Q44 62 48 66 52 62 58 67 52 71 48 69 44 71 38 67z', '#cfc6ae') + tower(46, '#a5d68a', '#0d4426') + G('translate(-51 2)', S('M72 134V92', '#7a5230', 3.6) + P('M65 82h14l-2 16H67z', '#ffe08a') + P('M64 79h16v4H64zM66 97h12v3.5H66z', BRASS) + P('M68 79Q72 72 76 79z', BRASS) + flame(72, 91, .6) + hand(72, 114, k));
},
  K3: () => {
  const k = '#cbb7a4';
  return P('M14 134C10 98 22 80 36 74H60C74 80 86 98 82 134z', '#2b2340') + P('M18 134C16 108 24 92 34 86L42 134zM78 134C80 108 72 92 62 86L54 134z', '#4b3f6b') + C(28, 108, 6, GOLD) + C(28, 108, 3.2, INK) + C(68, 108, 6, GOLD) + C(68, 108, 3.2, INK) + P('M29 64C26 40 36 34 48 34S70 40 67 64C68 80 60 90 48 90S28 80 29 64z', '#1a1526') + face(k, { y: 60, shade: '#98836f', mood: 'stern' }) + P('M48 67C42 64 36 68 35 80 34 90 36 98 38 102 41 92 44 82 48 72 52 82 55 92 58 102 60 98 62 90 61 80 60 68 54 64 48 67z', '#e6e0ee') + tower(47, '#b9add6', '#1a1526') + S('M36 33C30 24 24 22 19 25M60 33C66 24 72 22 77 25', '#b9add6', 2.4) + P('M41 104h14v3.5H41zM41 128h14v3.5H41z', BRASS) + P('M43 107.5H53C53 114 49 115 49 117.8S53 122 53 128H43C43 122 47 120.5 47 117.8S43 114 43 107.5z', '#e8f4ff') + P('M44.5 128C45 124 47 122 48 121 49 122 51 124 51.5 128z', GOLD) + P('M45 111H51L48 116z', GOLD) + hand(40, 118, k) + hand(56, 118, k);
},
};
const PANEL = 'M33 8H84Q88 8 88 12V74Q88 78 84 78H71Q67 78 67 82V128Q67 132 63 132H12Q8 132 8 128V66Q8 62 12 62H25Q29 62 29 58V12Q29 8 33 8z';
const corner = (r, s) => {
  const one = rank(r, 15.5, 7, 27, r === 'J' ? 16 : 20.5, SUIT[s].ink) + pip(s, 15.5, 46.5, .78);
  return one + G('rotate(180 48 70)', one);
};
const PIPS = { 2: [[0, -2], [0, 2]], 3: [[0, -2], [0, 0], [0, 2]], 4: [[-1, -2], [1, -2], [-1, 2], [1, 2]], 5: [[-1, -2], [1, -2], [0, 0], [-1, 2], [1, 2]], 6: [[-1, -2], [1, -2], [-1, 0], [1, 0], [-1, 2], [1, 2]], 7: [[-1, -2], [1, -2], [0, -1], [-1, 0], [1, 0], [-1, 2], [1, 2]], 8: [[-1, -2], [1, -2], [0, -1], [-1, 0], [1, 0], [0, 1], [-1, 2], [1, 2]], 9: [[-1, -2], [1, -2], [-1, -.66], [1, -.66], [0, 0], [-1, .66], [1, .66], [-1, 2], [1, 2]], 10: [[-1, -2], [1, -2], [0, -1.33], [-1, -.66], [1, -.66], [-1, .66], [1, .66], [0, 1.33], [-1, 2], [1, 2]] };
// The pips have the animal's eyes, so a row of them looks back at you.
const wink = [both(P('M-6.5-3.5q3-1.5 4 2-3.5 .5-4-2z', PAPER)) + both(P('M-9.6-8.5L-9.4-13-5.5-10.2z', SUIT[0].ink)), both(C(-2.8, -.6, 1.9, PAPER) + C(-2.8, -.2, .8, INK)), both(C(-2.1, -5.2, 1.15, PAPER)) + P('M-1.7-1.5Q0-2.6 1.7-1.5L0 .6z', PAPER), both(C(-5.3, 3, 2.1, PAPER) + C(-5.3, 3, 1, INK))];
const drawCard = (c) => {
  const r = RANKS[c % 13], s = c / 13 | 0, u = SUIT[s];
  let inner = '';
  const base = '<rect width="96" height="140" rx="8" fill="' + PAPER + '"/>';
  if (r === 'A') inner = C(48, 70, 33, u.tint) + '<circle cx="48" cy="70" r="33" fill="none" stroke="' + u.ink + '" stroke-width="1.6"/>' + emblem(s, 48, 71, .58);
  else if (COURT[r + s]) inner = '<clipPath id="p"><path d="' + PANEL + '"/></clipPath><g clip-path="url(#p)"><path d="M0 0H96V140H0z" fill="' + u.tint + '"/>' + P('M20 140V62A28 28 0 0 1 76 62V140z', u.soft) + '<g>' + COURT[r + s]() + '</g></g><path d="' + PANEL + '" fill="none" stroke="' + u.ink + '" stroke-width="1.8"/>';
  else for (const [x, y] of PIPS[r]) {
    const big = +r < 4, k = big ? 1.18 : .8, yy = 70 + y * (+r < 4 ? 19 : 22);
    inner += G('translate(' + (48 + x * 11.5) + ' ' + yy + ') scale(' + k + ')', '<path d="' + u.pip + '" fill="' + u.ink + '"/>' + wink[s]);
  }
  return uri(96, 140, base + inner + corner(r, s));
};
const candle = (x, y, h, w) => P('M' + (x - w) + ' ' + y + 'v' + (-h) + 'q' + w + '-4 ' + 2 * w + ' 0v' + h + 'z', CREAM) + P('M' + (x - w) + ' ' + (y - h) + 'q' + w + '-4 ' + 2 * w + ' 0v' + h * .3 + 'q-1.6 3-3 0v' + (-h * .1) + 'q-1 4-3 0z', '#e8cf97') + S('M' + x + ' ' + (y - h) + 'v-4', INK, 1.4) + flame(x, y - h - 10, w / 9);
const drawBack = () => {
  let ring = '', stars = '';
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12;
    ring += 'M' + [48 + 26 * Math.cos(a), 70 + 26 * Math.sin(a), 48 + (k % 2 ? 23.5 : 21.5) * Math.cos(a), 70 + (k % 2 ? 23.5 : 21.5) * Math.sin(a)].map((n) => n.toFixed(1)).join(' ').replace(/^(\S+ \S+) /, '$1L');
  }
  for (const [x, y] of [[20, 26], [31, 38], [16, 45], [72, 28], [80, 44], [66, 38]]) stars += C(x, y, 1.3, '#9fb0ee') + C(96 - x, 140 - y, 1.3, '#9fb0ee');
  const half = S('M31 38L20 26 16 45M66 38L72 28 80 44', '#5165b4', .9) + candle(48, 39, 14, 4.5);
  let ray = '';
  for (let k = 0; k < 8; k++) ray += G('rotate(' + k * 45 + ')', P(k % 2 ? 'M0-14L2.6-5H-2.6z' : 'M0-19L3.4-5H-3.4z', k % 2 ? BRASS : GOLD));
  return uri(96, 140, '<rect width="96" height="140" rx="8" fill="' + PAPER + '"/><rect x="5" y="5" width="86" height="130" rx="5" fill="#1b2658"/><rect x="8.5" y="8.5" width="79" height="123" rx="3" fill="none" stroke="' + BRASS + '" stroke-width="1.6"/>' + half + G('rotate(180 48 70)', half) + stars + C(48, 70, 29, '#131b42') + '<circle cx="48" cy="70" r="28" fill="none" stroke="' + GOLD + '" stroke-width="2"/>' + S(ring, GOLD, 1) + '<ellipse cx="48" cy="70" rx="20" ry="9" transform="rotate(-28 48 70)" fill="none" stroke="' + BRASS + '" stroke-width="1.5"/>' + G('translate(48 70)', ray + C(0, 0, 6, GOLD) + C(0, 0, 3, '#131b42')) + pip(0, 17, 17, .5, GOLD) + pip(1, 79, 17, .5, GOLD) + pip(2, 17, 123, .5, GOLD) + pip(3, 79, 123, .5, GOLD));
};

/* ---------- the chip, Snuff and the hats ---------- */
const drawChip = () => {
  const [a, b] = ['#ffc861', '#1a1526'];
  let notches = '';
  for (let i = 0; i < 6; i++) notches += '<path d="M-7-47A47.5 47.5 0 0 1 7-47L5.5-36H-5.5z" fill="' + b + '" transform="rotate(' + i * 60 + ')"/>';
  return uri(100, 104, C(50, 54, 48, '#0d0a15') + G('translate(50 50)', C(0, 0, 48, a) + notches + C(0, 0, 34, b) + C(0, 0, 31, a) + flame(0, 4, 2)));
};
// Snuff, a jerboa with a candle on its medal. It sits with whoever leads.
const drawSnuff = () => uri(100, 100, S('M30 78C10 84 6 62 16 54 22 48 18 40 12 42', '#c98a4b', 4) + P('M8 34q10-2 9 10-8 4-12-2z', INK) + P('M40 34C28 22 26 6 34 2 44 4 50 20 50 34zM60 34C58 18 66 4 76 4 82 12 78 28 68 38z', '#c98a4b') + P('M41 28C35 20 33 12 36 8 42 12 45 20 45 28zM64 29C64 20 69 11 74 10 75 17 72 26 67 32z', '#ffb9a0') + P('M54 28C76 28 86 42 82 56 80 78 66 90 48 90 32 90 24 78 28 62 32 44 40 28 54 28z', '#e0a25c') + P('M26 82C22 92 28 96 44 95 48 95 48 90 44 89zM58 88C56 96 62 98 78 96 82 95 82 91 76 90z', '#c98a4b') + P('M84 48q7 1 5 6-6 3-9-1z', INK) + C(69, 45, 4.6, INK) + C(70.6, 43.4, 1.5, '#fff') + C(52, 45, 4, INK) + C(53.4, 43.6, 1.3, '#fff') + S('M68 57q5 3 9-1M84 56l10-2M84 58l9 3', INK, 1.6) + C(49, 72, 17, INK) + C(49, 71, 15.5, PAPER) + '<circle cx="49" cy="71" r="12.5" fill="none" stroke="' + BRASS + '" stroke-width="1.8"/>' + flame(49, 74, 1.05) + P('M31 62q6-2 8 4-5 5-9 1zM67 62q-6-2-8 4 5 5 9 1z', '#c98a4b'));

/* ---------- pictures, made when they are first asked for ---------- */

const once = (draw) => {
  let made;
  return () => (made ??= draw());
};
const faces = [];
/** The face of a card, with its picture, at any size. */
export const cardFace = (c) => (faces[c] ??= drawCard(c));
export const cardBack = once(drawBack);
export const chip = once(drawChip);
export const snuff = once(drawSnuff);

export { BRASS, C, CREAM, E, G, GOLD, INK, P, PAPER, S, SUIT, both, candle, emblem, flame, pip, uri };

/* ---------- the players, in a wizard's hat ---------- */

const HATS = ['#b8351a', '#0f6f68', '#5846b8', '#a3620d', '#1f6f96', '#98409e', '#567a14', '#b53c50'];
const HAT = 'M4 17C12 11 36 11 44 17 38 21 10 21 4 17zM12 14C16 4 20-3 33-11 30-4 33 6 36 14 28 11 20 11 12 14z';
const BAND = 'M12.6 12.6C20 9 28 9 35.6 12.6L34.5 8C28 5.5 20 5.5 14.5 8z';
const MOODS = {
  calm: 'M18 25v3M30 25v3M19 33q5 4 10 0',
  happy: 'M15 27q3-4 6 0M27 27q3-4 6 0M17 32q7 8 14 0',
  worry: 'M18 25v3M30 25v3M18 36q3-4 6 0t6 0',
  sad: 'M16 24l5 5M21 24l-5 5M27 24l5 5M32 24l-5 5M19 37q5-5 10 0',
  wow: 'M18 24v4M30 24v4M22 35a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
};
/** Buddy i as a node. Its box is 48 wide and 62 high: the hat stands above the head. */
export const wizard = (i, mood = 'calm') => artNode('<svg viewBox="0 -14 48 62" aria-hidden="true">' + P((BUDDIES[i] ?? BUDDIES[0]).body, (BUDDIES[i] ?? BUDDIES[0]).color) + S(MOODS[mood], '#17121f', 2.8) + P(HAT, HATS[i] ?? HATS[0]) + P(BAND, GOLD) + '</svg>', 'po-wizard');
