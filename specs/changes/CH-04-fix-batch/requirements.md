---
change: CH-04
title: Fix batch from discovery — safety, privacy, rules parser, voice lifecycle, data integrity
status: Proposed
priority: Must (Tier 1 ≈ 13.5 h, Tier 2 ≈ 10 h), Should ≈ 11 h. The cut line is in tasks.md
owner: R2 (server/shared), R1 (client), R3 (docs)
depends-on: []
constitution: [C1, C2, C3, C4, C5, C6, C7, C9, C11, C13, C14]
---

# CH-04 · Fix batch — Requirements

## Why

Discovery found about 100 defects ([bug backlog](../../discovery/bug-backlog.md)). Most aren't visible in a happy-path demo. A juror who says "Penicillin V", answers "ji nahi" or opens the share link in dev tools will find them. Some also undermine claims in our pitch, such as "anything not said is dropped" (BUG-066).

This change fixes the ones that matter for the finale. Each requirement names the bugs it closes; the bug entries hold the evidence and the line numbers.

Bugs that belong to a feature change stay there: the tour (CH-06), keys and budgets (CH-01), the recorder (CH-02.T5), segments (CH-03.T3) and cost (CH-07).

## Scope

- **In:** groups A–G below.
- **Out:** staff authentication (BUG-085, roadmap); server-side read-back evidence (BUG-071, post-finale); splitting `consult/main.ts`; P3 cosmetic items marked "backlog".

## Requirements (EARS)

### CH-04.RA Safety gates and grounding (Must, day 1)

- **RA.1 (BUG-029)** THE yes/no parser SHALL check negative words anywhere in the utterance before positive ones, treat "ji/jee" as a politeness particle, and return "unclear" for mixed or empty answers. "ji nahi", "जी नहीं" and "nahi ji" SHALL be **no**; "haan ji" and "ji haan" SHALL be **yes**.
- **RA.2 (BUG-003)** THE server SHALL reject conversation capture before consent with 409 `consent_required`. This covers `POST /visits/:id/segments`, `POST /ai/structure` with stage `qa`, and conversation-mode transcription that names a visit. Doctor dictation stages (findings, diagnosis, plan) SHALL stay allowed. THE server SHALL reject consent changes on a `done` visit.
- **RA.3 (BUG-017, BUG-032)** WHILE a consent or read-back question is being asked or answered, THE client SHALL ignore a second start of the same flow, and the mic button SHALL mean "cancel". A tap answer SHALL cancel the open listener before the next question plays.
- **RA.4 (BUG-066)** THE grounding check SHALL keep Unicode combining marks, require a contiguous match (normalised substring or a run of ≥ 3 tokens) and ≥ 0.8 coverage. Invented Hindi, Tamil and Kannada items SHALL be dropped.
- **RA.5 (BUG-067; Rx: Must, vitals: Should)** EVERY number in an Rx row's strength, dose and duration SHALL appear in that row's `sourceText`, and every vital SHALL appear in the dictation, after number normalisation. IF a number does not, THEN THE SYSTEM SHALL null the value and warn the doctor ("couldn't find … in what was said — check"). For Rx rows the nulled field then blocks confirm.
- **RA.6 (BUG-068, BUG-069)** THE allergy check SHALL also cover drugs outside the formulary, through a class keyword map (penicillins, cephalosporins, sulfonamides, fluoroquinolones, NSAIDs) and name similarity. It SHALL also use allergies mentioned in today's conversation or intake, labelled "mentioned today".
- **RA.7 (BUG-070)** AN override SHALL be keyed to the flagged value (drug and allergen), cleared when the row's drug changes, and require a reason of at least 3 characters for allergy flags. Override audit rows SHALL be written only when confirm succeeds.
- **RA.8 (BUG-030, BUG-038, BUG-035)** "Skip read-back" SHALL apply only to the rows present at that moment. Rows added later SHALL be pending. Read-back SHALL stop listening when the doctor leaves the Prescription tab. "Dictora delete last" SHALL delete the last item **of the current section** and say what it deleted, with Undo.
- **RA.9 (BUG-008)** Confirm SHALL be blocked with "Nothing to confirm yet" when the note has no diagnosis, Rx, investigation or advice.
- **RA.10 (BUG-074, Should)** THE instruction faithfulness check SHALL normalise all Unicode decimal digits and require each drug's dose number on that drug's line.

### CH-04.RB Rules parser for Hinglish prescriptions (Must)

- **RB.1 (BUG-004)** THE Rx parser SHALL map these phrases (longest match first):

  | Phrase | Frequency | Pattern |
  |---|---|---|
  | "subah" | OD | 1-0-0 |
  | "subah (aur) shaam" | BD | 1-0-1 |
  | "subah dopahar shaam" | TDS | 1-1-1 |
  | "dopahar" | — | 0-1-0 |
  | "shaam" | — | 0-0-1 |
  | "roz / rozana / har din" | OD | — |
  | "hafte mein ek baar" | WEEKLY | — |
  | "four / 4 / chaar times" | QID | 1-1-1-1 |

  "sone se pehle" SHALL map to timing bedtime.
- **RB.2 (BUG-005)** "N din mein / din me / a day / per day" SHALL be read as frequency context, never as a duration. A number before it SHALL be allowed as strength. The **last** duration in a clause SHALL win.
- **RB.3 (BUG-006)** A clause classified as a prescription SHALL always produce an Rx row. If parsing is incomplete, the row carries the spoken name, the missing-field flags and the not-in-formulary flag. It SHALL never be filed as advice.
- **RB.4 (BUG-078)** Brand names of 3 characters or fewer SHALL need a form word, strength or dose nearby. Stop phrases ("O2 … litres / mask", "pan masala") SHALL never create a medicine.
- **RB.5 (BUG-009, BUG-010, Should)** Rules-mode Q&A without English lines SHALL keep the original language and split speakers by cues, marking the items `untranslated`. It SHALL fill the chief complaint and medicine mentions.

### CH-04.RC Privacy and request hardening (Must)

- **RC.1 (BUG-007)** Patient-facing share responses SHALL contain no internal IDs. Instructions for the take-home page SHALL be fetched by share code (`GET /api/share/:code/instructions?lang=`). Share codes SHALL be masked in request logs.
- **RC.2 (BUG-084)** THE server SHALL enforce body limits **before** reading the body: 2 MB for audio (checking `Content-Length` first), 512 KB for the note PUT, 64 KB elsewhere. Oversized requests get 413.
- **RC.3 (BUG-086)** Mutating `/api` routes SHALL require `content-type: application/json` (audio routes: `audio/*`). They SHALL reject `Sec-Fetch-Site: cross-site` and foreign `Origin` headers with 403.
- **RC.4 (BUG-087)** Pages SHALL send a Content-Security-Policy with `frame-ancestors 'none'`. Hosted deployments SHALL send HSTS.
- **RC.5 (BUG-088, Should)** User text SHALL be passed to prompts as escaped JSON strings, never raw inside tags.
- **RC.6 (BUG-081 i, h, d; Should)**
  - On/off environment values SHALL be case-insensitive (`DEMO_MODE=ON` must not crash boot).
  - MRNs SHALL come from a sequence.
  - `/visits/:id/audit` SHALL validate the visit and cap the payload size.

### CH-04.RD Voice lifecycle (Must for the stage)

- **RD.1 (BUG-040)** THE voice detector SHALL estimate the noise floor from a rolling percentile, so pauses are detected in constant crowd noise. Conversation chunks SHALL be capped at 12 s.
- **RD.2 (BUG-031; only if CH-03 is cut, otherwise CH-03.T4)** Stopping speech SHALL stop all remaining sentences, and the mic SHALL not open until speech has stopped.
- **RD.3 (BUG-044, BUG-045, BUG-047, BUG-051, BUG-062; Should)**
  - A tap during TTS stops speech and is accepted.
  - The dock state is owned by the active recording.
  - Web Speech network errors back off.
  - Changing tabs cancels listeners.
  - A slow chunk times out after 10 s with a "[…]" marker.

### CH-04.RE Data integrity (Must before the CH-02 and CH-03 writers land)

- **RE.1 (BUG-020)** Structure results SHALL be applied, one at a time in order, onto the **current** note. A failed call SHALL remove only its own draft items.
- **RE.2 (BUG-043)** Opening a visit SHALL NOT change the patient's stored language. The header picker SHALL follow the patient's language; only an explicit change in the consult updates the patient.
- **RE.3 (BUG-028)** A confirmed note SHALL be read-only in the UI (inputs disabled, commands that edit refused), and `/ai/structure` SHALL return 423 for locked visits.
- **RE.4 (BUG-079)** Integer vitals from the LLM SHALL be rounded before they enter the note, so autosave never fails on a decimal.
- **RE.5 (BUG-100)** Server reads of stored notes SHALL tolerate one bad row (`safeParse` per row, logged), so one corrupt note can't break the pharmacy board or share pages. This lands **before** the CH-02 and CH-03 migrations.
- **RE.6 (BUG-089)** Queue stats SHALL cover today (IST) unless a date is given. Waiting visits from earlier days SHALL show as `no_show`.
- **RE.7 (BUG-024, Should)** ON a 409 version conflict, THE client SHALL refetch and merge by item ID: local changes win per item; when both sides changed the same item, keep the server version and tell the doctor.
- **RE.8 (BUG-021, BUG-023, BUG-025, BUG-026, BUG-027, BUG-034, BUG-052, BUG-091, BUG-099; Should)**
  - A failed write-up can be retried.
  - An "Unsaved changes" badge appears, with a flush on page hide.
  - Mic text is appended to typed text, not replacing it.
  - Enter does not close the Add dialog.
  - The Send phone field keeps its value.
  - No duplicate submit during cloud dictation.
  - Quick-add AI results fill only fields the user hasn't edited.
  - Confirm takes a version.
  - Multi-statement writes are transactional.

### CH-04.RF Robustness and honest labels (Must: RF.1, RF.2, RF.3; the rest Should)

- **RF.1 (BUG-036)** Every client request SHALL time out (default 15 s) and handle non-JSON responses. A failed `/api/config` SHALL show an error screen with Retry, not a blank page.
- **RF.2 (BUG-055)** A confirmed note SHALL NOT show "AI draft" markers. It SHALL show a "Doctor-verified" stamp.
- **RF.3 (BUG-072)** Vitals SHALL carry the provenance of the engine that produced them (rules, scripted or AI).
- **RF.4 (BUG-049, BUG-050)** Client actions SHALL report failures with a toast. The Send tab SHALL offer Retry when instructions fail after confirm.
- **RF.5 (BUG-075, BUG-076, BUG-077)**
  - Instructions SHALL receive `after: null` when there is no follow-up time.
  - Instructions SHALL be generated only for confirmed notes (staff preview excepted).
  - Confirm SHALL require a started visit.
- **RF.6 (BUG-048)** Only paste or drop input, or 3+ words in one input event, SHALL count as a Wispr burst.

### CH-04.RG Docs match the code (Must, last day)

- **RG.1 (BUG-012, BUG-073)** `docs/system.md`, `docs/screens.md`, `docs/voice-flows.md`, `docs/design.md`, `docs/integration.md` and `docs/demo.md` SHALL match the code, per [current-state.md](../../discovery/current-state.md) §9 and the audits.
- **RG.2** `not_in_formulary` stays **blocking** (decision, 9 Dec): the docs and UI copy say so.

## Success measures

- Every Must bug in this change is `Fixed` in the backlog, with a test where the bug is in `shared/` or `server/`.
- A juror probe script passes on the live link:
  - "Penicillin V 250" → red flag
  - "ji nahi" at consent → declined
  - share response has no IDs
  - "delete last" in Diagnosis deletes a diagnosis
  - "Pantop 40 subah 5 din" → OD, 5 days
- `npm test` grows by at least 40 cases. Existing pinned tests are updated deliberately (server audit A.5).
