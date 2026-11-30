---
title: Documents
purpose: Exact layout and content of every generated document — A5 prescription, lab/scan requisition, nursing order sheet, pharmacy copy, patient instruction sheet, referral letter.
read-when: Building src/print/, print.css, or anything that renders a confirmed note for people outside the consultation room.
owns: document layouts, required fields, numbering, print CSS rules
---

# Documents

All documents are rendered from the **confirmed** note only, as HTML with print CSS
(`@page { size: A5; margin: 10mm }`), black on white, Inter 10–11 pt. "Print / Save
as PDF" uses `window.print()`. Every document carries the footer:
`Doctor-verified record. AI-assisted transcription. · Dictora · <document id> · Page n/m`.

Document ids: `RX-20261130-014` (date + token), `LAB-20261130-014`, `NUR-20261130-014`.

## 1. A5 prescription (`doc=rx`)

Follows Indian prescription practice (NMC guidance: doctor name, qualification and
registration number; legible generic names, preferably in capitals).

```
┌──────────────────────────────────────── A5 ─┐
│ CITY DISTRICT HOSPITAL · OPD 3 · General Medicine
│ MG Road, Bengaluru · 080-0000 0000
│ Dr Ananya Rao, MBBS, MD (Gen Med) · Reg. KMC 12345
│ ──────────────────────────────────────────────  (teal rule)
│ Date 30 Nov 2026  10:45 am        Token 14
│ Ramesh Kumar · 45 y · M · MRN DT-000041 · ☎ ••••12345
│ ABHA: —                     Allergies: PENICILLIN
│
│ C/O  Fever 4 days with dry cough and sore throat
│ O/E  BP 140/90 · Pulse 88 · Temp 100.2 °F · SpO2 97%
│      Throat congested; tonsils enlarged; chest clear
│ Dx   Acute pharyngitis (provisional); R/O streptococcal pharyngitis
│
│ Rx
│ ┌──┬──────────────────────┬──────┬────────┬─────────┬────────┐
│ │# │ Medicine             │ Dose │ When   │ Food    │ Days   │
│ │1 │ TAB. PARACETAMOL 650 mg │ 1 │ 1-0-1  │ After   │ 5 days │
│ │2 │ TAB. CETIRIZINE 10 mg│ 1    │ 0-0-1  │ Bedtime │ 5 days │
│ └──┴──────────────────────┴──────┴────────┴─────────┴────────┘
│ Investigations: CBC · Throat swab culture (see lab slip)
│ Advice: Warm saline gargles · Plenty of fluids
│ Follow-up: after 5 days; earlier if fever persists
│
│                                   ____________________
│                                   Dr Ananya Rao (signature)
│ [QR: take-home instructions]  Doctor-verified record. AI-assisted transcription.
└──────────────────────────────────────────────┘
```

Rules: form abbreviation + GENERIC in caps + strength; brand in small text after the
generic if the doctor said a brand ("(Dolo)"); "When" uses the 1-0-1 pattern with a
legend line `1-0-1 = morning–afternoon–night`; SOS rows show "when needed" and no
days; phone partly masked.

## 2. Lab / scan requisition (`doc=lab`)

```
LAB / IMAGING REQUISITION          LAB-20261130-014     30 Nov 2026 10:45
City District Hospital · OPD 3 · Dr Ananya Rao (Reg. KMC 12345)
Patient: Ramesh Kumar · 45 y · M · MRN DT-000041 · Token 14
Clinical note: Fever 4 days, dry cough, sore throat. Dx: Acute pharyngitis (prov.)
┌───┬─────────────────────────────┬─────────┬──────────┬──────────────┐
│ # │ Test                        │ Type    │ Urgency  │ Notes        │
│ 1 │ Complete blood count (CBC)  │ Lab     │ Routine  │              │
│ 2 │ Throat swab culture         │ Lab     │ Routine  │              │
└───┴─────────────────────────────┴─────────┴──────────┴──────────────┘
[Barcode/QR of LAB id]        Sample collected by: ______  Time: ______
```

One slip per destination category if both lab and imaging exist (lab slip,
imaging slip), so it can be handed to separate centres.

## 3. Nursing order sheet (`doc=nursing`) and nurse board card

```
NURSING ORDERS     NUR-20261130-014     30 Nov 2026 10:45     Token 14
Ramesh Kumar · 45 y · M · Allergies: PENICILLIN
☐ 1  Inj. DICLOFENAC 75 mg IM — STAT          Given by ____ at ____
☐ 2  Recheck SpO2 after 20 min                Value ____  by ____
Ordered by Dr Ananya Rao
```

The same items appear as cards on `/nursing/` at confirm time.

## 4. Pharmacy copy

Same content as the Rx table plus: patient language, "Play instructions" link, and a
"Teach-back done" checkbox. Shown on `/pharmacy/`; printable.

## 5. Patient instruction sheet (`doc=patient`)

A5, patient language, 16 pt+, one block per medicine with simple time icons
(☀ morning · 🌤 afternoon · 🌙 night) and a food icon (🍽 after / before), the
take-home QR code, and the follow-up date written out (`5 Dec 2026`). Medicine
names stay in Latin CAPITALS.

## 6. Referral letter (Tier 3)

To: department · reason (as dictated) · summary (C/O, O/E, Dx, current Rx) · doctor
signature line.

## 7. Print CSS rules (`src/styles/print.css`)

- Hide header, banner, buttons, chips, AI/amber styling (`@media print`).
- `table { page-break-inside: auto } tr { page-break-inside: avoid }`.
- Numbers: tabular figures; min 10 pt.
- No background colours except the one teal rule (prints as grey).
- Test print to PDF in Chrome at A5 and on A4 (scaled) before the demo.
