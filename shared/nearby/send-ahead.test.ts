import { test } from "node:test";
import assert from "node:assert/strict";
import { BANNER, rxLine, sendAheadText, smsLink, whatsappLink, type RxRow } from "./send-ahead.ts";

const row = (o: Partial<RxRow>): RxRow => ({
  drugSpoken: o.generic ?? "",
  generic: null,
  brand: null,
  strength: null,
  form: "tablet",
  dose: null,
  frequency: null,
  pattern: null,
  timing: null,
  durationValue: null,
  durationUnit: null,
  instructions: null,
  ...o,
});

/** The discharge prescription after her knee replacement (briefs/contracts.md). */
const DISCHARGE: RxRow[] = [
  row({
    generic: "Apixaban",
    strength: "2.5 mg",
    frequency: "BD",
    pattern: "1-0-1",
    durationValue: 14,
    durationUnit: "days",
  }),
  row({
    generic: "Paracetamol",
    strength: "650 mg",
    frequency: "TDS",
    pattern: "1-1-1",
    timing: "after_food",
    durationValue: 10,
    durationUnit: "days",
  }),
  row({
    generic: "Pantoprazole",
    strength: "40 mg",
    frequency: "OD",
    pattern: "1-0-0",
    timing: "before_food",
    durationValue: 14,
    durationUnit: "days",
  }),
  row({
    generic: "Calcium + Vitamin D3",
    frequency: "OD",
    pattern: "0-1-0",
    durationValue: 30,
    durationUnit: "days",
  }),
  row({ generic: "Tramadol", strength: "50 mg", frequency: "SOS" }),
  row({ generic: "Amlodipine", strength: "5 mg", frequency: "OD", instructions: "Continue" }),
];

test("CH-14.R5.3: each row as prescribed, with the doctor's words only", () => {
  assert.deepEqual(DISCHARGE.map(rxLine), [
    "Apixaban 2.5 mg tablet — 1-0-1 (BD), 14 days",
    "Paracetamol 650 mg tablet — 1-1-1 (TDS), After food, 10 days",
    "Pantoprazole 40 mg tablet — 1-0-0 (OD), Before food, 14 days",
    "Calcium + Vitamin D3 tablet — 0-1-0 (OD), 30 days",
    "Tramadol 50 mg tablet — SOS, When needed",
    "Amlodipine 5 mg tablet — OD (Continue)",
  ]);
  // A brand stays as written, with its generic; a form not written is not added.
  assert.equal(
    rxLine(
      row({
        drugSpoken: "Dolo 650",
        generic: "Paracetamol",
        brand: "Dolo",
        strength: "650 mg",
        dose: "1 tablet",
      }),
    ),
    "Dolo 650 mg tablet (Paracetamol) · 1 tablet",
  );
  assert.equal(rxLine(row({ drugSpoken: "PCM 650", form: null })), "PCM 650 mg");
});

test("CH-14.R5.3: the send-ahead text names her, the doctor, the date and the place", () => {
  const text = sendAheadText({
    patientName: "Meenakshi Sundaram",
    doctor: "Dr Vikram Rao",
    hospital: "Banyan Tree Hospital",
    date: "2026-12-08",
    lines: DISCHARGE.slice(0, 2).map(rxLine),
    pharmacy: "Shriniwas Medicals",
  });
  assert.equal(
    text,
    [
      "Prescription for Meenakshi Sundaram",
      "Dr Vikram Rao · Banyan Tree Hospital · 8 Dec 2026",
      "",
      "1. Apixaban 2.5 mg tablet — 1-0-1 (BD), 14 days",
      "2. Paracetamol 650 mg tablet — 1-1-1 (TDS), After food, 10 days",
      "",
      "For Shriniwas Medicals: please keep these medicines ready.",
      BANNER,
    ].join("\n"),
  );
  const bare = sendAheadText({
    patientName: "Meenakshi Sundaram",
    doctor: null,
    hospital: null,
    date: "2026-10-12",
    lines: ["Metformin 500 mg tablet"],
    pharmacy: null,
  });
  assert.match(bare, /^Prescription for Meenakshi Sundaram\n12 Oct 2026\n/);
  assert.match(
    bare,
    /\nPlease keep these medicines ready\.\nDoctor-verified record\. AI-assisted transcription\.$/,
  );
});

test("CH-14.R5.3: WhatsApp and SMS open with the text and no number", () => {
  const text = "Prescription for M\n1. Apixaban 2.5 mg & more";
  const enc = "Prescription%20for%20M%0A1.%20Apixaban%202.5%20mg%20%26%20more";
  assert.equal(whatsappLink(text), `https://wa.me/?text=${enc}`);
  assert.equal(smsLink(text), `sms:?body=${enc}`);
  assert.equal(smsLink(text, true), `sms:&body=${enc}`);
});
