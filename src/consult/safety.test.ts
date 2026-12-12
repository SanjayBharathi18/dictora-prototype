import { test } from "node:test";
import assert from "node:assert/strict";
import type { Flag, RxItem } from "../../shared/schemas/note.ts";
import { answerFlag, fixesDrug } from "./safety.ts";

function rx(over: Partial<RxItem> = {}): RxItem {
  return {
    id: "r1",
    sourceText: "said",
    provenance: "ai",
    flags: [],
    drugSpoken: "Hydroxyzine",
    generic: "Hydroxyzine",
    brand: null,
    formularyId: "hydroxyzine",
    form: "tablet",
    strength: "25 mg",
    dose: "1 tablet",
    frequency: "HS",
    pattern: "0-0-1",
    timing: null,
    route: "oral",
    durationValue: 5,
    durationUnit: "days",
    instructions: null,
    readBack: "confirmed",
    overrides: [],
    ...over,
  };
}

function flag(kind: Flag["kind"], field: string | null = null, key?: string): Flag {
  return { kind, field, message: "check", severity: "amber", options: [], ...(key ? { key } : {}) };
}

test("sound-alike and formulary flags are answered with a drug; keep and the rest are overrides", () => {
  assert.equal(fixesDrug(flag("sound_alike"), "Hydralazine"), true);
  assert.equal(fixesDrug(flag("not_in_formulary"), "Paracetamol"), true);
  assert.equal(fixesDrug(flag("not_in_formulary"), "keep"), false);
  assert.equal(fixesDrug(flag("allergy"), "override"), false);
  assert.equal(fixesDrug(flag("missing_field", "dose"), "as directed"), false);
});

test("choosing the other sound-alike drug moves the row to it and drops the old overrides (BUG-070)", () => {
  const r = rx({ overrides: [{ kind: "duplicate", field: null, reason: "ok", value: "x" }] });
  assert.equal(answerFlag(r, flag("sound_alike", "drug"), "Hydralazine", ""), "drug");
  assert.equal(r.generic, "Hydralazine");
  assert.equal(r.formularyId, "hydralazine");
  assert.equal(r.drugSpoken, "Hydralazine");
  assert.equal(r.readBack, "pending");
  assert.deepEqual(r.overrides, [
    {
      kind: "sound_alike",
      field: "drug",
      reason: "Doctor confirmed Hydralazine",
      value: "sound_alike:drug:hydralazine",
    },
  ]);
});

test("confirming the drug as heard changes nothing but records the check", () => {
  const r = rx();
  assert.equal(answerFlag(r, flag("sound_alike", "drug"), "Hydroxyzine", ""), null);
  assert.equal(r.generic, "Hydroxyzine");
  assert.equal(r.readBack, "confirmed");
  assert.equal(r.overrides[0]?.reason, "Doctor confirmed Hydroxyzine");
});

test("a formulary pick fills the form and route it implies", () => {
  const r = rx({ drugSpoken: "Hydralazin", generic: null, formularyId: null, form: null, route: null });
  assert.equal(answerFlag(r, flag("not_in_formulary", "drug"), "Hydralazine", ""), "drug");
  assert.deepEqual([r.generic, r.form, r.route], ["Hydralazine", "tablet", "oral"]);
});

test("an allergy override keeps the doctor's reason against the flag's key", () => {
  const r = rx();
  const allergy = flag("allergy", null, "allergy:penicillin:hydroxyzine");
  assert.equal(answerFlag(r, allergy, "override", "Tolerated it last year"), "override");
  assert.deepEqual(r.overrides, [
    {
      kind: "allergy",
      field: null,
      reason: "Tolerated it last year",
      value: "allergy:penicillin:hydroxyzine",
    },
  ]);
});

test("'as directed' accepts a missing field and says so in the instructions", () => {
  const r = rx({ dose: null, instructions: "after food" });
  assert.equal(answerFlag(r, flag("missing_field", "dose"), "as directed", ""), "override");
  assert.equal(r.overrides[0]?.value, "missing_field:dose:hydroxyzine");
  assert.equal(r.overrides[0]?.reason, "as directed");
  assert.equal(r.instructions, "after food; dose as directed");
});
