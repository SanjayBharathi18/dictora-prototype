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
5. **Every voice action has a visible undo** ("Undo" button in the toast for 8 s), not "are you sure?".
6. **Speed beats perfection.** In live mode, rule-based parsing shows a draft instantly;
   the LLM result replaces exactly those drafts when ready (< 4 s target).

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
  patient instructions and message. New patients default to it.
- Opening a consultation never changes the patient's language: the picker shows the
  patient's `preferredLanguage` instead. Changing the picker inside a consultation that
  is not confirmed saves it for this patient ("Lakshmi speaks Tamil now. The app stays in
  English.") and stops an open mic.
- The judge tour always uses Hindi (its scripted consultation is Hindi).
- The mic dock shows a small chip: "Patient language: Tamil" in Q&A, or
  "Dictation → English record" in dictation tabs.

### 2.1 Which channel at each step

| Step | Speaker | Default | Fallback 1 | Fallback 2 |
|---|---|---|---|---|
| Add patient | Doctor / reception | Wispr Flow → Quick-add box | In-app mic (`en-IN`; 12 s cloud, 10 s browser) | Type in form |
| Consent | App speaks, patient answers | Voice in patient language → in-app mic (patient lang; 7 s cloud, 6 s browser) | Doctor taps "Patient agreed (tap)" | — |
| Q&A (conversation) | Doctor + patient | In-app mic, continuous, cloud `conversation` mode (auto-detects language, adds English) | Wispr Flow hands-free into the Conversation box | Scripted / type |
| Diagnosis (findings + diagnosis) | Doctor | Wispr Flow or in-app mic (cloud `dictation` mode → English) → Diagnosis box | The other one | Type / vitals form |
| Plan | Doctor | Wispr Flow or in-app mic → Plan box | The other one | Type into table |
| Prescription | Doctor | Wispr Flow or in-app mic → Medicine box | The other one | Type into table |
| Read-back | App speaks, doctor answers | Local English voice → in-app mic (5 s; 7 s for a missing field) | Tap ✓ Correct / Change per row | — |
| Commands | Doctor | In-app mic or Wispr Flow text starting with "Dictora" | Hotkeys / buttons | — |
| Patient instructions / Send | App speaks | Cloud voice in patient language | Printed text / WhatsApp message in patient language | — |
| Intake kiosk (Tier 2) | Patient | In-app mic, patient language, one question at a time | Scripted | — |

### 2.2 How Wispr Flow text is detected

Wispr Flow inserts text as if typed or pasted. The Dictation box (`src/voice/dictation-box.ts`)
looks at each `input` event:

1. A **burst** is one event that is a paste, a drop, or two or more words at once
   (`src/voice/burst.ts`). It files itself **700 ms** after the last burst, with
   `source: "wispr"`. One word per event (typing, a tablet keyboard's autocomplete or
   spelling fix) is typing and never files itself.
2. Typed text waits: the box shows "Enter to file it". `Enter` files the box
   (`source: "typed"`, or `"wispr"` if the last input was a burst); `Shift+Enter` is a new line.
3. If the text starts with the wake word it is a **command** (§5), not content. A whole
   text of ≤ 4 words that exactly matches a command is a command too.
4. Otherwise it goes to the section's stage (§4). In live mode the rules draft shows at
   once and the LLM result replaces it.
5. The box clears. A toast says where it went ("Filed under Prescription · Investigations",
   plus " (Rules mode)" and any warnings) with an "Undo" button, and the new items are
   highlighted. "Nothing new recognised — check the wording." when nothing was found.

Mic text and typing share the box: text typed while the mic is live stays in front, and
the mic's words are added after it (`src/voice/live-text.ts`). Each new spoken piece starts
a new sentence unless it carries on the last one ("… for 5 days", "after food").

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

- **Conversation mode** does *not* stop on silence; it stops on tap, `F2`, `Esc`, or
  "Dictora stop". (Browser mic: Web Speech sessions end on their own; the engine
  restarts them silently while the state is `listening`, at most 5 times in 10 s. A
  network error or a missing mic stops the mic once, with one message.)
- **Dictation mode** stops after 8 s with no speech, or on tap. Speech resets the timer.
  When the mic stops, the box files what it holds.
- **Answer mode** listens for at most: consent 7 s (cloud) / 6 s (browser); read-back
  yes/no 5 s; a missing dose, frequency or duration 7 s (cloud: `listenOnceCloud()`, which
  also stops after 900 ms of silence).
- With cloud speech there is no word-by-word interim text: "Transcribing…" shows while
  chunks are in flight, and each finished chunk is appended in order.
- When cloud speech fails, the mic moves to the browser mic for the rest of the session
  ([integration.md](integration.md) §2.5).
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
   └─ no consent: the conversation can't be recorded; the doctor's own dictation still works
```

**The consent rule** (server, `server/consent.ts`): capturing the **conversation** needs
recorded consent with `given: true`. Without it the server answers `409 consent_required`
to Q&A write-ups (`/ai/structure` with stage `qa`), transcript segments and conversation
audio sent with a `visitId`. The doctor's own **dictation** (Diagnosis, Plan,
Prescription) never needs consent. Once a visit is confirmed, its consent can't change
(`409 locked`). On screen: the Q&A mic says "Consent first. Ask the patient on the Consent
step." and opens the consent card; a declined patient's Q&A dock shows as blocked. There
is no separate "Recording off" banner.

- Five tabs: **Q&A → Diagnosis → Plan → Prescription → Send** (`src/consult/*`).
  The Q&A tab holds the consent gate and then the conversation. There is no separate
  "Examine" step: findings are dictated in Diagnosis. Send opens only after confirm.
- `next` / `back` move between stages. Any open tab can be tapped.
- Stages are guides, not walls: dictation in the **Plan** box is auto-filed
  into sub-sections (§6) and medicines said there are filed in Prescription (a note
  links there). **Any** dictation box accepts a section prefix that files it there:
  "Findings:", "Examination:", "O/E:" (findings only), "Diagnosis:", "Dx:" (diagnosis
  only), or "Rx:", "Plan:", "Test:", "Nurse:", "Advice:", "Follow-up:" (the plan router, §6).
- Read-back (§7) does **not** auto-start when the Prescription tab opens. It starts
  from the "Read back" button, "Dictora read back", or on confirm if rows are not read back.
- `done` = note locked, visit status `done`, duration saved, outputs generated, Send tab open.

## 5. Voice command grammar

### 5.1 When a phrase is a command

| Context | Rule |
|---|---|
| Q&A tab (conversation is being recorded) | Only phrases that **start with the wake word** ("Dictora …", "डिक्टोरा …") are commands. Everything else is conversation |
| Dictation tabs (Diagnosis, Plan, Prescription) | Wake-word phrases are commands. **Also**, a whole utterance of ≤ 4 words that exactly matches a command below is a command |
| Answer mode (consent, read-back) | Only yes / no / repeat words count ([ai-pipeline.md](ai-pipeline.md) §8.2) |

Wake word: "Dictora", also heard as "dictara", "diktora", "dictaura", "dictator",
"dick tora" or "डिक्टोरा", optionally after "hey", "ok" or "okay".

Matching: lower-case, strip punctuation (including "।"), drop the wake word, then the
**whole** rest must match a phrase in the table (no prefix match). A wake-word phrase that
matches nothing is not a command: it stays as content. **Commands are parsed by pure
code** (`parseCommand()`, `shared/parse/commands.ts`), never by the LLM, so they are instant
and predictable. Every command run is audited (`command`). The LLM-backed `edit` command
is Tier 2 and not built.

### 5.2 Command table

| Intent | English phrases | Hindi / Hinglish phrases | Effect |
|---|---|---|---|
| `next` | next, next step, continue | aage, agla, आगे | Go to next stage (on Q&A, writes up new transcript lines first) |
| `back` | back, go back, previous | peeche, wapas, पीछे | Previous stage |
| `go:consent` | consent, go to / open consent | — | Consent card |
| `go:talk` | q and a, q&a, questions, conversation, talk | — | Q&A tab |
| `go:diagnose` | findings, examination, examine, vitals, diagnosis, diagnose | — | Diagnosis tab |
| `go:plan` | plan, tests, advice | — | Plan tab |
| `go:review` | prescription, medicines, rx, review, summary | — | Prescription tab |
| `stop` | stop, pause, stop listening | ruko, band karo, रुको | Stop mic |
| `listen` | listen, start, start listening, start recording | suno, shuru karo | Start mic |
| `delete_last` | delete last, remove last, delete / remove last medicine, undo | aakhri hatao | Remove the newest item **on the current tab** (below), with "Deleted: <item>" and Undo |
| `delete:<n>` | delete 2, delete / remove medicine 2, row 2, number 2 | — | Remove Rx row n ("There is no medicine n." if none) |
| `read_back` | read back, read prescription, read it back | padh ke sunao | Open Prescription and start read-back (§7) |
| `confirm` | confirm, save and confirm, done, finalize, finalise | confirm karo, ho gaya | Try to confirm (gates in [concept.md](concept.md) §5) |
| `yes` / `no` | [ai-pipeline.md](ai-pipeline.md) §8.2 | same | Count only as the answer to the row being read back (Prescription tab). A stray "ok" elsewhere does nothing |
| `repeat` | repeat, say again | phir se, dobara | Speak the current read-back text again |
| `last_visit` | what did we give last time, last prescription, last time | pichli baar kya diya | Show + speak the last visit's diagnosis and Rx ("This is the patient's first visit." if none) |
| `repeat_rx` | repeat last prescription, same medicines | wahi dawai | Copy the last visit's Rx rows (skipping drugs already there) as drafts; each is read back |
| `allergies` | any allergies, allergies | allergy hai kya | Show + speak allergies on file |
| `print` | print, print prescription | print karo | Open the Rx print view (only after confirm) |
| `play_patient` | play for patient, explain to patient, play | mareez ko sunao | Speak patient instructions (only after confirm) |
| `send` | send, send to patient, send prescription, whatsapp | — | Open the Send tab (only after confirm) |
| `start_next` | start next, next patient, start next patient | — | Back to the queue |
| `edit` (Tier 2, not built) | change …, make …, set … ("change paracetamol duration to 3 days") | — | LLM edit → JSON patch → shown as diff → "yes" to apply |

**Delete last, per tab** (`src/consult/last-added.ts`). The app remembers the order in
which items were filed. "Dictora delete last" removes the newest item that still exists
in the current tab's sections; if none was filed this session, the last item in the
first non-empty section. It never reaches another tab: a medicine can't be deleted from
Diagnosis.

| Tab | Sections it may touch |
|---|---|
| Q&A | Q&A summary items |
| Diagnosis | diagnosis, examination findings |
| Plan | tests, nursing orders, advice, follow-up, referral |
| Prescription | Rx rows |
| Consent, Send | nothing ("Nothing to delete on this tab.") |

On a confirmed note every change command says "This consultation is confirmed, so the
record can't change."

### 5.3 Hotkeys (for hands-busy doctors and USB foot pedals)

| Key | Action |
|---|---|
| `F2` | Toggle in-app mic (map a USB foot pedal to F2) |
| `Alt+→` / `Alt+←` | Next / back stage |
| `Ctrl+Enter` | Confirm |
| `Ctrl+Z` | Undo last voice action (not inside a text box) |
| `Esc` | Stop everything: the consent question, the read-back, the mic and all speech |
| Hold `Shift` | While the Q&A mic is open: what is said now is the patient's; release to go back to Auto |
| `←` / `→` / `Home` / `End` | With focus on a stage tab: move between the enabled tabs (only the current tab is a Tab stop; BUG-058) |

While the judge tour plays, these keys do nothing; use the tour's Pause / Exit buttons.
While a dialog is open (for example the allergy override reason), they do nothing
either: the dialog has the keyboard (BUG-059).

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
| `rx` | A drug name, in the formulary or not ("Vitamin D 60000 weekly"). A form word alone ("stop all tablets", "ice cream") is not a medicine. "Stop Pan 40" / "Pan 40 band karo" is advice, not a new Rx | Rx table |
| `investigation` | test names (CBC, LFT, KFT, RFT, HbA1c, FBS, PPBS, lipid profile, TSH, urine routine, X-ray, USG, ultrasound, CT, MRI, ECG as a *test*, swab, culture, Widal, dengue NS1, malaria) or "get / do / send for / advise test" | Investigations |
| `nursing` | "give injection", "inj … IM/IV/SC stat", nebulise/nebulization, dressing, IV fluids/drip, "check BP/sugar/temperature again", "ECG now", "collect sample" | Nursing orders |
| `advice` | gargles, fluids, rest, diet, avoid…, exercise, steam inhalation | Advice |
| `follow_up` | review / follow up / come back after N days/weeks, "if … persists" | Follow-up |
| `referral` | refer to …, consult … department | Referral |

Two items of different kinds in one clause are split ("Dolo 650 SOS and get CBC"); words
that carry on an item stay with it ("… and earlier if fever"). Full rules:
[ai-pipeline.md](ai-pipeline.md) §6.

The LLM ([ai-pipeline.md](ai-pipeline.md) "plan" stage) does the final split and
structuring in live mode. The toast says where things went ("Filed under Prescription ·
Investigations") with an Undo button, and the new items are highlighted. There is no
per-item "→ Section" chip and no way to move an item to another section: delete it and
dictate it again.

Section prefixes override the rules router: "Rx: …" (also "Medicine:", "Prescription:"),
"Test: …" ("Lab:", "Investigations:"), "Nurse: …" ("Nursing:", "Sister:"), "Advice: …",
"Follow-up: …" ("Review:"), "Refer: …". In live mode the prefix is sent to the LLM as part
of the text; the plan prompt has no rule for it.

## 7. Read-back protocol (safety)

Triggered by the "Read back" button on the Prescription tab, "Dictora read back", or
"Dictora confirm" while rows are still pending (not by opening the tab). Answers are
heard by the in-app mic (cloud or browser) or given by tap.

```
for each Rx row not yet confirmed:
  1. highlight the row and show the text being read
  2. speak (en-IN, local voice when there is one, rate 0.95):
     "Medicine 1. PARACETAMOL 650 milligram. One tablet. Twice daily, morning and night.
      After food. For 5 days. Is that correct?"
     A tap on ✓ Correct or Change while it speaks stops the voice and is the answer.
  3. allergy flag → the text is "Warning. <allergy message>. Please change or remove <drug>.";
     then stop, with a toast "<drug>: allergy warning — remove it or override."
  4. missing dose / frequency / duration → the text is
     "Duration is not mentioned for Cetirizine. Please say the duration."; listen 7 s
     (dictation, English):
       heard   → filed into that medicine (plan stage), then the row is read again
       nothing → open that cell for editing, toast "Add the duration for CETIRIZINE (type or
                 dictate), then read back again." and stop
  5. otherwise listen 5 s for yes / no (words: ai-pipeline.md §8.2):
     yes     → row.readBack = "confirmed" (green tick), audit readback_yes, next row
     no      → audit readback_no; open the row's dose cell; toast "Correct <drug> — click a
               cell or dictate “<drug> …”."; stop. Start the read-back again after the fix
     silence, unclear or "repeat" → "Tap ✓ Correct or Change" and wait (never auto-accept)
after all rows: speak "All medicines confirmed. Say confirm to finish."
```

- Read-back text is generated by pure code from the row (not by the LLM), so what
  is spoken is exactly what will print.
- Abbreviations are expanded for speech: `BD` → "twice daily", `1-0-1` →
  "morning and night", `mg` → "milligram", `IM` → "intramuscular". A duration of 1 is
  singular ("For 1 day").
- Sound-alike and not-in-formulary rows are read like any other row; their flag is not
  spoken. A "yes" marks such a row read back, but a `not_in_formulary` flag still blocks
  confirm until the doctor picks the listed name or taps "Keep as said".
- `Esc`, the mic button or leaving the Prescription tab ends the read-back at once.
- "Skip read-back" is possible by tap only. It marks the rows present at that moment as
  skipped, is audited (`readback_skip`) and says "Read-back skipped — this is recorded in
  the audit log." A row added later is pending again and must be read back.

## 8. Consent flow

1. When a consultation opens without consent, the Q&A tab shows the consent card: the
   text in the patient's language (§2.0) with the English text below, and three buttons:
   **Play & listen for answer**, **Patient agreed (tap)**, **Patient declined**. Nothing
   plays by itself (only the judge tour asks on its own). The mic button or `F2` on the
   card also asks.
2. Hindi text: *"Namaste. Doctor aapki baatchit ko likhne ke liye Dictora ka
   upyog karenge. Awaaz save nahi hogi, sirf likha hua record rahega. Kya aap
   sahmat hain? Haan ya nahi boliye."*
3. One question at a time. The app speaks the text (cloud voice when available), then
   listens in the patient's language: 7 s on cloud speech, 6 s on the browser mic. While
   it asks, the button reads "Asking… (mic button cancels)"; the mic button or `Esc`
   cancels it. If no voice could play, a toast asks the doctor to read the text out.
4. The answer is read with the yes/no rules in [ai-pipeline.md](ai-pipeline.md) §8.2,
   first on the speech service's English, then on the words as said. "जी नहीं" is a no.
   Not clear → toast "Heard “…” — not a clear yes/no. Ask again or tap." (or "No answer
   heard. Ask again or tap “Patient agreed”.") and nothing is saved.
5. A tap always wins over a listener that is still open, so consent is saved once. Both
   paths store `{given, method: "voice" | "tap", language, transcript, at}` and audit
   `consent`.
6. Yes → the Q&A conversation opens after 0.9 s. No → "Recording is off for this patient.
   You can still dictate your own notes."; the Diagnosis tab opens after 0.9 s, the Q&A
   mic stays blocked, and the doctor's own dictation works as usual (the consent rule, §4).
   If the doctor moves to another tab within those 0.9 s, the move is dropped (BUG-056).
7. After a decision the card shows it ("Consent given (voice, Hindi, 10:42) — “haan”") and
   the first button becomes **Ask again**. A confirmed visit's consent can't change.

Consent texts in all 7 languages live in `shared/i18n/languages.ts` (`CONSENT_TEXT`;
content in [ai-pipeline.md](ai-pipeline.md) §8.1).

## 9. Conversation (Q&A tab) details

- The listening language is the header's "Patients speak" setting (§2.0). There are no
  language pills in the mic dock.
- Cloud speech (`conversation` mode) auto-detects the language of each chunk, so the
  doctor can switch between English and the patient's language. Browser mic: Web Speech
  recognises one language per session; Hinglish works with `hi-IN`.
- Live transcript: each chunk in the original script, with its English translation
  underneath. Each line is saved as a transcript segment, with its English, as it is
  said. A reload brings the transcript back (`GET /visits/:id/segments`); lines already
  written up stay written up (BUG-022). The count is kept per visit on the device
  (localStorage `talkWrittenUp.<visitId>`). Without it, every restored line counts as
  written up once the note has conversation or Q&A items, so nothing is written up twice.
- Speaker: speech-to-text has no speaker labels, so the LLM infers Doctor / Patient
  from content. The Auto / Doctor / Patient toggle lets the doctor force a speaker;
  holding `Shift` while the mic is open marks the patient. Typed lines can start with
  "Dr:" / "Doctor:" or "Pt:" / "Patient:".
- On stop (or "Write it up now", or "Dictora next") → LLM "qa" stage on the new lines
  only (the transcript sent includes an `[English: …]` line after each segment) → the
  **conversation as Doctor / Patient turns in English**, each with the original words
  below, plus the chief complaint and a collapsible "Clinical Q&A summary"
  (`Q: Since when is the fever?  A: 4 days, worse at night.`). A failed write-up gives its
  lines back, so "Write it up now" can retry them.
- Allergies and current medicines mentioned in the talk are surfaced as chips
  ("Allergy mentioned: penicillin"); an allergy can be added to the profile with one tap.
- Rules mode builds the turns too (`shared/parse/qa-rules.ts`), using the speech
  service's `[English: …]` lines when present.
- Tier 2: incremental Q&A every ~10 s of new final text while still listening.

### 9.1 Cloud capture

The browser records with Web Audio and cuts a chunk at a natural pause (≥ 1.0 s of
silence and a 12 s cap in conversation, ≥ 1.3 s and 24 s in dictation; chunk ≥ 1.5 s).
A noise gate that follows the room's noise floor decides what is speech; a chunk with
less than 250 ms of speech is not sent. Each chunk goes as 16 kHz mono WAV to
`/api/speech/transcribe`, with its own time limit (10 s dictation, 15 s conversation).
Recording never waits for the network; results are appended in order. Dictation mode
always returns English, whatever language the doctor speaks. Contract:
[integration.md](integration.md) §2.

## 10. Intake kiosk (Tier 2)

**Not built.** The design: a simple page (`/intake/?token=14`) on a waiting-room tablet
or the patient's phone.

1. Pick language by tapping a big script button (हिन्दी, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, मराठी, English).
2. The kiosk speaks 5 questions, one at a time, and listens after each:
   main problem · since when · other symptoms · current medicines · allergies.
3. Each answer is shown back as text with "Correct? Yes / Again".
4. The answers become **pre-filled Q&A** (provenance `intake`) in the consultation.
5. No diagnosis, no triage advice is ever given to the patient.

## 11. Error handling by voice

| Situation | What the user sees / hears |
|---|---|
| Mic did not start (any reason) | `micProblem()` in `src/voice/mic-errors.ts` names the reason (BUG-046). A toast "<title>. <hint>" shows for 8 s, on the consult page and in the home page's quick add. On the consult page a lasting problem (the two rows below) sets the mic dock to "blocked" (grey mic, button disabled); the others leave it idle |
| Mic permission denied | "Microphone blocked. Click the lock icon in the address bar → allow the microphone. Or dictate with Wispr Flow." Lasting |
| Page opened over plain http on a network address | "The microphone needs a secure page. Open Dictora over https, or at localhost on this computer. Wispr Flow dictation and typing still work." Lasting |
| No microphone / mic busy / did not start | "No microphone found…", "The microphone is busy…" (another app, a call), "The microphone did not start…", each with "or dictate with Wispr Flow" |
| Browser has no Web Speech (Firefox) and no cloud speech | Mic dock blocked + toast "Live mic needs Chrome or Edge. Wispr Flow dictation and typing still work." |
| Cloud speech fails | Busy, over the limit or not set up: switch to the browser mic at once. Other server or network failures: switch after two in a row. Toast "Cloud speech is unavailable right now, so Dictora switched to the browser mic. Say the last part again." ([integration.md](integration.md) §2.5) |
| A cloud chunk takes too long (10 s dictation, 15 s conversation) | That part is skipped: "The speech service took too long, so that part was skipped. Say it again, or type it." Later chunks are not held up longer than that (BUG-062) |
| No speech for 8 s in dictation | Mic stops and the box files what it holds; no extra hint |
| Low-confidence words | Not built: the confidence is stored with the segment but not shown |
| Drug name not in formulary | Amber flag "Not in our list — confirm the name or keep as said" with "Did you say X?" (when there is a close match) and "Keep as said". **It blocks confirm** until one is chosen or the name is fixed. Read-back reads the row like any other |
| Sound-alike drug | Amber flag "Sounds like Clonidine — confirm" with "Yes, Clonazepam" and "Change to Clonidine" |
| LLM timeout / error | Keep the rule-based result. The toast adds " (Rules mode)" and "AI unavailable — used quick rules"; the items carry the "Rules draft" tag. The header badge stays as `/api/config` says |
| Note not saved (network down, server error) | Autosave retries (1 s, then up to 8 s apart) and the patient card shows "Not saved yet — retrying. Keep this page open." until a save works. A hidden tab saves at once; a closing page sends one last save |
| Note changed in another tab | Three-way merge; clashes keep the other tab's version with a notice ([screens.md](screens.md) §9) |
| Sound blocked by the browser (no click on the page yet) | "The browser blocked sound on this page — click anywhere on it once, then try again." Nothing pretends it was heard |
| Wake word + a phrase that is not a command | Not a command: the words stay as content. No "didn't catch that" toast |
| Any other failure without its own message | Toast with the server's message and hint, or "Something went wrong. Try again."; the same message at most once every 4 s; cancels stay quiet |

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
| 8 | Plan | "Tab Pan 40 empty stomach once daily for one week" | PANTOPRAZOLE 40 mg (brand Pan) · OD (1-0-0) · empty stomach · 1 week |
| 9 | Plan | "Amoxicillin 500 one zero one five days" | AMOXICILLIN 500 mg · 1 cap · BD (1-0-1) · 5 days; frequency from 1-0-1 |
| 10 | Plan | "Get CBC, CRP and chest X-ray PA view" | 3 investigations: CBC (lab), CRP (lab), Chest X-ray PA (imaging) |
| 11 | Plan | "Give injection diclofenac 75 IM stat" | nursing: injection, Diclofenac 75 mg, IM, stat |
| 12 | Plan | "Nebulise with salbutamol now and recheck SpO2 after 20 minutes" | 2 nursing orders |
| 13 | Plan | "Review after 5 days, earlier if fever persists" | follow-up 5 days, condition "if fever persists" |
| 14 | Any | "Dictora next" | command next |
| 15 | Q&A | "aage kya hua?" (no wake word) | conversation, not a command |
| 16 | Read-back | "haan sahi hai" | yes |
| 17 | Plan | "Clonazepam 0.5 at bedtime for 2 weeks" | row + sound-alike flag (Clonidine) |
| 18 | Prescription | "delete last" | removes the newest Rx row; "Deleted: …" with Undo |
| 19 | Plan | "delete last" | removes the newest Plan item (test, nursing, advice, follow-up, referral), never an Rx row |
| 20 | Read-back / consent | "ji nahi", "जी नहीं" | no |
| 21 | Read-back / consent | "haan na" | yes ("na" as a tag) |

## 13. The patient app (`/me/`, CH-09 to CH-15)

The patient app listens and speaks in **her** language (the profile's), whatever language the app's text is in.
The mic opens only after a tap, and nothing is spoken while it is open (code rule 7).

| Step | Voice | Fallback | States |
|---|---|---|---|
| Her yes or no: share her record, invite family, record a visit, the P5 notice, "Did you take it?" | `askYesNo`: the question spoken in her language, then the mic with `parseYesNo` | Big Yes / No buttons | speaking, listening, processing, heard, unclear, no mic |
| Ask about my medicines (`#/talk`, CH-12) | Big mic in her language (cloud speech with its English line, else Web Speech) | Text box: typing or Wispr Flow | idle, listening, processing ("Thinking…"), heard, unclear, no mic, sending, error |
| "Search trusted health sites?", "How is your knee today?" (CH-12) | `askYesNo` / the mic with `parseYesNo`, `parseFeeling` (better, same, worse in 7 languages) | Big buttons | as `askYesNo` |
| Hear an answer, a reply, today's doses | `ctx.speak` (cloud voice, else the browser's) | The text, with a "no voice" note | speaking, blocked (tap Play) |
| The doctor's reply (`/inbox/`, CH-12) | Mic, English (cloud dictation, else Web Speech) | Wispr Flow or typing | idle, listening, transcribing, no mic |
| Home pincode (`#/nearby`, CH-14) | Say it; read back digit by digit, "Save it?" | Type it | listening, processing, heard, unclear, no mic |
| Is it covered (`#/cover`, CH-13) | "Ask by voice, step by step": hospital, operation, card, then the answer is played | Pickers and buttons | speaking, listening, processing, heard, unclear, no mic, "Reading the card…" |
| Record a visit (`#/record-visit`, CH-11) | The mic's lines (cloud, else Web Speech), saved as she speaks | Typed lines | recording, transcribing, "N lines saved", "Not saved yet, retrying" |

**Emergencies first (C17).** Every question, typed or said, goes through the emergency rules
(`shared/patient/emergency.ts`: 10 kinds, 7 languages, own script and English letters) before any AI call or
translation; the speech service's English gets a second check. A match gives only the fixed reply, shown and
spoken ("This could be an emergency. Go to the nearest hospital now or call 108.", plus Tele-MANAS 14416 for
self-harm), with call buttons, and alerts the doctors of her visits. Only a plain negation next to the phrase
("no chest pain", "நெஞ்சு வலி இல்லை") lets the question go on.

Utterances for tests (CH-12, the knee journey):

| Said | Expected |
|---|---|
| "இரத்தம் உறைதல் மாத்திரை எப்போது?" | record: the apixaban row of her latest prescription that has it, with its source |
| "Can I take my old pain tablet?" / "பழைய வலி மாத்திரை சாப்பிடலாமா?" | treatment: forwarded, never answered |
| "What is DVT?" | education: "Search trusted health sites?" first; nothing is fetched before her yes |
| "நெஞ்சு வலிக்குது" | emergency (chest pain): the fixed 108 reply and alerts |
| "no chest pain" | not an emergency: goes on to intent |
| "பரவாயில்லை" | feeling: better |
