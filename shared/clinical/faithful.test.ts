import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import type { LangCode } from "../schemas/api.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { applyPatch, toPatch } from "./stage-patch.ts";
import { checkFaithful } from "./faithful.ts";
import { templateInstructions } from "../i18n/instructions.ts";
import { LANGUAGES } from "../i18n/languages.ts";
import { DEMO } from "../demo/script.ts";

function planNote(...texts: string[]): ConsultationNote {
  const ctx = { allergies: [] };
  let note = emptyNote();
  for (const t of texts)
    note = applyPatch(note, toPatch("plan", parsePlan(t), "rules", randomUUID, ctx, note), ctx).note;
  return note;
}

/** Writes ASCII digits in another script (the code point of that script's zero + the digit). */
function digitsIn(text: string, zero: number): string {
  return text.replace(/[0-9]/g, (d) => String.fromCodePoint(zero + Number(d)));
}

const demo = planNote(DEMO.plan, DEMO.fix); // the confirmed tour note: Paracetamol BD + Cetirizine at night
const langs = LANGUAGES.map((l) => l.code);

test("BUG-074: every native template for the tour note passes, with or without the language", () => {
  for (const lang of langs) {
    const text = templateInstructions(demo, lang, "Ramesh", "Dr Rao");
    assert.deepEqual(checkFaithful(text, demo, lang).problems, [], lang);
    assert.deepEqual(checkFaithful(text, demo).problems, [], `${lang} (no language given)`);
  }
});

test("BUG-074: native templates pass for every kind of schedule, in every language", () => {
  const note = planNote(
    "Pantoprazole 40 one tablet once daily before food for 2 weeks.",
    "Amoxicillin 500 one capsule three times a day after food for 5 days.",
    "Ibuprofen 400 one tablet four times a day for 3 days.",
    "Montelukast 10 one tablet at bedtime for 10 days.",
    "Paracetamol 650 one tablet SOS for fever.",
    "Metformin 500 half tablet twice daily with food for 1 month.",
    "Ondansetron 4 one tablet stat.",
  );
  assert.ok(note.plan.rx.length >= 6, note.plan.rx.map((r) => r.generic).join());
  for (const lang of langs) {
    const text = templateInstructions(note, lang, "Asha", "Dr Rao");
    assert.deepEqual(checkFaithful(text, note, lang).problems, [], `${lang}:\n${text}`);
    assert.deepEqual(checkFaithful(text, note).problems, [], `${lang} (no language given)`);
    assert.deepEqual(
      checkFaithful(text.replaceAll("\n", " "), note, lang).problems,
      [],
      `${lang} on one line`,
    );
  }
});

test("BUG-074: two medicines on one line are still checked apart", () => {
  const n = planNote(
    "Paracetamol 650 one tablet twice daily for 5 days. Cetirizine 10 one tablet at night for 3 days.",
  );
  const ok =
    "Hello Ramesh. PARACETAMOL 650 — 1 tablet, morning and night, for 5 days; CETIRIZINE 10 — 1 tablet, at night, for 3 days";
  assert.deepEqual(checkFaithful(ok, n, "en-IN").problems, []);
  const swapped = ok.replace("for 5 days", "for 3 days").replace(/for 3 days$/, "for 5 days");
  assert.equal(checkFaithful(swapped, n, "en-IN").ok, false);
});

test("BUG-074: a longer name that contains the medicine's name does not count", () => {
  const n = planNote("Cetirizine 10 one tablet at night for 5 days.");
  const en = templateInstructions(n, "en-IN", "Ramesh", "Dr Rao");
  const r = checkFaithful(en.replace("CETIRIZINE", "LEVOCETIRIZINE"), n, "en-IN");
  assert.ok(r.problems.includes("missing drug CETIRIZINE"), r.problems.join("; "));
});

test("BUG-074: the right numbers in the script's own digits pass", () => {
  const bn = templateInstructions(demo, "bn-IN", "Ramesh", "Dr Rao");
  assert.equal(checkFaithful(digitsIn(bn, 0x09e6), demo, "bn-IN").ok, true);
  const ta = templateInstructions(demo, "ta-IN", "Ramesh", "Dr Rao");
  assert.equal(checkFaithful(digitsIn(ta, 0x0be6), demo, "ta-IN").ok, true);
  // A translation may keep a sentence per line instead of line breaks.
  assert.equal(checkFaithful(digitsIn(bn, 0x09e6).replaceAll("\n", " "), demo, "bn-IN").ok, true);
});

test("BUG-074: the audit's Bengali text (3 tablets, three times a day for 1 tablet BD) fails", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily for 5 days.");
  const text = "নমস্কার Ramesh।\nPARACETAMOL 650 — ৩ টি ট্যাবলেট, দিনে তিনবার, ৫ দিন।\n— Dr Rao।";
  const r = checkFaithful(text, n, "bn-IN");
  assert.equal(r.ok, false);
  assert.ok(
    r.problems.some((p) => /dose/.test(p)),
    r.problems.join("; "),
  );
  assert.ok(
    r.problems.some((p) => /unexpected number 3/.test(p)),
    r.problems.join("; "),
  );
});

test("BUG-074: an omitted dose fails", () => {
  const hi = templateInstructions(demo, "hi-IN", "Ramesh", "Dr Rao");
  const noDose = hi.replace("PARACETAMOL 650 — 1 गोली, ", "PARACETAMOL 650 — ");
  assert.notEqual(noDose, hi);
  const r = checkFaithful(noDose, demo, "hi-IN");
  assert.equal(r.ok, false);
  assert.ok(
    r.problems.some((p) => /dose/.test(p) && /PARACETAMOL/.test(p)),
    r.problems.join("; "),
  );
});

test("BUG-074: an invented number in Tamil, Bengali or Kannada digits fails", () => {
  for (const [lang, zero] of [
    ["ta-IN", 0x0be6],
    ["bn-IN", 0x09e6],
    ["kn-IN", 0x0ce6],
  ] as [LangCode, number][]) {
    const text = templateInstructions(demo, lang, "Ramesh", "Dr Rao");
    const seven = String.fromCodePoint(zero + 7);
    const bad = text.replace(", 5 ", `, ${seven} `); // the Paracetamol duration: 5 days → 7 days
    assert.notEqual(bad, text);
    assert.equal(checkFaithful(bad, demo, lang).ok, false, lang);
  }
});

test("BUG-074: the wrong times of day fail", () => {
  const hi = templateInstructions(demo, "hi-IN", "Ramesh", "Dr Rao");
  const extra = hi.replace("सुबह और रात", "सुबह, दोपहर और रात"); // BD read as three times a day
  assert.equal(checkFaithful(extra, demo, "hi-IN").ok, false);
  const missing = hi.replace("1 गोली, सुबह और रात", "1 गोली, सुबह"); // BD read as once a day
  assert.equal(checkFaithful(missing, demo, "hi-IN").ok, false);
  const en = templateInstructions(demo, "en-IN", "Ramesh", "Dr Rao");
  assert.equal(checkFaithful(en.replace("morning and night", "morning"), demo, "en-IN").ok, false);
  assert.equal(checkFaithful(en.replace("morning and night", "morning"), demo).ok, false);
});

test("BUG-074: each medicine's numbers are checked on its own line", () => {
  const n = planNote(
    "Paracetamol 650 one tablet twice daily for 5 days. Cetirizine 10 one tablet at night for 3 days.",
  );
  const en = templateInstructions(n, "en-IN", "Ramesh", "Dr Rao");
  assert.equal(checkFaithful(en, n, "en-IN").ok, true);
  // Both durations are in the plan, but swapped between the medicines.
  const swapped = en
    .replace("for 5 days", "for #")
    .replace("for 3 days", "for 5 days")
    .replace("for #", "for 3 days");
  assert.notEqual(swapped, en);
  assert.equal(checkFaithful(swapped, n, "en-IN").ok, false);
});

test("BUG-074: number words count as numbers", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily for 5 days.");
  const words =
    "Hello Ramesh.\nPARACETAMOL 650 — one tablet, morning and night, for five days.\n— Dr Rao. If you have any doubt, ask the pharmacist or the doctor.";
  assert.equal(checkFaithful(words, n, "en-IN").ok, true);
  assert.equal(checkFaithful(words.replace("five days", "seven days"), n, "en-IN").ok, false);
});
