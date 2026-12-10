import { test } from "node:test";
import assert from "node:assert/strict";
import { createVoiceGate, percentile } from "./level.ts";

test("percentile by nearest rank", () => {
  assert.equal(percentile([], 0.2), 0);
  assert.equal(percentile([5], 0.2), 5);
  assert.equal(percentile([9, 1, 5, 3, 7], 0.2), 1);
  assert.equal(percentile([9, 1, 5, 3, 7], 0.5), 5);
  assert.equal(percentile([9, 1, 5, 3, 7], 1), 9);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.2), 2);
});

const FRAMES_3S = 35; // 4096-sample frames at 48 kHz
const run = (gate: ReturnType<typeof createVoiceGate>, levels: number[]) =>
  levels.map((x) => gate.isSpeech(x));

test("BUG-040: steady crowd noise becomes silence within the window", () => {
  const gate = createVoiceGate(FRAMES_3S);
  const noise = Array.from({ length: 60 }, (_, i) => 0.03 + 0.004 * Math.sin(i));
  const out = run(gate, noise);
  assert.ok(
    out.slice(-20).every((s) => !s),
    "the last 20 frames of noise are silence",
  );
});

test("BUG-040: speech over crowd noise is speech, and the pause after it is silence", () => {
  const gate = createVoiceGate(FRAMES_3S);
  run(gate, Array(40).fill(0.03)); // the hall
  const words = run(gate, [0.12, 0.09, 0.15, 0.04, 0.11, 0.13, 0.1, 0.035, 0.14, 0.12]);
  assert.ok(words.filter(Boolean).length >= 7, "most word frames are speech");
  const pause = run(gate, Array(15).fill(0.03));
  assert.ok(
    pause.every((s) => !s),
    "the pause is silence",
  );
});

test("a quiet room behaves as before: soft speech counts, room tone does not", () => {
  const gate = createVoiceGate(FRAMES_3S);
  assert.ok(run(gate, Array(20).fill(0.002)).every((s) => !s));
  assert.ok(run(gate, [0.03, 0.05, 0.04]).every(Boolean));
});

test("speech from the first frame is heard while the window fills", () => {
  const gate = createVoiceGate(FRAMES_3S);
  const out = run(gate, [0.08, 0.1, 0.06, 0.09, 0.12, 0.07]);
  assert.ok(out.every(Boolean));
});
