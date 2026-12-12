import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNote, type Vitals } from "../../../shared/schemas/note.ts";
import { vitalsParts } from "./vitals.ts";

const vitals = (v: Partial<Vitals>): Vitals => ({ ...emptyNote().findings.vitals, ...v });

test("vitals show in a fixed order with their units; unsaid ones are left out", () => {
  assert.deepEqual(
    vitalsParts(vitals({ spo2: 97, bpSystolic: 140, bpDiastolic: 90, tempValue: 100.2, pulse: 88 })),
    ["BP 140/90 mmHg", "Pulse 88 /min", "Temp 100.2 °F", "SpO2 97 %"],
  );
  assert.deepEqual(vitalsParts(vitals({})), []);
});

test("a BP without its lower number shows a dash; a temperature keeps its own unit", () => {
  assert.deepEqual(vitalsParts(vitals({ bpSystolic: 150, tempValue: 38.5, tempUnit: "C" })), [
    "BP 150/— mmHg",
    "Temp 38.5 °C",
  ]);
  assert.deepEqual(vitalsParts(vitals({ respRate: 18, weightKg: 62.5, sugarMgDl: 210 })), [
    "RR 18 /min",
    "Weight 62.5 kg",
    "Sugar 210 mg/dL",
  ]);
});
