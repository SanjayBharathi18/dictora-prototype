import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ConsultationNote, emptyNote } from "../schemas/note.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { emptyLlmVitals, parseFindings } from "../parse/findings.ts";
import { applyPatch, refreshFlags, toPatch } from "./stage-patch.ts";
import { readBackText } from "./readback.ts";
import { checkFaithful } from "./faithful.ts";
import { blockingIssues } from "./gates.ts";
import { groundList } from "./verify.ts";
import { templateInstructions } from "../i18n/instructions.ts";
import { normalizeMobile, sendLink, shareMessage } from "./share-message.ts";

function planNote(text: string, allergies: string[] = []) {
  const ctx = { allergies };
  const base = emptyNote();
  return applyPatch(base, toPatch("plan", parsePlan(text), "rules", randomUUID, ctx, base), ctx).note;
}

test("allergy: amoxicillin flagged red for penicillin allergy", () => {
  const n = planNote("Amoxicillin 500 one capsule three times a day for 5 days", ["penicillin"]);
  const f = n.plan.rx[0]!.flags.find((x) => x.kind === "allergy");
  assert.equal(f?.severity, "red");
});

test("sound-alike: clonazepam flagged", () => {
  const n = planNote("Clonazepam 0.5 one tablet at bedtime for 2 weeks");
  assert.ok(n.plan.rx[0]!.flags.some((f) => f.kind === "sound_alike" && f.options.includes("Clonidine")));
});

test("SOS needs no duration; topical needs no dose", () => {
  const sos = planNote("Tab Dolo 650 one tablet SOS for fever");
  assert.equal(sos.plan.rx[0]!.flags.filter((f) => f.kind === "missing_field").length, 0);
  const gel = planNote("Diclofenac gel apply three times a day for 5 days");
  assert.ok(!gel.plan.rx[0]!.flags.some((f) => f.field === "dose"));
});

test("read-back sentence is exact", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily after food for 5 days");
  assert.equal(
    readBackText(n.plan.rx[0]!, 0),
    "Medicine 1. PARACETAMOL 650 milligram. One tablet. Twice daily, morning and night. After food. For 5 days. Is that correct?",
  );
});

test("read-back asks for a missing field", () => {
  const n = planNote("Cetirizine 10 at night");
  assert.match(readBackText(n.plan.rx[0]!, 0), /^Dose is not mentioned for CETIRIZINE/);
});

test("faithfulness check rejects invented numbers and missing drugs", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily after food for 5 days. Review after 5 days.");
  const good = templateInstructions(n, "hi-IN", "Ramesh", "Dr Rao");
  assert.equal(checkFaithful(good, n).ok, true);
  assert.equal(checkFaithful(good.replace("5 दिन तक", "7 दिन तक"), n).ok, false);
  assert.equal(checkFaithful("नमस्ते", n).ok, false);
});

test("confirm gates: missing field and pending read-back block", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily for 5 days. Cetirizine 10 at night.");
  const kinds = blockingIssues(n).map((b) => b.kind);
  assert.ok(kinds.includes("missing_field"));
  assert.ok(kinds.includes("readback_pending"));
  for (const r of n.plan.rx) r.readBack = "confirmed";
  n.plan.rx = n.plan.rx.filter((r) => r.generic === "Paracetamol");
  assert.equal(blockingIssues(n).length, 0);
});

test("grounding drops invented items", () => {
  const r = groundList(
    [{ sourceText: "paracetamol 650 twice daily" }, { sourceText: "azithromycin 500 once daily" }],
    "Paracetamol 650 twice daily",
  );
  assert.equal(r.kept.length, 1);
  assert.equal(r.dropped.length, 1);
});

test("share message: instructions, English schedule, link, banner", () => {
  const note = planNote("Paracetamol 650 one tablet twice daily after food for 5 days. Review after 5 days.");
  const msg = shareMessage({
    note,
    patientName: "Lakshmi",
    clinic: "City District Hospital",
    doctor: "Dr Ananya Rao",
    date: "30/11/2026",
    instructions: "லட்சுமி, பாராசிட்டமால் 650...",
    shareUrl: "https://example.test/patient/?code=AB12",
  });
  assert.match(msg, /^City District Hospital · Dr Ananya Rao/);
  assert.match(msg, /லட்சுமி/);
  assert.match(msg, /1\. PARACETAMOL 650 mg · 1 tablet — 1-0-1 \(BD\), After food, 5 days/);
  assert.match(msg, /Follow-up: after 5 days/);
  assert.match(msg, /Listen again: https:\/\/example\.test/);
  assert.match(msg, /Doctor-verified record/);
});

test("mobile numbers normalise to 10 digits", () => {
  assert.equal(normalizeMobile("+91 98450-12345"), "9845012345");
  assert.equal(normalizeMobile("098450 12345"), "9845012345");
  assert.equal(normalizeMobile("12345"), null);
});

test("BUG-054: send links fill the message in; iOS reads the SMS body after &", () => {
  const msg = "बुखार की दवा\nMedicines: 1. PARACETAMOL & rest";
  const text = encodeURIComponent(msg);
  assert.equal(sendLink("whatsapp", "9845012345", msg), `https://wa.me/919845012345?text=${text}`);
  assert.equal(sendLink("sms", "9845012345", msg), `sms:+919845012345?body=${text}`);
  assert.equal(sendLink("sms", "9845012345", msg, true), `sms:+919845012345&body=${text}`);
  // The text survives the round trip, "&" included.
  assert.equal(new URL(sendLink("whatsapp", "9845012345", msg)).searchParams.get("text"), msg);
});

test("BUG-030: a medicine added after 'skip read-back' still blocks confirm", () => {
  const n = planNote("Paracetamol 650 one tablet twice daily for 5 days.");
  // What "Skip read-back" does: the rows present now are skipped.
  n.readBackSkipped = true;
  for (const r of n.plan.rx) if (r.readBack === "pending") r.readBack = "skipped";
  assert.equal(blockingIssues(n).length, 0);
  const ctx = { allergies: [] };
  const later = applyPatch(
    n,
    toPatch("plan", parsePlan("Cetirizine 10 one tablet at night for 5 days."), "rules", randomUUID, ctx, n),
    ctx,
  ).note;
  const pending = blockingIssues(later).filter((b) => b.kind === "readback_pending");
  assert.equal(pending.length, 1);
  assert.match(pending[0]!.message, /cetirizine/i);
});

test("BUG-008: an empty note cannot be confirmed", () => {
  const empty = blockingIssues(emptyNote());
  assert.deepEqual(
    empty.map((b) => b.kind),
    ["empty_note"],
  );
  const withAdvice = planNote("Warm saline gargles.");
  assert.ok(!blockingIssues(withAdvice).some((b) => b.kind === "empty_note"));
});

test("BUG-068: penicillins outside the hospital list get the red allergy flag", () => {
  for (const line of [
    "Tab Penicillin V 250 one tablet four times a day for 5 days",
    "Tab Cloxacillin 500 one tablet four times a day for 5 days",
  ]) {
    const n = planNote(line, ["Penicillin"]);
    assert.equal(n.plan.rx.length, 1, line);
    const f = n.plan.rx[0]!.flags.find((x) => x.kind === "allergy");
    assert.equal(f?.severity, "red", line);
  }
});

test("BUG-069: an allergy mentioned today flags the drug, labelled 'mentioned today'", () => {
  const ctx = { allergies: [] };
  const base = emptyNote();
  base.mentioned.allergies = ["sulfa"];
  const patch = toPatch(
    "plan",
    parsePlan("Tab Septran DS one tablet twice daily for 5 days"),
    "rules",
    randomUUID,
    ctx,
    base,
  );
  const n = applyPatch(base, patch, ctx).note;
  const f = n.plan.rx[0]!.flags.find((x) => x.kind === "allergy");
  assert.equal(f?.severity, "red");
  assert.match(f!.message, /mentioned today/);
});

test("BUG-070: an override silences only the flag it was given for", () => {
  const n = planNote("Amoxicillin 500 one capsule three times a day for 5 days", ["penicillin"]);
  const rx = n.plan.rx[0]!;
  const flag = rx.flags.find((x) => x.kind === "allergy")!;
  rx.overrides.push({ kind: "allergy", field: "drug", reason: "tolerated before", value: flag.key! });
  const ctx = { allergies: ["penicillin"] };
  assert.ok(!refreshFlags(n, ctx).plan.rx[0]!.flags.some((x) => x.kind === "allergy"));
  // The same row now holds Augmentin: the amoxicillin override must not hide its allergy flag.
  rx.generic = "Amoxicillin + Clavulanate";
  rx.formularyId = "amoxicillin-clavulanate";
  rx.drugSpoken = "Augmentin";
  assert.ok(refreshFlags(n, ctx).plan.rx[0]!.flags.some((x) => x.kind === "allergy"));
  // An old override without a value never hides an allergy flag.
  rx.overrides = [{ kind: "allergy", field: "drug", reason: "old draft", value: null }];
  assert.ok(refreshFlags(n, ctx).plan.rx[0]!.flags.some((x) => x.kind === "allergy"));
});

test("BUG-079: decimal vitals from the LLM are rounded, so the note still saves", () => {
  const ctx = { allergies: [] };
  const base = emptyNote();
  const raw = {
    vitals: { ...emptyLlmVitals(), bpSystolic: 128.6, bpDiastolic: 81.2, pulse: 88.4, spo2: 97.5 },
    exam: [],
    notes: null,
  };
  raw.vitals.respRate = 18.7;
  raw.vitals.tempValue = 99.46;
  raw.vitals.tempUnit = "F";
  raw.vitals.weightKg = 72.5;
  const n = applyPatch(base, toPatch("findings", raw, "ai", randomUUID, ctx, base), ctx).note;
  const v = n.findings.vitals;
  assert.deepEqual(
    [v.bpSystolic, v.bpDiastolic, v.pulse, v.spo2, v.respRate, v.tempValue, v.weightKg],
    [129, 81, 88, 98, 19, 99.5, 72.5],
  );
  assert.ok(ConsultationNote.safeParse(n).success, "the note must pass the schema that PUT /note uses");
});

test("BUG-072: vitals keep the provenance of the dictation that filled them", () => {
  const ctx = { allergies: [] };
  const base = emptyNote();
  const raw = parseFindings("BP 130 by 80, pulse 92");
  assert.equal(raw.exam.length, 0, "the old code fell back to 'ai' when there was no exam finding");
  const rules = applyPatch(base, toPatch("findings", raw, "rules", randomUUID, ctx, base), ctx).note;
  assert.equal(rules.findings.vitalsProvenance, "rules");
  const demo = applyPatch(base, toPatch("findings", raw, "scripted", randomUUID, ctx, base), ctx).note;
  assert.equal(demo.findings.vitalsProvenance, "scripted");
});
