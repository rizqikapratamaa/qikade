// Frontend presentation of each system (ADR-0019): neutral short tag, cartridge silhouette and
// native video geometry. No console brand names or logos. The backend SYSTEMS table stays the
// source of truth for which systems exist and are enabled.

/** h = native height in pixels, dar = display aspect ratio (width / height). */
export const SYSTEMS_UI = {
  gba: { tag: "GBA", shape: "wide", h: 160, dar: 3 / 2 },
  gb: { tag: "GB", shape: "tall", h: 144, dar: 160 / 144 },
  gbc: { tag: "GBC", shape: "tall", h: 144, dar: 160 / 144 },
  nes: { tag: "NES", shape: "block", h: 240, dar: 4 / 3 },
  snes: { tag: "SNES", shape: "round", h: 224, dar: 4 / 3 },
  genesis: { tag: "MD", shape: "slab", h: 224, dar: 4 / 3 },
  nds: { tag: "DS", shape: "mini", h: 384, dar: 256 / 384 }, // stacked default; see ds-touch.js
  n64: { tag: "N64", shape: "wing", h: 240, dar: 4 / 3 },
  psx: { tag: "PS", shape: "disc", h: 240, dar: 4 / 3 },
};

export function systemUi(id) {
  return SYSTEMS_UI[id] || { tag: id.toUpperCase(), shape: "block", h: 240, dar: 4 / 3 };
}

/** Virtual controls per system: libretro RetroPad ids as used by EmulatorJS' simulateInput. */
const B = 0, Y = 1, SELECT = 2, START = 3, A = 8, X = 9, L = 10, R = 11;
export const DPAD = { up: 4, down: 5, left: 6, right: 7 };

export const CONTROL_SETS = {
  gba: { face: [["A", A], ["B", B]], shoulders: [["L", L], ["R", R]], meta: [["Select", SELECT], ["Start", START]] },
  gb: { face: [["A", A], ["B", B]], shoulders: [], meta: [["Select", SELECT], ["Start", START]] },
  gbc: { face: [["A", A], ["B", B]], shoulders: [], meta: [["Select", SELECT], ["Start", START]] },
  nes: { face: [["A", A], ["B", B]], shoulders: [], meta: [["Select", SELECT], ["Start", START]] },
  snes: { face: [["A", A], ["B", B], ["X", X], ["Y", Y]], shoulders: [["L", L], ["R", R]], meta: [["Select", SELECT], ["Start", START]] },
  nds: { face: [["A", A], ["B", B], ["X", X], ["Y", Y]], shoulders: [["L", L], ["R", R]], meta: [["Select", SELECT], ["Start", START]] },
  // Genesis Plus GX mapping, as in EmulatorJS' own segaMD virtual gamepad: A=1, B=0, C=8, Mode=2.
  genesis: { face: [["C", 8], ["B", 0], ["A", 1]], shoulders: [], meta: [["Mode", SELECT], ["Start", START]], row: true },
};

export function controlSet(id) {
  return CONTROL_SETS[id] || CONTROL_SETS.snes;
}
