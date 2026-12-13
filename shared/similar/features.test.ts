import { test } from "node:test";
import assert from "node:assert/strict";
import { MEENAKSHI_PATIENT, MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { extractLine, type RecordExtract } from "../schemas/record-extract.ts";
import type { SourceLabel } from "../schemas/platform.ts";
import { plannedProcedures } from "../record/procedures.ts";
import {
  bmiIn,
  diabetesIn,
  dxGroupIn,
  featureRows,
  hba1cIn,
  herFeatures,
  hypertensionIn,
  klIn,
  type HerRecord,
  type PlannedFor,
} from "./features.ts";

const doctor: SourceLabel = {
  key: "doctor_confirmed",
  text: "Doctor-confirmed · Dr Ananya Rao · 12 Oct 2026",
};
const upload: SourceLabel = {
  key: "ai_read_upload",
  text: "Read by AI from your upload · not checked by a doctor",
};

/** Her record as the platform seed adds it: three GP visits, newest first, and her profile. */
function meenakshi(): HerRecord {
  return {
    ageYears: MEENAKSHI_PATIENT.ageYears,
    sex: MEENAKSHI_PATIENT.sex,
    chronic: MEENAKSHI_PATIENT.chronic,
    visits: [...MEENAKSHI_VISITS].reverse().map((v) => ({ label: doctor, note: v.note })),
    items: [],
  };
}
const planned = (r: HerRecord): PlannedFor | null => {
  const p = r.visits.flatMap((v) => plannedProcedures(v.note))[0];
  return p ? { ...p, label: doctor } : null;
};
const note = (edit: (n: ConsultationNote) => void): ConsultationNote => {
  const n = emptyNote();
  edit(n);
  return n;
};
const dx = (text: string, kind: "final" | "provisional" | "rule_out" | "differential" = "final") => ({
  id: text,
  sourceText: text,
  provenance: "doctor" as const,
  flags: [],
  text,
  kind,
});
const xray = (
  lines: RecordExtract["lines"],
  title = "X-ray report, both knees",
): HerRecord["items"][number] => ({
  label: upload,
  title,
  text: null,
  extract: { docType: "imaging_report", title, date: "2026-10-20", facility: null, author: null, lines },
});
const empty = (over: Partial<HerRecord> = {}): HerRecord => ({
  ageYears: 72,
  sex: "F",
  chronic: [],
  visits: [],
  items: [],
  ...over,
});

test("Meenakshi, from the seeded record: 70+, a woman, right knee OA, diabetes and BP; the rest unknown", () => {
  const r = meenakshi();
  const p = planned(r);
  assert.equal(p?.id, "tkr", "the referral for an opinion on knee replacement");
  const h = herFeatures(r, p);
  assert.deepEqual(h.features, {
    ageBand: "70+",
    sex: "F",
    dxGroup: "M17",
    side: "right",
    kl: null,
    diabetes: true,
    hypertension: true,
    bmiBand: null,
    hba1cBand: null,
  });
  assert.equal(h.sources.dxGroup?.quote, "Primary osteoarthritis of the right knee, severe");
  assert.equal(h.sources.dxGroup?.label?.key, "doctor_confirmed");
  assert.equal(h.sources.side?.quote, "Primary osteoarthritis of the right knee, severe", "not 'both knees'");
  assert.equal(h.sources.diabetes?.quote, "Type 2 diabetes mellitus");
  assert.deepEqual(h.sources.ageBand, { kind: "profile", label: null, quote: null });
  assert.equal(h.sources.hba1cBand, null, "'Get an HbA1c done' is an order, not a result");
});

test("her compared details, with phrases and sources; unknown ones have no source", () => {
  const rows = featureRows(herFeatures(meenakshi(), planned(meenakshi())), "knee");
  assert.deepEqual(
    rows.map((r) => r.feature),
    ["dxGroup", "ageBand", "sex", "side", "kl", "diabetes", "hypertension", "bmiBand", "hba1cBand"],
  );
  const kl = rows.find((r) => r.feature === "kl")!;
  assert.deepEqual([kl.value, kl.phrase, kl.source], [null, null, null]);
  const side = rows.find((r) => r.feature === "side")!;
  assert.deepEqual(side.phrase, { key: "p5.f.right.knee", vars: {} });
});

test("a KL grade, an HbA1c and a side from an uploaded X-ray and a lab report", () => {
  const r = meenakshi();
  const items: HerRecord["items"] = [
    xray([
      extractLine({
        id: "l1",
        kind: "impression",
        text: "Severe tricompartmental OA, right knee, KL grade IV",
        side: "right",
      }),
    ]),
    {
      label: upload,
      title: "Lab report",
      text: null,
      extract: {
        docType: "lab_report",
        title: "Lab report",
        date: "2026-10-25",
        facility: null,
        author: null,
        lines: [
          extractLine({
            id: "l1",
            kind: "lab_value",
            text: "HbA1c 7.9 %",
            test: "HbA1c",
            value: "7.9",
            unit: "%",
          }),
        ],
      },
    },
  ];
  const h = herFeatures({ ...r, items }, planned(r));
  assert.equal(h.features.kl, 4);
  assert.equal(h.sources.kl?.label?.key, "ai_read_upload");
  assert.equal(h.features.hba1cBand, "7-8.9");
  assert.equal(h.sources.hba1cBand?.quote, "HbA1c 7.9 %");
});

test("medicines are never read: no diabetes from metformin, no HbA1c from a medicine line", () => {
  const r = empty({
    visits: [
      {
        label: doctor,
        note: note((n) => {
          n.mentioned.currentMeds = ["Metformin for diabetes", "Amlodipine for BP"];
          n.plan.rx = [];
        }),
      },
    ],
    items: [
      xray([
        extractLine({
          id: "l1",
          kind: "medicine",
          text: "Tab Metformin 500 for diabetes, HbA1c 8",
          medicine: { name: "Metformin", strength: "500 mg", dose: null, frequency: "BD", duration: null },
        }),
      ]),
      {
        label: upload,
        title: "Guest note",
        extract: null,
        text: "Tab. Glimepiride 1 mg for diabetes.\nKnee pain.",
      },
    ],
  });
  const h = herFeatures(r, null);
  assert.equal(h.features.diabetes, null);
  assert.equal(h.features.hypertension, null);
  assert.equal(h.features.hba1cBand, null);
});

test("unknown stays unknown, and a ruled-out diagnosis is not a diagnosis", () => {
  const h = herFeatures(empty({ ageYears: null, sex: null }), null);
  assert.ok(Object.values(h.features).every((v) => v === null));
  const ruledOut = herFeatures(
    empty({
      visits: [
        { label: doctor, note: note((n) => (n.diagnosis = [dx("Rheumatoid arthritis", "rule_out")])) },
      ],
    }),
    null,
  );
  assert.equal(ruledOut.features.dxGroup, null);
});

test("the planned procedure's side comes first; a knee report is not read for a hip", () => {
  const r = empty({
    visits: [{ label: doctor, note: note((n) => (n.diagnosis = [dx("Osteoarthritis of both knees")])) }],
    items: [xray([extractLine({ id: "l1", kind: "impression", text: "OA both knees, KL grade III" })])],
  });
  const knee = herFeatures(r, { id: "tkr", side: "left", sourceText: "Left TKR planned", label: doctor });
  assert.equal(knee.features.side, "left");
  assert.equal(knee.sources.side?.quote, "Left TKR planned");
  assert.equal(knee.features.kl, 3);
  const hip = herFeatures(r, { id: "thr", side: null, sourceText: null, label: null });
  assert.equal(hip.features.kl, null, "a knee X-ray says nothing about the hip");
  assert.equal(hip.features.dxGroup, "M17", "her condition is still her condition");
});

test("BMI from weight and height, else written", () => {
  const vitals = herFeatures(
    empty({
      visits: [
        {
          label: doctor,
          note: note((n) => {
            n.findings.vitals.weightKg = 78;
            n.findings.vitals.heightCm = 155;
          }),
        },
      ],
    }),
    null,
  );
  assert.equal(vitals.features.bmiBand, "30+");
  assert.equal(vitals.sources.bmiBand?.quote, "78 kg, 155 cm");
  const written = herFeatures(
    empty({ visits: [{ label: doctor, note: note((n) => (n.findings.notes = "BMI 27.4, gait antalgic")) }] }),
    null,
  );
  assert.equal(written.features.bmiBand, "25-29.9");
});

test("conditions said in words, with negation and doubt", () => {
  assert.equal(diabetesIn("Type 2 diabetes mellitus"), true);
  assert.equal(diabetesIn("K/c/o DM, HTN"), true);
  assert.equal(diabetesIn("T2DM on diet"), true);
  assert.equal(diabetesIn("Non-diabetic"), false);
  assert.equal(diabetesIn("No DM"), false);
  assert.equal(diabetesIn("not a known diabetic"), false);
  assert.equal(diabetesIn("Prediabetes"), null);
  assert.equal(diabetesIn("?DM"), null);
  assert.equal(diabetesIn("Suspected diabetes"), null);
  assert.equal(diabetesIn("dm"), null, "lower-case dm is not read");
  assert.equal(hypertensionIn("Hypertension"), true);
  assert.equal(hypertensionIn("k/c/o HTN"), true);
  assert.equal(hypertensionIn("Normotensive"), false);
  assert.equal(hypertensionIn("Pulmonary hypertension"), null);
  assert.equal(hypertensionIn("BP 150/90"), null, "a reading is not a diagnosis");
});

test("the condition group of a knee or hip replacement", () => {
  assert.equal(dxGroupIn("Primary osteoarthritis of the right knee, severe"), "M17");
  assert.equal(dxGroupIn("OA right knee"), "M17");
  assert.equal(dxGroupIn("Left hip osteoarthritis"), "M16");
  assert.equal(dxGroupIn("Osteoarthritis"), "M19");
  assert.equal(dxGroupIn("Rheumatoid arthritis"), "M06");
  assert.equal(dxGroupIn("AVN of the femoral head"), "M87");
  assert.equal(dxGroupIn("M17.1 Primary gonarthrosis, unilateral"), "M17");
  assert.equal(dxGroupIn("No evidence of osteoarthritis"), null);
  assert.equal(dxGroupIn("Type 2 diabetes mellitus"), null);
});

test("KL grades, HbA1c and BMI in text", () => {
  assert.equal(klIn("Severe tricompartmental OA, right knee, KL grade IV"), 4);
  assert.equal(klIn("K-L grade 3"), 3);
  assert.equal(klIn("Kellgren-Lawrence grade II"), 2);
  assert.equal(klIn("Kellgren and Lawrence grade III"), 3);
  assert.equal(klIn("KL-IV"), 4);
  assert.equal(klIn("Right knee KL grade IV; left knee KL grade II", "left"), 2);
  assert.equal(klIn("Right knee KL grade IV; left knee KL grade II", null), 4, "else the worse");
  assert.equal(klIn("grade IV changes"), null, "a grade without KL is not read");
  assert.equal(hba1cIn("HbA1c 7.9 %"), 7.9);
  assert.equal(hba1cIn("HbA1c: 8.2%"), 8.2);
  assert.equal(hba1cIn("HbA1c was 9.1"), 9.1);
  assert.equal(hba1cIn("Glycated haemoglobin (6.4%)"), 6.4);
  assert.equal(hba1cIn("Get an HbA1c done"), null);
  assert.equal(hba1cIn("Get an HbA1c done in 3 months"), null);
  assert.equal(hba1cIn("HbA1c in 3 months"), null);
  assert.equal(hba1cIn("Repeat HbA1c 3 months"), null);
  assert.equal(bmiIn("BMI 31.2"), 31.2);
  assert.equal(bmiIn("BMI: 27"), 27);
  assert.equal(bmiIn("BMI not recorded"), null);
});
