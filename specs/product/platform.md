---
title: The Dictora platform (patient first)
purpose: The definition of what Dictora is from 10 Dec 2026, a patient-first platform built on one record, and the shared design every change from CH-09 to CH-16 builds on.
read-when: Before writing or building any change from CH-09 to CH-16, before the redesign, and before writing the pitch or the video.
owns: platform scope, actors, the record model, cross-feature design (data, API conventions, engines, zero-key behaviour), the demo journey, the build order
status: Approved, 10 Dec 2026. Every decision here traces to the decision log in platform-discovery.md §5 (IDs in brackets).
---

# The Dictora platform

> **In one paragraph.** A doctor speaks, and Dictora turns the visit into a doctor-verified record. That was the
> scribe, and it is still the way in. From 10 Dec the record belongs to the patient too [B1]. It follows her to the
> next doctor, who sees her story in one screen [P4]. She can talk to it in her own language at home [P2]. It
> finds her medicines in a pharmacy near home [P1], tells her honestly whether her operation is covered here
> [P3], and shows her how people like her did after the same treatment at this hospital [P5]. Her son can help
> [B7]. Everything works by voice first, in 7 languages [H1], and nothing is ever said without a source.

Decisions are cited by their ID in [platform-discovery.md](platform-discovery.md) §5. Research inputs:
[p5-privacy-law.md](p5-privacy-law.md) (P5 masking and its legal basis) and
[p3-pmjay-karnataka.md](p3-pmjay-karnataka.md) (the PM-JAY fact base). The safety rules that every change must
pass are C1–C21 in [constitution.md](../constitution.md).

## 1. How we build it

- **Working first, looks later** [A4]. Every feature gets a very basic, testable UI. The redesign of the whole
  platform comes after everything works, and the user decides it then. Until then, don't spend time on styling.
- **Nothing is cut** [A5]. Build all five ideas and the foundation they stand on.
- **Claude builds; the user tests and steers** [A3]. One change at a time, one commit per task, on `feat/platform`
  [A7]. Nothing is pushed without asking.
- **The demo is one journey** [P4.10]: Meenakshi's knee (§5). Seed data, tests and the video all follow it.

## 2. Who uses it

| Actor | Who | What they use | Signs in with |
|---|---|---|---|
| **Patient** | Meenakshi, 72, speaks Tamil, reads little | The patient web app (`/me/`), voice first | Phone + OTP [B2]; demo code on screen |
| **Family member** | Her son Karthik; reads English | The same app, her profile, invited by her [B7] | His own phone + OTP |
| **Doctor A** | Her doctor, Dr Ananya Rao (general medicine), at City District Hospital, the default hospital from the env (fictional, government) | Today's queue and consult screens; the inbox | Demo doctor sign-in |
| **Doctor B** | Her orthopaedic surgeon, Dr Vikram Shetty, at a hospital that runs Dictora | The shared record view (`/record/`), the consult screen, the inbox | Demo doctor sign-in |
| **Guest doctor** | Any doctor whose hospital doesn't run Dictora [B4] | The shared record view in guest mode, read-only plus a labelled note [P4.7] | Nothing: a name and hospital, typed once |
| **Hospital desk** | The Arogya Mitra (PM-JAY) desk; the front desk | P3's checklist and draft request (printed or shown) | — |

The hospitals and doctors are fictional, and labelled so [B8]. The pharmacies are real [P1.1].

## 3. The spine

```
   SOURCES (into her record)                      THE RECORD                        FEATURES (out of it)
 ┌───────────────────────────────┐       ┌──────────────────────────┐      ┌──────────────────────────────────┐
 │ Dictora visits: confirmed note│──────▶│ one patient, many        │─────▶│ P4  the next doctor knows my     │
 │   + transcript   [doctor-     │       │ hospitals                │      │     story: brief, open loops, ask│
 │   confirmed]                  │       │                          │─────▶│ P2  talk to my prescription:     │
 │ Her own recording of a visit  │──────▶│ every item carries its   │      │     answers, ask my doctor,      │
 │   [AI summary, not confirmed] │       │ source label  (C19)      │      │     reminders, check-ins         │
 │ Uploads: Rx, reports, scans   │──────▶│                          │─────▶│ P1  my medicines nearby          │
 │   [AI-read text]              │       │ she shares (QR, 24 h),   │─────▶│ P3  is it covered here (PM-JAY)  │
 │ ABHA records [demo]           │──────▶│ hides, invites family    │─────▶│ P5  patients like me (consented, │
 │ Guest doctor notes [labelled] │──────▶│   (C18)                  │      │     de-identified)               │
 └───────────────────────────────┘       └──────────────────────────┘      └──────────────────────────────────┘
        ▲ the consult screen (today's scribe) stays the main source [B6]
```

## 4. The features

Each feature lists what it does, what it never does, how it works with zero keys, and what the demo needs. The
change that builds it owns the detailed requirements.

### 4.0 Foundation (CH-09, CH-11)

**Identity** [B2]
- The patient signs in with her phone number and a one-time code.
- With no SMS provider (always, for the finale) and `DEMO_MODE=on`, the code is shown on screen, labelled
  "Demo code". With `DEMO_MODE=off` and no SMS provider, phone sign-in is unavailable and the app says so.
- Codes are hashed, expire after 5 minutes, allow 5 tries, and are rate-limited per phone and per client.
- Sessions are an httpOnly, SameSite=Lax cookie, `Secure` when hosted.
- An **account** is a phone number. It can reach several **profiles** (patients): her own, plus those of people
  who invited her as family. One family phone often serves an elder, and this handles that.
- **ABHA** [B2, P4.1d]: she can "link ABHA" with a number (any 14 digits in the demo). That imports two demo
  records from "other hospitals", labelled "ABHA (demo)". There is no real ABDM integration.

**Doctors and hospitals** [B8]
- New `hospital` and `doctor` tables. The env clinic becomes the default hospital, so the Round 2 flows keep
  working unchanged [B6].
- Doctors use a demo sign-in: pick a fictional doctor from a list, labelled "Demo sign-in". The queue and consult
  screens show that doctor's hospital; with no doctor signed in, they behave exactly as today.

**Family** [B7]
- She invites a family member by phone number and relation, after a spoken (or tapped) yes in her language.
- The invited account sees her profile: the record, the same instructions, reminders, alerts, P1 and P3. Each
  view and action is labelled with who did it ("Karthik (son)").
- She can remove them at any time. Family never changes sharing (C18).

**The record** [B1, P4.1, P4.5, P4.6]
- Her record is the union of her Dictora visits at every hospital and her **record items**: uploads, her own
  recordings, ABHA (demo) records and guest-doctor notes.
- Each item carries a **source label** (C19). The words below are the only labels, so they read the same
  everywhere:

  | Source | Label | Can be quoted to her as |
  |---|---|---|
  | Confirmed Dictora note | Doctor-confirmed · Dr X · date | Her doctor's words |
  | Dictora visit transcript | What was said in the visit · Dr X · date | "In the visit, Dr X said…" |
  | Her recording of a visit | AI summary of your recording · not checked by a doctor | Only with that warning |
  | Upload, text read by AI | Read by AI from your upload · not checked by a doctor | Only with that warning |
  | ABHA (demo) | ABHA record (demo) · hospital · date | Only with "(demo)" |
  | Guest doctor note | Note by Dr X (guest, hospital) · not through Dictora | As that doctor's note |

- **The hospital keeps its own record** [B1]. A hospital's doctors always see the visits made at that hospital.
  Anyone else sees them only through her share.
- **Hiding** [P4.6]: she can hide any visit or item from doctors she shares with. Hidden things are left out of
  every share, brief, answer and P5 match, and the doctor sees "Some visits are hidden by the patient." Hiding
  never deletes anything, and the hospital that made a visit still sees it.

**Record sources** (CH-11) [P4.1, P4.8]
- **Uploads:** a photo or PDF of a prescription, lab report, scan report or discharge summary.
  - With an LLM key, the AI reads the text (lab values, the radiologist's impression, medicines), each line
    linked to its page. It never interprets an image of the scan itself.
  - With zero keys, uploads are stored and shown, "Not read: AI reading needs a key". Three demo files (her X-ray
    report, an old prescription, an old discharge summary) come pre-read and are labelled demo.
- **Her own recording of a visit** with a doctor who doesn't use Dictora [P4.1b]:
  - First she confirms the doctor said yes (a tap plus a spoken yes), which is logged (C4).
  - It's recorded through the same chunked recorder as the consult, and transcribed. With an LLM key it's
    summarised into the record, labelled "AI summary of your recording · not checked by a doctor".
  - Audio is never stored; only the transcript is kept.
  - With zero keys, Web Speech gives the transcript where the browser supports the language, and there is no
    summary.

**Sharing** [P4.2]
1. She taps "Share with a doctor". The app shows a QR code and a 6-digit code, valid for 15 minutes.
2. Doctor B scans the QR, which opens `/record/?t=…`, or types the code on `/record/`. Signed-in doctors are
   identified; guests type their name and hospital [B4].
3. Her app then says, in her language, "Dr Vikram Shetty at Banyan Tree Orthopaedic Hospital wants to see your
   record. Allow for 24 hours?" She says yes or no (`parseYesNo`), or taps.
4. Access lasts 24 hours. She can revoke it at any time, and she sees every view in a log ("Dr Vikram opened
   your brief, 10:42").
5. Without her approval, or after revoking or expiry, the API answers 403 (C18).

**Languages and words** [H1]
- 7 languages: hi, kn, ta, te, bn, mr and en (`-IN`).
- The patient app's interface text lives in one table, `shared/i18n/ui.ts`, in all 7 languages, written
  carefully and marked "machine-quality, needs review". Spoken phrases live in `shared/i18n/phrases.ts`.
- She picks a language, and her family member may pick a different one for themselves.
- Anything free-form she hears (AI answers, a doctor's reply) is translated live under the faithfulness check
  (C5). With zero keys, only the fixed phrases are in her language, and free text says plainly that translation
  needs the speech service.

**Reminders** [H2, H7]
- Doctor-ordered only: doses from confirmed prescriptions (the pattern `1-0-1` with its timing → 8:00, 14:00 and
  20:00 by default), follow-up dates, pending tests and physiotherapy.
- In-app only. When she opens the app, what's due now or missed is shown and spoken: "It's 8 in the evening:
  paracetamol 650, one tablet after food. Did you take it?" Her yes or no is stored as a check-in [P2.6].
- For the demo, a labelled **demo clock** can move "now" to the next dose time.

**Installable** [B3]
- A web app manifest and a minimal service worker (network-first; it never serves stale data), so it can be
  added to the home screen. It must work on a cheap Android in Chrome.

### 4.1 P4 · The next doctor knows my story (CH-10, the main idea)

What doctor B gets after she approves the share:

1. **Case brief, first** [P4.3]. One screen:
   - **Problems:** diagnoses across visits, chronic conditions, the impressions from reports.
   - **Current medicines:** the latest prescription per drug from each doctor, minus stopped and finished ones,
     each "as of" a date.
   - **Allergies.**
   - **Key results:** lab values and impressions from uploads; BP and sugar trends from notes.
   - **Open loops.**
   - **Since last visit**, from P2: doses taken, how she felt, the questions she asked, and any alerts.
   - A line saying when some visits are hidden.

   Every line links to its source (C19). The brief is built deterministically from the record, so it works with
   zero keys.
2. **Open loops** [P4.4]. Only what earlier visits left open, never the AI's own clinical ideas (C1):
   - pending tests: ordered, with no later result in the record;
   - follow-ups due;
   - referrals;
   - stopped medicines, with the stated reason;
   - things to watch for that a doctor named ("come back if the ankles swell").

   Each loop has its source quote, visit, doctor and date. Rules derive the first three from structured notes.
   With an LLM key, stopped medicines and watch-fors are extracted from notes and transcripts with a
   `sourceText` that must be grounded (`isGrounded`); with zero keys, a rules regex finds them. A later result
   (an upload with the same test name) closes a loop.
3. **Timeline and transcripts.** Every visible visit and item, newest first, with labels. A visit opens to its
   note and transcript (English, with the original words).
4. **Ask the record** [P4.9, H4]. Doctor B asks by voice (mic or Wispr Flow) or text, in any of our languages:
   - The **ask engine** (§6.4) retrieves the matching chunks of the record and answers in English, quoting
     sources, e.g. "Diclofenac was stopped on 12 Aug for gastritis [Dr Ananya, 12 Aug]".
   - A verifier drops any claim whose quote isn't in the record.
   - With zero keys, it shows the matching passages ("Rules mode").
5. **Doctor B adds a visit** [P4.7]. A Dictora doctor starts a consult for her at their hospital, through the
   normal consult screen and its confirm gate (C2, C3). A guest doctor types or dictates a short note, saved as a
   guest-note item and labelled.
6. **P5 and P3 panels**, for the procedure doctor B plans (below).

### 4.2 P2 · Talk to my prescription (CH-12)

She asks by voice or text in her language. Typed Hinglish and Tanglish in English letters are accepted [P2.7].
Every question goes through this order:

1. **Emergency rules first** [P2.8] (C17).
   - Phrase lists in 7 languages, in native script and romanised: chest pain, can't breathe, fainting, heavy
     bleeding, a swollen painful leg with breathlessness, a fall, confusion, and so on.
   - A match gets one fixed reply in her language: "This could be an emergency. Go to the nearest hospital now
     or call 108."
   - It raises an alert in her doctors' inbox, with an audit event. No AI runs.
2. **Intent**, by rules first, then the LLM if a key exists. One of:
   - **About her record:** when or how to take a medicine, what the doctor said, her next visit.
   - **A personal treatment question** [P2.2] (C16): can I take, stop, skip, change or combine something, or a
     new symptom. This is **forwarded to her doctor**, and any directly relevant line of her record is quoted
     (for example, that diclofenac was stopped for gastritis). The assistant never answers it.
   - **General education:** "what is DVT?"
   - **Other.**
3. **Answer from her record** [P2.1].
   - The ask engine may quote any doctor-confirmed note and any visit transcript in her record, across all her
     doctors, naming the visit and doctor each time.
   - Uploads and her recordings are quoted only with "not checked by a doctor" (C15).
   - The answer is composed in English from quotes, checked (claims, drug names and numbers must appear in the
     cited sources), then translated into her language under `checkFaithful` (C5), and spoken.
4. **General education, opt-in** [P2.2, P2.3, P2.4].
   - She's offered "Search trusted health sites?" and chooses each time.
   - The answer comes only from the trusted list (WHO, MoHFW, ICMR, NHS, MedlinePlus), with the source named. It
     starts with a spoken warning ("This is general information, not from your doctor") and has its own colour
     and icon.
   - **Live:** we send only the extracted topic term (never her words or details) to MedlinePlus's public web
     service, then summarise the fetched text, grounded.
   - **Zero keys:** saved MedlinePlus summaries for the demo topics, labelled "saved copy".
5. **Ask my doctor** [A6, P2.5].
   - A forwarded question lands in the doctor's **inbox** with her original words and the English translation.
   - The doctor replies by voice or Wispr Flow in English [H4]. They see the translation and its
     back-translation before sending (C5).
   - She hears the reply in her language the next time she opens the app; it's also shown.
   - Questions go to the doctor of the visit they're about, else her latest doctor.
6. **Reminders and check-ins** [P2.6, H2, H7]. These come from §4.0 Reminders, and check-ins feed the "since last
   visit" summary.

**Never:** P2 never gives treatment advice, never answers personal questions from the internet, never invents a
dose, and never speaks without a source (C1, C15, C16).

**Zero keys:** rules handle intent, the answers are the matching record passages read through fixed templates in
her language, the doctor's reply stays in English with a note, and speech uses the browser.

### 4.3 P1 · My medicines nearby (CH-14)

- **Input:** her latest prescription (or any one she picks) and her home pincode, said or typed once [P1.5]. The
  demo home is Jayanagar, Bengaluru [P1.7].
- **Data** [P1.1]:
  - Real pharmacy and Jan Aushadhi locations around Jayanagar, from an OpenStreetMap snapshot (attributed
    "© OpenStreetMap contributors"), plus public store lists.
  - Real prices with their source and date.
  - **Simulated stock**, always labelled "demo stock".
  - A seeded table of pincode centroids.
- **Ranking** [P1.4, P1.6]:
  - Pharmacies with every item first, by distance.
  - Then the nearest with the most, plus what's missing and the nearest place for each missing item.
  - A hospital's own pharmacy is listed like any other.
- **Cost** [P1.3]: each pharmacy's price for her items. No generic or Jan Aushadhi substitutes are offered. A Jan
  Aushadhi store appears only when it stocks exactly what was prescribed (C1).
- **Actions** [P1.2]:
  - Call (`tel:`) or directions (a maps link).
  - **Send prescription ahead:** her phone's share sheet (or WhatsApp, SMS or copy, as today's `send_rx`) with
    the prescription text, so she or her son chooses where it goes. Nothing is sent to a real pharmacy
    automatically.
- **PM-JAY note:** after a covered surgery, her first 15 days of medicines are part of the package
  ([p3-pmjay-karnataka.md](p3-pmjay-karnataka.md) §5), so P1 says so.
- **Zero keys:** works fully. It's deterministic.

### 4.4 P3 · Is it covered here? (CH-13)

- **Cover:** PM-JAY only, including everyone aged 70+, which in Karnataka runs together with AB-ArK [P3.1].
  Private insurance, CGHS and ESI are out of scope.
- **How she tells us** [P3.2]:
  - **A photo of her card.** With an LLM key the AI reads it; it's confirmed by voice in her language. With zero
    keys, "Use the demo card".
  - **Saying it:** "I have the Ayushman card". Parsed by rules in 7 languages, then the LLM.
- **Which procedure** [P3.4]: the procedure in the doctor's plan automatically, or any she asks about. The list is
  curated, because there's no machine-readable package list (research §6). Anything else gets "I don't have this
  one yet; the Arogya Mitra desk or 14555 can tell you."
- **Four answers** [P3.3], from a deterministic rules engine over the sourced fact base:
  1. **Cashless here?** Is the hospital empanelled for that speciality? This is the fictional hospital's demo
     data, labelled. Plus the Karnataka caveat that some hospitals haven't accepted the 70+ card [N].
  2. **Procedure covered?** Yes in principle, for TKR [N]. Plus:
     - a private hospital needs a government-hospital referral and the state committee's approval (four pilot
       hospitals are exempt) [N] [P3.8];
     - whether TKR is reserved for public hospitals isn't known.
  3. **Out-of-pocket estimate.** The state package (₹65,000, paid by the scheme) [N]. Covered care must be free,
     including 3 days before and 15 days after hospitalisation [P]. Ask the desk about any charge.
  4. **Pre-auth help:** a checklist ("usually asked for": card, Aadhaar, referral, the doctor's note, the X-ray
     report), drawn from her record where possible, and a draft request for the desk.
- **Eligibility and enrolment** [P3.7]: if she has no card, everyone 70+ is eligible. Enrol through the Ayushman
  app or beneficiary.nha.gov.in with Aadhaar e-KYC [P].
- **Every answer** [P3.6] (C21):
  - never says "you are covered";
  - shows each fact's date and tag ([P], [N]);
  - ends "Indicative only; the scheme decides";
  - names the desk: the hospital's Arogya Mitra desk, SAST 1800 425 8330, or 14555.
  - The numbers (₹65,000, phone numbers) must survive translation (C5).
- **Zero keys:** works fully, except reading the card photo.

### 4.5 P5 · Patients like this one (CH-15)

- **Who sees it** [P5.1, P5.1b]: doctor B and the patient both see individual cases. They come only from past
  patients at the same hospital who opted in, after every masking rule in [p5-privacy-law.md](p5-privacy-law.md).
  One setting switches the patient view to summaries, if legal advice says the ABDM policy needs that.
- **Matching** [P5.2, P5.2b]:
  - Only past patients who had the same procedure the doctor planned (TKR).
  - Within them, similarity on the clinical picture: 10-year age band, sex, diagnosis group (ICD-10 3-character),
    side, severity (KL grade), comorbidities (diabetes, hypertension, …), BMI band, HbA1c band.
  - **Never on medicines, and medicines are never shown** (C1, C20).
- **Shown per case** [P5.3]: the similarity % rounded to the nearest 5, what matches and what differs ("same age
  band, also diabetic; she had both knees done"), and progress on a standard scale at fixed intervals.
  - Intervals: 2 weeks, 6 weeks, 3 months, 1 year.
  - Measures: walking (walker / stick / unaided), pain (none / mild / moderate / severe), stairs, daily
    activities.
  - Progress comes from follow-up visits and P2 check-ins [P5.5].
- **Privacy** (C20):
  - Every shown combination must match at least k − 1 others (k ≥ 5), else it's generalised or hidden.
  - Nothing is shown if there are fewer than 5 matches.
  - Age in 10-year bands, top-coded at 70+.
  - No dates: time since surgery only.
  - No names, tokens, doctors or free text.
  - Children and sensitive conditions are left out.
  - The patient view is spoken through fixed phrases in her language.
- **Demo** [P5.6]: about 150 synthetic past TKR patients at Banyan Tree, all labelled demo data and outside the
  law ([p5-privacy-law.md](p5-privacy-law.md)).
- **Zero keys:** works fully. It's deterministic.

## 5. The demo journey: Meenakshi's knee [P4.10]

**Cast (fictional) [B8]**
- **Meenakshi Sundaram**, 72, Tamil, lives with her son **Karthik** in Jayanagar, Bengaluru. Type 2 diabetes and
  hypertension; allergic to sulfa drugs (rash). Her right knee is worse than her left.
- **Dr Ananya Rao**, general medicine, City District Hospital, MG Road: the default hospital from the env, a fictional government district hospital. Her referral to orthopaedics is the government-hospital referral Karnataka asks for (P3).
- **Dr Vikram Shetty**, orthopaedic surgeon, Banyan Tree Orthopaedic Hospital (private, PM-JAY empanelled for
  orthopaedics in the demo data, not one of the four pilot hospitals).

**Seeded history.** Tamil–English consult transcripts:
1. **Aug.** Knee pain. Dr Ananya stops diclofenac because of gastritis, starts paracetamol as needed, and advises
   physiotherapy.
2. **Sep.** BP review (amlodipine). Watch for ankle swelling. Orders a knee X-ray.
3. **Oct.** Orders HbA1c (no result yet: **an open loop**). Refers her to orthopaedics: a referral from a government hospital, as Karnataka's rule asks.
4. **Uploads:** her X-ray report ("severe tricompartmental OA, right knee, KL grade IV") and an old 2019
   discharge summary (cataract surgery, ABHA demo).

**Beats** (the video is drafted from this later [A2]):

| # | Beat | Feature |
|---|---|---|
| 1 | Karthik signs in (demo OTP), opens his mother's profile and switches it to Tamil. The app greets her and reads today's reminders | Foundation, reminders |
| 2 | At Banyan Tree she shows a QR. Dr Vikram scans it, and her phone asks in Tamil; she says "ஆமா" | Sharing (C18) |
| 3 | Dr Vikram's brief: problems, medicines, sulfa allergy, the KL IV report, open loops (HbA1c pending, diclofenac stopped for gastritis, BP watch). He asks with Wispr Flow, "any GI bleed history?", and gets a quoted answer | P4 |
| 4 | He plans a right TKR in a Dictora consult (confirm gate) | Scribe (input) |
| 5 | Both see patients like her who had a TKR here: % match and progress at 6 weeks | P5 |
| 6 | Karthik photographs her card (demo). P3 gives the honest Karnataka answer, the checklist, the draft request and the desk | P3 |
| 7 | After surgery (seeded discharge), she asks in Tamil, "when do I take the blood thinner?", and hears a quoted answer. "Can I take my old pain tablet?" is forwarded; Dr Vikram replies by voice, and she hears it in Tamil | P2 |
| 8 | "What is DVT?": she opts in and gets the warned, sourced answer. An emergency phrase gets the fixed 108 reply and an alert | P2 safety |
| 9 | Medicines near home in Jayanagar: real pharmacies, demo stock, prices; she sends the prescription ahead | P1 |
| 10 | On the demo clock, at 8 PM, "Did you take it?" "ஆமா." Dr Vikram's brief shows "since last visit" | P2 → P4 |

## 6. Architecture

### 6.1 Surfaces

| Page | Folder | For | Notes |
|---|---|---|---|
| Patient app | `src/me/` (new) | Patient, family | One page, hash-routed views: sign-in, home (today), record, talk, nearby, cover, similar, share, family, upload, record a visit, settings. Basic UI [A4]. Installable [B3] |
| Shared record | `src/record/` (new) | Doctor B, guest doctors | Claim (QR or code) → wait for approval → brief, timeline, visit view, ask, P5, P3, add note |
| Inbox | `src/inbox/` (new) | Doctors | Forwarded questions, emergency alerts, replies by voice, Flow or text, with back-translation |
| Queue, consult, boards, print | as today | Doctors, staff | Unchanged [B6]; the shell header gains the demo doctor switcher and the inbox badge |
| Take-home page | `src/patient/` (today) | Patient without an account | Kept; adds "Save to my record" (sign in) |

### 6.2 Server and shared modules (where new code goes)

```
server/
  auth/        otp.ts · sessions.ts · guard.ts (requirePatient, requireDoctor, profile access)
  record/      timeline.ts · items.ts (uploads, recordings, abha, guest notes) · read-upload.ts (LLM vision) ·
               summarise-recording.ts · share.ts · ask.ts (ask engine: retrieve → LLM → verify) · extract.ts (open-loop extraction)
  patient/     assistant.ts (P2 pipeline) · inbox.ts · reminders.ts · education.ts (MedlinePlus)
  cover/       pmjay.ts (P3 service) · read-card.ts
  nearby/      pharmacies.ts (P1 service)
  similar/     similar.ts (P5 service)
  routes/      auth.ts · me.ts · record-access.ts · doctor.ts · inbox.ts  (each feature adds its routes in its own file)
shared/
  record/      provenance.ts · chunks.ts · retrieve.ts · brief.ts · open-loops.ts · verify-answer.ts
  patient/     emergency.ts · intent.ts · reminders.ts
  cover/       pmjay-facts.ts · pmjay-rules.ts · parse-cover.ts
  nearby/      item-key.ts · rank.ts
  similar/     similarity.ts · masking.ts
  i18n/        ui.ts · phrases.ts
  schemas/     record.ts · patient.ts · cover.ts · nearby.ts · similar.ts
  demo/        meenakshi.ts (journey script and seed facts)
```

Pure logic lives in `shared/` with tests, and I/O in `server/`, as today ([codebase-map.md](../discovery/codebase-map.md)
§2). Each change owns its files. `server/app.ts` (route mounting), `server/db/connection.ts` (migrations) and
`server/db/seed.ts` are shared, so each change appends to them and never rewrites another change's part.

### 6.3 Data (SQLite; migrations appended, never edited)

| Table | Change | Holds |
|---|---|---|
| `hospital`, `doctor` | CH-09 | Fictional hospitals and doctors; `demo` flag; `hospital.pmjay_json` (empanelled specialities, pilot flag, desk) |
| `visit` (rebuilt) | CH-09 | Adds `hospital_id` (not null, default hospital), `doctor_id`, `hidden`; uniqueness becomes `(hospital_id, visit_date, token_no)` |
| `account`, `account_patient`, `otp`, `session` | CH-09 | Phone accounts; profile access (`self` / `family`, with consent and removal); hashed codes; sessions for patients and doctors |
| `record_item` | CH-09 (table), CH-11 (sources) | Uploads, recordings, ABHA (demo), guest notes: `kind`, `source`, `author`, `item_date`, `file_path`, `text`, `extract_json` (each line with its page or span), `extract_mode`, `hidden`, `demo` |
| `share`, `share_view` | CH-10 | QR or code shares (`open → claimed → approved / declined / revoked / expired`), the claimer (doctor or guest), consent, `expires_at`; the view log she sees |
| `visit_extract` | CH-10 | Open loops and stopped medicines extracted per visit and note version, with `mode` |
| `checkin` | CH-09 | Dose and feeling check-ins from in-app reminders |
| `thread_message` | CH-12 | Her conversation: questions, answers (with `sources_json` and `mode`), forwards, doctor replies, emergency alerts |
| `patient_cover` | CH-13 | Her PM-JAY card details (masked ID), how they were captured, when confirmed |
| `pmjay_package` | CH-13 | The curated procedures, each with its rate, source tag, URL and as-of date |
| `pharmacy`, `pharmacy_stock`, `medicine_price`, `pincode` | CH-14 | Real places (OSM / public lists), demo stock, real prices with source and date, pincode centroids |
| `outcome_case` | CH-15 | De-identified, opted-in past cases (synthetic in the demo): procedure, diagnosis group, age band, sex, side, features, progress, consent |

Never stored: audio, raw OTP codes, the full card number. Uploaded files go under `DATA_DIR/uploads/`, named by
id, and are never served without a session that can see the item.

### 6.4 Engines (shared by features)

- **Chunks** (`shared/record/chunks.ts`): turn each visible visit (note fields, transcript turns) and item (text
  lines, extracted lines) into small, citable chunks, each with `{id, kind, label, date, doctor, text}`.
- **Ask engine** (`server/record/ask.ts`; pure parts in `shared/record/`), used by P4 (doctor, English) and P2
  (patient, her language):
  1. Retrieve the best chunks: keyword plus synonym scoring, including drug names and Indic transliterations,
     with no external service.
  2. With an LLM key, prompt it to answer only from those chunks, citing chunk ids, and to classify anything
     unanswerable.
  3. Verify (`shared/record/verify-answer.ts`): every cited id exists, every quote is grounded in its chunk, and
     every number and drug name in the answer appears in a cited chunk. Anything that fails is dropped. If
     nothing survives, fall back to the passages.
  4. With zero keys, "Rules mode": the passages themselves.
- **Brief and open loops** (`shared/record/brief.ts`, `open-loops.ts`): deterministic, plus the per-visit LLM
  extraction cached in `visit_extract`.
- **P2 pipeline** (`server/patient/assistant.ts`): emergency → intent → record answer, forward or education →
  translate (`checkFaithful`) → speak.
- **Deterministic services:** P1 ranking, P3 rules, P5 similarity and masking. Pure functions with unit tests and
  no LLM.

### 6.5 API conventions

- `/api/auth/*`: OTP, verify, sign out, demo doctor sign-in.
- `/api/me/*`: the patient session. Every route takes `:pid` and checks `account_patient` access, else 403.
- `/api/record-access/*`: the doctor or guest side of a share: claim, status, brief, timeline, visit, ask, notes,
  similar, cover. Every call checks that the share is approved and not expired or revoked, and logs a
  `share_view`.
- `/api/doctor/*`: the signed-in doctor: inbox, replies, own hospital.
- Errors use today's envelope `{ error: { code, message, hint } }`. New codes: `auth_required`, `forbidden`,
  `otp_invalid`, `otp_expired`, `share_pending`, `share_expired`, `share_revoked`.
- Every body is checked with zod (`shared/schemas/*`). Every outbound call has a timeout and an `AbortSignal`.
  Logs never contain her words, phone numbers, codes or file contents.
- The existing `GET /api/share/:code` (take-home page) is unchanged. New sharing uses `/api/me/.../shares` and
  `/api/record-access/*`.

### 6.6 Zero keys (C7) and honest labels (C9)

| Feature | With keys | With zero keys | Label |
|---|---|---|---|
| P2 answers, P4 ask | LLM over verified chunks, live translation, cloud TTS | The matching passages through fixed templates; browser TTS | "Rules mode" |
| P2 education | MedlinePlus (public) + LLM summary | Saved MedlinePlus summaries | "General information · saved copy" |
| Open loops | Rules + LLM extraction | Rules (regex for stopped medicines and watch-fors) | "Rules mode" on extracted loops |
| Upload reading, card reading | LLM vision | Demo files pre-read; "Use the demo card" | "Demo" |
| Recording summary | Cloud STT + LLM | Web Speech transcript, no summary | "Browser mic" |
| Doctor reply to the patient | Translate + back-translation | English, with a note | — |
| P1, P3, P5, brief, sharing, reminders | Deterministic | Same | Demo data badges |
| OTP | Demo code on screen (`DEMO_MODE=on`) | Same | "Demo code" |

## 7. Safety and privacy

- **The rules:** C1–C21 in [constitution.md](../constitution.md). C15–C21 were added for this platform (patient
  answers, treatment questions, emergencies, sharing, provenance, others' cases, cover answers).
- **P5:** [p5-privacy-law.md](p5-privacy-law.md). Synthetic for the demo; opt-in plus masking for real use; the
  points that need legal advice are listed there.
- **P3:** [p3-pmjay-karnataka.md](p3-pmjay-karnataka.md). Facts tagged [P] or [N] with a date; nothing
  [UNVERIFIED] is seeded.
- **Consent (C4):** before any recording (her own recordings too), before a share opens, before a family member
  is added, and before her record is matched in P5 (a one-time notice).

## 8. What stays, what's parked

- **Stays** [B6]:
  - The queue, consult, confirm, read-back, printouts, the pharmacy and nursing boards, and the take-home page.
    They keep working and stay tested.
  - The consult screen is how Dictora visits enter the record.
- **Parked** [A8]: CH-02 (voice intake), CH-03 (interpreter), CH-05 (voice edits) and CH-07 (speech cost), until
  P1–P5 work.
- **Re-scoped** [A8]: CH-08's end-to-end tests are retargeted to Meenakshi's journey in CH-16.
- **Dropped** [A9]: the judge tour and the idea behind it (no guided tour, coach marks or scripted consult, also
  not after the redesign), CH-06's stage demo, and the "Reset demo data" button (CH-17).
- **Superseded:** [north-star.md](north-star.md) and ADR-006. The care thread lives on inside P2 [A6].

## 9. Build plan

| Order | Change | What | Depends on |
|---|---|---|---|
| 1 | **CH-09** Accounts, hospitals and the record | Hospitals and doctors, demo doctor sign-in, phone + OTP, profiles and family, the patient app shell, the record timeline with labels and hiding, UI text in 7 languages, reminders and the demo clock, Meenakshi's GP history seed | — |
| 2 | **CH-10** P4 · Share and the next-doctor brief | QR or code sharing with approval, 24 h, revoke and view log; the guest view; brief; open loops; timeline and transcripts; ask the record (the ask engine); doctor B adds a visit | CH-09 |
| 3 | **CH-11** Record sources | Uploads with AI reading, her own recordings, ABHA (demo), the demo files | CH-09 (∥ CH-10) |
| 4 | **CH-12** P2 · Talk to my prescription | Emergency rules, intent, answers, forwards and inbox, replies with back-translation, education (opt-in), check-ins, "since last visit" | CH-10 (ask engine) |
| 5 | **CH-15** P5 · Patients like this one | Similarity, masking, k-check, 150 synthetic cases, doctor and patient views | CH-09 (∥) |
| 6 | **CH-13** P3 · Is it covered here | PM-JAY facts and rules, card (photo and voice), four answers, checklist and draft, eligibility | CH-09 (∥) |
| 7 | **CH-14** P1 · My medicines nearby | Pincode, real pharmacies, demo stock, real prices, ranking, call, directions, send ahead | CH-09 (∥) |
| 8 | **CH-16** The knee journey | Full seed (discharge visit, check-ins), Playwright journey e2e (CH-08), runbook | All |

After the build: the user rethinks the look and feel, then the redesign, then the 1–2 minute marketing video
[A2, A4].

## 10. Roadmap (not for the finale)

- Real SMS OTP.
- WhatsApp, voice calls and push reminders [B3, H7].
- Real ABDM / ABHA integration.
- Partner pharmacies' daily stock, with the pharmacist confirming [P1.1].
- Private insurance (rights and risks from her policy) [P3.1].
- General health reminders from public guidelines [H2].
- Deriving P5 cases from real, consented records.
- Exporting her record.
- A named owner for legal advice ([p5-privacy-law.md](p5-privacy-law.md) §3).

## 11. Still open

- The name (H6).
- Who owns design (A3b).
- The marketing video and whether there's a presentation (A2).
- Who pays (B5).

These are decided with the redesign.
