---
change: CH-02
title: Voice intake on the patient's own phone
status: Proposed
priority: Must
owner: R1 (page), R2 (server)
depends-on: [CH-01]
optional-deps: [CH-07 phrase-audio cache]
constitution: [C1, C4, C5, C6, C7, C10, C11, C12]
---

# CH-02 · Voice intake on the patient's own phone: Requirements

## Why

Patients wait hours for an OPD consultation, and the doctor then starts from zero. Many patients cannot read or type in English, or even in their own script, but **every patient can speak**.

The hackathon's Healthcare example is literally *"symptom intake in regional languages"*. Its Madurai brief reads: *"Grandma doesn't speak English. She should describe her symptoms in Tamil, and the doctor should get an English summary."*

Dictora already has the pieces, but they are not wired up:

- the `intake.md` prompt
- the `visit.intake_json` column
- the `"intake"` provenance tag, rendered in the consult
- speech-to-text and text-to-speech for 7 languages

This change turns waiting time into consultation time, and gives judges a demo they can try on their own phones ([finale-strategy.md](../../product/finale-strategy.md) §2, §3). The intended behaviour is already sketched in [docs/voice-flows.md](../../../docs/voice-flows.md) §10 and [docs/screens.md](../../../docs/screens.md) §7. This spec supersedes those sketches.

## Users and moment

| User | Situation | Need |
|---|---|---|
| **Lakshmi**, 62, Tamil only, reads little | Sitting in the waiting area with token 15 and her basic Android phone | Answer in Tamil by speaking, hear what the app understood, be sure the doctor gets it |
| **Dr Ananya**, English/Hindi/Kannada, no Tamil | Opens token 15 | An English summary, chief complaint and allergies before the patient sits down |
| **Reception** | Gives the token | Hand over or show a QR in two seconds |
| **Judge** | At the pitch | Scan a QR and try it in their own language |

## Scope

- **In:**
  - intake code and QR per waiting visit
  - the `/intake/` page (consent, language choice, 5 spoken questions, read-back, submit)
  - server routes and the `intake` stage (live, rules, scripted)
  - showing the intake in the doctor's Q&A tab and on the queue
  - an optional demo walk-in mode
- **Out:**
  - triage, urgency scoring or any advice to the patient (C1: never)
  - questions beyond the 5
  - native apps
  - SMS delivery of the link (the QR and copy link are enough)

## Requirements (EARS)

### CH-02.R1 Intake link and QR
**User story:** As reception, I want a QR for each waiting patient, so that they can start intake on their own phone in seconds.
- **R1.1** WHEN a visit is created with status `waiting`, THE SYSTEM SHALL assign it a unique random intake code (10 base32 characters, separate from the share code).
- **R1.2** THE queue row of a waiting visit and the add-patient success state SHALL offer an **"Intake QR"** action. It SHALL show the QR, the short URL `<PUBLIC_URL>/intake/?c=<code>`, and a "Copy link" button.
- **R1.3** IF the visit is no longer `waiting` or `in_consultation`, or the visit date is not today (IST), THEN THE SYSTEM SHALL treat the code as expired. The page SHALL say so in the patient's language and show the clinic name.

### CH-02.R2 Consent before recording (C4)
**User story:** As a patient, I want to know who will hear my answers before I speak, so that I can agree or refuse.
- **R2.1** WHEN the intake page opens with a valid code, THE SYSTEM SHALL show and speak, in the selected language, a consent prompt saying that the answers go only to the doctor and that the voice is not stored.
- **R2.2** THE SYSTEM SHALL accept consent by a spoken "yes" in that language (existing yes/no word lists) or a big ✓ button. It SHALL record the consent (method, language, time) as an audit event before any answer is recorded.
- **R2.3** IF the patient says or taps "no", THEN THE SYSTEM SHALL show and speak "Okay. The doctor will ask you in person." and record no audio.

### CH-02.R3 Language choice
- **R3.1** THE page SHALL preselect the patient's `preferredLanguage` and show big buttons labelled in native script: हिन्दी · ಕನ್ನಡ · தமிழ் · తెలుగు · বাংলা · मराठी · English.
- **R3.2** WHEN the patient picks another language, THE SYSTEM SHALL replay the current prompt in that language and use it for recognition and read-back. The chosen language SHALL be saved as the patient's `preferredLanguage`.

### CH-02.R4 Five spoken questions, one at a time
**User story:** As a patient who reads little, I want the phone to ask me questions aloud and listen to my answers, so that I never have to type.
- **R4.1** THE SYSTEM SHALL ask, in order: **main problem**, **since when**, **other problems**, **medicines you take now**, **allergies**. Each has an icon, large text in the patient's language, and a "🔊 Hear again" button.
- **R4.2** WHEN a question appears, THE SYSTEM SHALL play its audio in the patient's language (rate 0.9) and SHALL NOT open the mic until playback ends (C11: no speak while listening).
- **R4.3** WHEN the patient taps **"Tap and speak"**, THE SYSTEM SHALL listen. Listening stops after 1.5 s of silence following speech, after a 30 s cap, or on a second tap. While listening, a live level meter and the word "Listening" in the patient's language are shown.
- **R4.4** WHEN listening stops, THE SYSTEM SHALL show "Understanding…" and then the recognised words **in the patient's script**. It SHALL speak them back ("You said: …") and offer **✓ Correct** and **↺ Say again**. A spoken "yes"/"no" (4 s answer window) SHALL work too.
- **R4.5** THE patient SHALL be able to answer "nothing" or "I don't know" (spoken, or a "None" button) for questions 3–5. This is stored as "None reported".
- **R4.6** IF nothing is recognised (empty text or silence), THEN THE SYSTEM SHALL say "I didn't hear that. Please try again." and stay on the question. After 3 failed tries, it SHALL offer "Skip". A skipped answer is shown to the doctor as "Not answered".

### CH-02.R5 Submit and structure
- **R5.1** WHEN the 5th answer is confirmed, THE SYSTEM SHALL submit all answers (original text, English line, language, question key) and show and speak "Thank you. Your doctor will see your answers. Your token is 15."
- **R5.2** THE server SHALL run an `intake` stage: **live** (Gemini with `prompts/runtime/intake.md`), **rules** (deterministic mapping of question key → English question, English answer from the speech service's translation), or **scripted** (tour fixture). The output SHALL be grounded (C1): any item whose `sourceText` is not found in the answers is dropped.
- **R5.3** THE SYSTEM SHALL store the result in `visit.intake_json`: chief complaint, Q&A items with `provenance: "intake"`, mentioned allergies, medicines and chronic conditions, language, time, mode. It SHALL write a `rules_fill`/`ai_fill` audit event.
- **R5.4** IF submission fails (network), THEN THE page SHALL keep the answers on the phone, retry with backoff, and show "Saving…". It SHALL NOT ask the questions again.
- **R5.5** Submission SHALL be idempotent per code. A second submit replaces the first and is audited.

### CH-02.R6 The doctor sees it
**User story:** As the doctor, I want the patient's answers in English before I start, so that I can skip the basics and ask better follow-ups.
- **R6.1** WHEN intake is submitted, THE queue row SHALL show an **"Intake ✓"** badge within 10 s, without a manual reload.
- **R6.2** WHEN the doctor opens a consultation whose visit has intake data, THE Q&A tab SHALL show an **"Patient intake: in their words (Tamil)"** card above the conversation. It contains the chief complaint and the 5 Q&A pairs in English, each with the original text under it and the violet "Intake" marker.
- **R6.3** THE SYSTEM SHALL prefill `note.chiefComplaint` (if empty) and append the intake Q&A items to `note.qa` as **drafts** (C2). The doctor can edit or delete each one, as with any Q&A item.
- **R6.4** Allergies mentioned in intake SHALL appear as chips ("Allergy mentioned: penicillin") with one-tap **"Add to profile"**. Once added, the existing allergy cross-check flags matching prescriptions (red).
- **R6.5** THE intake SHALL be included in the transcript sent to the `qa` stage as context (marked as intake), so that the conversation summary does not duplicate it.

### CH-02.R7 Privacy and abuse limits
- **R7.1** THE intake page and its API SHALL expose only the clinic name, the patient's first name, the token number and the language. No phone, MRN, age, allergies on file, or other visits.
- **R7.2** THE intake API SHALL accept at most 40 transcription calls and 3 submissions per code, and the global speech budgets from CH-01.R4 SHALL apply.
- **R7.3** Audio SHALL never be stored (unchanged rule). Logs SHALL contain the code's first 3 characters only, and no transcript text.

### CH-02.R8 (Could) Demo walk-in
- **R8.1** WHERE `DEMO_MODE=on`, `/intake/?walkin=1` SHALL create a new demo patient and visit ("Guest N", next free token, the chosen language) and continue as R2–R6, so that several judges can try at once.
- **R8.2** THE SYSTEM SHALL cap walk-ins at 20 per day, and the queue SHALL label them "Walk-in (demo)".

### CH-02.R9 Fallbacks
- **R9.1** IF cloud speech is unavailable (503, 429 or 5xx), THEN THE page SHALL use the phone browser's Web Speech API in the chosen language where supported, and otherwise show a text box ("Type or ask the reception to help").
- **R9.2** IF microphone permission is denied, THEN THE page SHALL show, in the patient's language, how to allow it, and offer the text box.
- **R9.3** IF question audio cannot be played (TTS down), THEN THE page SHALL show the question in extra-large text and continue.

### CH-02.R10 Accessibility for low literacy
- **R10.1** Tap targets SHALL be ≥ 64 px, body text ≥ 22 px, and contrast AA. Every action SHALL also be available by voice where stated above.
- **R10.2** THE page SHALL work on a 360×640 Android phone in Chrome over a 3G-class connection. Audio chunks SHALL be 16 kHz mono WAV.

### CH-02.R11 Scripted intake for the judge tour
- **R11.1** THE SYSTEM SHALL provide a scripted intake for the tour patient (Lakshmi, Tamil) that drives the same page states without a microphone. CH-06 uses it.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| Consent | Spoken prompt → spoken "yes" | ✓ / ✗ buttons | speaking · listening · heard · declined |
| Language | — (tap native-script button) | — | selected |
| Each question | Audio question → speak answer → spoken read-back → "yes" | Buttons; text box; skip after 3 tries | speaking · ready · listening (meter) · understanding · heard · unclear · offline |
| Submit | Automatic after Q5 | Retry with backoff | saving · saved · retrying |

## Latency budget (C12)

| Interaction | Target | How |
|---|---|---|
| Question audio starts | ≤ 1 s after the question shows | Phrase-audio cache (CH-07.R2), with live TTS as fallback; preload the next question's audio |
| Answer recognised (≤ 10 s answer) | ≤ 2.5 s after stop | One STT call; 16 kHz mono; progress text |
| Read-back audio | ≤ 1.5 s | Short text TTS; show text immediately |
| Submit → doctor sees "Intake ✓" | ≤ 10 s | Queue polls every 5 s; the intake stage runs async after the 202 |

## Success measures

- Field validation: ≥ 4 of 5 elders finish unaided, with a median ≤ 3 min ([field-validation.md](../../product/field-validation.md)).
- On stage: a judge finishes intake in their own language, and the doctor screen updates live.
- Pilot (later): consult time drops by the time the intake covers. Measure "time in Q&A tab" with and without intake.

## Open questions

- Should reception be able to start intake on a shared tablet (kiosk mode) as well as the patient's phone? The same page works; it needs a "Next patient" reset. *Recommended: yes, as a query flag `?kiosk=1`. Could.*
- Which TTS voice per language sounds kindest to elders? Test 2 voices per language during field sessions.
