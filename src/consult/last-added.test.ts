import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import { createAddedLog, TAB_SECTIONS } from "./last-added.ts";

function note(): ConsultationNote {
  const n = emptyNote();
  const base = { sourceText: "said", provenance: "rules" as const, flags: [] };
  n.diagnosis.push({ ...base, id: "d1", text: "Acute pharyngitis", kind: "provisional" });
  n.findings.exam.push({ ...base, id: "e1", system: "Throat", finding: "Throat congested" });
  n.plan.rx.push({
    id: "r1",
    generic: "Cetirizine",
    drugSpoken: "Cetirizine",
  } as ConsultationNote["plan"]["rx"][number]);
  return n;
}

test("BUG-035: delete last on the Diagnosis tab never picks a medicine", () => {
  const log = createAddedLog();
  log.push("diagnosis", "d1");
  log.push("exam", "e1");
  log.push("rx", "r1");
  const n = note();
  assert.deepEqual(log.lastIn(TAB_SECTIONS.diagnose!, n), {
    section: "exam",
    id: "e1",
    label: "Throat congested",
  });
  assert.equal(log.lastIn(TAB_SECTIONS.review!, n)?.id, "r1");
  assert.equal(log.lastIn(TAB_SECTIONS.plan!, n), null);
});

test("deleted items are skipped; without a log the last item in the note is used", () => {
  const log = createAddedLog();
  log.push("diagnosis", "d1");
  log.push("exam", "gone");
  assert.equal(log.lastIn(TAB_SECTIONS.diagnose!, note())?.id, "d1");
  assert.equal(createAddedLog().lastIn(TAB_SECTIONS.diagnose!, note())?.id, "d1");
});
