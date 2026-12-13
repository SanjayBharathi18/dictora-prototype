import { test } from "node:test";
import assert from "node:assert/strict";
import { chunksFor, extractLineText, pieces, rxText } from "./chunks.ts";
import { demoRecord, hba1cReport } from "./demo-record.ts";
import { extractLine } from "../schemas/record-extract.ts";

const TODAY = "2026-12-11";

test("chunks: every note field, prescription row and transcript line, with its label", () => {
  const rec = demoRecord(TODAY);
  const chunks = chunksFor(rec);
  const ids = new Set(chunks.map((c) => c.id));
  assert.equal(ids.size, chunks.length, "ids are unique");
  assert.ok(chunks.every((c) => c.text.trim() && c.label && c.date && c.visitId));

  const advice = chunks.find((c) => c.id === "v:v-meenakshi-1:adv:m1-advice-diclofenac")!;
  assert.equal(advice.kind, "advice");
  assert.equal(advice.sourceKey, "doctor_confirmed");
  assert.equal(advice.label, "Doctor-confirmed · Dr Ananya Rao · 13 Aug 2026");
  assert.equal(advice.date, "2026-08-13");
  assert.match(advice.text, /^Advice: Stop diclofenac: it caused the stomach burning\./);
  assert.match(advice.text, /Said: "Please stop the diclofenac; it is causing the stomach burning"/);

  const rx = chunks.find((c) => c.id === "v:v-meenakshi-3:rx:m3-rx-amlodipine")!;
  assert.equal(rx.kind, "medicine");
  assert.match(rx.text, /^Medicine: Amlodipine 5 mg, 1 tablet, 1-0-0 \(OD\), for 3 months\./);

  const dx = chunks.find((c) => c.id === "v:v-meenakshi-1:dx:m1-dx-gastritis")!;
  assert.equal(dx.text, "Diagnosis (provisional): NSAID-related gastritis.");
  assert.ok(chunks.some((c) => c.id === "v:v-meenakshi-3:inv:m3-inv-hba1c" && /HbA1c/.test(c.text)));
  assert.ok(chunks.some((c) => c.id === "v:v-meenakshi-3:ref" && /Orthopaedics/.test(c.text)));
  assert.ok(chunks.some((c) => c.id === "v:v-meenakshi-2:vitals" && c.text === "Vitals: BP 150/90 mmHg."));
  assert.ok(chunks.some((c) => c.id === "v:v-meenakshi-1:mentioned" && /Diclofenac/.test(c.text)));

  // Transcript lines: their own label, the English and the words as said.
  const said = chunks.find((c) => c.id === "v:v-meenakshi-1:t:4")!;
  assert.equal(said.sourceKey, "transcript");
  assert.equal(said.label, "What was said in the visit · Dr Ananya Rao · 13 Aug 2026");
  assert.match(said.text, /^Patient: I bought diclofenac tablets/);
  assert.match(said.text, /டைக்ளோஃபெனாக்/);
  const doctorLine = chunks.find((c) => c.id === "v:v-meenakshi-1:t:1")!;
  assert.equal(doctorLine.text, "Doctor: Good morning, Meenakshi amma. What is the trouble?");
});

test("chunks: record items as text pieces and extracted lines, with the item's label", () => {
  const rec = demoRecord(TODAY);
  rec.items = [hba1cReport("2026-11-20")];
  const lines = chunksFor(rec).filter((c) => c.itemId === "item-hba1c");
  assert.equal(lines.length, 1);
  assert.equal(lines[0]!.id, "i:item-hba1c:l1");
  assert.equal(lines[0]!.sourceKey, "ai_read_upload");
  assert.equal(lines[0]!.label, "Read by AI from your upload · not checked by a doctor");
  assert.equal(
    chunksFor(rec, "en-IN", "doctor").find((c) => c.itemId === "item-hba1c")!.label,
    "Read by AI from her upload · not checked by a doctor",
    "the doctor she shares with asks her record: her upload",
  );
  assert.equal(lines[0]!.text, "Glycated haemoglobin (HbA1c) 7.9 % (reference 4.0-5.6), high");

  // A note with text and no extract: the title leads the first piece.
  rec.items = [
    {
      ...hba1cReport("2026-11-21", "item-note"),
      kind: "guest_note",
      title: "Note by Dr Anitha Rao",
      source: "City Clinic",
      author: "Dr Anitha Rao",
      extract: null,
      text: "Knee aspirated. Fluid clear.",
    },
  ];
  const note = chunksFor(rec).filter((c) => c.itemId === "item-note");
  assert.deepEqual(
    note.map((c) => [c.id, c.text, c.label]),
    [
      [
        "i:item-note:text:1",
        "Note by Dr Anitha Rao: Knee aspirated. Fluid clear.",
        "Note by Dr Anitha Rao (guest, City Clinic) · not through Dictora",
      ],
    ],
  );
});

test("chunks: helpers", () => {
  const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i + 1} is here.`).join(" ");
  const parts = pieces(long, 200);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 300));
  assert.equal(parts.join(" "), long, "nothing is lost");
  assert.deepEqual(pieces("  "), []);
  assert.equal(
    extractLineText(
      extractLine({ id: "l2", kind: "lab_value", text: "Creatinine", value: "0.9", unit: "mg/dL" }),
    ),
    "Creatinine 0.9 mg/dL",
  );
  const rx = demoRecord(TODAY).visits[2]!.note.plan.rx[0]!;
  assert.equal(
    rxText(rx),
    "Paracetamol 650 mg, 1 tablet, SOS, after food, for 15 days. Not more than 3 tablets a day",
  );
});

test("a companion's transcript line is told by their relation, not as 'Other'", () => {
  const rec = demoRecord(TODAY);
  const visit = rec.visits[0]!;
  visit.transcript = [
    {
      speaker: "doctor",
      lang: "en-IN",
      text: "How many days of fever?",
      english: null,
      at: "2026-08-13T10:00:00Z",
    },
    {
      speaker: "companion",
      label: "Father",
      lang: "ta-IN",
      text: "மூணு நாளா",
      english: "For 3 days.",
      at: "2026-08-13T10:00:05Z",
    },
    { speaker: "companion", lang: "ta-IN", text: "ஆமா", english: "Yes.", at: "2026-08-13T10:00:09Z" },
  ];
  const said = chunksFor(rec).filter((c) => c.visitId === visit.id && c.sourceKey === "transcript");
  assert.match(said[1]!.text, /^Father: For 3 days\./);
  assert.match(said[2]!.text, /^Companion: Yes\./);
});
