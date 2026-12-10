---
title: Documents
purpose: Exact layout and content of every generated document — A5 prescription, lab/scan requisition, nursing order sheet, pharmacy copy, patient instruction sheet, referral letter.
read-when: Building src/print/, print.css, or anything that renders a confirmed note for people outside the consultation room.
owns: document layouts, required fields, numbering, print CSS rules
---

# Documents

All documents are HTML pages on `/print/` (`src/print/main.ts`) with print CSS: A5, black
on white, Inter, 12 pt body. "Print / Save as PDF" uses `window.print()` and is audited
(`print`).

**Confirmed or draft.** The Rx, the lab slip and the nursing orders can be printed before
confirm. A sheet printed then starts with a red box "DRAFT — not confirmed by the doctor",
and the header stamp says "Draft — not confirmed · <date>". Once confirmed, the stamp says
"Doctor-verified · <date> · <time>" (BUG-055). The patient sheet is made from the
confirmed note only (BUG-076).

Every sheet has the same header: clinic name in capitals; department · address · phone;
doctor, qualification · Reg. number; on the right the title (lab and nursing only), the
document id, the stamp and the token. Every sheet has the footer
`Doctor-verified record. AI-assisted transcription.` · `Dictora · <document id>`. There is
no page number.

Document ids: `RX-20261130-014` (date + token), `LAB-20261130-014`, `NUR-20261130-014`.
The patient sheet uses the RX id. Each document sets the page title, which names a saved
PDF: the id, or `RX-… patient sheet` / `RX-… all sheets`. `doc=all` prints every sheet
the visit has, one per page (BUG-053).

## 1. A5 prescription (`doc=rx`)

Follows Indian prescription practice (NMC guidance: doctor name, qualification and
registration number; legible generic names, preferably in capitals).

```
┌──────────────────────────────────────── A5 ─┐
│ CITY DISTRICT HOSPITAL                  RX-20261130-014
│ OPD 3 · MG Road, Bengaluru · 080-…      Doctor-verified · 30 Nov 2026 · 10:45 am
│ Dr Ananya Rao, MBBS, MD (Gen Med) · Reg. KMC 12345              Token 14
│ ──────────────────────────────────────────────  (teal rule)
│ Ramesh Kumar · 45 y · Male · MRN DT-000041 · ☎ ••••12345
│ ABHA: — · Allergies: PENICILLIN
│
│ C/O  Fever for 4 days with dry cough and sore throat
│ O/E  BP 140/90 · Pulse 88 · Temp 100.2 °F · SpO2 97% — Throat congested; tonsils enlarged; chest clear
│ Dx   Acute pharyngitis (provisional); R/O strep throat
│ ℞
│ ┌──┬─────────────────────────┬──────────┬───────┬────────────┬──────────┐
│ │# │ Medicine                │ Dose     │ When  │ Food       │ Duration │
│ │1 │ TAB. PARACETAMOL 650 mg │ 1 tablet │ 1-0-1 │ After food │ 5 days   │
│ │2 │ TAB. CETIRIZINE 10 mg   │ 1 tablet │ 0-0-1 │ Bedtime    │ 5 days   │
│ └──┴─────────────────────────┴──────────┴───────┴────────────┴──────────┘
│ When: 1-0-1 = morning – afternoon – night
│ Investigations: CBC · Throat swab culture (see lab slip)
│ Advice: Warm saline gargles · Plenty of fluids
│ Follow-up: after 5 days; earlier if fever persists
│
│ [QR]                               ____________________
│ Scan to hear instructions          Dr Ananya Rao (signature)
│ Doctor-verified record. AI-assisted transcription.    Dictora · RX-20261130-014
└──────────────────────────────────────────────┘
```

Rules:

- Medicine: form abbreviation (`TAB.`, `CAP.`, `SYP.`, `INJ.`…) + GENERIC in capitals +
  strength; the brand in brackets after it if the doctor said one ("(Dolo)"); IM / IV /
  SC after the name; the row's instructions as a small line.
- When: the 1-0-1 pattern (else the frequency); "When needed" for SOS, "Stat" for STAT;
  a legend line under the table.
- Duration: "5 days", "1 day" (singular for 1). With no duration: "When needed" (SOS),
  "Once" (STAT), else "—". The follow-up line works the same way ("after 1 week"). One
  helper, `amountText()` in `shared/clinical/readback.ts`, writes these amounts on the print,
  in the read-back, the WhatsApp message, the review screens and the last-visit summary
  (BUG-116). With no unit it writes the bare number.
- O/E puts the vitals and the findings on one line. Dx marks "(provisional)", "R/O …"
  and "DD …".
- A dictated referral prints as one line: "Referral: <to> — <reason>".
- The QR shows only for a confirmed visit (it needs the share code). It uses the share
  link: `PUBLIC_URL`, else the address the page was opened with
  ([screens.md](screens.md) §2.6).
- The phone is masked to its last 5 digits.

## 2. Lab / scan requisition (`doc=lab`)

Offered when the note has tests.

```
CITY DISTRICT HOSPITAL …                    LAB / IMAGING REQUISITION
                                            LAB-20261130-014
                                            Doctor-verified · 30 Nov 2026 · 10:45 am
                                            Token 14
Ramesh Kumar · 45 y · Male · MRN DT-000041 · ☎ ••••12345
ABHA: — · Allergies: PENICILLIN
Clinical note: Fever for 4 days with dry cough and sore throat. Dx: Acute pharyngitis; strep throat
┌───┬─────────────────────────────┬─────────┬──────────┬──────────────┐
│ # │ Test                        │ Type    │ Urgency  │ Notes        │
│ 1 │ CBC                         │ Lab     │ Routine  │              │
│ 2 │ Throat swab culture         │ Lab     │ Routine  │              │
└───┴─────────────────────────────┴─────────┴──────────┴──────────────┘
Sample collected by: ____________________   Time: __________
                                     ____________________
                                     Dr Ananya Rao (signature)
```

Type is Lab, Imaging, Cardiac or Other. Urgency is URGENT or Routine. Notes show what
the doctor specified. One slip lists every test: there is no separate imaging slip and
no barcode.

## 3. Nursing order sheet (`doc=nursing`) and nurse board card

Offered when the note has nursing orders.

```
CITY DISTRICT HOSPITAL …                    NURSING ORDERS
                                            NUR-20261130-014 · stamp · Token 14
Ramesh Kumar · 45 y · Male · MRN DT-000041 · ☎ ••••12345
ABHA: — · Allergies: PENICILLIN
1. Inj. Diclofenac 75 mg IM stat
   Done by ________ at ______
Ordered by Dr Ananya Rao
```

Each order is a numbered line with "Done by ____ at ____". There is no signature line.
The same orders appear as cards on `/nursing/` when the note is confirmed
([screens.md](screens.md) §6).

## 4. Pharmacy copy

There is no separate pharmacy document. The pharmacy board card
([screens.md](screens.md) §5) shows the Rx lines and the patient's language, with
**Play for patient**, **Print** (opens the A5 prescription above), the teach-back button
and **Mark dispensed**.

## 5. Patient instruction sheet (`doc=patient`)

Offered only for a confirmed visit (BUG-076). A5, in the patient's language (or the
`?lang=` one). It holds the header (RX id), "<name> · Token <n> · <language>", the
instructions text from `/ai/instructions` at 15 pt, and the QR "Scan to listen again".
The text is the one in [ai-pipeline.md](ai-pipeline.md) §7: one line per medicine with
the name in Latin CAPITALS, and the follow-up as "come back after N days", not a date.
There are no time or food icons.

Opened for a visit that is not confirmed, the sheet shows the server's message ("Patient
instructions are made from the confirmed note. Confirm the consultation first.") or a
load error, never a blank page (BUG-117).

## 6. Referral letter (Tier 3)

Not built. A dictated referral prints as one line on the prescription (§1).

## 7. Print CSS rules (`src/styles/print.css`)

- The toolbar (← Queue, the document switch, Print / Save as PDF) is hidden in print
  (`.no-print`). The print page has no app header or banner; the footer carries the
  banner text.
- `@page { size: A5; margin: 0 }`; the sheet is 148 × 210 mm with 10 mm padding.
- `.print-rx tr { page-break-inside: avoid }`. With `doc=all`, each sheet starts a new page.
- Body 12 pt; tables use tabular figures. Ids, the table head, the legend and the footer
  are 8–9.5 pt.
- Colour on paper: the teal rule under the header (prints as grey), the light grey table
  head and, on a draft, the red DRAFT box. No AI or amber styling.
- Test print to PDF in Chrome at A5 and on A4 (scaled) before the demo.
