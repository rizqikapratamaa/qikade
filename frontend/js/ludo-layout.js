// Where everything on Ludo: Shadow Village's table is (ADR-0038). The table is laid out in its own pixels and
// scaled as one piece, so that an effect can cross from the board to the seats and the sky. There are three
// layouts: a wide one, a phone held upright, and a phone on its side. Each stretches to the shape of the
// screen: the extra room goes to the village around the board, and a short phone gets a tighter version.

const mix = (a, b, t) => a + (b - a) * t;
const between = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** @param {number} width @param {number} height  the room there is, in CSS pixels */
export function layout(width, height) {
  if (height < 480 && width > height) return low(width, height);
  return width < height * 0.86 ? phone(width, height) : desk(width, height);
}

/**
 * The panel that a capture cuts in: `w` x `h` drawn pixels at scale `k` across the middle of the screen, cut
 * along the brush stroke, which falls `angle` degrees.
 */
function cutIn(W, y, { w, h, k = 1, angle, slash }) {
  const half = ((h * k * 0.5) / Math.tan((angle * Math.PI) / 180) / W) * 108;
  const [a, b] = [50 + half, 50 - half].map((n) => Math.round(n * 10) / 10);
  return {
    x: (W - w * k) / 2, y: y - (h * k) / 2, w, h: h * k, k, angle, slash: [(W - slash[0]) / 2, y - slash[1] / 2, ...slash],
    // The halves overlap by a hair, so that no line shows between them before the cut.
    clips: [`polygon(-5% -4%, ${a + 0.3}% -4%, ${b + 0.3}% 104%, -5% 104%)`, `polygon(${a}% -4%, 105% -4%, 105% 104%, ${b}% 104%)`],
  };
}

/** For a tablet or a computer: the board between the four seats, and the die on its right. */
function desk(width, height) {
  const s = Math.min(width / 1180, height / 740);
  const W = width / s;
  const H = height / s;
  const edge = Math.min(16, (W - 1148) / 4 + 8);
  const right = W - edge - 266;
  const by = (H - 600) / 2;
  const top = Math.max(16, by - 54);
  const foot = Math.min(H - 120, by + 550);
  const k = Math.min(1, W / 1280);
  return {
    kind: "desk", s, W, H, bx: W / 2 - 300, by, bs: 1, wick: 48, cardBurst: 1,
    seat: [[edge, foot, 266, 104], [edge, top, 266, 104], [right, top, 266, 104], [right, foot, 266, 104]],
    horizon: { hz: H * 0.56, sun: [W / 2, H * 0.56 - 40, 150] },
    panel: [right, top + 138, 266, foot - top - 172], tray: [12, (foot - top - 172 - 94) / 2 - 48, 1], roll: [12, foot - top - 172 - 90, 234, 66, 24], choices: null,
    stamp: [W / 2, H / 2 - 28, 82], cut: cutIn(W, H / 2 - 10, { w: 1280, h: 310, k, angle: 18, slash: [Math.max(W, 1280) + 360, 200] }),
    sun: [W / 2, H * 0.38, 270], spirit: [W / 2, H * 0.36, 0.86 * k], win: [H * 0.67, 92 * k], skip: [W / 2 - 65, H - 76, 130, 52, 17], over: [W / 2 - 150, H - 88, 300, 60, 20],
  };
}

function phone(width, height) {
  // t: how much of the way from the roomy layout (792 high) to the tight one (672).
  const t = between((792 - (height * 390) / width) / 120, 0, 1);
  const need = mix(792, 672, t);
  const s = Math.min(width / 390, height / need);
  const W = width / s;
  const H = height / s;
  const x = (W - 390) / 2;
  const seat = mix(94, 74, t);
  const panel = mix(240, 200, t);
  const foot = H - panel;
  const rest = (foot - 8 - seat - 360) / 2;
  const roll = panel - 34 - mix(76, 66, t);
  return {
    kind: "phone", s, W, H, bx: x + 15, by: 8 + seat + rest, bs: 0.6, wick: 34, cardBurst: 0.42,
    seat: [0, 1, 2, 3].map((i) => [x + 8 + i * 94.6, 8, 90, seat]), strip: mix(44, 34, t),
    horizon: { hz: H * 0.38, sun: [W / 2, H * 0.29, 90] },
    panel: [0, foot, W, panel], tray: [x + 10, mix(0, -10, t), mix(0.6, 0.56, t)], text: [x + 158, 14, 222], roll: [x + 14, roll, 362, mix(76, 66, t), 27], choices: [x + 9, panel - 14 - mix(108, 100, t), 372, mix(108, 100, t), 4],
    stamp: [W / 2, H * 0.41, 50], cut: cutIn(W, H * 0.4, { w: 390, h: 210, angle: 28, slash: [Math.max(760, W * 1.5), 96] }),
    sun: [W / 2, H * 0.39, 150], spirit: [W / 2 - 4, H * 0.39, 0.36], win: [H * 0.6, 44], skip: [x + 14, foot + roll, 362, mix(76, 66, t), 24], over: [x + 45, H - 96, 300, 60, 20],
  };
}

/** A phone on its side: seats, board and die next to each other. */
function low(width, height) {
  const s = Math.min(width / 660, height / 330);
  const W = width / s;
  const H = height / s;
  const bs = (H - 26) / 640;
  const board = 600 * bs;
  const side = Math.min(290, W - board - 40 - 196);
  const bx = 196 + (W - side - 196 - board) / 2;
  const y = (H - 200) / 2;
  const px = W - side;
  return {
    kind: "low", s, W, H, bx, by: (H - board) / 2, bs, wick: 34, cardBurst: 0.42,
    seat: [[6, y + 104, 90, 94], [6, y, 90, 94], [100, y, 90, 94], [100, y + 104, 90, 94]], strip: 44,
    horizon: { hz: H * 0.56, sun: [W / 2, H * 0.5, 90] },
    panel: [px, 0, side, H], tray: [side / 2 - 70, 58, 0.6], text: [14, 10, side - 24], roll: [14, H - 82, side - 28, 62, 22], choices: side < 220 ? [8, H - 158, side - 16, 150, 2] : [10, H - 126, side - 20, 116, 4],
    stamp: [W / 2, H / 2 - 28, 50], cut: cutIn(W, H / 2, { w: 1280, h: 310, k: 0.56, angle: 18, slash: [Math.max(W, 700) + 200, 110] }),
    sun: [W / 2, H * 0.42, 130], spirit: [W / 2, H * 0.38, 0.46], win: [H * 0.66, 44], skip: [px + 14, H - 82, side - 28, 62, 20], over: [px + 14, H - 82, side - 28, 62, 18],
  };
}
