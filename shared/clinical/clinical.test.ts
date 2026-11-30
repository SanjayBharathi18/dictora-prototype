import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote } from "../schemas/note.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { applyPatch, toPatch } from "./stage-patch.ts";
import { readBackText } from "./readback.ts";
import { checkFaithful } from "./faithful.ts";
import { blockingIssues } from "./gates.ts";
import { groundList } from "./ground.ts";
import { templateInstructions } from "../i18n/instructions.ts";
import { normalizeMobile, shareMessage } from "./share-message.ts";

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
  assert.equal(r.dropped, 1);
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
