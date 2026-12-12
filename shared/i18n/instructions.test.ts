import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { applyPatch, toPatch } from "../clinical/stage-patch.ts";
import { DEMO } from "../demo/script.ts";
import { followUpText, templateInstructions, unitWord } from "./instructions.ts";
import { LANGUAGES } from "./languages.ts";
import { checkFaithful } from "../clinical/faithful.ts";
import { DISCHARGE_VISIT } from "../demo/knee-journey.ts";
import { MEENAKSHI_VISITS } from "../demo/meenakshi.ts";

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

// The knee journey (docs/demo.md §3): the discharge on 5 Dec, and the GP visit of 13 Oct that referred her.
const OTHER_LANGS = LANGUAGES.map((l) => l.code).filter((l) => l !== "en-IN");
/** What is left of a text once medicine names (capitals), names and the doctor's quoted words are taken out. */
const leftover = (text: string, ...names: string[]) =>
  names
    .reduce((s, n) => s.replaceAll(n, " "), text)
    .replace(/“[^”]*”/g, " ")
    .replace(/\b[A-Z][A-Z0-9+.\- ]*[A-Z0-9]\b/g, " ");

test("BUG-143: the discharge instructions say the advice and the medicine notes in her language", () => {
  const note = DISCHARGE_VISIT.note;
  for (const lang of OTHER_LANGS) {
    const text = templateInstructions(note, lang, "Meenakshi", "Dr Vikram Shetty");
    assert.doesNotMatch(leftover(text, "Meenakshi", "Dr Vikram Shetty"), /[A-Za-z]{3,}/, `${lang}:\n${text}`);
    assert.deepEqual(checkFaithful(text, note, lang).problems, [], `${lang}:\n${text}`);
  }
  const ta = templateInstructions(note, "ta-IN", "Meenakshi", "Dr Vikram Shetty");
  assert.match(ta, /கெண்டைக்கால் வீங்கினாலோ மூச்சுத் திணறினாலோ உடனே மருத்துவமனைக்கு வாருங்கள்\./);
  assert.match(ta, /^TRAMADOL 50 — .*, வலி கடுமையாக இருந்தால் மட்டும்\.$/m);
  assert.match(ta, /^AMLODIPINE 5 — .*, முன்பு போலவே தொடருங்கள்\.$/m);
  const en = templateInstructions(note, "en-IN", "Meenakshi", "Dr Vikram Shetty");
  assert.match(en, /^TRAMADOL 50 — 1 tablet, only when needed, only if the pain is severe\.$/m);
  assert.deepEqual(checkFaithful(en, note, "en-IN").problems, []);
});

test("BUG-143: advice it cannot say in her language is quoted as the doctor's words, not left bare", () => {
  const note = structuredClone(DISCHARGE_VISIT.note);
  note.plan.advice = [{ ...note.plan.advice[0]!, text: "Keep the wound dry." }];
  assert.match(templateInstructions(note, "ta-IN", "M", "D"), /^மருத்துவர் சொன்னது: “Keep the wound dry\.”$/m);
  assert.match(templateInstructions(note, "hi-IN", "M", "D"), /^डॉक्टर ने कहा: “Keep the wound dry\.”$/m);
  assert.match(templateInstructions(note, "en-IN", "M", "D"), /^Keep the wound dry\.$/m);
});

test("BUG-144: tests, the referral and a next visit given only as a condition are in the instructions", () => {
  const gp = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-3")!.note;
  const en = templateInstructions(gp, "en-IN", "Meenakshi", "Dr Ananya Rao");
  assert.match(en, /^Tests to get done: HbA1c\.$/m);
  assert.match(en, /^The doctor has referred you to: Orthopaedics\.$/m);
  assert.match(en, /^Come back after the orthopaedic opinion\.$/m);
  for (const lang of OTHER_LANGS) {
    const text = templateInstructions(gp, lang, "Meenakshi", "Dr Ananya Rao");
    for (const want of ["HbA1c", "Orthopaedics", "“after the orthopaedic opinion”"])
      assert.ok(text.includes(want), `${lang} has ${want}:\n${text}`);
    assert.doesNotMatch(
      leftover(text, "Meenakshi", "Dr Ananya Rao", "HbA1c", "Orthopaedics"),
      /[A-Za-z]{3,}/,
      lang,
    );
    assert.deepEqual(checkFaithful(text, gp, lang).problems, [], `${lang}:\n${text}`);
  }
  assert.equal(
    followUpText(gp.plan.followUp, "ta-IN"),
    "மீண்டும் காட்ட வாருங்கள் — மருத்துவர் சொன்னது: “after the orthopaedic opinion”.",
  );
  assert.equal(followUpText(DISCHARGE_VISIT.note.plan.followUp, "en-IN"), "Come back after 2 weeks.");
  assert.equal(followUpText(null, "en-IN"), null);
});

test("BUG-144: numbers in the names of tests pass the faithfulness check (a translation keeps “B12”)", () => {
  const note = planNote("Paracetamol 650 two tablets twice daily for 3 days.");
  note.plan.investigations = [
    { ...structuredClone(MEENAKSHI_VISITS[2]!.note.plan.investigations[0]!), name: "Vitamin B12" },
  ];
  for (const lang of LANGUAGES.map((l) => l.code)) {
    const text = templateInstructions(note, lang, "Asha", "Dr Rao");
    assert.ok(text.includes("Vitamin B12"), lang);
    assert.deepEqual(checkFaithful(text, note, lang).problems, [], `${lang}:\n${text}`);
  }
});
