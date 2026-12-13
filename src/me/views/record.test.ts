import { test } from "node:test";
import assert from "node:assert/strict";
import { reportIcon } from "./record.ts";

test("record: a report's icon follows the report kinds", () => {
  assert.equal(reportIcon("X-ray report, both knees"), "xray");
  assert.equal(reportIcon("Xray right knee"), "xray");
  assert.equal(reportIcon("MRI scan, lumbar spine"), "xray");
  assert.equal(reportIcon("Complete blood count"), "flask");
  assert.equal(reportIcon("Renal function test"), "flask");
  assert.equal(reportIcon("HbA1c"), "flask");
  assert.equal(reportIcon("Prescription, Sri Lakshmi Clinic"), "pill");
  // Anything else keeps its source label's icon.
  assert.equal(reportIcon("Discharge summary: cataract surgery, right eye"), null);
  assert.equal(reportIcon(""), null);
  // Whole words only: "Scanning" a letter is not a scan, "contest" is not a test.
  assert.equal(reportIcon("Referral letter"), null);
  assert.equal(reportIcon("Contest notes"), null);
});
