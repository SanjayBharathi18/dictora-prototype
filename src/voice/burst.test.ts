import { test } from "node:test";
import assert from "node:assert/strict";
import { isDictationBurst } from "./burst.ts";

test("BUG-048: one autocompleted or corrected word is typing, not a burst", () => {
  assert.equal(isDictationBurst("insertText", "Paracetamol "), false);
  assert.equal(isDictationBurst("insertReplacementText", "Pantoprazole"), false);
  assert.equal(isDictationBurst("insertText", "a"), false);
  assert.equal(isDictationBurst("deleteContentBackward", null), false);
});

test("dictated text that arrives at once is a burst", () => {
  assert.equal(isDictationBurst("insertText", "Get CBC"), true);
  assert.equal(isDictationBurst("insertText", "Dolo 650 twice a day for 3 days"), true);
  assert.equal(isDictationBurst("insertFromPaste", null), true);
  assert.equal(isDictationBurst("insertFromDrop", null), true);
});
