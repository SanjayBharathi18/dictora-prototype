import { test } from "node:test";
import assert from "node:assert/strict";
import { extractLine, parseExtract, RecordExtract } from "./record-extract.ts";

const xray: RecordExtract = {
  docType: "imaging_report",
  title: "X-ray report, both knees",
  date: "2026-10-03",
  facility: "Demo diagnostics",
  author: null,
  lines: [
    extractLine({
      id: "l1",
      kind: "impression",
      text: "Severe tricompartmental osteoarthritis, right knee (Kellgren-Lawrence grade IV)",
      test: "X-ray both knees",
      side: "right",
    }),
  ],
};

test("an extract round-trips through record_item.extract_json", () => {
  assert.deepEqual(parseExtract(JSON.stringify(xray)), xray);
});

test("anything that isn't a valid extract reads as absent, never as a crash", () => {
  assert.equal(parseExtract(null), null);
  assert.equal(parseExtract("{not json"), null);
  assert.equal(parseExtract(JSON.stringify({ ...xray, docType: "x" })), null);
  assert.equal(parseExtract(JSON.stringify({ ...xray, date: "03/10/2026" })), null);
});
