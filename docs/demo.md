---
title: Demo
purpose: Seed data, the sample consultation the tests use, the demo story (the knee journey), the video plan and the deck outline.
read-when: Building seed data or test fixtures, or preparing the demo, the video or the deck.
owns: seed patients, the sample consultation, the demo story, the video plan, deck outline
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
| 14 | **Ramesh Kumar** | 45 M | Hindi/Bhojpuri | 9845012345 | Allergy: penicillin; last visit 49 days ago (token 22): URTI, Paracetamol + Cetirizine | Not in today's queue: a returning patient to add by voice ("Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi"); his phone number finds his record (revisit) |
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

## 2. The sample consultation (`shared/demo/script.ts`)

`DEMO` holds the Round 2 sample consultation, Ramesh's visit: `talk` (lines of `{ speaker, lang, text }`),
`examine`, `diagnose`, `plan`, `fix`, `allergyTry`, and `qaOutput`, a model-style Q&A answer for `talk`. No page
plays it, and no stage answers from it. The tests use it as their standard example: `server/app.test.ts` runs the
whole consult through the API in Rules mode, and the grounding tests check that `qaOutput` and the rules results
survive the guard. To show the doctor's consult by hand, say, dictate or type these lines: with zero keys the
rules file them ("Rules draft"; [integration.md](integration.md) §3), with a key the live AI does.

**Q&A tab — consent (patient, hi-IN)** — the Hindi consent text is spoken, then:
- Pt: "हाँ जी, ठीक है।" (or the doctor taps "Patient agreed")

**Q&A tab — conversation (Hinglish, hi-IN)**
1. Dr: "Namaste Ramesh ji, batayiye kya taklif hai?"
2. Pt: "Doctor sahab, chaar din se bukhar hai, raat ko zyada ho jaata hai."
3. Dr: "Khansi bhi hai?"
4. Pt: "Haan, sukhi khansi hai aur gale mein bahut dard hai, khana nigalne mein dikkat."
5. Dr: "Koi dawai li?"
6. Pt: "Ghar pe Dolo li thi do din, thoda aaram mila."
7. Dr: "Pichli baar penicillin se allergy hui thi na?"
8. Pt: "Haan ji, rash aa gaya tha."

→ With live AI: the conversation as Doctor / Patient turns in English (original words
below each), chief complaint, and a Clinical Q&A summary: fever 4 days worse at night · dry cough, severe sore throat, painful
swallowing · took Dolo (paracetamol) 2 days with some relief · penicillin allergy (rash). In Rules mode: the four
questions, each with its answer in the words said.
Chip: "Allergy mentioned: penicillin (on file)".

**Diagnosis tab (Dr, one dictation: Wispr Flow, the mic or typed)**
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
- Dr: "Dictora confirm." → Send tab opens with the real elapsed time.

**Send tab**
- WhatsApp message preview for Ramesh (+91 98450 12345): instructions in Hindi, English
  medicine schedule, tests, follow-up, "Listen again" link, banner. The instructions below
  can be played to him.

**Patient instructions (hi-IN, spoken)**
> नमस्ते रमेश जी।
> PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक।
> CETIRIZINE 10 — 1 गोली, रात को सोते समय, 5 दिन तक।
> गुनगुने नमक वाले पानी से गरारे करें। पानी ज़्यादा पिएँ।
> 5 दिन बाद फिर से दिखाने आएँ। बुखार न उतरे तो पहले आएँ।
> — डॉ. अनन्या राव। कोई शक हो तो फार्मासिस्ट या डॉक्टर से पूछें।

## 3. The demo story: the knee journey

The demo follows Meenakshi in ten beats (platform.md §5): her son sets her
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
demo clock to 8 PM", the runbook).

Reset first: `npm run seed` with the server stopped, or `POST /api/demo/reset` (on a hosted deployment only with
the demo admin code; the runbook's §0 has the command). No page has a reset button. After surgery stays until the
next reset.

## 4. Video

The marketing video (1–2 minutes, decision A2) follows the knee journey. Its script is written with the redesign.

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
