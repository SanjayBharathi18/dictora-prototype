import { test } from "node:test";
import assert from "node:assert/strict";
import { sameTest, testKey, testKeysIn } from "./test-names.ts";

test("test names: one key for the ways a test is written", () => {
  for (const name of [
    "HbA1c",
    "Hb A1c",
    "HBA1C",
    "A1c",
    "Glycated haemoglobin (HbA1c)",
    "glycosylated hemoglobin",
  ])
    assert.equal(testKey(name), "hba1c", name);
  assert.equal(testKey("Haemoglobin"), "hb");
  assert.equal(testKey("Complete blood count"), "cbc");
  assert.equal(testKey("CBC"), "cbc");
  assert.equal(testKey("Lipid profile"), "lipid");
  assert.equal(testKey("Fasting blood sugar"), "fbs");
  assert.equal(testKey("PPBS"), "ppbs");
  assert.equal(testKey("Kidney function test"), "rft");
  assert.equal(testKey("Serum creatinine"), "creatinine");
  assert.equal(testKey("TSH"), "thyroid");
  assert.equal(testKey("Urine routine"), "urine");
  assert.equal(testKey("ECG"), "ecg");
  assert.equal(testKey("2D Echo"), "echo");
  assert.equal(testKey("Vitamin D3"), "vitamin_d");
  assert.equal(testKey("Physiotherapy"), null);
});

test("test names: imaging keeps the body part", () => {
  assert.equal(testKey("X-ray of both knees"), "xray:knee");
  assert.equal(testKey("X-ray both knees AP and lateral (standing)"), "xray:knee");
  assert.equal(testKey("Xray chest PA view"), "xray:chest");
  assert.equal(testKey("CXR"), "xray:chest");
  assert.equal(testKey("MRI right knee"), "mri:knee");
  assert.equal(testKey("USG abdomen"), "usg:abdomen");
  assert.equal(testKey("X-ray"), "xray");
  assert.deepEqual(testKeysIn("X-ray of both knees, standing: severe osteoarthritis of the right knee."), [
    "xray:knee",
  ]);
  assert.deepEqual(testKeysIn("HbA1c 7.9 %, FBS 142, lipid profile normal"), ["hba1c", "lipid", "fbs"]);
});

test("test names: a later result matches its order", () => {
  assert.ok(sameTest("HbA1c", "Glycated haemoglobin (HbA1c) 7.9 %"));
  assert.ok(sameTest("X-ray of both knees", "X-ray both knees AP and lateral: severe OA right knee"));
  assert.ok(!sameTest("X-ray of both knees", "X-ray chest PA: normal"));
  assert.ok(!sameTest("HbA1c", "Haemoglobin 11.2 g/dL"), "Hb is not HbA1c");
  assert.ok(!sameTest("Haemoglobin", "HbA1c 7.9 %"), "and HbA1c is not Hb");
  // An unknown test matches by its own words.
  assert.ok(sameTest("Nerve conduction study", "Nerve conduction study: normal"));
  assert.ok(!sameTest("Nerve conduction study", "EMG normal"));
});
