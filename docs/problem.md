---
title: Problem and impact
purpose: The problem Dictora solves, who has it, why voice, how we measure success and the main risks.
read-when: Writing the README, deck, video narration or impact numbers on screen.
owns: problem statement, users, impact claims, pilot metrics, risks
---

# Problem and impact

## 1. The problem

In Indian hospital OPDs the doctor listens to the patient, examines them,
diagnoses, and then **writes notes and a prescription by hand**. That writing takes
a large share of each consultation.

- Handwritten prescriptions are often hard to read, so **pharmacists and patients
  misread doses**.
- The patient often speaks **Kannada, Tamil, Bhojpuri or Hinglish** while the
  doctor writes in English. Details get lost in the doctor's head-translation.
- Tests and injections ordered verbally get lost between doctor, nurse and lab.
- The queue slows down. **Patients with high token numbers are sent home** when
  the OPD window closes, after travelling far and losing a day's wages.

Evidence the team can quote (verify the exact figures before putting them on a slide):

| Fact | Source |
|---|---|
| Average OPD consultation ≈ 2–3 minutes in Indian government hospitals (studies report 1.9–3 min of doctor contact) | PMC6432812, PMC4963665 |
| Prescription error rates in Indian studies range ~17.6%–44% depending on method | PMC12133053 |
| ~17.6% of prescriptions illegible in one rural Maharashtra tertiary hospital study | PMC4963665 (cited) |
| Key fields often missing on handwritten prescriptions (e.g. patient age missing in ~25% in one study) | DOAJ, J Clin Diagn Res 2016 |
| ABHA "Scan & Share" OPD tokens: 23+ crore issued by mid-2026, so digital patient IDs at OPD registration are already common | PIB / MoHFW 2026 |

## 2. Who has it

| User | Situation | How often |
|---|---|---|
| **OPD doctor** (district hospital, medical college, PHC, busy private clinic) | 60–150 patients a day, a few minutes each, hands busy with stethoscope / BP cuff | Every consultation |
| **Patient** (often elderly, low-literacy, non-Hindi/non-English speaker) | Waits hours with a token; can't read the slip; may go home unseen | Every visit |
| **Pharmacist** | Decodes handwriting; calls the doctor to clarify | Many times a day |
| **Nurse / OPD sister** | Gets verbal orders for injections, nebulisation, dressing, vitals | Many times a day |
| **Lab / scan centre** | Gets a scribbled test name with no clinical context | Every referral |

## 3. Why voice comes first

- A consultation **is already spoken**. Capturing it costs the doctor nothing extra.
- The doctor's **hands and eyes are on the patient**, not a keyboard.
- Typing into an EMR is slower than handwriting, which is why doctors avoid EMRs.
  Speech (~130–150 words/min) is 3–4× faster than typing.
- Many patients **can't read** English or even their own script. They can only take
  part by **talking and listening**.
- Take voice away and Dictora has nothing to work with: no patient answers, no
  doctor notes, no prescription, no read-back. Voice is the product.

## 4. What changes

| Who | Today | With Dictora |
|---|---|---|
| Doctor | Listens, examines, then writes history, findings, Rx; translates in head | Just talks. Q&A, vitals, diagnosis, Rx, tests and nursing orders are captured as they speak. Confirm takes seconds |
| Patient | Answers in a language the doctor half-follows; gets a slip they can't read | Answers in Kannada/Tamil/Hinglish; hears the medicine schedule in their language before leaving; can replay it at home from a QR link |
| Pharmacist | Decodes handwriting, calls doctor | Typed Rx; dose, frequency, duration always present; generic names in capitals |
| Nurse | Remembers verbal orders | Sees a task list: "Inj. Diclofenac 75 mg IM stat — Token 14" with a Done button |
| Lab | Scribbled test name | Typed requisition with test list, clinical note and patient ID |

**Time saved**: saving 1 minute per patient frees ~100 minutes per doctor per day
(100 patients) → about 25 more patients seen, or the same patients seen with more care.
At scale: a 10-doctor pilot covers ~1,000 consultations a day; AIIMS Delhi alone
sees more than 50 lakh OPD visits a year.

## 5. How we'd know it worked (4-week pilot vs 2-week baseline)

| Metric | Target | How the prototype shows it |
|---|---|---|
| Average consultation time | −30% (e.g. 4 min → under 3) | Timer per visit; "Avg consult today" tile on the queue |
| Patients sent home unseen at OPD close | −50% | "Waiting" count and projected finish time on the queue |
| Pharmacist clarification calls | −70% | Pharmacy view shows complete, typed Rx |
| Auto-filled fields edited by the doctor before confirm | < 10% | Audit log counts AI-filled vs doctor-edited fields; shown on the stats tile |
| Patients who repeat their dosage correctly at the pharmacy | 80% | Patient instruction playback + "teach-back" tick in pharmacy view |
| Pilot doctors who keep using it after week 4 | ≥ 70% | (pilot only) |

## 6. Risks and how we reduce them

| Risk | Mitigation in the prototype |
|---|---|
| **Misheard drug name or dose** in a noisy multilingual OPD reaches the prescription | No AI suggestions; formulary match + **sound-alike (LASA) flags**; low-confidence words underlined; **spoken read-back with "yes" per medicine**; confirm gate; amber rows for missing fields |
| Doctors drop it if correcting is slower than writing | Voice edits ("change duration to 3 days"); tap-to-edit any cell; Wispr Flow dictation into any field; numbers shown big; rule-based parsing for speed |
| Accuracy in strong accents, dialects, crowded rooms is unproven | Language selector + auto-detect; Wispr Flow custom dictionary; original-language text kept under each answer; measured by the "% edited" metric |
| **Privacy** (recording consultations) | Spoken **consent** in the patient's language before recording; audio is **not stored** (text only); data stays in the hospital's own container; audit log; designed for India's **DPDP Act 2023** |
| LLM outage or no key | Rule-based parsers + scripted demo; "Rules mode" badge |
