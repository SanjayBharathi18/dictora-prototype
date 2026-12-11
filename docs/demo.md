---
title: Demo
purpose: Seed data, the scripted demo consultation, the judge tour steps, the video script and the deck outline.
read-when: Building seed data, fixtures, the scripted voice source, the judge tour, or preparing the video/deck.
owns: seed patients, scripted consultation script, judge tour steps and timings, video script, deck outline
---

# Demo

## 1. Seed data (`server/db/seed.ts`, runs when the DB is empty or on `npm run seed`)

Clinic: **City District Hospital**, OPD 3 – General Medicine, MG Road, Bengaluru.
Doctor: **Dr Ananya Rao**, MBBS, MD (General Medicine), Reg. KMC 12345 (fictional).

| Token | Name | Age/Sex | Language | Phone | History | Today |
|---|---|---|---|---|---|---|
| 11 | Priya Sharma | 29 F | Hinglish (hi-IN) | 9000000011 | — | **Done** (2 min 12 s), Dx viral fever |
| 12 | Mohammed Irfan | 52 M | Hindi | 9000000012 | T2DM, HTN; last visit 28 days ago (token 9): Metformin 500 BD, Telmisartan 40 OD | **Done** (3 min 05 s) |
| 13 | Suresh Gowda | 38 M | Kannada | 9000000013 | — | Waiting |
| 14 | **Ramesh Kumar** | 45 M | Hindi/Bhojpuri | 9845012345 | Allergy: penicillin; last visit 49 days ago (token 22): URTI, Paracetamol + Cetirizine | Not in the queue: the tour's quick add brings him in on token 14, or the first free token from 901 (**judge tour patient**, revisit) |
| 15 | Lakshmi | 62 F | Tamil | 9000000015 | Hypothyroidism (chronic condition; no medicine is stored) | Waiting |
| 16 | Anjali Das | 24 F | Bengali | 9000000016 | — | Waiting |

All names and numbers are fictional. Show "Demo data" badge while `DEMO_MODE=on`.

**The patient platform's cast** (`shared/demo/meenakshi.ts`, `server/db/seed-platform.ts` and each feature's
seed): **Meenakshi Sundaram**, 72 F, Tamil, 9000000021 (`p-meenakshi`): type 2 diabetes, hypertension, sulfa
allergy, right-knee osteoarthritis; three GP visits with Dr Ananya Rao (about 4, 3 and 2 months back), an X-ray
report (KL grade IV), an old prescription and two ABHA records (demo); home pincode 560011. **Karthik**, her son,
9000000022: family access with her recorded yes. **Dr Vikram Shetty**, MS (Orthopaedics), at **Banyan Tree
Orthopaedic Hospital** (`h-banyan`, Jayanagar, PM-JAY empanelled for orthopaedics; tokens from 501). Synthetic
P5 cases, demo pharmacy stock, the demo PM-JAY card and one seeded question and answer in her thread (about her
sugar tablet, October) are labelled Demo.

Past visits are dated relative to the seed day (49 and 28 days back), so the "last visit"
dates move with the calendar. Every seeded visit has real times on its own day (BUG-011):
a past visit starts at 09:30 IST + (token mod 60) × 8 min, so a token from 501 stays on its own day
(BUG-127); today's done visits end shortly before
the seed time (never before 00:30 IST); each patient arrives 5–20 min before the start,
and the confirm time is the start plus the consult time shown above.

## 2. Scripted consultation (`shared/demo/script.ts`)

`DEMO` holds the tour's texts: `quickAdd`, `consentAnswer`, `talk` (lines of
`{ speaker, lang, text }`), `examine`, `diagnose`, `plan`, `fix`, `allergyTry` and
`qaOutput`. The scripted voice (`src/voice/scripted.ts`) shows the words one by one as
interim text: the conversation at 5.5 words/s, the consent answer at 3 words/s and the
read-back answers at 2 words/s. Each conversation line then becomes a final segment.
The doctor's dictations are typed into the boxes letter by letter (source `scripted`).

There is no `fixtures/` folder. The only scripted AI answer is `DEMO.qaOutput`, used
for the Q&A stage when the text is exactly the rendered `DEMO.talk`
(`server/ai/stage-runner.ts`). Every other scripted dictation goes to the live AI when
there is a key, else to the rules ("Rules draft"; [integration.md](integration.md) §3).

The judge tour always runs in **Hindi** (whatever the header's "Patients speak" setting).

**Q&A tab — consent (patient, hi-IN)** — the Hindi consent text is spoken, then:
- Pt: "हाँ जी, ठीक है।"

**Q&A tab — conversation (Hinglish, hi-IN)**
1. Dr: "Namaste Ramesh ji, batayiye kya taklif hai?"
2. Pt: "Doctor sahab, chaar din se bukhar hai, raat ko zyada ho jaata hai."
3. Dr: "Khansi bhi hai?"
4. Pt: "Haan, sukhi khansi hai aur gale mein bahut dard hai, khana nigalne mein dikkat."
5. Dr: "Koi dawai li?"
6. Pt: "Ghar pe Dolo li thi do din, thoda aaram mila."
7. Dr: "Pichli baar penicillin se allergy hui thi na?"
8. Pt: "Haan ji, rash aa gaya tha."

→ Expected: the conversation as Doctor / Patient turns in English (original words
below each), chief complaint, and a Clinical Q&A summary: fever 4 days worse at night · dry cough, severe sore throat, painful
swallowing · took Dolo (paracetamol) 2 days with some relief · penicillin allergy (rash).
Chip: "Allergy mentioned: penicillin (on file)".

**Diagnosis tab (Dr, one dictation; Wispr Flow or mic in the live version)**
- "BP 140 by 90, pulse 88, temp 100.2, SpO2 97, throat congested, tonsils enlarged, no exudate, chest clear. Acute pharyngitis. Rule out strep throat."

→ Findings bullets (Vitals line + exam findings) and Diagnosis bullets (Acute pharyngitis; Rule out: strep throat).

**Plan tab** (medicines in the same breath are filed in Prescription)
- "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night.
  Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles,
  plenty of fluids. Review after 5 days, earlier if fever persists."

→ Prescription: Cetirizine row amber: "Dose not mentioned", "Duration not mentioned".

**Prescription tab — allergy moment (shows safety)**
- Dr: "Amoxicillin 500 one capsule three times a day for 5 days." → **red** flag "Patient
  allergic to penicillin (amoxicillin is a penicillin)". Dr: "Dictora delete last." → Undo toast.

**Prescription tab — fix by voice**
- Dr: "Cetirizine 10 one tablet at night for 5 days." → row updated, flags cleared.
- (Voice edits such as "Dictora change cetirizine duration to 5 days" are Tier 2 and not built.)

**Read-back**
- App: "Medicine 1. PARACETAMOL 650 milligram. One tablet. Twice daily, morning and night. After food. For 5 days. Is that correct?" Dr: "Yes."
- App: "Medicine 2. CETIRIZINE 10 milligram. One tablet. At bedtime. For 5 days. Is that correct?" Dr: "Haan."
- App: "All medicines confirmed. Say confirm to finish."

**Confirm**
- Dr: "Dictora confirm." → Send tab opens with the real elapsed time (about 2½ min in the tour).

**Send tab**
- WhatsApp message preview for Ramesh (+91 98450 12345): instructions in Hindi, English
  medicine schedule, tests, follow-up, "Listen again" link, banner. The tour does not
  open WhatsApp; the instructions below are spoken.

**Patient instructions (hi-IN, spoken)**
> नमस्ते रमेश जी।
> PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक।
> CETIRIZINE 10 — 1 गोली, रात को सोते समय, 5 दिन तक।
> गुनगुने नमक वाले पानी से गरारे करें। पानी ज़्यादा पिएँ।
> 5 दिन बाद फिर से दिखाने आएँ। बुखार न उतरे तो पहले आएँ।
> — डॉ. अनन्या राव। कोई शक हो तो फार्मासिस्ट या डॉक्टर से पूछें।

## 3. Judge tour (target 3:00, max 3:30)

How the tour behaves:

- It always uses the seeded Ramesh Kumar (with the penicillin allergy), taken from `POST /api/demo/tour`, and token 14, or the next free token from 901 when 14 is already used today. It never deletes a visit, so several judges can run it on the shared link.
- Each beat waits for its result before the next one. If a beat does not produce what the script needs (a request fails, the allergy flag is missing, confirm is blocked), the tour stops at that step, says why, and never shows "complete".
- Exit, Close, a reload or going back to the queue ends the tour. It never restarts by itself.

Coach-mark texts are in `src/home/main.ts` (steps 1–2) and `src/consult/main.ts` (steps 3–9).

| # | Time | Screen | What the judge sees | Coach-mark text |
|---|---|---|---|---|
| 1 | 0:00 | Queue | Stats tiles, 6 patients | "A busy OPD: patients waiting with tokens. Every minute saved per patient means more patients seen before the OPD closes." |
| 2 | 0:15 | Add patient | Quick-add fills by voice; returning patient found | "Ramesh arrives. The doctor adds him by voice — Dictora fills the form and finds his old record by phone number." |
| 3 | 0:35 | Q&A — consent | Hindi consent spoken; "हाँ जी" heard | "Consent first — Dictora asks the patient in their own language (picked once in the header) and listens for “yes”." |
| 4 | 0:50 | Q&A — conversation | Hindi transcript streams; conversation written up in English, turn by turn | "Q&A: doctor and patient just talk — here in Hindi. Speech is transcribed and translated live; on stop Dictora writes the conversation up in English, turn by turn." |
| 5 | 1:25 | Diagnosis | One dictation → Findings bullets (vitals + exam) and Diagnosis bullets | "Diagnosis: the doctor speaks findings and the diagnosis in one go. They become bullet points. Dictora never suggests a diagnosis." |
| 6 | 1:40 | Plan | Tests, nursing order, advice, follow-up auto-filed; medicines go to Prescription | "Plan: one breath → tests, an injection for the nurse, advice and follow-up, each filed automatically. Medicines said in the same breath go to the Prescription tab." |
| 7 | 1:55 | Prescription | Cetirizine amber; amoxicillin → red allergy flag; "Dictora delete last"; Cetirizine fixed by voice | "Prescription: Cetirizine is flagged amber — dose and duration were not said. Safety check: if the doctor adds amoxicillin, Dictora flags a red allergy clash (Ramesh is allergic to penicillin)." |
| 8 | 2:25 | Prescription | Read-back of each medicine + "yes"; Confirm | "Every medicine is read back aloud for the doctor's “yes”. Nothing is final until the doctor confirms." |
| 9 | 2:45 | Send | WhatsApp message in Hindi; instructions spoken; print / nurse board / pharmacy / QR | "Send: the prescription goes to Ramesh's phone on WhatsApp — in Hindi, with the schedule in English and a link to hear it again. The instructions are also spoken to him now." |

End card: "Try it live" · "A5 Rx" · "Nurse board" · "Pharmacy".

### 3.1 The knee journey (the patient platform)

Next to the Hindi tour, the platform demo follows Meenakshi in ten beats (platform.md §5): her son sets her
app to Tamil (1); she shares her record with Dr Vikram by her spoken yes (2); he asks her record (3) and
dictates the TKR plan in a consult (4); "People like me" after her yes to the notice (5); "Is it covered by
PM-JAY?" with the demo card (6); the **After surgery** demo step (7: the planning visit 20 days back and the
discharge 7 days back, labelled "Demo: time skipped to after surgery"); in Tamil she asks when to take the
blood thinner and gets his discharge row, quoted, and "Can I take my old pain tablet?" goes to **Dr Vikram**
(his discharge prescribes paracetamol and tramadol), who replies from his inbox (7); "What is DVT?" after her yes,
and an emergency phrase with the fixed 108 reply and alerts (8); "My medicines nearby" (9); the evening "Did you
take it?", "How is your knee today? Better", and the doctor's "Since her last visit" (10). The exact clicks, words and windows are in the
[knee journey runbook](../specs/quality/knee-journey-runbook.md); the same beats run as
`server/journey.test.ts`. The patient app home shows a **Demo steps** box in demo mode (After surgery, "Set the
demo clock to 8 PM", the runbook). Reset first; After surgery stays until the next reset.

## 4. Video script (2:30–3:00, public link)

| Time | Visual | Narration (record with good mic; English, with real Hinglish audio in the consult) |
|---|---|---|
| 0:00 | OPD crowd photo/stock (licensed) → handwritten Rx close-up | "In India's OPDs, a doctor sees up to 150 patients a day — and spends a big part of each visit writing by hand." |
| 0:12 | Text: "2–3 min per patient · illegible Rx · patients sent home unseen" | "Prescriptions get misread. Patients who speak Kannada or Tamil get lost in translation. And high token numbers go home unseen." |
| 0:22 | Logo: Dictora — "The doctor talks. Dictora writes. The patient understands." | "Dictora is a voice scribe for OPD doctors." |
| 0:30 | Live: quick-add by voice with Wispr Flow (show the Flow pill on screen) | "The doctor adds a patient by voice. Returning patients are found instantly." |
| 0:42 | Live consent in Hindi | "Consent comes first, in the patient's own language." |
| 0:52 | Live Hindi conversation → English Doctor / Patient turns | "Doctor and patient just talk. Dictora turns it into a clean English history, keeping the original words." |
| 1:15 | Diagnosis tab: findings + diagnosis dictated with Wispr Flow | "While examining, the doctor speaks the findings and diagnosis — hands stay on the patient." |
| 1:35 | Plan: one breath → tests, injection filed; Prescription: amber flag, voice fix, allergy red flag | "One sentence becomes a prescription, a lab order and a nursing task. Missing doses and allergy clashes are flagged — Dictora never suggests medicines." |
| 2:05 | Read-back + "Dictora confirm" | "Every medicine is read back for a yes. Nothing is final until the doctor confirms." |
| 2:18 | Send tab: WhatsApp message in Hindi; A5 Rx, lab slip, nurse board, pharmacy, Hindi voice + QR on a phone | "The pharmacist gets a typed prescription. The nurse gets the injection order. The patient hears the schedule in Hindi — and can replay it at home." |
| 2:38 | Stats tile + pilot targets | "Our pilot targets: 30% shorter consultations, 70% fewer pharmacy calls, half as many patients sent home unseen." |
| 2:50 | Repo + live link + "Built hands-free with Wispr Flow" | "Dictora. Built for Bharat, built by voice." |

## 5. Deck outline (8–10 slides, "On your theme")

1. Title: Dictora — voice scribe for India's OPDs (team, track: Healthcare)
2. Problem: the 3-minute consultation, handwriting, language gap, unseen patients (numbers from [problem.md](problem.md))
3. Users & moments: doctor, patient, pharmacist, nurse, lab
4. Why voice first (4 bullets)
5. The flow (diagram from [concept.md](concept.md) §3)
6. Demo screenshots: Q&A → Diagnosis → Prescription (read-back) → Send
7. How we used Wispr Flow + architecture ([integration.md](integration.md))
8. Safety & privacy: never suggests, read-back, confirm gate, LASA, allergy check, consent, no audio stored, DPDP
9. Impact & pilot metrics ([problem.md](problem.md) §5)
10. Roadmap: ABDM/ABHA integration, SMS / WhatsApp Business API sending, offline, specialty templates, voice intake kiosk at scale
