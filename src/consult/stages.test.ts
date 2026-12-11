import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import type { Consent } from "../../shared/schemas/api.ts";
import { adjacentStage, firstStage, stepTo } from "./stages.ts";

const consent: Consent = {
  given: true,
  method: "tap",
  language: "hi-IN",
  transcript: null,
  at: "2026-12-11",
};
const item = { id: "x", sourceText: "said", provenance: "rules" as const, flags: [] };

function noteWith(fill: (n: ConsultationNote) => void): ConsultationNote {
  const n = emptyNote();
  fill(n);
  return n;
}

test("a visit opens at Send once confirmed, and at Consent until the patient answers", () => {
  assert.equal(firstStage({ visit: { consent: null }, note: emptyNote(), locked: true }), "done");
  assert.equal(firstStage({ visit: { consent: null }, note: emptyNote(), locked: false }), "consent");
  // A refusal is an answer: the doctor goes on with the steps.
  assert.equal(
    firstStage({ visit: { consent: { ...consent, given: false } }, note: emptyNote(), locked: false }),
    "talk",
  );
});

test("a reopened visit goes just past the last step with something filed", () => {
  const open = (note: ConsultationNote) => firstStage({ visit: { consent }, note, locked: false });
  assert.equal(open(emptyNote()), "talk");
  const qa = {
    question: "Since when?",
    answer: "Two days",
    originalText: "Do din se",
    originalLang: "hi-IN",
  };
  assert.equal(open(noteWith((n) => n.qa.push({ ...item, ...qa, speakerInferred: false }))), "diagnose");
  assert.equal(
    open(noteWith((n) => n.diagnosis.push({ ...item, text: "URTI", kind: "provisional" }))),
    "plan",
  );
  assert.equal(open(noteWith((n) => n.plan.advice.push({ ...item, text: "Rest" }))), "review");
});

test("a confirmed note opens only Prescription and Send; any other move ends a read-back", () => {
  const locked = { locked: true, consent };
  assert.deepEqual(stepTo("plan", locked), { stage: "done", endsReadBack: true });
  assert.deepEqual(stepTo("review", locked), { stage: "review", endsReadBack: false });
  assert.deepEqual(stepTo("done", locked), { stage: "done", endsReadBack: true });
});

test("Send waits for the confirm, and Q&A for consent", () => {
  assert.deepEqual(stepTo("done", { locked: false, consent }), { stage: "review", endsReadBack: true });
  assert.deepEqual(stepTo("talk", { locked: false, consent: null }), {
    stage: "consent",
    endsReadBack: true,
  });
  assert.deepEqual(stepTo("talk", { locked: false, consent }), { stage: "talk", endsReadBack: true });
});

test("next and back move along the tabs and stop at either end, and on Consent or Send", () => {
  assert.equal(adjacentStage("talk", 1), "diagnose");
  assert.equal(adjacentStage("plan", -1), "diagnose");
  assert.equal(adjacentStage("review", 1), null);
  assert.equal(adjacentStage("talk", -1), null);
  assert.equal(adjacentStage("consent", 1), null);
  assert.equal(adjacentStage("done", -1), null);
});
