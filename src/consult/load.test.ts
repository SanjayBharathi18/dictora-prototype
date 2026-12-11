import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import { writtenUpCount } from "./load.ts";

const withQa = (): ConsultationNote => {
  const n = emptyNote();
  n.qa.push({
    id: "q1",
    sourceText: "said",
    provenance: "rules",
    flags: [],
    question: "Chief complaint",
    answer: "Fever for 3 days",
    originalText: "Fever for 3 days",
    originalLang: "en-IN",
    speakerInferred: false,
  });
  return n;
};

test("BUG-022: the count saved on this device says how many restored lines are written up", () => {
  assert.equal(writtenUpCount(3, 5, emptyNote()), 3);
  assert.equal(writtenUpCount(0, 5, withQa()), 0);
  assert.equal(writtenUpCount(9, 5, emptyNote()), 5); // never more than the lines there are
});

test("BUG-022: without a saved count, a note with Q&A or conversation has them all written up", () => {
  assert.equal(writtenUpCount(null, 4, withQa()), 4);
  assert.equal(writtenUpCount(null, 4, emptyNote()), 0);
});
