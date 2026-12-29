// Where everything on Candlewick Poker's table is (ADR-0035). The table is laid out in its own pixels and
// scaled as one piece, so an effect can fly from any place to any other. There are three layouts: a wide one,
// a phone held upright, and a phone on its side. Each stretches to the shape of the screen: the extra room
// goes to the library around the table, and a short phone gets a tighter version.

const mix = (a, b, t) => a + (b - a) * t;

/** How the block of another player is put together: everything from its top left corner. */
const BLOCKS = {
  desk: { w: 196, h: 124, face: [0, 28, 62], plate: [36, 64, 140, 46], cards: [62, 14, 32, 46, 7.6], wax: [190, 76, 30], left: [140, 67, 40] },
  phone: { w: 122, h: 102, face: [0, 10, 42], plate: [8, 62, 106, 38], cards: [38, 22, 23, 33, 4.6], wax: [-2, 66, 24], left: [88, 52, 32] },
  low: { w: 152, h: 50, face: [0, -6, 38], plate: [30, 8, 112, 38], cards: null, wax: [147, 16, 24], left: [116, 2, 30] },
};

/** Seats clockwise from you, by how many play. */
const CHAIRS = [["me"], ["me", "top"], ["me", "left", "right"], ["me", "left", "top", "right"]];

/** @param {number} width @param {number} height  the room there is, in CSS pixels */
export function layout(width, height) {
  if (height < 480 && width > height) return low(width, height);
  return width < 640 ? phone(width, height) : desk(width, height);
}

/** Add what every layout works out the same way. */
function finish(L) {
  const { w, h } = L.block;
  for (const [name, s] of Object.entries(L.seat)) {
    if (name === "me") continue;
    s.x = s.at[0] - w / 2;
    s.y = s.at[1] - h / 2;
    const [px, py, pw, ph] = L.block.plate;
    s.plate = [s.x + px + pw / 2, s.y + py + ph / 2];
    s.hand = L.block.cards ? [s.x + L.block.cards[0] + 36 * L.k, s.y + L.block.cards[1] + 22 * L.k] : s.plate;
  }
  L.chair = (i, n) => L.seat[CHAIRS[n - 1][i]];
  /** The middle of card k out of n on the table. */
  L.slot = (k, n) => [L.mid[0] + (k - (n - 1) / 2) * L.card.step, L.mid[1]];
  /** The middle of card k out of n in your hand. */
  L.place = (k, n) => {
    const m = L.mine;
    if (m.rows > 1 && n > 7) {
      const top = Math.ceil(n / 2);
      const second = k >= top;
      const count = second ? n - top : top;
      const step = Math.min(m.most, m.span / (top - 1));
      return [m.cx + ((second ? k - top : k) - (count - 1) / 2) * step, m.y + (second ? m.gap : 0)];
    }
    const step = n > 1 ? Math.min(m.most, m.span / (n - 1)) : 0;
    return [m.cx + (k - (n - 1) / 2) * step, m.y + (m.rows > 1 ? m.gap / 2 : 0)];
  };
  return L;
}

function desk(width, height) {
  const s = Math.min(width / 965, height / 740);
  const W = width / s;
  const H = height / s;
  const x = (W - 965) / 2;
  const low = H - 740; // your hand stays at the bottom edge
  const up = low / 2; // and the table in the middle of what is left
  const cx = x + 482;
  return finish({
    kind: "desk", s, W, H, k: 1, few: 1, block: BLOCKS.desk,
    dock: 590 + low, floor: 520 + up, vortex: 205, skyScale: 0.88, dragon: 1.3, link: 50, house: 170 + up,
    card: { w: 80, h: 117, step: 86 }, eye: [cx, 262 + up], mid: [cx, 262 + up], sky: [cx, 104 + up],
    mine: { w: 84, h: 122, y: 662 + low, cx: x + 560, span: 58 * 12, most: 70, up: 17, rows: 1 },
    lamps: [[262, 6], [662, 6], [18, 14], [905, 14]].map(([a, b]) => [a + x, b + up * 0.6]),
    banner: [cx, 362 + up, [44, 54, 68]], title: [cx, 378 + up], bank: [x + 730, 158 + up], ends: 84 + up * 0.8,
    path: [[300, 300], [482, 220], [720, 110], [890, 250], [760, 500], [430, 560], [120, 430], [130, 170], [430, 90], [780, 200], [1120, 120], [1420, -60]].map(([a, b]) => [a + x + (a > 1000 ? x : 0), b + up]),
    seat: {
      me: { plate: [x + 84, 664 + low], hand: [x + 560, 650 + low], hop: [x + 684, 420 + up], candle: [x + 150, 668 + low], tap: [cx, 400 + up] },
      left: { at: [x + 112, 248 + up], hop: [x + 232, 330 + up], tap: [x + 248, 262 + up] },
      top: { at: [cx, 66 + up], hop: [x + 584, 176 + up], tap: [cx, 172 + up] },
      right: { at: [x + 853, 248 + up], hop: [x + 732, 330 + up], tap: [x + 716, 262 + up] },
    },
    room: { dome: { x: cx, y: 330 + up, r: 312 }, floor: 460 + up, fire: [x + 14, 378 + up, 0.92], astro: [x + 886, 448 + up, 0.8] },
    fire: [x + 57, 460 + up], table: { x: cx, y: 288 + up, a: 292, b: 160, deep: 24 },
  });
}

function phone(width, height) {
  const wide = width / 390;
  // t: how much of the way from the roomy layout (788 high) to the tight one (672).
  const t = Math.max(0, Math.min(1, (788 - height / wide) / (788 - 672)));
  const need = mix(788, 672, t);
  const s = Math.min(wide, height / need);
  const W = width / s;
  const H = height / s;
  const x = (W - 390) / 2;
  const low = H - need;
  const up = low / 2;
  const cx = x + 195;
  const dock = mix(452, 380, t) + low;
  const y = (a, b) => mix(a, b, t) + up;
  return finish({
    kind: "phone", s, W, H, k: 0.8, few: 0.6, block: BLOCKS.phone,
    dock, floor: y(500, 420), vortex: 135, skyScale: 0.63, dragon: 0.78, link: 30, house: y(140, 118),
    card: { w: 58, h: 85, step: 63 }, eye: [cx, y(256, 216)], mid: [cx, y(256, 216)], sky: [cx, y(120, 100)],
    mine: { w: 72, h: 105, y: dock + mix(105, 95, t), cx, span: 302, most: 56, up: 6, rows: 2, gap: mix(105, 82, t) },
    lamps: [[96, -10], [252, -10]].map(([a, b]) => [a + x, b + up * 0.6]),
    banner: [cx, y(342, 288), [34, 40, 46]], title: [cx, y(352, 296)], bank: [x + 320, y(84, 44)], ends: mix(48, 6, t) + up * 0.8,
    path: [[60, 260], [195, 190], [330, 110], [340, 330], [200, 470], [50, 370], [60, 150], [200, 80], [330, 220], [520, 160], [720, 60]].map(([a, b]) => [a + x, b * mix(1, 0.86, t) + up]),
    seat: {
      me: { plate: [x + 74, dock + 30], hand: [cx, dock + 148], hop: [x + 322, y(424, 354)], candle: [x + 188, dock + 30], tap: [cx, y(404, 340)] },
      left: { at: [x + 71, y(150, 118)], hop: [x + 84, y(352, 292)], tap: [x + 92, y(250, 212)] },
      top: { at: [cx, y(54, 42)], hop: [x + 262, y(158, 140)], tap: [cx, y(140, 118)] },
      right: { at: [x + 324, y(150, 118)], hop: [x + 306, y(352, 292)], tap: [x + 298, y(250, 212)] },
    },
    room: { dome: { x: cx, y: y(210, 180), r: 168 }, floor: y(420, 352), gap: 54 },
    fire: null, table: { x: cx, y: y(250, 212), a: 166, b: mix(176, 148, t), deep: 16 },
  });
}

function low(width, height) {
  const s = Math.min(width / 700, height / 316);
  const W = width / s;
  const H = height / s;
  const cx = W / 2;
  const dock = H - 130;
  const mid = Math.min(100, dock * 0.54);
  return finish({
    kind: "low", s, W, H, k: 0.7, few: 0.6, block: BLOCKS.low,
    dock, floor: dock, vortex: 90, skyScale: 0.5, dragon: 0.7, link: 28, house: 70,
    card: { w: 56, h: 82, step: 61 }, eye: [cx, mid], mid: [cx, mid], sky: [cx, 80],
    mine: { w: 72, h: 105, y: dock + 68, cx: (W - 60) / 2 - 4, span: W - 330, most: 56, up: 8, rows: 1 },
    lamps: [[cx - 250, -22], [cx + 208, -22]],
    banner: [cx, 104, [30, 34, 40]], title: [108, dock - 62], bank: [W - 210, 40], ends: 4,
    path: [[-40, 140], [80, 120], [W * 0.3, 50], [W * 0.55, 150], [W * 0.8, 60], [W * 0.7, 230], [W * 0.35, 200], [W * 0.4, 60], [W * 0.8, 120], [W + 200, 60], [W + 400, 0]],
    seat: {
      me: { plate: [46, dock + 40], hand: [cx, dock + 40], hop: [cx + 180, dock - 6], candle: [84, dock + 84], tap: [cx, dock - 20] },
      left: { at: [94, 72], hop: [186, 118], tap: [200, 90] },
      top: { at: [cx, 25], hop: [cx + 96, 64], tap: [cx, 60] },
      right: { at: [W - 94, 72], hop: [W - 186, 118], tap: [W - 200, 90] },
    },
    room: { dome: { x: cx, y: 170, r: 150 }, floor: dock - 6, gap: 54 },
    fire: null, table: { x: cx, y: mid + 8, a: Math.min(300, cx - 40), b: dock * 0.44, deep: 12 },
  });
}
