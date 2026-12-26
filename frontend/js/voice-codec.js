// Voice as it travels (ADR-0032): 16 kHz mono in IMA ADPCM, four bits a sample. Every chunk starts with
// the state it is decoded from, so a lost chunk costs only itself. No DOM here.

export const RATE = 16000;

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279,
  307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428,
  4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const MOVES = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (v, low, high) => (v < low ? low : v > high ? high : v);

/** One step of the decoder, which the encoder follows so that both stay in step. */
function apply(state, nibble) {
  const step = STEPS[state.index];
  let delta = step >> 3;
  if (nibble & 4) delta += step;
  if (nibble & 2) delta += step >> 1;
  if (nibble & 1) delta += step >> 2;
  state.value = clamp(state.value + (nibble & 8 ? -delta : delta), -32768, 32767);
  state.index = clamp(state.index + MOVES[nibble & 7], 0, 88);
}

export const newState = () => ({ value: 0, index: 0 });

/** Samples in -1..1 at RATE to bytes: [value lo, value hi, index, two samples a byte...]. */
export function encode(samples, state) {
  const out = new Uint8Array(3 + Math.ceil(samples.length / 2));
  out[0] = state.value & 0xff;
  out[1] = (state.value >> 8) & 0xff;
  out[2] = state.index;
  for (let i = 0; i < samples.length; i++) {
    let diff = Math.round(clamp(samples[i], -1, 1) * 32767) - state.value;
    let nibble = 0;
    if (diff < 0) (nibble = 8), (diff = -diff);
    let step = STEPS[state.index];
    for (const bit of [4, 2, 1]) {
      if (diff >= step) (nibble |= bit), (diff -= step);
      step >>= 1;
    }
    apply(state, nibble);
    out[3 + (i >> 1)] |= i & 1 ? nibble << 4 : nibble;
  }
  return out;
}

/** The bytes come from another player: nothing in them is trusted. */
export function decode(bytes) {
  if (bytes.length < 4) return new Float32Array(0);
  const state = { value: ((bytes[0] | (bytes[1] << 8)) << 16) >> 16, index: clamp(bytes[2], 0, 88) };
  const out = new Float32Array((bytes.length - 3) * 2);
  for (let i = 0; i < out.length; i++) {
    const byte = bytes[3 + (i >> 1)];
    apply(state, i & 1 ? byte >> 4 : byte & 15);
    out[i] = state.value / 32768;
  }
  return out;
}

/** From the microphone's rate down to RATE, averaging the samples that fall together. */
export function downsample(input, from) {
  if (from === RATE) return input;
  const out = new Float32Array(Math.round((input.length * RATE) / from));
  const step = input.length / out.length;
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.min(input.length, Math.floor((i + 1) * step)));
    let sum = 0;
    for (let k = start; k < end; k++) sum += input[k];
    out[i] = sum / (end - start);
  }
  return out;
}

/** How loud: the root mean square. */
export function level(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

export function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(text);
}

export function fromBase64(text) {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array(0);
  }
}
