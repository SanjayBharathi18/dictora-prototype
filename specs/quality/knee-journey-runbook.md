---
title: Knee journey runbook
purpose: The ten beats of Meenakshi's knee journey (platform.md §5) as exact clicks and words, for user tests and the finale demo.
read-when: Before a rehearsal, a user test or the demo of the patient platform; after a reset.
owns: the knee journey's click path, its demo controls, what zero keys changes, known gaps
---

# The knee journey — runbook

Everyone here is fictional and every screen says Demo where data is demo data. The table is what you see with
zero keys; §2 says what keys change. The same beats run as `server/journey.test.ts` (§3).

## 0. Setup and reset

1. **Start.** `npm run build`, then `npm start` (no `.env` needed: zero keys) → http://localhost:8080. Or
   `docker compose up --build`. Demo mode must be on (`DEMO_MODE=on`, the default).
2. **Windows.** Patient sessions are one per browser, so use two browser profiles (or one normal and one private
   window):
   - **A — Karthik's phone:** `/me/`. Sign in as **9000000022** (her son, family access).
   - **B — Meenakshi's phone:** `/me/` in the private window. Sign in as **9000000021**. She shares her record and
     answers the doctor herself (C18), and asks her own questions in beats 7, 8 and 10.
   - **C — Dr Vikram's laptop:** a second tab in window A: `/` then the header's **Demo sign-in** →
     **Dr Vikram Shetty · Banyan Tree Orthopaedic Hospital**. A doctor and a patient session live side by side.
     His header now has **Shared record** and **Inbox** (with the count of open items).
3. **Reset** before every run, with the server running:
   `curl -X POST -H "content-type: application/json" http://localhost:8080/api/demo/reset`. Hosted, use the live
   link's address and add `-H "x-demo-admin: <code>"` with the demo admin code. Or stop the server and run
   `npm run seed`. No page has a reset button. Dates are relative to the day of the reset, so reset on the day of
   the demo.
4. **Start state** (check once): her record (**My record**) has three GP visits (Aug, Sep, Oct, Dr Ananya Rao),
   the X-ray report, the old prescription and two ABHA records; home pincode 560011; no PM-JAY card saved; nothing
   at Banyan Tree; the "People like me" notice not answered yet; in **Ask about my medicines**, one Demo question
   and answer (her sugar tablet, Oct); Dr Vikram's inbox empty.

Sign-in, every phone: type the number → **Get code** → the demo code is shown and filled in (no SMS in the demo)
→ **Sign in**. Karthik has one profile, Amma's, so her home opens at once. Her phone shows the app in Tamil (her
language), and Karthik's does from beat 1; the button names below are the English ones.

## 1. The ten beats

| # | Who, where | Clicks | Say or type | You see (zero keys) |
|---|---|---|---|---|
| 1 | Karthik, A | Sign in → **Settings** → "Language of the app, for me" → **தமிழ்** → back home → **Play** | — | Home in Tamil: "Medicines for Meenakshi today", her GP's doses, the Demo steps box |
| 2 | Meenakshi, B | **Share with a doctor** → **Show my code** (QR + 6-digit code) | — | "Waiting for the doctor…" |
| 2 | Dr Vikram, C | Header **Shared record** → type her 6-digit code → **Ask her to share** | — | "Waiting for approval" |
| 2 | Meenakshi, B | Her phone asks in Tamil: Dr Vikram at Banyan Tree wants to see her record | "ஆமா" (or tap Yes) | Doctor page opens the brief: problems, medicines, sulfa allergy, X-ray (KL grade IV), open loops (HbA1c pending, diclofenac stopped for gastritis, ankle and BP watch, orthopaedics referral), each with its source |
| 3 | Dr Vikram, C | **Ask her record** box: type, or dictate with Wispr Flow | "any GI bleed history?" | Rules mode: quoted passages (NSAID gastritis, Aug; "Stop diclofenac"), each with its source |
| 4 | Dr Vikram, C | **See her today** → **Start a consult** (token 501) → consent: her "ஆமாம்" or **tap** → Diagnosis box → Plan box → read-back → **Confirm** | Diagnosis: "Primary osteoarthritis of the right knee, severe, KL grade 4." Plan: "Right total knee replacement under PM-JAY. Physiotherapy before surgery. Review after 2 weeks." | Rules mode note: the TKR plan, follow-up in 2 weeks, no medicines; confirmed |
| 5 | Karthik, A | **The P5 notice first:** **People like me** → "Before we compare" → **Hear it and answer** (read or play it to her) | She: "ஆமாம்" (or tap Yes) | 23 of 30 like her walked with a stick or better by 6 weeks; up to 8 cases, % similar, progress; "Demo data: synthetic patients" |
| 5 | Dr Vikram, C | Her record → **Patients like this one** panel (before her yes it waits for her answer; reload) | — | The same cases at Banyan Tree, % match, 6-week progress |
| 6 | Karthik, A | **Is it covered by PM-JAY?** → **Use the demo card** → confirm by tap → Banyan Tree, knee replacement | — | Four answers: cashless here, the procedure, ₹65,000 [N], pre-authorisation; the referral found (Dr Ananya's, Oct); checklist; draft; the desk; "Indicative only; the scheme decides." |
| 7 | Karthik, A | Home → **Demo steps** box → **After surgery** | — | "Demo: time skipped to after surgery": planning visit (his consult, moved back 20 days) and discharge (7 days ago). Home lists the discharge medicines |
| 7 | Meenakshi, B | Home → **Ask about my medicines** → **Ask by voice** (or type in the box) | "இரத்தம் உறைதல் மாத்திரை எப்போது?" (or type "When do I take the blood thinner?") | Green "From your record", Rules mode: "Dr Vikram Shetty எழுதிய மருந்துச் சீட்டிலிருந்து, <discharge date>: APIXABAN 2.5 — 1 மாத்திரை, காலை மற்றும் இரவு, 14 நாட்கள்.", its source (his discharge prescription) and **Play** |
| 7 | Meenakshi, B | The same box: type, or say it in English | "Can I take my old pain tablet?" | Amber "Sent to Dr Vikram Shetty": "இதை Dr Vikram Shetty அவர்களுக்கு அனுப்பியுள்ளேன். பதில் இங்கே கிடைக்கும்." (I've sent this to Dr Vikram Shetty. You'll hear the reply here.) A treatment question is never answered (C16) |
| 7 | Dr Vikram, C | Header **Inbox** (1) → the question → reply box: Wispr Flow, the mic, or type → **Preview** → **Send** | "Do not take the old diclofenac. For pain, take paracetamol 650 after food; tramadol only if the pain is severe." | Her words and the English, and the lines of her record that bear on it: Dr Ananya's "Please stop the diclofenac; it is causing the stomach burning" (Aug), then his paracetamol and tramadol rows. Preview: "No translation key on this server: she will see your English, with a note in Tamil that it is in English." After Send the count goes to 0 |
| 7 | Meenakshi, B | Home | — | "Dr Vikram Shetty replied" (in Tamil) under the title → tap → **Ask about my medicines** shows his reply in English, the note "In English: a translation needs the speech service." in Tamil, and Play. Back home, the chip is gone |
| 8 | Meenakshi, B | **Ask about my medicines** → type or say → **Yes, search** (or say "ஆமா") | "What is DVT?" | First only the offer, in Tamil: search trusted health sites? It would be general information, not from your doctor (nothing is fetched before her yes). Then blue "General information · not from your doctor · saved copy": that warning first, the title "ஆழ் நரம்பில் இரத்த உறைவு (DVT)", the MedlinePlus summary in English, the MedlinePlus credit |
| 8 | Meenakshi, B | **Ask by voice** | "நெஞ்சு வலிக்குது" (my chest hurts) | At once, only the fixed reply in Tamil, shown and spoken: "இது அவசர நிலையாக இருக்கலாம். உடனே அருகிலுள்ள மருத்துவமனைக்குச் செல்லுங்கள், அல்லது 108-ஐ அழையுங்கள்." with **Call 108**. No AI runs. Dr Vikram's and Dr Ananya's inboxes get a red "Emergency alert" |
| 8 | Dr Vikram, C | **Inbox** → the alert → **Mark as seen** | — | The count goes back to 0 |
| 9 | Karthik, A | **My medicines nearby** | — | Pincode 560011; the 7 discharge medicines; Shriniwas Medicals first (all items, 0.5 km, real phone, prices with sources, demo stock); Banyan Tree's pharmacy without amlodipine and where to get it; the PM-JAY 15-day note; **Send prescription ahead** gives the WhatsApp/SMS text |
| 10 | Karthik, A | Demo steps → **Set the demo clock to 8 PM** | Home asks "Did you take it?" for Apixaban, Metformin, Paracetamol: "ஆமா" (or tap **Taken**) | Saved; each dose shows Taken |
| 10 | Meenakshi, B | **Ask about my medicines** → "How is your knee today? Better, same or worse?" | Tap **Better** (or say "பரவாயில்லை") | "Today: Better", in Tamil |
| 10 | Dr Vikram, C | **Shared record** (her record, still open from beat 2) → reload | — | "Since her last visit" (from the discharge, at your hospital): the doses she took; "Felt better"; her questions since the discharge: "Can I take my old pain tablet?" (replied), "What is DVT?" (answered), the Tamil ones as she said them, marked "(not translated)"; the chest-pain alert |

**Who replies in beat 7.** CH-12 sends a treatment question to the doctor of her latest visit whose prescription
or advice names the medicine. After the After surgery step that is Dr Vikram's discharge (paracetamol and
tramadol), so "Can I take my old pain tablet?" goes to **Dr Vikram**, with her GP's diclofenac stop quoted first.
Before the step it goes to Dr Ananya Rao. "Can I stop the blood thinner?" also goes to Dr Vikram (his apixaban
row) and works as a second example. With zero keys, a question said in Tamil reaches him in Tamil, marked "not
translated", so for his inbox type or say it in English.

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
| 7 | The step is the same. Her answer from templates ("Rules mode"), from her prescription rows; the forward in her words (Tamil marked "not translated"); his reply reaches her in English with a note | The ask engine's quoted answer, translated under the checks (numbers and medicine names kept); her Tamil question translated for him; his reply previewed and sent in Tamil with its back-translation, and spoken to her |
| 8 | The saved MedlinePlus copy (English, the title in Tamil); the 108 reply and the alerts | A grounded summary of the live MedlinePlus page, translated; the 108 reply is the same, never AI |
| 10 | The same check-in and feeling; Tamil questions marked "(not translated)" in his brief | Her questions in English in his brief |

## 3. The same journey as tests

- `node --test server/journey.test.ts`: beats 1–10 as API calls on one zero-key app, with the words above, then
  revoke → 403. `server/demo-journey.test.ts` pins the start state, the After surgery step and
  who gets a forwarded question.
- `npm run test:e2e`: two browser checks. Karthik: sign-in → Amma → record → visit → instructions → "Taken" by
  tap; and the doctor header at 1280 and 1024 with Dr Vikram signed in (badges on screen, BUG-128). Once per
  machine: `npx playwright install chromium` (on Linux add `--with-deps`). Both passed here (Chromium 160). This
  dev container had no browser libraries or fonts and the test must not change the system, so they were
  unpacked in user space: `apt-get download` the libraries Chromium names in `ldd`, `dpkg -x` them into a
  folder, then run with `LD_LIBRARY_PATH` and a `FONTCONFIG_FILE` pointing at DejaVu fonts.

## 4. Known gaps

- The "time skipped" label is in the Demo steps box, the step's reply and each visit's audit trail; her timeline
  shows each Banyan Tree visit's Demo chip but no per-visit "time skipped" chip (a timeline field, CH-09).
- After surgery is one-way until the next reset; run the beats in order (beat 4 before beat 7).
- The step moves visits back, not her thread: a question asked before it also counts as "since" the discharge.
  Ask beat 7 and 8's questions after the step.
- With zero keys she reads Dr Vikram's reply in English, with a note in Tamil; hearing it in Tamil (platform.md
  beat 7) needs the speech key.
- The box's runbook link opens this file on GitHub `main`: it works once the branch is merged and pushed.
- Demo steps strings: Tamil written with care, the other languages need a native review.
