---
change: CH-12
title: P2 · Talk to my prescription, with the doctor inbox
status: In progress
priority: Must
owner: Claude (builder), user (tests and steers)
depends-on: [CH-09, CH-10 (askRecord, sinceLastVisit)]
constitution: [C1, C5, C7, C9, C10, C11, C15, C16, C17]
---

# CH-12 · Talk to my prescription — Requirements

## Why
After surgery Meenakshi (72, Tamil, reads little) has seven medicines and many doubts. She asks her record, by
voice or text, in her language; it answers only from her record with the source named, sends treatment questions
to her doctor, opens trusted general information only when she asks, and meets an emergency with one fixed
reply before anything else runs (platform.md §4.2, §5 beats 7, 8, 10; decisions P2.1–P2.8, A6, H2, H4, H7).

## Scope
- In: emergency rules, intent, record answers (askRecord with a key; templates with zero keys), forwards and the
  doctor inbox with back-translated replies, opt-in education (MedlinePlus), daily feeling check-in, the
  thread's part of "since last visit".
- Out: dose reminders (CH-09 owns them); push, SMS or WhatsApp (H7, roadmap); the ask engine itself (CH-10).

## Requirements (EARS)

### CH-12.R1 Emergencies first (C17, P2.8)
- **R1.1** WHEN she asks anything THE SYSTEM SHALL check the emergency phrase lists (7 languages, native script
  and romanised) first; no AI call and no translation SHALL run before that check.
- **R1.2** WHEN a phrase matches (chest pain, breathlessness, fainting, heavy bleeding, swollen calf or leg with
  breathlessness, a fall, sudden confusion, stroke signs, severe allergic reaction, self-harm) THE SYSTEM SHALL
  give only the fixed reply in her language, shown and spoken: "This could be an emergency. Go to the nearest
  hospital now or call 108.", plus Tele-MANAS 14416 for self-harm, with call buttons.
- **R1.3** WHEN an emergency matches THE SYSTEM SHALL put an alert in the inbox of each doctor of her confirmed
  visits and write a `p2_emergency` audit event that holds no words of hers.
- **R1.4** IF the only match is negated in a form the rules know ("no chest pain", "நெஞ்சு வலி இல்லை") THEN THE
  SYSTEM SHALL go on to intent; any other or unclear form SHALL count as an emergency.

### CH-12.R2 Intent (C16, P2.7)
- **R2.1** THE SYSTEM SHALL classify every other question by rules as `record`, `treatment`, `education` or
  `other`, in 7 languages, including Hinglish and Tanglish typed in English letters.
- **R2.2** WHERE an LLM key exists THE SYSTEM SHALL also ask the LLM, which may raise any result to `treatment` or
  classify an `other`, and SHALL never lower `treatment`.

### CH-12.R3 Answers from her record (P2.1, C1, C5, C15)
- **R3.1** WHERE an LLM key exists THE SYSTEM SHALL answer a record question through `askRecord(audience:
  "patient")`, translate the English answer under the faithfulness check, and show every citation with its
  source label; uploads and recordings carry "not checked by a doctor".
- **R3.2** WHEN there are zero keys, or `askRecord` is unanswerable or fails, THE SYSTEM SHALL answer from
  templates: a medicine question is resolved through drug classes to her prescription rows, rendered in her
  language with `WORDS` and the visit's source label; "next visit" comes from her latest follow-up; otherwise the
  matching record lines are shown, labelled "Rules mode".
- **R3.3** IF nothing matches THEN THE SYSTEM SHALL say so with a fixed phrase and offer "Ask my doctor"; it SHALL
  never invent a dose or say anything without a source.
- **R3.4** IF a translation fails the check or no translation service exists THEN THE SYSTEM SHALL show the
  English with the note that translation needs the speech service.

### CH-12.R4 Treatment questions go to her doctor (P2.2, P2.5, C16)
- **R4.1** WHEN a question is `treatment` THE SYSTEM SHALL never answer it and SHALL forward it to the doctor of
  the visit it is about (the latest visit whose medicines it names), else her latest doctor.
- **R4.2** THE forward SHALL keep her words and the English translation (zero keys: her words, marked "not
  translated") and quote directly relevant record lines; lines from hidden entries go only to the hospital
  that made them (C18).
- **R4.3** THE SYSTEM SHALL tell her, in her language: "I've sent this to Dr X. You'll hear the reply here."
- **R4.4** WHEN the record has no answer or the question is `other` THE SYSTEM SHALL let her forward it with one tap.

### CH-12.R5 General information, opt-in (P2.2–P2.4)
- **R5.1** WHEN a question is `education` THE SYSTEM SHALL ask "Search trusted health sites?" each time, by voice
  or tap, and fetch nothing unless she says yes.
- **R5.2** WHEN she says yes THE SYSTEM SHALL first say "This is general information, not from your doctor", show
  the answer with its own colour and icon, and name its source (MedlinePlus, with its link and date).
- **R5.3** WHERE an LLM key exists THE SYSTEM SHALL send only the extracted English topic term to the MedlinePlus
  web service, with a timeout, keep only summary sentences grounded in the fetched text, then translate.
- **R5.4** WHEN there are zero keys or the live path fails THE SYSTEM SHALL show the saved copy of the matching
  topic, labelled "General information · saved copy", in English with the translation note and the topic's
  title in her language; with no matching topic it SHALL say it has nothing saved.

### CH-12.R6 The doctor inbox (A6, P2.5, H4, C5)
- **R6.1** THE SYSTEM SHALL show the signed-in doctor, at `/inbox/`, the questions forwarded to them (her words,
  the English, the quoted lines) and the emergency alerts for them; the API answers 401 without a doctor session.
- **R6.2** THE doctor SHALL reply in English by mic, by Wispr Flow (a plain text box) or by typing.
- **R6.3** BEFORE sending THE SYSTEM SHALL show the translation into her language and its back-translation; with
  zero keys it SHALL say that she gets the English with a note.
- **R6.4** WHEN she next opens the talk view THE SYSTEM SHALL show and say "Dr X replied" with the reply.
- **R6.5** A signed-in doctor's page header SHALL show an Inbox link with the count of open items.

### CH-12.R7 Feelings and "since last visit" (P2.6, A6)
- **R7.1** Once a day THE SYSTEM SHALL ask in the talk view "How is your knee today? Better, same or worse?", by
  voice or tap, and store the answer in the thread.
- **R7.2** THE SYSTEM SHALL give her questions, alerts and feelings since a date, in English, for "since last visit".

### CH-12.R8 Safety and honesty (C9, C15)
- **R8.1** Every stored assistant message SHALL carry sources or be a fixed phrase.
- **R8.2** Every `/me/patients/:pid/*` route SHALL call `requireAccess`; every body SHALL be checked with zod;
  logs SHALL never hold her words, phone numbers or codes.
- **R8.3** Demo thread rows SHALL be labelled Demo; rules and saved-copy output SHALL be labelled as such.

## Voice path, fallback and states (C10, C11)
| Step | Voice | Fallback | States |
|---|---|---|---|
| Ask | Big mic (cloud speech, else Web Speech) in her language | Text box (typing, Wispr Flow) | idle, listening, processing, heard, unclear, no mic, sending, error |
| Search opt-in, feeling | `askYesNo` / mic with `parseYesNo`, `parseFeeling` | Big buttons | as `askYesNo` |
| Hear an answer or a reply | `ctx.speak` (cloud or browser voice) | The text; "no voice" note | speaking, blocked (tap Play) |
| Doctor reply | Mic (cloud dictation, else Web Speech, en-IN) | Wispr Flow or typing | idle, listening, processing, no mic |

## Latency budget (C12)
| Interaction | Target | How |
|---|---|---|
| Emergency reply | ≤ 300 ms | rules only, before any network call |
| Zero-key answer, forward | ≤ 500 ms | deterministic |
| Answer with keys | ≤ 6 s | "Thinking…" state; LLM 20 s cap and request deadline |
| Education, live | ≤ 8 s | MedlinePlus 5 s timeout; saved copy on failure |
