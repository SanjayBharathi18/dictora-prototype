import { test } from "node:test";
import assert from "node:assert/strict";
import { talkLines } from "./conversation.ts";

test("typed conversation: one line each; Dr: and Patient: say who spoke", () => {
  assert.deepEqual(
    talkLines(
      "Doctor: What brings you here today?\n\n  Patient - Fever for 3 days \nPt:cough\nand a sore throat",
    ),
    [
      { speaker: "doctor", text: "What brings you here today?" },
      { speaker: "patient", text: "Fever for 3 days" },
      { speaker: "patient", text: "cough" },
      { speaker: null, text: "and a sore throat" },
    ],
  );
  assert.deepEqual(talkLines("DR: Open your mouth"), [{ speaker: "doctor", text: "Open your mouth" }]);
  assert.deepEqual(talkLines(" \n "), []);
});

test("a speaker word inside a line is just text", () => {
  assert.deepEqual(talkLines("The doctor: said rest"), [{ speaker: null, text: "The doctor: said rest" }]);
});
