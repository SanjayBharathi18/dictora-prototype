import { test } from "node:test";
import assert from "node:assert/strict";
import type { RxItem } from "../../shared/schemas/note.ts";
import { lastVisitText, repeatedRx } from "./last-visit.ts";

function rx(id: string, formularyId: string | null, over: Partial<RxItem> = {}): RxItem {
  return {
    id,
    sourceText: "said",
    provenance: "doctor",
    flags: [{ kind: "duplicate", field: null, message: "old", severity: "amber", options: [] }],
    drugSpoken: formularyId ?? "Home remedy",
    generic: formularyId,
    brand: null,
    formularyId,
    form: "tablet",
    strength: null,
    dose: "1 tablet",
    frequency: "BD",
    pattern: "1-0-1",
    timing: "after_food",
    route: "oral",
    durationValue: 5,
    durationUnit: "days",
    instructions: null,
    readBack: "confirmed",
    overrides: [{ kind: "duplicate", field: null, reason: "ok", value: "x" }],
    ...over,
  };
}

test("the last visit is read out with its diagnosis and medicines", () => {
  assert.equal(lastVisitText(null), "This is the patient's first visit.");
  const date = "2026-11-20T10:00:00.000Z";
  assert.equal(
    lastVisitText({ date, diagnosis: [], rx: ["Paracetamol 650 mg BD", "Cetirizine 10 mg HS"], rxItems: [] }),
    `Last visit on ${new Date(date).toDateString()}. Diagnosis: not recorded. Medicines: Paracetamol 650 mg BD; Cetirizine 10 mg HS.`,
  );
});

test("a repeated prescription comes in as fresh drafts, without drugs already prescribed", () => {
  let n = 0;
  const added = repeatedRx(
    [rx("now", "paracetamol")],
    [rx("a", "paracetamol"), rx("b", "cetirizine"), rx("c", "cetirizine"), rx("d", null)],
    () => `new-${++n}`,
  );
  assert.deepEqual(
    added.map((r) => [r.id, r.formularyId]),
    [
      ["new-1", "cetirizine"],
      ["new-2", null],
    ],
  );
  for (const r of added) {
    assert.equal(r.provenance, "ai");
    assert.equal(r.readBack, "pending");
    assert.deepEqual([r.flags, r.overrides], [[], []]);
  }
});
