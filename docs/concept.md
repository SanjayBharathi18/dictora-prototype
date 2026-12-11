---
title: Product concept
purpose: What Dictora is, its words, users, end-to-end user flow, scope tiers and product rules.
read-when: Before designing any screen or feature; when unsure if something is in scope.
owns: glossary, personas, end-to-end user flow, scope tiers, product rules, out-of-scope list
---

# Product concept

**Dictora** (from *dictate*) is a voice scribe for OPD doctors.
The doctor taps once and talks with the patient as usual. Dictora listens in any
Indian language and produces a clean English consultation note, a typed
prescription, test and nursing orders, and spoken instructions for the patient in
their own language.

> One-line pitch: **"The doctor talks. Dictora writes. The patient understands."**

## 1. Glossary (use these words in UI and code)

| Term | Meaning | Code name |
|---|---|---|
| Token | The OPD queue number given at registration | `tokenNo` |
| Patient | A person with a profile (MRN). Reused on revisits | `Patient` |
| MRN | Dictora record number, e.g. `DT-000123` | `mrn` |
| ABHA | Ayushman Bharat Health Account number (14 digits). Optional field | `abhaNumber` |
| Visit | One OPD visit of a patient on a day, with a token | `Visit` |
| Consultation note | Everything recorded in one visit | `ConsultationNote` |
| Stage | A step of the consultation, shown as tabs Q&A (consent + talk) → Diagnosis → Plan → Prescription → Send | `Stage` (`consent`, `talk`, `diagnose`, `plan`, `review`, `done`) |
| Conversation | The doctor–patient talk written up as Doctor / Patient turns in English, with the original words | `ConversationTurn` |
| Q&A | The conversation summarised as English question/answer pairs ("Clinical Q&A summary") | `QaItem` |
| Patient language | One clinic-wide setting ("Patients speak" picker in the header) for consent, Q&A listening and patient instructions | `dictora:patientLang` |
| Findings | Vitals + examination findings dictated by the doctor | `Findings` |
| Diagnosis | Provisional diagnosis dictated by the doctor | `Diagnosis` |
| Plan | Rx + investigations + nursing orders + advice + follow-up + referral | `Plan` |
| Rx / prescription row | One medicine line | `RxItem` |
| Investigation | A lab test or scan ordered | `Investigation` |
| Nursing order | A task for the nurse (injection, nebulisation, dressing, vitals, ECG…) | `NursingOrder` |
| Dictation | Text the doctor speaks for a section (via Wispr Flow or the mic) | `Dictation` |
| Voice command | A short spoken instruction to the app ("Dictora, next") | `VoiceCommand` |
| Read-back | The app reads each medicine aloud; the doctor says "yes" or corrects | `ReadBack` |
| AI draft | A value Dictora filled (live AI, the rules or intake) that the doctor has not edited. It has a violet marker until the note is confirmed | `provenance` other than `"doctor"` (`ai`, `rules`, `scripted`, `intake`) |
| Confirm | The doctor's final approval; locks the note | `confirmedAt` |
| Flag | A warning on a value. On an Rx row: missing field, not in our list, sound-alike drug, unusual strength, duplicate, allergy. On a Q&A answer: not translated (Rules mode), low confidence | `Flag` |
| Take-home link | A QR/short link where the patient can replay instructions | `shareCode` |

## 2. Personas

| Persona | Snapshot | Needs from Dictora |
|---|---|---|
| **Dr. Ananya Rao**, General Medicine, district hospital, Karnataka | 90–120 patients/day; speaks English, Kannada, Hindi; laptop on desk | Zero typing; fast confirm; never a wrong dose; sees last visit at a glance |
| **Ramesh Kumar**, 45, farmer, revisit | Speaks Hindi + Bhojpuri; reads little | Be understood; hear what to take and when, in Hindi; replay at home |
| **Lakshmi**, 62, homemaker | Speaks only Tamil | Answer in Tamil; instructions in Tamil |
| **Sister Mary**, OPD nurse | Gives injections, nebulisation, takes vitals | A clear list of what to do for which token |
| **Imran**, hospital pharmacist | Dispenses 400 Rx/day | Typed Rx, generic names, full dose/frequency/duration |
| **Judge** | 3 minutes, a laptop, maybe no mic permission | A live link that works with no mic and no setup: the knee journey on demo data, with taps and typing wherever voice is offered |

## 3. End-to-end user flow

```
Reception / Doctor                Doctor + Patient                 Outputs
──────────────────                ────────────────                 ───────
[1] Patient arrives
    "Token 14, Ramesh Kumar,
     45, male, phone 98450…"  ──► [3] Consent (patient's language)
[2] Find or create profile         "Haan" ✓
    • revisit → last-visit card
    • new → new MRN             [4] Q&A: conversation, any language
                                    live transcript → English Doctor/Patient turns
   (optional, while waiting)      [5] DIAGNOSIS (one dictation): "BP 140 by 90,
[2b] Voice intake kiosk:               pulse 88, throat congested. Acute
     patient speaks symptoms           pharyngitis, rule out strep"
     in own language → pre-filled      → Findings + Diagnosis bullets
     Q&A for the doctor           [6] PLAN (auto-filed): Tests · Nursing ·
                                      Advice · Follow-up · Referral
                                  [7] PRESCRIPTION: Rx table with flags
                                  [8] READ-BACK: each medicine read aloud,
                                      doctor says "yes"
                                  [9] "Dictora, confirm"  ───────────────►  A5 Prescription (print/PDF)
                                                                         Lab/scan requisition slip
                                                                         Nursing task (nurse board)
                                                                         Pharmacy queue entry
                                  [10] SEND: WhatsApp / SMS message ───► Take-home QR link (replay)
                                       + instructions spoken in the
                                       patient's language
```

Detailed voice behaviour of each step: [voice-flows.md](voice-flows.md).
Screens: [screens.md](screens.md).

### 3.1 New vs revisit patient

1. The doctor (or receptionist) says or types: *"Token 14, Ramesh Kumar, 45, male,
   phone 98450 12345"*. Fields fill in by voice.
2. Dictora searches existing patients by **phone**, then **ABHA**, then
   **name + age ± 2 years**.
3. **Match found** → shows a "Returning patient" card: last visit date, last
   diagnosis, last medicines, allergies, chronic conditions. A tap on **Use this
   profile** links the visit to that profile; a single match on the same phone is chosen
   by itself. There is no voice command for this ([screens.md](screens.md) §1.1).
4. **No match** → a new profile with a new MRN.
5. A visit is created with the token number and status `waiting`.

### 3.2 Doctor's in-consultation voice queries (revisit)

- *"Dictora, what did we give last time?"* → shows and speaks the last Rx.
- *"Dictora, repeat last prescription"* → copies the last Rx rows as **AI drafts**
  (each still needs read-back and confirm). This is copying the doctor's own past
  order, not a suggestion.
- *"Dictora, any allergies?"* → reads allergies on file.

## 4. Scope tiers

Build strictly in tier order ([plan.md](plan.md)). A tier is done only when it works
end to end on the live link and in Docker.

### Tier 1 — Core voice flow (the submission must have all of this)

- Queue home ("Previous queue"): visits from every day, newest day first, with date, token, name, age, sex, status, avg consult time, waiting count.
- Add patient by voice; new vs revisit lookup; last-visit card.
- Spoken consent in the patient's language.
- Consultation tabs: Q&A → Diagnosis → Plan → Prescription → Send, one big mic each.
- Conversation → English Doctor / Patient turns with the original words, plus a Q&A summary.
- Diagnosis tab: one dictation → Findings (vitals + exam) and Diagnosis bullet lists.
- Plan dictation → **auto-filed** into Rx table, investigations, nursing orders, advice, follow-up.
- Rx table with amber flags for missing dose/frequency/duration; Indian `1-0-1` notation.
- Voice commands on every stage: next, back, delete last (the newest item on the current tab), read back, confirm.
- Read-back of every medicine + doctor "yes".
- Prescription tab with read-back; confirm; duration recorded; Send tab (WhatsApp / SMS link, copy).
- Outputs: A5 prescription (print/PDF), lab requisition slip, nursing task board, pharmacy view.
- Patient instructions in the patient's language with Play (cloud voice; browser voice fallback).
- Wispr Flow dictation works in every text field; in-app mic via the cloud speech service, Web Speech fallback.
- Works with zero keys (rules and demo data, labelled).

### Tier 2 — Wow features (do after Tier 1 is solid)

- **Voice intake kiosk** in the waiting area: the patient answers 5 simple questions
  in their own language on a shared tablet/phone; the doctor sees a pre-filled
  Q&A and chief complaint when the consultation opens. *Not built.*
- **Take-home QR link**: patient scans and replays instructions on their phone. *Built.*
- **Sound-alike drug flags** from a local formulary + LASA list. *Built.*
- **Voice edits**: "change paracetamol duration to 3 days", "make it after food". *Not built.*
- Allergy cross-check: if a prescribed drug matches a recorded allergy → red flag
  (this is a check of the doctor's own input against the record, not a suggestion). *Built.*
- Nurse board: nurse says/taps "done" for a task. *Built as a tap only; no voice.*
- Stats tile: minutes saved today, % AI fields edited. *Built.*

### Tier 3 — Nice to have (only if time remains)

- Referral letter document.
- Medical certificate (fitness / rest days) by voice.
- End-of-day doctor summary (count, diagnoses, pending tests).
- Server-side SMS / WhatsApp Business API sending (today: `wa.me` and `sms:` links).
- Offline-tolerant drafts (IndexedDB queue).

### Out of scope (do not build)

- AI diagnosis, AI drug suggestions, dose calculators, drug–drug interaction engine.
- Billing, insurance, appointments booking, user accounts/passwords.
- Real ABDM/ABHA integration (field exists; integration is roadmap).
- Native mobile apps. Storing raw audio.

## 5. Product rules

1. **Doctor is the author.** The AI only transcribes, translates, structures and
   formats what was said. Every structured item carries `sourceText` (the words it
   came from). Items without `sourceText` are dropped.
2. **Never invent.** Unknown → `null` + a flag. No defaults for dose, frequency or duration.
3. **Visible provenance.** A value Dictora filled = violet draft marker ("AI draft",
   "Rules draft", "AI draft (demo)" or "Intake"). Doctor-edited value = plain. A
   confirmed note shows no draft markers and a green "Doctor-verified · <time>" chip.
4. **Confirm gate.** Confirm is blocked while:
   - the note is empty (no diagnosis, medicine, test or advice): "Nothing to confirm
     yet. Add a diagnosis, a test, advice or a medicine.";
   - any Rx row has an unresolved missing-field flag;
   - any Rx row has an unresolved "not in our list" flag (`not_in_formulary`). It is
     amber but **blocks** (BUG-073);
   - any Rx row is not read back (a row skipped with "Skip (logged)" passes);
   - any allergy flag (red) is unresolved.

   The doctor resolves each one by fixing it, or by an explicit override: "As directed",
   "Keep as said", or an allergy override with a reason of at least 3 characters. Overrides
   are logged on confirm. The server checks the same list again and refuses with
   `422 blocked` ([system.md](system.md) §4.1). Sound-alike, unusual strength and duplicate
   flags are warnings only.
5. **Consent gate.** The conversation is not captured until the patient consents (a
   spoken "yes" or the doctor's tap). The doctor's own dictation never needs consent.
   The server enforces it ([voice-flows.md](voice-flows.md) §4).
6. **Patient language.** Every patient-facing text (consent, instructions, message) is in
   the patient's language (one clinic-wide setting; the UI stays English); the clinical
   record is in English.
7. **Speed.** Each AI step has a time budget on the live path (structuring 4 s, Q&A
   6 s, instructions 5 s; [integration.md](integration.md) §3). In live mode the rules
   show a draft at once while the AI result is pending.
8. **One primary action per screen.** Voice can do it; a big button can do it.
9. **Banner everywhere**: "Doctor-verified record. AI-assisted transcription."

## 6. Supported languages

| Language | BCP-47 (speech / TTS) | Notes |
|---|---|---|
| Hindi (incl. Hinglish) | `hi-IN` | Default for demo |
| Kannada | `kn-IN` | |
| Tamil | `ta-IN` | |
| Telugu | `te-IN` | |
| Bengali | `bn-IN` | |
| Marathi | `mr-IN` | |
| English (India) | `en-IN` | Doctor dictation default |

Bhojpuri and other dialects: captured best-effort via Hindi; the original text is
always kept so the doctor can check.
