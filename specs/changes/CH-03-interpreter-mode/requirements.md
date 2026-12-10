---
change: CH-03
title: Interpreter mode (two-way consultation across languages)
status: Proposed
priority: Should (go/no-go on 11 Dec 20:00)
owner: R1 (UI), R2 (server)
depends-on: [CH-01]
constitution: [C1, C2, C4, C5, C6, C10, C11, C12]
---

# CH-03 · Interpreter mode: Requirements

## Why

In many Indian OPDs the doctor and the patient do not share a language: a doctor posted from another state, or a patient who travelled to a city hospital. Today a relative, a ward attendant or nobody interprets.

Dictora's Q&A tab already transcribes the patient's language and writes English for the record. But **the patient never hears the doctor's questions in their language**, and speaker labels are guessed by the LLM.

Interpreter mode makes the consultation itself two-way:

- The doctor holds **Doctor** and speaks English or Hindi. The patient hears it in Tamil.
- The patient holds **Patient** and speaks Tamil. The doctor reads English.
- Every turn lands in the record with a **known speaker**.

This is the emotional peak of the finale demo ([finale-strategy.md](../../product/finale-strategy.md) §2.2, step 4).

## Users and moment

| User | Situation | Need |
|---|---|---|
| Dr Ananya (English/Hindi/Kannada) | Tamil-speaking patient, no interpreter | Ask a question and be understood; read the answer in English |
| Lakshmi (Tamil only) | In the consultation chair | Hear the doctor in Tamil; answer in Tamil |
| Judges | Watching on a projector | See both languages and the turn-taking clearly |

## Scope

- **In:**
  - an "Interpreter" toggle in the Q&A tab (after consent)
  - two push-to-talk controls (Doctor and Patient), with keyboard and foot-pedal keys
  - a server route that turns doctor audio into English text, translated text and patient-language audio in one request
  - patient turns as English text (optionally read aloud to the doctor)
  - a back-translation safety line
  - turns saved with speaker labels and fed to the `qa` stage
- **Out:**
  - continuous automatic diarization
  - simultaneous (overlapping) interpretation
  - interpreting into languages outside the 7 supported
  - phone-call interpretation

## Requirements (EARS)

### CH-03.R1 Enter interpreter mode
- **R1.1** WHILE consent is captured and the Q&A tab is open, THE SYSTEM SHALL offer an **"Interpreter"** toggle showing "Doctor: English ⇄ Patient: <language>". The language comes from the header's "Patients speak" setting.
- **R1.2** IF consent has not been captured, THEN THE toggle SHALL be disabled with the reason "Consent first" (C4).
- **R1.3** WHEN interpreter mode is on, THE mic dock SHALL show two large push-to-talk controls: **Doctor** (left, teal) and **Patient** (right, labelled in the patient's script, e.g. "நோயாளி"). The ambient conversation mic SHALL be hidden (one mic, one meaning).

### CH-03.R2 Doctor turn: speak → patient hears their language
**User story:** As the doctor, I want to say a question in English or Hindi and have the patient hear it in Tamil, so that we can talk without a human interpreter.
- **R2.1** WHILE the doctor holds the Doctor control (pointer down, or a key held: `F2`, or the pedal key), THE SYSTEM SHALL record. On release, it SHALL send the audio for interpretation into the patient's language.
- **R2.2** THE SYSTEM SHALL show the doctor's words in English as soon as they are recognised. It SHALL then show the patient-language text in large type and **play it aloud** in the patient's language.
- **R2.3** THE SYSTEM SHALL show a **back-translation** (the patient-language text translated back to English) in small grey text under the turn: "Patient heard: …". IF the back-translation drops a number or medicine name present in the doctor's English, THEN THE SYSTEM SHALL mark the turn amber: "Check: number or medicine may have changed" (C5).
- **R2.4** Medicine names SHALL be spoken and shown in Latin capitals as said, and numbers as digits. The translation request SHALL protect them.
- **R2.5** WHEN playback finishes, the Patient control SHALL pulse to invite the reply.

### CH-03.R3 Patient turn: speak → doctor reads English
**User story:** As the patient, I want to answer in Tamil, so that I can explain my problem in my own words.
- **R3.1** WHILE the Patient control is held (or `F3` / the second pedal key), THE SYSTEM SHALL record in the patient's language. On release, it SHALL transcribe it (original script + English).
- **R3.2** THE SYSTEM SHALL show the English line large for the doctor, with the original text under it.
- **R3.3** WHERE "Read aloud for doctor" is on (default off), THE SYSTEM SHALL speak the English line with the local English voice.

### CH-03.R4 The record
- **R4.1** Each turn SHALL be saved as a transcript segment with a **known speaker** (`doctor`/`patient`), the original text, the English text, the language and `source: "interpreter"`.
- **R4.2** WHEN interpreter mode is stopped (toggle off, "Dictora stop", or Next), THE SYSTEM SHALL run the existing `qa` stage on the turns with speakers given explicitly (no speaker inference). The output is conversation turns + Clinical Q&A summary as AI drafts (C2).
- **R4.3** THE interpreter output SHALL carry the label "Machine interpretation: confirm important details" (C6) in the turn list and on any printout that includes the conversation.

### CH-03.R5 Turn-taking and safety
- **R5.1** THE SYSTEM SHALL never record while it is speaking, and never speak while a control is held (C11). Pressing a control during playback SHALL stop playback and start recording.
- **R5.2** IF a turn's audio is shorter than 0.4 s or nothing is recognised, THEN THE SYSTEM SHALL show "Didn't catch that. Hold and speak again." and save nothing.
- **R5.3** THE doctor SHALL be able to tap any doctor turn to **replay** its patient-language audio (cached for the visit), and to **"Say it simpler"**, which re-translates with a plain-language instruction. *(Could)*
- **R5.4** IF interpretation fails (speech or translate error, budget, timeout > 8 s), THEN THE SYSTEM SHALL show the English text and the error, offer **Retry**, and fall back to showing the English for the doctor to read aloud or point at. The consult continues.

### CH-03.R6 Works on one laptop, optionally with the patient's phone
- **R6.1** THE default setup SHALL be one laptop with one microphone (both people near it; a close-talk or boundary mic recommended).
- **R6.2** *(Could)* WHERE a second device is paired by QR (patient's phone), THE Patient control and playback SHALL move to that phone.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| Doctor turn | Hold → speak → patient hears translation | Retry; show English to read aloud | recording (meter + timer) · interpreting · speaking · done · amber check · failed |
| Patient turn | Hold → speak → doctor reads English | Retry; ambient mode; Wispr Flow / typed note | recording · transcribing · done · unclear · failed |
| Stop | Toggle off / "Dictora stop" / Next | Button | structuring (AI draft) |

## Latency budget (C12)

| Interaction | Target | How |
|---|---|---|
| Doctor release → English text visible | ≤ 1.5 s (≤ 6 s utterance) | STT-translate first; stream the partial result to the UI |
| Doctor release → patient hears audio | **p50 ≤ 4 s, p90 ≤ 6 s** | One server round trip (`/api/speech/interpret`: STT → translate → TTS on the server); start playback of the first sentence as soon as it is ready |
| Patient release → English visible | ≤ 2.5 s | Existing conversation transcription |
| Back-translation | ≤ 2 s after audio starts; never blocks playback | Runs in parallel with TTS |

## Go/no-go gate (11 Dec 20:00)

Run 10 doctor turns and 10 patient turns in a noisy room on the venue-like network (hotspot):

- **Go** if p50 ≤ 4 s, p90 ≤ 6 s, and a native speaker understood ≥ 9/10 doctor turns.
- **No-go:** keep the feature behind a flag (`INTERPRETER=off`). The tour shows scripted interpreter turns (CH-06.R3), and the live demo uses ambient conversation capture.

## Success measures

- On stage: 2 doctor turns and 2 patient turns, each under 5 s, understood by the "patient".
- Pilot: the share of consults in which an interpreter (relative or staff) was needed drops.

## Open questions

- One shared laptop mic or two mics? Test both on 11 Dec. A USB boundary mic in the middle of the desk is probably simplest.
- Should doctor turns also be spoken in English back to the doctor for confirmation? Probably not: it is slow. The back-translation text covers safety.
