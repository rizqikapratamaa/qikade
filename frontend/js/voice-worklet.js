// Hands the microphone's samples to the page in blocks (ADR-0032). Runs on the audio thread.

registerProcessor(
  "voice-capture",
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.block = new Float32Array(2048);
      this.filled = 0;
    }
    process(inputs) {
      for (const sample of inputs[0]?.[0] ?? []) {
        this.block[this.filled++] = sample;
        if (this.filled === this.block.length) {
          this.port.postMessage(this.block.slice());
          this.filled = 0;
        }
      }
      return true;
    }
  },
);
