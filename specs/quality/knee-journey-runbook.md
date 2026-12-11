---
title: Knee journey runbook
purpose: The ten beats of Meenakshi's knee journey (platform.md §5) as exact clicks and words, for user tests and the finale demo.
read-when: Before a rehearsal, a user test or the demo of the patient platform; after a reset.
owns: the knee journey's click path, its demo controls, what zero keys changes, known gaps
---

# The knee journey — runbook

**Draft (CH-16 Phase A).** Beats 7, 8 and 10 lose their "Phase B" notes once CH-12 (talk to my prescription, the
inbox) is merged. Everyone here is fictional and every screen says Demo where data is demo data.

## 0. Setup and reset

1. **Start.** `npm run build`, then `npm start` (no `.env` needed: zero keys) → http://localhost:8080. Or
   `docker compose up --build`. Demo mode must be on (`DEMO_MODE=on`, the default).
2. **Windows.** Patient sessions are one per browser, so use two browser profiles (or one normal and one private
   window):
   - **A — Karthik's phone:** `/me/`. Sign in as **9000000022** (her son, family access).
   - **B — Meenakshi's phone:** `/me/` in the private window. Sign in as **9000000021**. She shares her record and answers the doctor herself (C18).
   - **C — Dr Vikram's laptop:** a second tab in window A: `/` then the header's **Demo sign-in** →
     **Dr Vikram Shetty · Banyan Tree Orthopaedic Hospital**. A doctor and a patient session live side by side.
3. **Reset** before every run: on `/` (the queue), **Reset demo data**. Hosted, open `/?admin=1` and type the demo
   admin code. Dates are relative to the day of the reset, so reset on the day of the demo.
4. **Start state** (check once): her record (**My record**) has three GP visits (Aug, Sep, Oct, Dr Ananya Rao),
   the X-ray report, the old prescription and two ABHA records; home pincode 560011; no PM-JAY card saved; nothing
   at Banyan Tree; the "People like me" notice not answered yet.

Sign-in, every phone: type the number → **Get code** → the demo code is shown and filled in (no SMS in the demo)
→ **Sign in**. Karthik has one profile, Amma's, so her home opens at once.

## 1. The ten beats

| # | Who, where | Clicks | Say | You see (zero keys) |
|---|---|---|---|---|
| 1 | Karthik, A | Sign in → **Settings** → "Language of the app, for me" → **தமிழ்** → back home → **Play** | — | Home in Tamil: "Medicines for Meenakshi today", her GP's doses, the Demo steps box |
| 2 | Meenakshi, B | **Share with a doctor** → **Show my code** (QR + 6-digit code) | — | "Waiting for the doctor…" |
| 2 | Dr Vikram, C | Open `/record/` → type her 6-digit code → **Ask her to share** | — | "Waiting for approval" |
| 2 | Meenakshi, B | Her phone asks in Tamil: Dr Vikram at Banyan Tree wants to see her record | "ஆமா" (or tap Yes) | Doctor page opens the brief: problems, medicines, sulfa allergy, X-ray (KL grade IV), open loops (HbA1c pending, diclofenac stopped for gastritis, ankle and BP watch, orthopaedics referral), each with its source |
| 3 | Dr Vikram, C | **Ask her record** box: type, or dictate with Wispr Flow | "any GI bleed history?" | Rules mode: quoted passages (NSAID gastritis, Aug; "Stop diclofenac"), each with its source |
| 4 | Dr Vikram, C | **See her today** → **Start a consult** (token 501) → consent: her "ஆமாம்" or **tap** → Diagnosis box → Plan box → read-back → **Confirm** | Diagnosis: "Primary osteoarthritis of the right knee, severe, KL grade 4." Plan: "Right total knee replacement under PM-JAY. Physiotherapy before surgery. Review after 2 weeks." | Rules mode note: the TKR plan, follow-up in 2 weeks, no medicines; confirmed |
| 5 | Karthik, A | **The P5 notice first:** **People like me** → "Before we compare" → **Hear it and answer** (read or play it to her) | She: "ஆமாம்" (or tap Yes) | 23 of 30 like her walked with a stick or better by 6 weeks; up to 8 cases, % similar, progress; "Demo data: synthetic patients" |
| 5 | Dr Vikram, C | Her record → **Patients like this one** panel (before her yes it waits for her answer; reload) | — | The same cases at Banyan Tree, % match, 6-week progress |
| 6 | Karthik, A | **Is it covered by PM-JAY?** → **Use the demo card** → confirm by tap → Banyan Tree, knee replacement | — | Four answers: cashless here, the procedure, ₹65,000 [N], pre-authorisation; the referral found (Dr Ananya's, Oct); checklist; draft; the desk; "Indicative only; the scheme decides." |
| 7 | Karthik, A | Home → **Demo steps** box → **After surgery** | — | "Demo: time skipped to after surgery": planning visit (his consult, moved back 20 days) and discharge (7 days ago). Home lists the discharge medicines |
| 7 | (Phase B) | **Ask about my medicines** | "when do I take the blood thinner?" / "Can I stop the blood thinner?" | Phase B: the quoted answer; the forward to Dr Vikram's inbox, his reply |
| 8 | (Phase B) | **Ask about my medicines** | "What is DVT?"; an emergency phrase | Phase B: opt-in education; the fixed 108 reply and an alert |
| 9 | Karthik, A | **My medicines nearby** | — | Pincode 560011; the 7 discharge medicines; Shriniwas Medicals first (all items, 0.5 km, real phone, prices with sources, demo stock); Banyan Tree's pharmacy without amlodipine and where to get it; the PM-JAY 15-day note; **Send prescription ahead** gives the WhatsApp/SMS text |
| 10 | Karthik, A | Demo steps → **Set the demo clock to 8 PM** | Home asks "Did you take it?" for Apixaban, Metformin, Paracetamol: "ஆமா" (or tap **Taken**) | Saved; each dose shows Taken |
| 10 | Dr Vikram, C | Reload her record | — | "Since her last visit" (from the discharge, at your hospital): doses she checked in. Phase B: her feelings and questions |

**After the demo:** her phone → **Share with a doctor** → **Stop sharing** → yes. Dr Vikram's next click gets "access ended"
(403).

## 2. Zero keys versus keys

| Beat | Zero keys (labelled) | With keys |
|---|---|---|
| 1, 10 | Browser voice, or none: the doses show and Play is offered | Cloud voice in Tamil |
| 2 | Her yes heard by the browser mic, or a tap | Cloud speech |
| 3 | "Rules mode": the record's passages, quoted, no summary | A quoted answer with citations (Gemini) |
| 4 | "Rules mode" note from the dictated English (D1: no scripted Tamil consult) | Live structuring of the dictation and of a Tamil–English conversation |
| 5, 6, 9 | Same answers: rules and demo data, labelled (synthetic cases, demo card, demo stock) | Card photo read by the model (beat 6) |
| 7 | The step is the same; Phase B answers are template answers | Phase B |

## 3. The same journey as tests

- `node --test server/journey.test.ts`: beats 1–10 as API calls on one zero-key app, then revoke → 403 and the
  Hindi tour. Beats 7, 8 and 10's CH-12 parts are `todo` until Phase B.
- `npm run test:e2e`: one browser path (sign-in → Amma → record → visit → instructions → "Taken" by tap). Once per
  machine: `npx playwright install chromium` (on Linux add `--with-deps`). It passed here (Chromium 160). This dev
  container had no browser libraries or fonts and the test must not change the system, so they were unpacked
  in user space: `apt-get download` the libraries Chromium names in `ldd`, `dpkg -x` them into a folder, then
  run with `LD_LIBRARY_PATH` and a `FONTCONFIG_FILE` pointing at DejaVu fonts.

## 4. Known gaps (draft)

- The guided coach-mark tour waits for the redesign [A4].
- The "time skipped" label is in the Demo steps box, the step's reply and each visit's audit trail; her timeline
  shows each Banyan Tree visit's Demo chip but no per-visit "time skipped" chip (a timeline field, CH-09).
- After surgery is one-way until the next reset; run the beats in order (beat 4 before beat 7).
- The box's runbook link opens this file on GitHub `main`: it works once the branch is merged and pushed.
- Demo steps strings: Tamil written with care, the other languages need a native review.
