// Voice chat in a room (ADR-0032): the microphone, what is sent, and what is heard. The server decides
// who hears whom; this module only says which audience the microphone was open for. Nothing is kept.

import * as settings from "./settings.js";
import { RATE, decode, downsample, encode, fromBase64, level, newState, toBase64 } from "./voice-codec.js";

const CHUNK = 0.2; // seconds of speech in a piece
const LOUD = 0.012; // below this the microphone is taken to be hearing nobody
const HANG = 3; // pieces still sent after the voice drops, so that word ends survive
const WAITING = 5; // pieces that may wait while one is on its way

/**
 * `post(channel, audio)` sends a piece; `changed()` says the button or the list of talkers is out of
 * date; `failed(why)` says the microphone could not be opened.
 */
export function createVoice({ post, changed, failed }) {
  let allowed = false;
  let audience = null; // "all", "pack" or "dead"; null while this player must stay quiet
  let ctx = null;
  let module = null; // the worklet, loaded once
  let mic = "off"; // "off" | "starting" | "on"
  let open = null; // { stream, source, node, sink }
  let attempt = 0;
  let sending = false; // the voice is above the noise
  let busy = false;
  let blocks = [];
  let heldBack = null; // the quiet piece before a word, sent with it so that it keeps its start
  let hang = 0;
  let queue = [];
  let state = newState();
  const talking = new Map(); // seat id -> timer
  const playAt = new Map(); // seat id -> when their next piece starts

  function context() {
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    } catch {
      return null;
    }
    return ctx;
  }
  // A browser plays sound only after a tap or a key.
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, () => allowed && context(), { capture: true, passive: true });

  function quiet(value) {
    if (sending !== value) (sending = value), changed();
  }

  function off() {
    attempt++;
    if (open) {
      open.node.port.onmessage = null;
      for (const node of [open.source, open.node, open.sink]) node.disconnect();
      for (const track of open.stream.getTracks()) track.stop(); // the browser's recording light goes out
      open = null;
    }
    blocks = [];
    queue = [];
    heldBack = null;
    hang = 0;
    sending = false;
    mic = "off";
    changed();
  }

  async function on() {
    if (!allowed || !audience || mic !== "off") return;
    const audio = context(); // inside the tap
    if (!navigator.mediaDevices?.getUserMedia || !audio?.audioWorklet) return failed("This browser cannot use the microphone here.");
    const mine = ++attempt;
    mic = "starting";
    changed();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      module ??= audio.audioWorklet.addModule(new URL("./voice-worklet.js", import.meta.url));
      await module;
    } catch (err) {
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (stream) module = null;
      if (mine !== attempt) return;
      off();
      return failed(err?.name === "NotAllowedError" ? "Allow the microphone in your browser to talk." : err?.name === "NotFoundError" ? "No microphone was found." : "The microphone could not be opened.");
    }
    if (mine !== attempt) return stream.getTracks().forEach((t) => t.stop()); // switched off meanwhile
    const source = audio.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(audio, "voice-capture");
    const sink = audio.createGain();
    sink.gain.value = 0; // some browsers run the node only if it leads somewhere
    source.connect(node).connect(sink).connect(audio.destination);
    node.port.onmessage = (e) => collect(e.data);
    stream.getAudioTracks()[0].addEventListener("ended", () => mine === attempt && off());
    open = { stream, source, node, sink };
    state = newState();
    mic = "on";
    changed();
  }

  function collect(block) {
    blocks.push(block);
    const size = blocks.reduce((n, b) => n + b.length, 0);
    if (size < ctx.sampleRate * CHUNK) return;
    const whole = new Float32Array(size);
    let at = 0;
    for (const b of blocks) whole.set(b, at), (at += b.length);
    blocks = [];
    const piece = downsample(whole, ctx.sampleRate);
    if (level(piece) > LOUD) {
      if (!hang && heldBack) queue.push(heldBack);
      hang = HANG;
    }
    quiet(hang > 0);
    if (hang) hang--, queue.push(piece), (heldBack = null);
    else heldBack = piece;
    if (queue.length > WAITING) queue.splice(0, queue.length - WAITING);
    pump();
  }

  /** One request at a time, so that pieces arrive in order; what piled up meanwhile goes together. */
  async function pump() {
    if (busy || !queue.length || !audience) return;
    busy = true;
    const pieces = queue.splice(0, WAITING);
    const joined = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of pieces) joined.set(p, at), (at += p.length);
    try {
      await post(audience, toBase64(encode(joined, state)));
    } catch {
      /* a lost piece of speech is not worth a retry */
    }
    busy = false;
    pump();
  }

  function mark(from, seconds) {
    const known = talking.has(from);
    clearTimeout(talking.get(from));
    talking.set(from, setTimeout(() => (talking.delete(from), changed()), seconds * 1000 + 250));
    if (!known) changed();
  }

  return {
    get mic() {
      return mic;
    },
    get sending() {
      return sending;
    },
    get talking() {
      return [...talking.keys()];
    },
    toggle: () => (mic === "off" ? on() : off()),

    /**
     * What the room allows now. Returns true if the microphone had to be closed because the audience
     * changed: an open microphone must never start reaching people its owner did not choose.
     */
    room({ voice, talk }) {
      allowed = !!voice;
      const moved = talk !== audience;
      audience = allowed ? talk : null;
      if (mic === "off" || (allowed && !moved)) return false;
      off();
      return allowed;
    },

    hear(from, text) {
      if (!allowed || !settings.get("arcade.voice")) return;
      const audio = context();
      if (audio?.state !== "running") return;
      const samples = decode(fromBase64(text));
      if (!samples.length) return;
      const buffer = audio.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      const now = audio.currentTime;
      let at = playAt.get(from) ?? 0;
      // Fallen silent, or fallen far behind: start again a breath from now.
      if (at < now + 0.02 || at > now + 1.5) at = now + 0.15;
      source.start(at);
      playAt.set(from, at + buffer.duration);
      mark(from, at + buffer.duration - now);
    },

    reset() {
      allowed = false;
      audience = null;
      for (const timer of talking.values()) clearTimeout(timer);
      talking.clear();
      playAt.clear();
      off();
    },
  };
}
