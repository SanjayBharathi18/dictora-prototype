import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBrief, durationDays, problemWords, sameProblem } from "./brief.ts";
import { demoRecord, hba1cReport, kneeRecord } from "./demo-record.ts";
import { DEMO_DOCS, demoExtract } from "./demo-files.ts";
import type { DemoDocKey } from "../schemas/sources.ts";
import type { RecordItem } from "./view.ts";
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
  assert.equal(
    b.results[0]!.label,
    "Read by AI from her upload · not checked by a doctor",
    "the brief is for the doctor she shares with: her upload, not “your”",
  );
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

test("brief: after surgery, one line per medicine: the latest prescription wins, whoever wrote it", () => {
  const today = "2026-12-12";
  const b = buildBrief(kneeRecord(today), { today, since: null, extraction: "rules" });
  assert.deepEqual(
    b.medicines.map((m) => m.text.split(" ")[0]),
    ["Apixaban", "Paracetamol", "Pantoprazole", "Calcium", "Tramadol", "Amlodipine", "Metformin"],
    "the discharge list, each drug once",
  );
  const metformin = b.medicines.find((m) => m.text.startsWith("Metformin"))!;
  assert.equal(metformin.visitId, "v-meenakshi-discharge", "Dr Vikram's “continue as before” stands");
  assert.deepEqual(
    metformin.also.map((s) => [s.visitId, s.quote]),
    [["v-meenakshi-3", "Metformin 500 twice a day after food for 3 months"]],
    "the GP's course it continues, still running on 5 Dec, is its other source",
  );
  const apixaban = b.medicines.find((m) => m.text.startsWith("Apixaban"))!;
  assert.deepEqual(apixaban.also, [], "a drug prescribed once has no other source");
});

test("brief: after surgery the knee replacement is done (the discharge), with the plan it carried out", () => {
  const today = "2026-12-12";
  const b = buildBrief(kneeRecord(today), { today, since: null, extraction: "rules" });
  const p = b.procedure!;
  assert.deepEqual(
    [p.id, p.side, p.status, p.source.visitId, p.source.quote, p.source.chunkId],
    [
      "tkr",
      "right",
      "done",
      "v-meenakshi-discharge",
      "Status post right total knee replacement",
      "v:v-meenakshi-discharge:dx:j-dis-dx-tkr",
    ],
  );
  assert.deepEqual(
    [p.planned?.visitId, p.planned?.date, p.planned?.quote, p.planned?.chunkId],
    [
      "v-meenakshi-tkr-plan",
      "2026-11-22",
      "I advise a right total knee replacement",
      "v:v-meenakshi-tkr-plan:adv:j-plan-advice-tkr",
    ],
  );
  // Before the discharge, the planning visit is the newest: the same procedure, planned.
  const before = kneeRecord(today);
  before.visits = before.visits.filter((v) => v.id !== "v-meenakshi-discharge");
  const planned = buildBrief(before, { today, since: null, extraction: "rules" }).procedure!;
  assert.deepEqual(
    [planned.status, planned.side, planned.source.visitId, planned.planned],
    ["planned", "right", "v-meenakshi-tkr-plan", null],
  );
});

test("brief: an end date only when the doctor gave a duration", () => {
  const today = "2026-12-12";
  const b = buildBrief(kneeRecord(today), { today, since: null, extraction: "rules" });
  const detail = (drug: string) => b.medicines.find((m) => m.text.startsWith(drug))!.detail;
  assert.equal(detail("Apixaban"), "As of 5 Dec 2026 · Dr Vikram Shetty · course to 18 Dec 2026");
  for (const drug of ["Tramadol", "Amlodipine", "Metformin"])
    assert.equal(
      detail(drug),
      "As of 5 Dec 2026 · Dr Vikram Shetty · no duration given",
      `${drug}: SOS or “continue as before”, so no end date of our own`,
    );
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

test("brief: a condition on her file does not count as a visit that noted it", () => {
  const b = brief(kneeRecord(TODAY));
  const detail = (text: string) => b.problems.find((p) => p.text === text)?.detail;
  // Written at the September and October visits; her file has them too, checked with her latest visit (the
  // discharge, 4 Dec here), which never noted them.
  assert.equal(detail("Hypertension"), "Noted at 2 visits, 12 Sep 2026 to 12 Oct 2026 · on her file");
  assert.equal(
    detail("Type 2 diabetes mellitus"),
    "Noted at 2 visits, 12 Sep 2026 to 12 Oct 2026 · on her file",
  );
  assert.equal(detail("Status post right total knee replacement"), "Noted 4 Dec 2026");
});

/** One of her ABHA (demo) papers, as the record holds it. */
function abhaPaper(key: DemoDocKey): RecordItem {
  const doc = DEMO_DOCS[key];
  const extract = demoExtract(doc, TODAY);
  return {
    id: `abha-${key}`,
    kind: doc.kind,
    title: doc.title,
    date: extract.date,
    createdAt: `${TODAY}T09:00:00.000Z`,
    source: doc.facility,
    author: doc.author,
    text: doc.body.join("\n"),
    extract,
    extractMode: "demo",
    hasFile: false,
    mime: null,
    pages: null,
    hidden: false,
    demo: true,
  };
}

test("brief: a paper's “Diagnosis:” field name is not part of the problem; its quote keeps it", () => {
  const rec = demoRecord(TODAY);
  const paper = abhaPaper("abha-cataract");
  paper.extract!.lines.push(
    extractLine({ id: "l9", kind: "diagnosis", text: "Provisional diagnosis - dry eye, left eye" }),
  );
  rec.items = [paper];
  const lines = brief(rec).problems.filter((p) => p.itemId === paper.id);
  assert.deepEqual(
    lines.map((p) => [p.text, p.quote]),
    [
      ["Age-related cataract, right eye", "Diagnosis: Age-related cataract, right eye"],
      ["dry eye, left eye (provisional)", "Provisional diagnosis - dry eye, left eye"],
    ],
  );
});
