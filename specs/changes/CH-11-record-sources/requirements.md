---
change: CH-11
title: Record sources: uploads read by AI, her own recordings, ABHA (demo)
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09]
constitution: [C1, C4, C7, C9, C10, C11, C12, C15, C19]
---

# CH-11 · Record sources — Requirements

## Why

Her record is more than Dictora visits ([platform.md](../../product/platform.md) §4.0 "Record sources"; P4.1,
P4.8). Dr Vikram must see her knee X-ray report, the old prescription that explains why diclofenac was stopped,
her cataract surgery from 2019 and a kidney test from 2024, and what another doctor said in a visit she recorded.
Each source carries its own label (C19), and none of it ever looks doctor-confirmed.

## Users and moment

| User | Situation | What they need |
|---|---|---|
| Karthik (son) | At home with Amma's papers | Photograph a report, see it stored, honestly "Not read" with zero keys |
| Meenakshi | At a clinic that doesn't use Dictora | Ask the doctor, say yes, record, keep only the words |
| Testers and judges | No keys | Demo files and an ABHA (demo) link that work at once |

## Scope

- **In:** photo and PDF uploads with AI reading (live) or "Not read" (zero keys); seeded and pickable demo
  files; ABHA (demo) link; her own visit recording with consent, transcript and grounded AI summary; item view.
- **Out:** real ABDM; OCR without an LLM; reading the scan image itself (P4.8, never); deleting items.

## Requirements (EARS)

### CH-11.R1 Uploads [P4.1a]
- **R1.1** WHEN she picks a photo, THE APP SHALL downscale it to at most 1600 px as JPEG before upload. A PDF
  SHALL be at most 6 MB and 5 pages.
- **R1.2** WHEN an upload arrives, THE SYSTEM SHALL check its type by its bytes, store it at
  `DATA_DIR/uploads/<itemId>.<ext>` and create a `record_item` (`kind=upload`, `source=ai_read_upload`) before
  any AI call.
- **R1.3** WHERE an LLM key is set, THE SYSTEM SHALL read the file (`read_upload`) into `RecordExtract` lines
  copied as printed, each with its page, and store `extract_mode=live`. It SHALL never interpret an image (C1).
- **R1.4** WHERE no key is set, THE SYSTEM SHALL store `extract_mode=none` and show "Not read: AI reading needs
  a key".
- **R1.5** IF the read fails or times out, THEN THE SYSTEM SHALL store `failed`, say so and offer "Try again".
- **R1.6** THE SYSTEM SHALL serve a file only to an account with access (`requireAccess`), from inside
  `DATA_DIR`.
- **R1.7** She SHALL hide or show any item through CH-09's `PATCH …/items/:iid` (only she, C18).

### CH-11.R2 Demo files [P4.8]
- **R2.1** THE SEED SHALL give Meenakshi her X-ray report (3 days after the Sep visit, a fictional lab; the
  right-knee impression line has `test: "X-ray knees"`, `side: right`, KL grade IV) and a 2025 prescription from
  a fictional clinic (diclofenac 50 mg BD), both `demo=1`, `extract_mode=demo`, with a rendered file.
- **R2.2** WHERE `DEMO_MODE=on`, "Try a demo file" SHALL add a pre-read demo file with zero keys.
- **R2.3** Every demo document and its rendering SHALL say it is fictional (C9).

### CH-11.R3 ABHA (demo) [P4.1d]
- **R3.1** WHEN she links ABHA with any 14 digits in demo mode, THE SYSTEM SHALL import two demo records from
  other hospitals (`kind=abha`): a 2019 cataract discharge summary and a 2024 renal function report. Linking
  again SHALL add nothing.
- **R3.2** THE SYSTEM SHALL keep only the masked number. WHERE `DEMO_MODE=off` it SHALL answer
  `503 abha_unavailable`. Every view SHALL say "ABHA record (demo)" and never imply ABDM.
- **R3.3** THE SEED SHALL link Meenakshi already.

### CH-11.R4 Her own recording of a visit [P4.1b]
- **R4.1** BEFORE the microphone opens, THE SYSTEM SHALL log a tap that the doctor agreed plus her yes (voice
  or tap) with method, transcript and language (C4). Without both, `400 consent_required`.
- **R4.2** THE APP SHALL record with cloud chunks (`/api/speech/transcribe`) when `/api/config` says cloud, else
  Web Speech in continuous mode, else typed lines. Lines SHALL be saved as heard; audio SHALL never be stored.
- **R4.3** THE SYSTEM SHALL keep the transcript as `record_item.text` (`kind=recording`,
  `source=patient_recording`).
- **R4.4** WHERE an LLM key is set, THE SYSTEM SHALL summarise it (`summarise_recording`, `docType
  visit_recording`) and drop every line whose `sourceText` fails `isGrounded` against the transcript or whose
  numbers are not in it. Label: "AI summary of your recording · not checked by a doctor".
- **R4.5** WHERE no key is set, THE APP SHALL show the transcript with its speech badge ("Browser mic").

### CH-11.R5 Timeline and item view
- **R5.1** Her items SHALL appear in CH-09's timeline with the right label.
- **R5.2** An item SHALL open to a view with its label, mode, lines (with page), text or transcript, and file.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| Upload | Spoken result ("Saved. Not read…") | Buttons; Wispr Flow in the date box | preparing, uploading, reading, read / not read / failed |
| Consent | Her spoken yes (`askYesNo`) | Yes / No buttons | speaking, listening, heard, unclear, no mic |
| Recording | Mic (cloud or browser) | Typed lines (or Wispr Flow) | listening, transcribing, heard, blocked, saving / not saved yet |
| ABHA | Dictate the digits (Wispr Flow) | Text box | linking, linked, error |

## Latency budget (C12)

| Interaction | Target | How |
|---|---|---|
| Store an upload (500 KB photo) | ≤ 2 s after the bytes arrive | No AI in the request; "Uploading…" shown |
| AI read / summary | ≤ 20 s (`LLM_TIMEOUT_MS`) | Separate call; "Reading with AI…" with a spinner |
| Recording chunk | ≤ 4 s | Cloud chunks in order; "Transcribing…"; lines saved in batches, never blocking the mic |
| Demo file, ABHA link | ≤ 1 s | Local data |

## Success measures

The four checks of the brief pass as Karthik, plus Dr Vikram's brief (CH-10) shows the KL IV impression.
