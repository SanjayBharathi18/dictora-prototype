import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { applyPatch, toPatch } from "../clinical/stage-patch.ts";
import { DEMO } from "../demo/script.ts";
import { templateInstructions, unitWord } from "./instructions.ts";

function planNote(...texts: string[]): ConsultationNote {
  const ctx = { allergies: [] };
  let note = emptyNote();
  for (const t of texts)
    note = applyPatch(note, toPatch("plan", parsePlan(t), "rules", randomUUID, ctx, note), ctx).note;
  return note;
}

test("BUG-120: Hindi and Bengali medicine lines end with the danda, other languages with a full stop", () => {
  const note = planNote(DEMO.plan, DEMO.fix);
  const rxLines = (lang: Parameters<typeof templateInstructions>[1]) =>
    templateInstructions(note, lang, "Ramesh", "Dr Rao")
      .split("\n")
      .filter((l) => l.includes(" — ") && /PARACETAMOL|CETIRIZINE/.test(l));
  for (const lang of ["hi-IN", "bn-IN"] as const) {
    const lines = rxLines(lang);
    assert.equal(lines.length, 2, lang);
    for (const l of lines) assert.match(l, /।$/, `${lang}: ${l}`);
  }
  for (const lang of ["en-IN", "mr-IN", "ta-IN"] as const)
    for (const l of rxLines(lang)) assert.match(l, /[^.]\.$/, `${lang}: ${l}`);
});

test("BUG-123: a duration of one takes the singular unit in Tamil, Telugu and Marathi", () => {
  const note = planNote(
    "Paracetamol 650 one tablet when needed for 1 month",
    "Amlodipine 5 one tablet once daily in the morning for 30 days",
    "Review after 1 week",
  );
  const ta = templateInstructions(note, "ta-IN", "Meenakshi", "Dr Ananya Rao");
  assert.match(ta, /1 மாதம்\./);
  assert.match(ta, /30 நாட்கள்\./);
  assert.match(ta, /1 வாரம் கழித்து/);
  assert.doesNotMatch(ta, /1 (மாதங்கள்|வாரங்கள்)/);
  assert.match(templateInstructions(note, "te-IN", "M", "D"), /1 నెల\./);
  assert.match(templateInstructions(note, "mr-IN", "M", "D"), /1 महिना\./);
  assert.equal(unitWord("ta-IN", "months", 2), "மாதங்கள்");
  assert.equal(unitWord("hi-IN", "months", 1), "महीने");
  assert.match(templateInstructions(note, "en-IN", "M", "D"), /for 1 month\./);
});
