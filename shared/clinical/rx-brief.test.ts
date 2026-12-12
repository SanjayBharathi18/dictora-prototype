import { test } from "node:test";
import assert from "node:assert/strict";
import type { Override, RxItem } from "../schemas/note.ts";
import { howLong, howOften, howToTake, rxBrief } from "./rx-brief.ts";

const asDirected = (field: string): Override => ({
  kind: "missing_field",
  field,
  reason: "As directed: continue as before",
  value: null,
});

function rx(over: Partial<RxItem>): RxItem {
  return {
    id: "r1",
    sourceText: "said",
    provenance: "doctor",
    flags: [],
    drugSpoken: "Paracetamol",
    generic: "Paracetamol",
    brand: null,
    formularyId: "paracetamol",
    form: "tablet",
    strength: "650 mg",
    dose: "1 tablet",
    frequency: "TDS",
    pattern: "1-1-1",
    timing: "after_food",
    route: "oral",
    durationValue: 10,
    durationUnit: "days",
    instructions: null,
    readBack: "confirmed",
    overrides: [],
    ...over,
  };
}

test("BUG-167: the last visit's line keeps how often a medicine is taken when there is no pattern", () => {
  // The knee discharge (shared/demo/knee-journey.ts), as the doctor's last-visit list says it.
  assert.deepEqual(
    rxBrief(
      rx({ generic: "Apixaban", strength: "2.5 mg", frequency: "BD", pattern: "1-0-1", durationValue: 14 }),
    ),
    ["APIXABAN", "2.5 mg", "1-0-1", "14 days"],
  );
  assert.deepEqual(
    rxBrief(
      rx({ generic: "Tramadol", strength: "50 mg", frequency: "SOS", pattern: null, durationValue: null }),
    ),
    ["TRAMADOL", "50 mg", "when needed"],
    "SOS is said once, as words",
  );
  assert.deepEqual(
    rxBrief(
      rx({
        generic: "Amlodipine",
        strength: "5 mg",
        frequency: "OD",
        pattern: "1-0-0",
        durationValue: null,
        durationUnit: null,
        overrides: [asDirected("duration")],
      }),
    ),
    ["AMLODIPINE", "5 mg", "1-0-0", "as directed"],
    "a duration the doctor accepted as missing is 'as directed' (hard rule 3)",
  );
  assert.deepEqual(
    rxBrief(rx({ generic: "Calcium + Vitamin D3", strength: null, pattern: "0-1-0", durationValue: 30 })),
    ["CALCIUM + VITAMIN D3", "0-1-0", "30 days"],
  );
});

test("how often: the pattern, else the frequency; SOS as words; OTHER says nothing", () => {
  assert.equal(howOften(rx({ frequency: "OD", pattern: null })), "OD");
  assert.equal(howOften(rx({ frequency: "HS", pattern: null })), "HS");
  assert.equal(howOften(rx({ frequency: "STAT", pattern: null })), "STAT");
  assert.equal(howOften(rx({ frequency: "BD", pattern: "1-0-1" })), "1-0-1");
  assert.equal(howOften(rx({ frequency: "SOS", pattern: "1-0-1" })), "1-0-1 when needed");
  assert.equal(howOften(rx({ frequency: "OTHER", pattern: null })), null);
  assert.equal(howOften(rx({ frequency: null, pattern: null })), null);
  assert.equal(
    howOften(rx({ frequency: null, pattern: null, overrides: [asDirected("frequency")] })),
    "as directed",
  );
});

test("how long: the duration, 'as directed' only when the doctor accepted it missing", () => {
  assert.equal(howLong(rx({ durationValue: 1, durationUnit: "days" })), "1 day");
  assert.equal(howLong(rx({ durationValue: 3, durationUnit: "months" })), "3 months");
  assert.equal(howLong(rx({ durationValue: null, durationUnit: null })), null, "an SOS row needs none");
  assert.equal(
    howLong(rx({ durationValue: null, durationUnit: null, overrides: [asDirected("dose")] })),
    null,
    "another field's override says nothing about the duration",
  );
  assert.equal(
    howLong(rx({ durationValue: 5, durationUnit: "days", overrides: [asDirected("duration")] })),
    "5 days",
    "a duration said later wins",
  );
});

test("'as directed' is said once on a line", () => {
  assert.deepEqual(
    rxBrief(
      rx({
        generic: "Metformin",
        strength: "500 mg",
        frequency: null,
        pattern: null,
        durationValue: null,
        durationUnit: null,
        overrides: [asDirected("frequency"), asDirected("duration")],
      }),
    ),
    ["METFORMIN", "500 mg", "as directed"],
  );
});

test("BUG-171: the pharmacy counter reads how to take each medicine, with its duration or 'as directed', SOS once", () => {
  // The knee discharge rows, as an order card shows them.
  assert.deepEqual(howToTake(rx({ frequency: "BD", pattern: "1-0-1", timing: null, durationValue: 14 })), [
    "1 tablet",
    "1-0-1",
    "14 days",
  ]);
  assert.deepEqual(howToTake(rx({})), ["1 tablet", "1-1-1", "after food", "10 days"]);
  assert.deepEqual(
    howToTake(rx({ frequency: "SOS", pattern: null, timing: null, durationValue: null, durationUnit: null })),
    ["1 tablet", "when needed"],
    "not 'SOS · When needed'",
  );
  assert.deepEqual(
    howToTake(
      rx({
        frequency: "OD",
        pattern: "1-0-0",
        timing: null,
        durationValue: null,
        durationUnit: null,
        overrides: [asDirected("duration")],
      }),
    ),
    ["1 tablet", "1-0-0", "as directed"],
  );
  assert.deepEqual(
    howToTake(
      rx({
        frequency: "BD",
        pattern: "1-0-1",
        timing: "after_food",
        durationValue: null,
        durationUnit: null,
        overrides: [asDirected("duration")],
      }),
    ),
    ["1 tablet", "1-0-1", "after food", "as directed"],
  );
  assert.deepEqual(howToTake(rx({ dose: null, overrides: [asDirected("dose")] })), [
    "as directed",
    "1-1-1",
    "after food",
    "10 days",
  ]);
  assert.deepEqual(
    howToTake(rx({ dose: null, frequency: "STAT", pattern: null, timing: null, durationValue: null })),
    ["STAT"],
  );
});
