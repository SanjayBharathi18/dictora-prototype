import { test } from "node:test";
import assert from "node:assert/strict";
import { MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { daysBetween, pmjayProcedure } from "./pmjay-note.ts";

const afterTkr = (): ConsultationNote => {
  const n = emptyNote();
  n.diagnosis = [
    {
      id: "dx",
      sourceText: "Post right TKR, day 3",
      provenance: "doctor",
      flags: [],
      text: "Status post right total knee replacement",
      kind: "final",
    },
  ];
  return n;
};

test("daysBetween counts calendar days", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-11"), 10);
  assert.equal(daysBetween("2026-11-27", "2026-12-11"), 14);
  assert.equal(daysBetween("2026-12-11", "2026-12-11"), 0);
  assert.equal(daysBetween("2026-12-12", "2026-12-11"), -1);
  assert.equal(daysBetween("2026-12-31T23:00:00Z", "2027-01-01"), 1);
  assert.equal(daysBetween("not a date", "2026-12-11"), null);
});

test("CH-14.R6.1: the note shows for a visit naming a procedure, 0 to 14 days old", () => {
  const today = "2026-12-11";
  assert.equal(pmjayProcedure(afterTkr(), "2026-12-11", today), "tkr");
  assert.equal(pmjayProcedure(afterTkr(), "2026-12-08", today), "tkr");
  assert.equal(pmjayProcedure(afterTkr(), "2026-11-27", today), "tkr", "14 days");
  assert.equal(pmjayProcedure(afterTkr(), "2026-11-26", today), null, "15 days");
  assert.equal(pmjayProcedure(afterTkr(), "2026-12-12", today), null, "not yet");
  assert.equal(pmjayProcedure(emptyNote(), "2026-12-10", today), null, "no procedure");
  const cc = emptyNote();
  cc.chiefComplaint = "Review after total hip replacement";
  assert.equal(pmjayProcedure(cc, "2026-12-10", today), "thr");
});

test("CH-14.R6.1: her GP visit names knee replacement (a referral) but is 60 days old", () => {
  const v3 = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-3")!;
  assert.equal(pmjayProcedure(v3.note, "2026-10-12", "2026-12-11"), null);
  assert.equal(pmjayProcedure(v3.note, "2026-12-05", "2026-12-11"), "tkr");
});
