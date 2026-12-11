import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import { RecordExtract } from "../schemas/record-extract.ts";
import { DemoDocKey } from "../schemas/sources.ts";
import {
  ABHA_DOCS,
  abhaItemId,
  DEMO_DOCS,
  DEMO_PICKER,
  demoDate,
  demoDocSvg,
  demoExtract,
  MEENAKSHI_DEMO_ITEMS,
  paperDate,
  patientLine,
  sampleRendering,
  wrap,
} from "./demo-files.ts";
import { shiftDate } from "./sources.ts";

const TODAY = "2026-12-11";

test("every demo document is a valid extract, and every line is printed on the paper", () => {
  assert.deepEqual(Object.keys(DEMO_DOCS).sort(), [...DemoDocKey.options].sort());
  for (const doc of Object.values(DEMO_DOCS)) {
    const x = demoExtract(doc, TODAY);
    assert.ok(RecordExtract.safeParse(x).success, doc.key);
    assert.equal(new Set(x.lines.map((l) => l.id)).size, x.lines.length, `${doc.key}: unique ids`);
    for (const l of x.lines) {
      assert.equal(l.page, 1);
      assert.equal(l.sourceText, null, "uploads quote no spoken words");
      assert.ok(
        doc.body.some((p) => p.includes(l.text)),
        `${doc.key}: "${l.text}" is not printed`,
      );
    }
  }
});

test("her X-ray report follows the September visit that ordered it, with the right-knee KL IV line", () => {
  const sep = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-2")!;
  const x = demoExtract(DEMO_DOCS["xray-knees"], TODAY);
  assert.equal(x.date, shiftDate(shiftDate(TODAY, -sep.daysAgo), 3));
  assert.ok(x.date! < shiftDate(TODAY, -60), "before the October visit that reads it");
  assert.equal(x.docType, "imaging_report");
  const right = x.lines.find((l) => l.kind === "impression" && l.side === "right")!;
  assert.equal(right.test, "X-ray knees");
  assert.match(
    right.text,
    /Severe tricompartmental osteoarthritis, right knee \(Kellgren-Lawrence grade IV\)/,
  );
  const left = x.lines.find((l) => l.kind === "impression" && l.side === "left")!;
  assert.match(left.text, /left knee \(KL grade II-III\)/);
});

test("the old prescription shows diclofenac 50 mg BD from 2025; ABHA records are from 2019 and 2024", () => {
  const rx = demoExtract(DEMO_DOCS["old-prescription"], TODAY);
  assert.match(rx.date!, /^2025-/);
  const med = rx.lines.find((l) => l.kind === "medicine")!;
  assert.deepEqual(
    [med.medicine?.name, med.medicine?.strength, med.medicine?.frequency],
    ["Diclofenac", "50 mg", "BD"],
  );
  const eye = demoExtract(DEMO_DOCS["abha-cataract"], TODAY);
  assert.match(eye.date!, /^2019-/);
  assert.ok(
    eye.lines.some((l) => l.kind === "procedure" && /Phacoemulsification.*IOL.*right eye/.test(l.text)),
  );
  const renal = demoExtract(DEMO_DOCS["abha-renal"], TODAY);
  assert.match(renal.date!, /^2024-/);
  const creat = renal.lines.find((l) => l.test === "Serum creatinine")!;
  assert.deepEqual([creat.value, creat.unit], ["0.9", "mg/dL"]);
  assert.deepEqual([...ABHA_DOCS], ["abha-cataract", "abha-renal"]);
  assert.ok(ABHA_DOCS.every((k) => DEMO_DOCS[k].kind === "abha"));
  assert.ok(DEMO_PICKER.every((k) => DEMO_DOCS[k].kind === "upload"));
  assert.deepEqual(
    MEENAKSHI_DEMO_ITEMS.map((x) => x.key),
    ["xray-knees", "old-prescription"],
  );
  assert.equal(abhaItemId("abha-renal", "p-1"), "abha-renal-p-1");
  assert.equal(demoDate(DEMO_DOCS["cbc-report"], TODAY), "2026-11-28");
});

test("a rendering is text on paper, says it is fictional, and escapes what it prints", () => {
  const doc = { ...DEMO_DOCS["cbc-report"], facility: 'Lab <A & B> "x"' };
  const svg = demoDocSvg(doc, { date: "2026-11-28", patient: "Ravi <script>" });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /DEMO · fictional/);
  assert.match(svg, /Not a real report/);
  assert.match(svg, /Lab &lt;A &amp; B&gt; &quot;x&quot;/);
  assert.match(svg, /Patient: Ravi &lt;script&gt;/);
  assert.match(svg, /Date: 28 Nov 2026/);
  assert.doesNotMatch(svg, /<script|<image|<path/);
  for (const line of DEMO_DOCS["cbc-report"].body) assert.ok(svg.includes(line.replace(/&/g, "&amp;")), line);
});

test("the committed renderings in src/public/demo-docs/ are the generator's output", () => {
  const dir = fileURLToPath(new URL("../../src/public/demo-docs/", import.meta.url));
  for (const key of DemoDocKey.options) {
    const file = readFileSync(join(dir, `${key}.svg`), "utf8");
    // Regenerate with: node --input-type=module -e (import demo-files.ts, write sampleRendering(key) per key)
    assert.equal(file, sampleRendering(key), `${key}.svg is out of date`);
  }
});

test("helpers: paper dates, wrapping, the patient's age on the paper's date", () => {
  assert.equal(paperDate("2019-03-15"), "15 Mar 2019");
  assert.deepEqual(wrap("one two three four", 9), ["one two", "three", "four"]);
  assert.deepEqual(wrap("", 9), [""]);
  assert.equal(
    patientLine({ name: "Meenakshi", ageYears: 72, sex: "F" }, "2019-03-15", "2026-12-11"),
    "Meenakshi, 65 F",
  );
  assert.equal(patientLine({ name: "Ravi", ageYears: null, sex: null }, "2019-03-15", "2026-12-11"), "Ravi");
});
