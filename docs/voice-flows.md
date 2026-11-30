---
title: Voice flows
purpose: The exact behaviour of every voice interaction in Dictora — channels, states, command grammar, auto-filing, read-back and error handling.
read-when: Building or changing anything that listens, speaks or reacts to speech. This is the most important file for the prototype.
owns: voice channels per step, mic state machine, stage state machine, command grammar, plan router rules, read-back protocol, voice error handling, voice test utterances
---

# Voice flows

The hackathon judges the **voice flow**. Every step below must work by voice, with
a big button as the backup. Typing is the last fallback.

## 1. Principles

1. **One mic, one meaning.** At any moment the screen shows exactly one big mic,
   and its label says what will happen: "Listening to conversation (Hindi)",
   "Dictate findings", "Say yes or no".
2. **Show what was heard, then what was understood.** Raw transcript first (live),
   structured result second (AI draft). Never hide the raw words.
3. **Speak only when the mic is closed.** TTS and listening never overlap (avoids
   the app hearing itself).
4. **Commands are short and predictable.** A fixed grammar with a wake word in
   conversation mode. No free-form "agent" guessing for navigation.
5. **Every voice action has a visible undo** ("Undo" chip for 8 s), not "are you sure?".
6. **Speed beats perfection.** Rule-based parsing shows a result instantly; the LLM
   result replaces it when ready (< 4 s target).

## 2. Voice channels

Dictora has three ways to get speech in and one way out. Code hides them behind
one seam, `VoiceSource` ([system.md](system.md) §5).

| Channel | What it is | Who speaks | Used for |
|---|---|---|---|
| **A. Wispr Flow dictation** (works in every box) | The Wispr Flow desktop app types polished text into whichever text field has focus. Dictora gives every section a focused **Dictation box** that Flow writes into | Doctor | Add patient, findings, diagnosis, plan, medicines, edits, notes, commands typed by Flow ("Dictora next") |
| **B. In-app mic** (cloud speech; Web Speech API as fallback) | Records the mic, cuts chunks at natural pauses and sends each to the cloud speech service (§9.1). Badge "Cloud speech". Without a speech key, or with `STT_PROVIDER=browser`: browser Web Speech, badge "Browser mic" | Doctor + patient (ambient) | Conversation, dictation, consent answer, read-back "yes/no", missing dose, commands |
| **C. Scripted** | Pre-written timed transcript played as if spoken | — | Judge tour, offline demo, tests |
| **Out: voice** | `speak(text, lang)`: cloud voice for the patient's language, browser `speechSynthesis` as fallback; English read-back on the local browser voice | App → doctor / patient | Consent prompt, read-back, patient instructions, answers to voice queries |

Wispr Flow details (install, dictionary, snippets, hotkeys) and the cloud speech
contract: [integration.md](integration.md) and [guides/wispr-flow-setup.md](../guides/wispr-flow-setup.md).

### 2.0 Patient language (one setting per clinic)

The header has a **"Patients speak"** picker (top right; `src/lib/shell.ts`, stored in
localStorage `dictora:patientLang`, default `DEFAULT_PATIENT_LANGUAGE` = `hi-IN`).
Assumption: a regional doctor's patients share one language.

- It does **not** change the UI language — the app stays in English.
- It sets the language the mic listens in during Q&A, the consent text, and the
  patient instructions and message.
- When a consultation that is not yet confirmed opens, the patient's
  `preferredLanguage` is synced to the picked language. New patients default to it.
- The judge tour always uses Hindi (its scripted consultation is Hindi).
- The mic dock shows a small chip: "Patient language: Tamil" in Q&A, or
  "Dictation → English record" in dictation tabs.

### 2.1 Which channel at each step

| Step | Speaker | Default | Fallback 1 | Fallback 2 |
|---|---|---|---|---|
| Add patient | Doctor / reception | Wispr Flow → Quick-add box | In-app mic (`en-IN`) | Type in form |
| Consent | App speaks, patient answers | Voice in patient language → in-app mic (patient lang, 6 s) | Doctor taps "Patient agreed" | — |
| Q&A (conversation) | Doctor + patient | In-app mic, continuous, cloud `conversation` mode (auto-detects language, adds English) | Wispr Flow hands-free into the Conversation box | Scripted / type |
| Diagnosis (findings + diagnosis) | Doctor | Wispr Flow or in-app mic (cloud `dictation` mode → English) → Diagnosis box | The other one | Type / vitals form |
| Plan | Doctor | Wispr Flow or in-app mic → Plan box | The other one | Type into table |
| Prescription | Doctor | Wispr Flow or in-app mic → Medicine box | The other one | Type into table |
| Read-back | App speaks, doctor answers | Local English voice → in-app mic (4 s) | Tap ✓ per row | — |
| Commands | Doctor | In-app mic or Wispr Flow text starting with "Dictora" | Hotkeys / buttons | — |
| Patient instructions / Send | App speaks | Cloud voice in patient language | Printed text / WhatsApp message in patient language | — |
| Intake kiosk (Tier 2) | Patient | In-app mic, patient language, one question at a time | Scripted | — |

### 2.2 How Wispr Flow text is detected

Wispr Flow inserts text as if typed or pasted. The Dictation box listens to
`input` events and treats a **burst** as one dictation:

1. Collect `input` events; when no new input arrives for **700 ms**, or the doctor
   presses `Enter`, the burst ends.
2. The new text (diff from the last processed text) is a `Dictation`
   `{ text, source: "wispr", section, at }`.
3. If the text starts with the wake word (`Dictora`, `डिक्टोरा`) it is a
   **command** (§5), not content.
4. Otherwise it goes to the section parser (rule-based instantly, LLM next).
5. The box clears and the parsed text appears in the section as an AI draft with
   an "Undo" chip.

Typed text follows the same path with `source: "typed"`, so the fallback is free.

## 3. Mic state machine (in-app mic)

```
            tap mic / F2 / "Dictora listen"
   ┌──────┐ ───────────────────────────► ┌────────────┐  permission denied  ┌─────────┐
   │ idle │                              │ requesting │ ──────────────────► │ blocked │
   └──────┘ ◄─────────────┐              └─────┬──────┘                     └─────────┘
      ▲                   │                    │ granted                    show "Allow mic" help
      │ result shown      │ stop / silence     ▼                            + Wispr Flow / type path
 ┌────┴──────┐  LLM done  │ 8 s (dictation) ┌───────────┐
 │  review   │ ◄──────────┼──────────────── │ listening │ ◄─┐ interim results stream in grey
 └───────────┘   ┌────────┴───┐             └─────┬─────┘   │ final results append in ink
                 │ processing │ ◄───────────────── ┘ stop   │ auto-restart if engine ends
                 └────────────┘                             └─ while still "listening"
```

- **Conversation mode** does *not* stop on silence; it stops on tap, `F2`, or
  "Dictora stop". (Browser mic: Web Speech sessions end on their own; the engine
  restarts them silently while the state is `listening`.)
- **Dictation mode** stops after 8 s of silence or on tap.
- **Answer mode** (consent, read-back, missing dose) listens for at most 6 s / 4 s
  (cloud: `listenOnceCloud()`).
- With cloud speech there is no word-by-word interim text: "Transcribing…" shows while
  chunks are in flight, and each finished chunk is appended in order.
- Visual: idle = teal mic; listening = rose mic with a pulsing ring and a live
  level meter; processing = spinner ring; blocked = grey with a help link.
- Timer shows elapsed recording time. A red dot appears in the browser tab title
  while recording (`● Dictora`).

## 4. Consultation stage machine

```
 Tabs:      ┌──────── Q&A ────────┐   Diagnosis   Plan    Prescription      Send
 Stage ids: consent ──► talk ──────► diagnose ──► plan ──► review ──────► done
                          ▲  │          ▲  │       ▲  │       │
                          └──┘back      └──┘back   └──┘back   │ "Dictora confirm" (gates pass)
   └─ no consent: only typing allowed, banner "Recording off — no consent"
```

- Five tabs: **Q&A → Diagnosis → Plan → Prescription → Send** (`src/consult/*`).
  The Q&A tab holds the consent gate and then the conversation. There is no separate
  "Examine" step: findings are dictated in Diagnosis. Send opens only after confirm.
- `next` / `back` move between stages. Any open tab can be tapped.
- Stages are guides, not walls: dictation in the **Plan** box is auto-filed
  into sub-sections (§6) and medicines said there are filed in Prescription (a note
  links there). **Any** dictation box accepts a section prefix ("Findings: BP 130/80")
  that files it to that section.
- Read-back (§7) does **not** auto-start when the Prescription tab opens. It starts
  from the "Read back" button, "Dictora read back", or on confirm if rows are not read back.
- `done` = note locked, visit status `done`, duration saved, outputs generated, Send tab open.

## 5. Voice command grammar

### 5.1 When a phrase is a command

| Context | Rule |
|---|---|
| Q&A tab (conversation is being recorded) | Only phrases that **start with the wake word** ("Dictora …", "डिक्टोरा …") are commands. Everything else is conversation |
| Dictation tabs (Diagnosis, Plan, Prescription) | Wake-word phrases are commands. **Also**, a whole utterance of ≤ 4 words that exactly matches a command below is a command |
| Answer mode (consent, read-back) | Only yes/no/repeat/skip words are accepted |

Matching: lower-case, strip punctuation, normalise Hindi synonyms, then exact or
prefix match against the table. **Commands are parsed by pure code**
(`parseCommand()`), never by the LLM, so they are instant and predictable.
The only LLM-backed command is `edit` (Tier 2).

### 5.2 Command table

| Intent | English phrases | Hindi / Hinglish phrases | Effect |
|---|---|---|---|
| `next` | next, next step, continue | aage, agla | Go to next stage |
| `back` | back, go back, previous | peeche, wapas | Previous stage |
| `go:talk` | q and a, questions, conversation, talk | — | Q&A tab |
| `go:diagnose` | findings, examination, vitals, diagnosis | — | Diagnosis tab |
| `go:plan` | plan, tests, advice | — | Plan tab |
| `go:review` | prescription, medicines, rx, review, summary | — | Prescription tab |
| `stop` | stop, pause, stop listening | ruko, band karo | Stop mic |
| `listen` | listen, start, start recording | suno, shuru karo | Start mic |
| `delete_last` | delete last, remove last medicine, undo | aakhri hatao | Remove last added item in current section (Plan → last Rx row) |
| `delete:<n>` | delete medicine 2 / remove row 2 | do number hatao | Remove Rx row n |
| `read_back` | read back, read prescription | padh ke sunao | Start read-back (§7) |
| `confirm` | confirm, save and confirm, done, finalize | confirm karo, ho gaya | Try to confirm (gates in [concept.md](concept.md) §5) |
| `yes` | yes, correct, right, ok, confirmed | haan, ha, sahi hai, theek hai | Answer mode: accept |
| `no` | no, wrong, change | nahi, galat | Answer mode: reject → open the row for correction |
| `repeat` | repeat, say again | phir se, dobara | Repeat last TTS |
| `last_visit` | what did we give last time, last prescription | pichli baar kya diya | Show + speak last Rx |
| `repeat_rx` | repeat last prescription | wahi dawai | Copy last Rx rows as AI drafts |
| `allergies` | any allergies | allergy hai kya | Show + speak allergies on file |
| `print` | print, print prescription | print karo | Open print view (only after confirm) |
| `play_patient` | play for patient, explain to patient | mareez ko sunao | Speak patient instructions |
| `send` | send, send to patient, send prescription, whatsapp | — | Open the Send tab (only after confirm) |
| `start_next` | start next, next patient | — | Back to the queue for the next patient |
| `edit` (Tier 2) | change …, make …, set … ("change paracetamol duration to 3 days") | — | LLM edit → JSON patch → shown as diff → "yes" to apply |

### 5.3 Hotkeys (for hands-busy doctors and USB foot pedals)

| Key | Action |
|---|---|
| `F2` | Toggle in-app mic (map a USB foot pedal to F2) |
| `Alt+→` / `Alt+←` | Next / back stage |
| `Ctrl+Enter` | Confirm |
| `Ctrl+Z` | Undo last voice action |
| `Esc` | Stop mic / close dialog |

Do **not** bind Wispr Flow's own hotkey (default hold `Ctrl+Win` on Windows,
`Fn` on Mac). It must reach Wispr Flow.

## 6. Plan router (auto-filing dictation)

In the Plan stage the doctor dictates freely:

> "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at
> night for 5 days. Get CBC and throat swab. Give injection diclofenac 75 IM stat.
> Warm saline gargles, plenty of fluids. Review after 5 days, earlier if fever persists."

The router splits it into **clauses** and files each one:

| Clause type | Signals (rule-based first pass) | Goes to |
|---|---|---|
| `rx` | Drug name in formulary, or form words (tab, tablet, cap, syrup, drops, ointment, inhaler) + dose/frequency words | Rx table |
| `investigation` | test names (CBC, LFT, KFT, RFT, HbA1c, FBS, PPBS, lipid profile, TSH, urine routine, X-ray, USG, ultrasound, CT, MRI, ECG as a *test*, swab, culture, Widal, dengue NS1, malaria) or "get / do / send for / advise test" | Investigations |
| `nursing` | "give injection", "inj … IM/IV/SC stat", nebulise/nebulization, dressing, IV fluids/drip, "check BP/sugar/temperature again", "ECG now", "collect sample" | Nursing orders |
| `advice` | gargles, fluids, rest, diet, avoid…, exercise, steam inhalation | Advice |
| `follow_up` | review / follow up / come back after N days/weeks, "if … persists" | Follow-up |
| `referral` | refer to …, consult … department | Referral |

The LLM ([ai-pipeline.md](ai-pipeline.md) "plan" stage) does the final split and
structuring. Each filed item shows a small chip "→ Investigations" so the doctor
sees where it went. Tapping the chip moves it to another section.

Section prefixes override the router: "Rx: …", "Test: …", "Nurse: …",
"Advice: …", "Follow-up: …".

## 7. Read-back protocol (safety)

Triggered by the "Read back" button on the Prescription tab, "Dictora read back", or
"Dictora confirm" while rows are still pending (not by opening the tab). Answers are
heard by the in-app mic (cloud or browser) or given by tap.

```
for each Rx row not yet read back:
  1. highlight row
  2. speak (en-IN, rate 0.95):
     "Medicine 1. PARACETAMOL 650 milligram. One tablet. Twice daily, morning and night.
      After food. For 5 days. Is that correct?"
  3. listen in answer mode (4 s, en-IN + hi-IN synonyms)
     yes   → row.readBack = "confirmed" (green tick), next row
     no    → open row editor with mic on that row; after the fix, re-read the row
     repeat→ speak again
     silence → show "Tap ✓ or ✗" and wait (do not auto-accept)
  4. if the row has a flag (missing field / sound-alike / allergy), speak the flag
     instead of asking yes:  "Duration is not mentioned for Cetirizine. Please say the duration."
     → listen in dictation mode for that field only.
after all rows: speak "All medicines confirmed. Say confirm to finish."
```

- Read-back text is generated by pure code from the row (not by the LLM), so what
  is spoken is exactly what will print.
- Abbreviations are expanded for speech: `BD` → "twice daily", `1-0-1` →
  "morning and night", `mg` → "milligram", `IM` → "intramuscular".
- "Skip read-back" is possible by tap only, and is logged (audit) and shown on Prescription.

## 8. Consent flow

1. When a consultation opens, the Q&A tab shows the consent card first: the text in
   the patient's language (the "Patients speak" setting, §2.0) with a **Play** button
   (auto-plays once, cloud voice when available).
2. Hindi text: *"Namaste. Doctor aapki baatchit ko likhne ke liye Dictora ka
   upyog karenge. Awaaz save nahi hogi, sirf likha hua record rahega. Kya aap
   sahmat hain? Haan ya nahi boliye."*
3. Answer mode listens 6 s in the patient language. "haan / yes / sari / howdu / aam / avunu / hyaan / ho"
   (see the per-language yes/no list in [ai-pipeline.md](ai-pipeline.md) §8) → consent given.
4. Fallback: doctor taps "Patient agreed (verbal)". Both paths store
   `{given, method: "voice" | "tap", language, at, transcript}`.
5. "No" → recording stays off; doctor can still type or use Wispr Flow for their own
   notes only (doctor's own dictation is not recording the patient).

Consent texts in all 7 languages live in `shared/i18n/consent.ts`
(content in [ai-pipeline.md](ai-pipeline.md) §8).

## 9. Conversation (Q&A tab) details

- The listening language is the header's "Patients speak" setting (§2.0). There are no
  language pills in the mic dock.
- Cloud speech (`conversation` mode) auto-detects the language of each chunk, so the
  doctor can switch between English and the patient's language. Browser mic: Web Speech
  recognises one language per session; Hinglish works with `hi-IN`.
- Live transcript: each chunk in the original script, with its English translation
  underneath. Each segment is saved as a `TranscriptSegment`.
- Speaker: speech-to-text has no speaker labels, so the LLM infers Doctor / Patient
  from content. The Auto / Doctor / Patient toggle lets the doctor force a speaker.
- On stop → LLM "qa" stage (the transcript sent includes an `[English: …]` line after
  each segment) → the **conversation as Doctor / Patient turns in English**, each with
  the original words below, plus the chief complaint and a collapsible
  "Clinical Q&A summary" (`Q: Since when is the fever?  A: 4 days, worse at night.`).
- Allergies and current medicines mentioned in the talk are surfaced as chips
  ("Allergy mentioned: penicillin"); an allergy can be added to the profile with one tap.
- Rules mode builds the turns too (`shared/parse/qa-rules.ts`), using the speech
  service's `[English: …]` lines when present.
- Tier 2: incremental Q&A every ~10 s of new final text while still listening.

### 9.1 Cloud capture

The browser records with Web Audio and cuts a chunk at a natural pause (≥ 1.0 s of
silence in conversation, ≥ 1.3 s in dictation; chunk ≥ 1.5 s; hard cap 24 s), then
sends it as 16 kHz mono WAV to `/api/speech/transcribe`. Recording never waits for the
network; results are appended in order. Dictation mode always returns English, whatever
language the doctor speaks. Contract: [integration.md](integration.md) §2.

## 10. Intake kiosk (Tier 2)

A simple page (`/intake/?token=14`) on a waiting-room tablet or the patient's phone.

1. Pick language by tapping a big script button (हिन्दी, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, मराठी, English).
2. The kiosk speaks 5 questions, one at a time, and listens after each:
   main problem · since when · other symptoms · current medicines · allergies.
3. Each answer is shown back as text with "Correct? Yes / Again".
4. The answers become **pre-filled Q&A** (provenance `intake`) in the consultation.
5. No diagnosis, no triage advice is ever given to the patient.

## 11. Error handling by voice

| Situation | What the user sees / hears |
|---|---|
| Mic permission denied | Grey mic + "Microphone blocked. Click the lock icon → Allow. Or dictate with Wispr Flow / type." |
| Browser has no Web Speech (Firefox) and no cloud speech | Banner: "Live mic needs Chrome or Edge. Wispr Flow and typing still work." |
| Cloud speech fails (`speech_failed`) | Toast; the in-app mic falls back to the browser mic; Wispr Flow and typing still work |
| No speech for 8 s in dictation | Mic stops; hint "Didn't hear anything — tap to try again" |
| Low-confidence words (STT confidence < 0.6) | Underlined dotted; tap shows alternatives |
| Drug name not in formulary | Amber flag "Check drug name"; read-back asks to spell or confirm |
| Sound-alike drug | Amber flag "Sounds like Clonidine / Clonazepam — which one?" with two big buttons |
| LLM timeout / error | Keep rule-based result; badge "Rules mode"; toast "AI is slow — showing quick parse" |
| Network offline | Drafts kept locally; badge "Offline — will sync" |
| Command not understood | Toast "Didn't catch that command" + list of 5 common commands |

## 12. Voice test utterances (use in unit + e2e tests)

| # | Stage | Utterance | Expected |
|---|---|---|---|
| 1 | Add | "Token 14, Ramesh Kumar, 45, male, phone 98450 12345" | token 14, name "Ramesh Kumar", age 45, sex M, phone 9845012345 |
| 2 | Add | "token number 7 Lakshmi 62 female Tamil" | token 7, Lakshmi, 62, F, language ta-IN |
| 3 | Diagnosis | "BP 140 by 90, pulse 88, temp 100.2, SpO2 97, throat congested, chest clear" | bp 140/90, pulse 88, temp 100.2 °F, spo2 97; exam: Throat congested; Chest clear |
| 4 | Diagnosis | "BP one forty over ninety" | bp 140/90 |
| 5 | Diagnosis | "Acute pharyngitis. Rule out streptococcal infection" | provisional: Acute pharyngitis; note: R/O streptococcal infection |
| 6 | Plan | "Paracetamol 650 one tablet twice daily after food for 5 days" | PARACETAMOL 650 mg · 1 tab · BD (1-0-1) · after food · 5 days · no flags |
| 7 | Plan | "Cetirizine 10 at night" | CETIRIZINE 10 mg · dose null · HS (0-0-1) · duration null → flags: dose, duration |
| 8 | Plan | "Tab Pan 40 empty stomach once daily for one week" | PANTOPRAZOLE 40 mg (brand Pan) · 1 tab · OD (1-0-0) · before food · 7 days |
| 9 | Plan | "Amoxicillin 500 one zero one five days" | AMOXICILLIN 500 mg · 1 cap · BD (1-0-1) · 5 days; frequency from 1-0-1 |
| 10 | Plan | "Get CBC, CRP and chest X-ray PA view" | 3 investigations: CBC (lab), CRP (lab), Chest X-ray PA (imaging) |
| 11 | Plan | "Give injection diclofenac 75 IM stat" | nursing: injection, Diclofenac 75 mg, IM, stat |
| 12 | Plan | "Nebulise with salbutamol now and recheck SpO2 after 20 minutes" | 2 nursing orders |
| 13 | Plan | "Review after 5 days, earlier if fever persists" | follow-up 5 days, condition "if fever persists" |
| 14 | Any | "Dictora next" | command next |
| 15 | Q&A | "aage kya hua?" (no wake word) | conversation, not a command |
| 16 | Read-back | "haan sahi hai" | yes |
| 17 | Plan | "Clonazepam 0.5 at bedtime for 2 weeks" | row + sound-alike flag (Clonidine) |
| 18 | Plan | "delete last" | removes last Rx row, Undo chip shown |
