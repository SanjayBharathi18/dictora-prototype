import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote, type RxItem } from "../../shared/schemas/note.ts";
import { removeItem, setRxField } from "./edits.ts";

const base = { sourceText: "said", provenance: "rules" as const, flags: [] };

function rx(over: Partial<RxItem> = {}): RxItem {
  return {
    ...base,
    id: "r1",
    drugSpoken: "Paracetamol",
    generic: "Paracetamol",
    brand: null,
    formularyId: "paracetamol",
    form: "tablet",
    strength: "650 mg",
    dose: null,
    frequency: null,
    pattern: null,
    timing: null,
    route: "oral",
    durationValue: null,
    durationUnit: null,
    instructions: null,
    readBack: "pending",
    overrides: [],
    ...over,
  };
}

test("a deleted item leaves its section; follow-up and referral are cleared", () => {
  const n = emptyNote();
  n.diagnosis.push(
    { ...base, id: "d1", text: "Acute pharyngitis", kind: "provisional" },
    { ...base, id: "d2", text: "Rule out strep throat", kind: "rule_out" },
  );
  n.plan.rx.push(rx());
  n.plan.advice.push({ ...base, id: "a1", text: "Warm saline gargles" });
  n.plan.followUp = { ...base, id: "f1", afterValue: 5, afterUnit: "days", condition: null };
  removeItem(n, "diagnosis", "d1");
  removeItem(n, "rx", "r1");
  removeItem(n, "advice", "gone");
  removeItem(n, "followUp", "f1");
  assert.deepEqual(
    n.diagnosis.map((d) => d.id),
    ["d2"],
  );
  assert.deepEqual(n.plan.rx, []);
  assert.equal(n.plan.advice.length, 1);
  assert.equal(n.plan.followUp, null);
});

test("the pattern cell takes 1-0-1 or a frequency, and keeps the two in step", () => {
  const r = rx();
  setRxField(r, "pattern", "1-0-1");
  assert.deepEqual([r.pattern, r.frequency], ["1-0-1", "BD"]);
  setRxField(r, "pattern", "1 - 1 - 1 - 1");
  assert.deepEqual([r.pattern, r.frequency], ["1-1-1-1", "QID"]);
  setRxField(r, "pattern", "twice a day");
  assert.deepEqual([r.pattern, r.frequency], ["1-0-1", "BD"]);
  setRxField(r, "pattern", "TDS");
  assert.deepEqual([r.pattern, r.frequency], ["1-1-1", "TDS"]);
  setRxField(r, "pattern", "");
  assert.deepEqual([r.pattern, r.frequency], [null, null]);
});

test("timing and duration take plain words; an empty cell is cleared", () => {
  const r = rx({ timing: "after_food", durationValue: 5, durationUnit: "days" });
  const timing = (v: string) => (setRxField(r, "timing", v), r.timing);
  assert.equal(timing("before food"), "before_food");
  assert.equal(timing("khali pet"), "empty_stomach");
  assert.equal(timing("with milk"), "with_food");
  assert.equal(timing("at night"), "bedtime");
  assert.equal(timing("whenever"), "any");
  assert.equal(timing(""), null);
  const duration = (v: string) => (setRxField(r, "duration", v), [r.durationValue, r.durationUnit]);
  assert.deepEqual(duration("2 weeks"), [2, "weeks"]);
  assert.deepEqual(duration("1 month"), [1, "months"]);
  assert.deepEqual(duration("10"), [10, "days"]);
  assert.deepEqual(duration("as needed"), [null, null]);
});

test("strength and dose are kept as said; empty means not given", () => {
  const r = rx();
  setRxField(r, "dose", "1 tablet");
  setRxField(r, "strength", "");
  assert.equal(r.dose, "1 tablet");
  assert.equal(r.strength, null);
});
