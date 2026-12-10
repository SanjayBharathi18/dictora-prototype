import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { parsePlan } from "../parse/plan-router.ts";
import { applyPatch, toPatch } from "./stage-patch.ts";
import { amountText, durationLabel } from "./readback.ts";
import { shareMessage } from "./share-message.ts";
import { templateInstructions } from "../i18n/instructions.ts";

function planNote(...texts: string[]): ConsultationNote {
  const ctx = { allergies: [] };
  let note = emptyNote();
  for (const t of texts)
    note = applyPatch(note, toPatch("plan", parsePlan(t), "rules", randomUUID, ctx, note), ctx).note;
  return note;
}

test("BUG-116: one day, week or month is singular; a missing unit leaves the bare number", () => {
  assert.equal(amountText(1, "months"), "1 month");
  assert.equal(amountText(1, "days"), "1 day");
  assert.equal(amountText(5, "weeks"), "5 weeks");
  assert.equal(amountText(5, null), "5");
});

test("BUG-116: the patient's English sheet and the WhatsApp message say 1 month and 1 week", () => {
  const note = planNote(
    "Metformin 500 one tablet twice a day after food for 1 month.",
    "Review after 1 week.",
  );
  assert.equal(durationLabel(note.plan.rx[0]!), "1 month");
  assert.equal(note.plan.followUp?.afterValue, 1);

  const en = templateInstructions(note, "en-IN", "Ramesh", "Dr Rao");
  assert.match(en, /for 1 month\./);
  assert.match(en, /Come back after 1 week\./);
  assert.doesNotMatch(en, /\b1 (days|weeks|months)\b/);

  const msg = shareMessage({
    note,
    patientName: "Ramesh Kumar",
    clinic: "Clinic",
    doctor: "Dr Rao",
    date: "2026-12-09",
    instructions: null,
    shareUrl: null,
  });
  assert.match(msg, /Follow-up: after 1 week/);
  assert.doesNotMatch(msg, /\b1 (days|weeks|months)\b/);
});
