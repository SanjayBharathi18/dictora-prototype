import { test } from "node:test";
import assert from "node:assert/strict";
import { micProblem } from "./mic-errors.ts";

test("BUG-046: on a plain-http address the mic needs a secure page, whatever the error", () => {
  // Chrome hides navigator.mediaDevices there, so the error is a TypeError, not a refusal.
  const p = micProblem(new TypeError("Cannot read properties of undefined (reading 'getUserMedia')"), false);
  assert.equal(p.title, "The microphone needs a secure page");
  assert.match(p.hint, /https|localhost/);
  assert.equal(micProblem("not-allowed", false).title, "The microphone needs a secure page");
});

test("BUG-046: each getUserMedia failure gets its own advice; only lasting ones disable the mic", () => {
  const named = (name: string) => micProblem(Object.assign(new Error(name), { name }), true);
  assert.deepEqual(
    ["NotAllowedError", "NotFoundError", "NotReadableError", "Weird"].map((n) => [
      named(n).title,
      named(n).lasting,
    ]),
    [
      ["Microphone blocked", true],
      ["No microphone found", false],
      ["The microphone is busy", false],
      ["The microphone did not start", false],
    ],
  );
  assert.equal(micProblem("not-allowed", true).title, "Microphone blocked"); // Web Speech's code
});
