import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote } from "../schemas/note.ts";
import {
  doneProcedures,
  findProcedures,
  plannedProcedures,
  procedureById,
  PROCEDURES,
  sideIn,
} from "./procedures.ts";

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

/** A note with these diagnosis and advice lines, as a doctor confirmed them. */
function noteWith(dx: string[], advice: string[] = []) {
  const note = emptyNote();
  for (const text of dx) note.diagnosis.push({ text, kind: "final", sourceText: text } as never);
  for (const text of advice) note.plan.advice.push({ text, sourceText: text } as never);
  return note;
}

test("a procedure the note says was done is not a plan: “Status post right total knee replacement”", () => {
  const discharge = noteWith(["Status post right total knee replacement"]);
  assert.deepEqual(plannedProcedures(discharge), []);
  assert.deepEqual(
    doneProcedures(discharge).map((p) => [p.id, p.side, p.sourceText]),
    [["tkr", "right", "Status post right total knee replacement"]],
  );
});

test("done, as doctors write it: status post, s/p, post-op, post, after, underwent, done", () => {
  for (const t of [
    "Status post right total knee replacement",
    "S/p right TKR",
    "s/p TKR (right)",
    "Post right TKR, day 3",
    "Post-TKR stiffness, right knee",
    "Post-op day 5, right TKR",
    "Post-operative stiffness after right knee replacement",
    "Stiffness after right knee replacement",
    "Following a right TKR: wound healthy",
    "Underwent right total knee replacement on 28 Nov",
    "Right TKR done on 28 Nov",
    "Right total knee replacement was performed",
  ]) {
    assert.deepEqual(plannedProcedures(noteWith([t])), [], t);
    assert.deepEqual(
      doneProcedures(noteWith([t])).map((p) => p.id),
      ["tkr"],
      t,
    );
  }
});

test("still a plan: advised, planned, to be done, after something else", () => {
  for (const t of [
    "Right total knee replacement",
    "Right TKR planned after physiotherapy",
    "Osteoarthritis right knee; for TKR after medical fitness",
    "Right TKR to be done next week",
    "Post-herpetic neuralgia; right TKR advised",
    "Review after 2 weeks for right TKR",
  ]) {
    assert.deepEqual(
      plannedProcedures(noteWith([t])).map((p) => p.id),
      ["tkr"],
      t,
    );
    assert.deepEqual(doneProcedures(noteWith([t])), [], t);
  }
});

test("in the advice, only “status post” or “s/p” put it in the past: what comes after the operation is planned", () => {
  for (const t of [
    "Physiotherapy after the knee replacement",
    "Post-op physiotherapy after TKR",
    "Post TKR physiotherapy",
  ])
    assert.deepEqual(
      plannedProcedures(noteWith([], [t])).map((p) => p.id),
      ["tkr"],
      t,
    );
});

test("a note that says it was done: its other words on that procedure are about the done one", () => {
  const same = noteWith(
    ["Status post right total knee replacement"],
    ["Physiotherapy after the knee replacement"],
  );
  assert.deepEqual(plannedProcedures(same), [], "the physiotherapy is for the knee already replaced");
  assert.deepEqual(
    doneProcedures(same).map((p) => p.side),
    ["right"],
  );
  const other = noteWith(["Status post right total knee replacement"], ["Left TKR after 6 months"]);
  assert.deepEqual(
    plannedProcedures(other).map((p) => [p.id, p.side]),
    [["tkr", "left"]],
    "the other knee is a new plan",
  );
});
