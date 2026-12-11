import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBrief, durationDays, problemWords, sameProblem } from "./brief.ts";
import { demoRecord, hba1cReport } from "./demo-record.ts";
import { addDays } from "../time/days.ts";
import { extractLine } from "../schemas/record-extract.ts";
import type { BriefLine } from "../schemas/record.ts";

const TODAY = "2026-12-11";
const brief = (rec = demoRecord(TODAY)) =>
  buildBrief(rec, { today: TODAY, since: null, extraction: "rules" });

/** Every line carries its source (R3.2): key, label, visit or item, quote. */
function sourced(l: BriefLine) {
  assert.ok(l.sourceKey && l.label && l.quote.trim(), `${l.id} has a source`);
  assert.ok(l.visitId || l.itemId, `${l.id} points at a visit or an item`);
}

test("brief: Meenakshi's problems, medicines, allergy, results and loops, each with its source", () => {
  const b = brief();
  assert.deepEqual(
    b.problems.map((p) => p.text),
    [
      "Primary osteoarthritis of the right knee, severe",
      "Type 2 diabetes mellitus",
      "Hypertension",
      "NSAID-related gastritis (provisional)",
    ],
  );
  const oa = b.problems[0]!;
  assert.equal(oa.detail, "Noted at 3 visits, 13 Aug 2026 to 12 Oct 2026");
  assert.deepEqual(
    oa.also.map((s) => s.visitId),
    ["v-meenakshi-2", "v-meenakshi-1"],
  );
  // Medicines: October's prescriptions; the paracetamol courses have ended, pantoprazole too.
  assert.deepEqual(
    b.medicines.map((m) => m.text),
    [
      "Metformin 500 mg, 1 tablet, 1-0-1 (BD), after food, for 3 months",
      "Amlodipine 5 mg, 1 tablet, 1-0-0 (OD), for 3 months",
    ],
  );
  assert.equal(b.medicines[1]!.quote, "Amlodipine 5 once a day in the morning for 3 months");
  assert.match(b.medicines[1]!.detail!, /^As of 12 Oct 2026 · Dr Ananya Rao · course to /);
  assert.deepEqual(
    b.allergies.map((a) => [a.text, a.detail]),
    [["Sulfa drugs (rash)", "On her file"]],
  );
  assert.deepEqual(
    b.results.map((r) => r.text),
    [
      "X-ray of both knees, standing: severe osteoarthritis of the right knee.",
      "BP: 150/90 mmHg (12 Sep 2026)",
    ],
  );
  assert.deepEqual(
    b.loops.map((l) => l.kind),
    ["test", "referral", "follow_up", "stopped", "watch"],
  );
  for (const l of [...b.problems, ...b.medicines, ...b.allergies, ...b.results, ...b.loops]) sourced(l);
  assert.deepEqual(
    b.procedure && { id: b.procedure.id, side: b.procedure.side, chunk: b.procedure.source.chunkId },
    {
      id: "tkr",
      side: null,
      chunk: "v:v-meenakshi-3:ref",
    },
  );
  assert.equal(b.hiddenCount, 0);
  assert.deepEqual(b.counts, { visits: 3, items: 0 });
  assert.equal(b.demo, true);
});

test("brief: an upload adds its results and diagnoses, and closes the HbA1c loop", () => {
  const rec = demoRecord(TODAY);
  const report = hba1cReport(addDays(TODAY, -3));
  report.extract!.lines.push(
    extractLine({ id: "l2", kind: "impression", text: "Poor glycaemic control" }),
    extractLine({ id: "l3", kind: "diagnosis", text: "Diabetic peripheral neuropathy" }),
  );
  rec.items = [report];
  const b = brief(rec);
  assert.deepEqual(
    b.results.slice(0, 2).map((r) => [r.text, r.sourceKey, r.itemId]),
    [
      ["Glycated haemoglobin (HbA1c) 7.9 % (reference 4.0-5.6), high", "ai_read_upload", "item-hba1c"],
      ["Poor glycaemic control", "ai_read_upload", "item-hba1c"],
    ],
  );
  assert.equal(b.results[0]!.label, "Read by AI from your upload · not checked by a doctor");
  assert.ok(b.problems.some((p) => p.text === "Diabetic peripheral neuropathy" && p.itemId === "item-hba1c"));
  assert.ok(!b.loops.some((l) => l.kind === "test"));
});

test("brief: medicines that ended, were stopped, or were a single dose are not current", () => {
  const rec = demoRecord(TODAY);
  const v = rec.visits[0]!; // October
  const base = v.note.plan.rx[0]!;
  v.note.plan.rx.push(
    {
      ...base,
      id: "rx-stat",
      generic: "Tetanus toxoid",
      drugSpoken: "TT",
      frequency: "STAT",
      durationValue: null,
      durationUnit: null,
    },
    {
      ...base,
      id: "rx-short",
      generic: "Cetirizine",
      drugSpoken: "Cetirizine",
      durationValue: 5,
      durationUnit: "days",
    },
    {
      ...base,
      id: "rx-dicl",
      generic: "Diclofenac",
      drugSpoken: "Diclofenac",
      durationValue: 3,
      durationUnit: "months",
    },
  );
  const names = brief(rec).medicines.map((m) => m.text.split(" ")[0]);
  assert.ok(!names.includes("Tetanus"));
  assert.ok(!names.includes("Cetirizine"), "a 5-day course from October has ended");
  assert.ok(names.includes("Diclofenac"), "prescribed in October, after it was stopped in August");
  // A discharge summary's medicine line counts while its course runs.
  rec.items = [
    {
      ...hba1cReport(addDays(TODAY, -4), "item-dc"),
      title: "Discharge summary",
      extract: {
        docType: "discharge_summary",
        title: "Discharge summary",
        date: addDays(TODAY, -4),
        facility: "Banyan Tree Orthopaedic Hospital",
        author: "Dr Vikram Shetty",
        lines: [
          extractLine({
            id: "m1",
            kind: "medicine",
            text: "Tab apixaban 2.5 mg 1-0-1 x 14 days",
            medicine: {
              name: "Apixaban",
              strength: "2.5 mg",
              dose: "1 tablet",
              frequency: "1-0-1",
              duration: "14 days",
            },
          }),
        ],
      },
    },
  ];
  const withDc = brief(rec).medicines;
  assert.equal(withDc[0]!.text, "Apixaban, 2.5 mg, 1 tablet, 1-0-1, for 14 days");
  assert.equal(withDc[0]!.itemId, "item-dc");
  assert.equal(durationDays("2 weeks"), 14);
  assert.equal(durationDays("1 month"), 30);
  assert.equal(durationDays("SOS"), null);
});

test("brief: problems merge by name, not by a shared word", () => {
  const same = (a: string, b: string) => sameProblem(problemWords(a), problemWords(b));
  assert.ok(same("T2DM", "Type 2 diabetes mellitus"));
  assert.ok(same("Type 2 diabetes", "Type 2 diabetes mellitus, uncontrolled"));
  assert.ok(same("HTN", "Hypertension"));
  assert.ok(same("OA right knee", "Primary osteoarthritis of the right knee, severe"));
  assert.ok(!same("Hypertension", "Pulmonary hypertension"));
  assert.ok(!same("Osteoarthritis of the right knee", "Osteoarthritis of the left knee"));
  assert.ok(same("Ischaemic heart disease", "IHD"));

  const rec = demoRecord(TODAY);
  rec.visits[0]!.note.diagnosis.push({
    id: "dd",
    sourceText: "rule out gout",
    provenance: "doctor",
    flags: [],
    text: "Gout",
    kind: "rule_out",
  });
  assert.ok(!brief(rec).problems.some((p) => p.text === "Gout"), "a rule-out is not a problem");
});
