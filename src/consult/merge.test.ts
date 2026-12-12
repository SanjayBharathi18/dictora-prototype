import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { applyPatch, toPatch } from "../../shared/clinical/stage-patch.ts";
import { mergeNotes } from "./merge.ts";

const ctx = { allergies: [] };
const plan = (n: ConsultationNote, text: string) =>
  applyPatch(n, toPatch("plan", parsePlan(text), "ai", randomUUID, ctx, n), ctx).note;
const dx = (n: ConsultationNote, text: string) =>
  applyPatch(n, toPatch("diagnosis", parseDiagnosis(text), "ai", randomUUID, ctx, n), ctx).note;
const clone = (n: ConsultationNote) => structuredClone(n);

const base = plan(emptyNote(), "Paracetamol 650 one tablet twice daily for 5 days. Get CBC.");

test("BUG-024: additions on both sides are kept; nothing is overwritten", () => {
  const local = plan(clone(base), "Cetirizine 10 one tablet at night for 5 days");
  const server = dx(clone(base), "Acute pharyngitis");
  const m = mergeNotes(base, local, server);
  assert.equal(m.clashes, 0);
  assert.deepEqual(
    m.note.plan.rx.map((r) => r.generic),
    ["Paracetamol", "Cetirizine"],
  );
  assert.deepEqual(
    m.note.diagnosis.map((d) => d.text),
    ["Acute pharyngitis"],
  );
  assert.equal(m.note.plan.investigations.length, 1);
});

test("BUG-024: an edit on one side wins; a delete on one side sticks", () => {
  const local = clone(base);
  local.plan.rx[0]!.durationValue = 7; // edited here
  const server = clone(base);
  server.plan.investigations = []; // deleted in the other tab
  const m = mergeNotes(base, local, server);
  assert.equal(m.clashes, 0);
  assert.equal(m.note.plan.rx[0]!.durationValue, 7);
  assert.equal(m.note.plan.investigations.length, 0);
  // Deleted here, untouched there: stays deleted.
  const local2 = clone(base);
  local2.plan.rx = [];
  assert.equal(mergeNotes(base, local2, clone(base)).note.plan.rx.length, 0);
});

test("BUG-024: the same item changed on both sides keeps the server version and counts a clash", () => {
  const local = clone(base);
  local.plan.rx[0]!.durationValue = 7;
  const server = clone(base);
  server.plan.rx[0]!.durationValue = 3;
  const m = mergeNotes(base, local, server);
  assert.equal(m.note.plan.rx[0]!.durationValue, 3);
  assert.equal(m.clashes, 1);
  // Changed here, deleted there: the server wins, counted.
  const gone = clone(base);
  gone.plan.rx = [];
  const m2 = mergeNotes(base, local, gone);
  assert.equal(m2.note.plan.rx.length, 0);
  assert.equal(m2.clashes, 1);
});

test("BUG-024: recomputed flags alone are not an edit", () => {
  const local = clone(base);
  local.plan.rx[0]!.flags = [];
  const server = clone(base);
  server.plan.rx[0]!.durationValue = 3;
  const m = mergeNotes(base, local, server);
  assert.equal(m.clashes, 0);
  assert.equal(m.note.plan.rx[0]!.durationValue, 3);
});
