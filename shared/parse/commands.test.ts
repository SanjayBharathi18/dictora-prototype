import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCommand, parseYesNo } from "./commands.ts";

test("BUG-029: a polite no is a no", () => {
  for (const no of [
    "ji nahi",
    "जी नहीं",
    "nahi ji",
    "Nahi ji.",
    "theek nahi hai",
    "sahi nahi hai",
    "இல்லை",
    "ಇಲ್ಲ",
    "na",
    "na ji",
    "no doctor",
    "లేదు",
  ])
    assert.equal(parseYesNo(no), "no", no);
});

test("BUG-029: yes in its many forms", () => {
  for (const yes of [
    "haan ji",
    "ji haan",
    "jee",
    "जी",
    "haan na",
    "हाँ जी, ठीक है।",
    "theek hai",
    "okay doctor",
    "ஆமாம்",
    "ಹೌದು",
    "sari",
    "Yes.",
  ])
    assert.equal(parseYesNo(yes), "yes", yes);
});

test("BUG-029: a mixed or unclear answer is asked again", () => {
  for (const unclear of ["haan nahi", "haan, koi problem nahi", "maybe", "kal aaunga", ""])
    assert.equal(parseYesNo(unclear), null, unclear);
  assert.equal(parseYesNo("phir se"), "repeat");
});

test("answer context uses the same yes/no rules", () => {
  assert.deepEqual(parseCommand("ji nahi", "answer"), { intent: "no" });
  assert.deepEqual(parseCommand("Dictora haan ji", "answer"), { intent: "yes" });
  assert.equal(parseCommand("haan nahi", "answer"), null);
});
