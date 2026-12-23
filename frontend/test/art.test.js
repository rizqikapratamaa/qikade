// The printed label (ADR-0019): the same game gets the same picture on every device.
import test from "node:test";
import assert from "node:assert/strict";
import { labelMarkup } from "../js/art.js";

test("a label depends only on its seed", () => {
  assert.equal(labelMarkup("4ce3416f"), labelMarkup("4ce3416f"));
  const labels = new Set(Array.from({ length: 60 }, (_, i) => labelMarkup(`rom ${i}`)));
  assert.ok(labels.size > 20, `${labels.size} different labels for 60 games`);
});

test("nothing from the seed reaches the markup", () => {
  assert.ok(!labelMarkup("<img onerror=x>").includes("onerror"));
});
