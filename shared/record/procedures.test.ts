import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote } from "../schemas/note.ts";
import { findProcedures, plannedProcedures, procedureById, PROCEDURES, sideIn } from "./procedures.ts";

test("finds a knee replacement written the ways doctors write it", () => {
  for (const t of [
    "Right total knee replacement planned",
    "Plan: TKR right",
    "Posted for R TKA",
    "Total knee arthroplasty, left",
    "knee joint replacement advised",
  ]) {
    assert.deepEqual(findProcedures(t), ["tkr"], t);
  }
});

test("finds a hip replacement and never confuses it with the knee", () => {
  assert.deepEqual(findProcedures("Left total hip replacement"), ["thr"]);
  assert.deepEqual(findProcedures("THR planned"), ["thr"]);
  assert.deepEqual(findProcedures("Knee pain, hip normal"), []);
});

test("finds what she says in her own language or in English letters", () => {
  assert.deepEqual(findProcedures("முழங்கால் மாற்று அறுவை சிகிச்சைக்கு காப்பீடு உண்டா?"), ["tkr"]);
  assert.deepEqual(findProcedures("क्या घुटने का प्रत्यारोपण कवर है?"), ["tkr"]);
  assert.deepEqual(findProcedures("ghutne ka replacement covered hai?"), ["tkr"]);
  assert.deepEqual(findProcedures("ಮೊಣಕಾಲು ಬದಲಿ ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ"), ["tkr"]);
});

test("never infers a procedure from a diagnosis alone (C1)", () => {
  assert.deepEqual(findProcedures("Severe osteoarthritis, right knee, KL grade IV"), []);
  assert.deepEqual(findProcedures("முழங்கால் வலி"), [], "knee pain is not a procedure");
});

test("reads the side only when it is clear", () => {
  assert.equal(sideIn("Right TKR"), "right");
  assert.equal(sideIn("TKR lt."), "left");
  assert.equal(sideIn("Bilateral TKR"), "both");
  assert.equal(sideIn("TKR"), null);
});

test("finds the planned procedure in a note, with the text it came from", () => {
  const note = emptyNote();
  note.diagnosis.push({ text: "Primary OA right knee", kind: "final", sourceText: "OA right knee" } as never);
  note.plan.advice.push({ text: "Right total knee replacement under PM-JAY", sourceText: "x" } as never);
  const planned = plannedProcedures(note);
  assert.equal(planned.length, 1);
  assert.equal(planned[0]!.id, "tkr");
  assert.equal(planned[0]!.side, "right");
  assert.match(planned[0]!.sourceText, /total knee replacement/);
});

test("every procedure has a name in all 7 languages", () => {
  for (const p of PROCEDURES) {
    assert.equal(Object.keys(p.names).length, 7, p.id);
    assert.ok(procedureById(p.id));
  }
  assert.equal(procedureById("cabg"), null);
});
