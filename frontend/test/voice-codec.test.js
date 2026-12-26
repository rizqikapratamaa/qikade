import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE, decode, downsample, encode, fromBase64, level, newState, toBase64 } from "../js/voice-codec.js";

const tone = (rate, seconds, hz = 300, peak = 0.5) => Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => peak * Math.sin((2 * Math.PI * hz * i) / rate));
const error = (a, b) => level(Float32Array.from(a, (v, i) => v - b[i]));

test("voice survives the trip in half a byte a sample", () => {
  const state = newState();
  const first = tone(RATE, 0.2);
  const second = tone(RATE, 0.2);
  const a = encode(first, state);
  const b = encode(second, state);
  assert.equal(a.length, 3 + first.length / 2);
  for (const [bytes, samples] of [[a, first], [b, second]]) {
    const back = decode(fromBase64(toBase64(bytes)));
    assert.equal(back.length, samples.length);
    // Each chunk is decoded on its own; the first sixteenth of a second may still be catching up.
    assert.ok(error(samples.subarray(1000), back.subarray(1000)) < 0.02);
  }
});

test("the microphone's rate is brought down to 16 kHz", () => {
  for (const rate of [48000, 44100]) {
    const out = downsample(tone(rate, 0.2), rate);
    assert.equal(out.length, RATE * 0.2);
    assert.ok(Math.abs(level(out) - 0.354) < 0.01);
  }
});

test("rubbish from another player does no harm", () => {
  assert.equal(decode(fromBase64("!!!")).length, 0);
  assert.equal(decode(new Uint8Array([1, 2])).length, 0);
  const out = decode(new Uint8Array([255, 127, 250, 255, 255, 255]));
  assert.ok(out.every((v) => v >= -1 && v <= 1));
});
