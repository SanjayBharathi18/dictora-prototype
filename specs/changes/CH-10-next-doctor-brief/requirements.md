---
change: CH-10
title: P4 · Share and the next-doctor brief
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09]
constitution: [C1, C4, C5, C7, C9, C10, C11, C15, C18, C19]
---

# CH-10 · P4 · Share and the next-doctor brief — Requirements

## Why

The main idea ([platform.md](../../product/platform.md) §4.1, beats 2–4 and 10 in §5): Meenakshi shows a QR at
Banyan Tree, approves Dr Vikram in Tamil, and he understands her case in one screen, every line traceable to its
source. Decisions P4.2–P4.9, B4, H4.

## Requirements (EARS)

### CH-10.R1 Share with her approval [P4.2, C4, C18]
- **R1.1** WHEN she (or family on her profile) taps "Show my code" THE SYSTEM SHALL create a share (`open`) with a
  QR token and a 6-digit code, claimable for 15 minutes, and store only their hashes.
- **R1.2** WHEN a doctor opens `/record/?t=<token>` or types the code THE SYSTEM SHALL move the share to `claimed`,
  record the claimer (the signed-in doctor from `doctorSession`, else a typed guest name and hospital [B4]) and
  return an unguessable `accessId`, storing only its hash.
- **R1.3** WHILE a share is `claimed` her app SHALL ask in her language, by voice (`askYesNo`) and by tap, "Dr X at
  Y wants to see your record. Allow for 24 hours?", and store the answer with its method, transcript, language and
  the account that held the phone (C4).
- **R1.4** WHEN she says yes THE SYSTEM SHALL give the claimer 24 hours (`approved`); WHEN no, `declined`. She SHALL
  be able to revoke an open, claimed or approved share at any time.
- **R1.5** IF a share is not approved, or is revoked or expired, THEN every doctor-side route except claim and
  status SHALL answer 403 `share_pending`, `share_declined`, `share_revoked` or `share_expired`.
- **R1.6** Every doctor-side record call SHALL write a `share_view` row, and she SHALL see the log ("Dr Vikram
  Shetty opened your summary, 10:42").
- **R1.7** THE SYSTEM SHALL rate-limit share creation per account, claims per client, and wrong codes (5 per client
  per 15 minutes, plus a global cap).
- **R1.8** IF a share was claimed by a signed-in doctor THEN it SHALL open only in that doctor's session.

### CH-10.R2 The visible record [P4.6, C18, C19]
- **R2.1** THE doctor side SHALL show her confirmed visits at every hospital and her record items, newest first,
  each with its source label, and never a hidden visit or item.
- **R2.2** WHEN anything is hidden THE SYSTEM SHALL say "Some visits are hidden by the patient".
- **R2.3** A visit SHALL open to its note and transcript (English with the original words); an item to its text,
  extract lines and file, the file read under `DATA_DIR` only.

### CH-10.R3 The brief [P4.3, C1, C19]
- **R3.1** THE SYSTEM SHALL build the brief deterministically, with zero keys: problems, current medicines (the
  latest Rx per drug from each doctor, as of its date, minus finished and stopped ones), allergies, key results,
  open loops and since last visit.
- **R3.2** Every brief line SHALL carry `{ sourceKey, label, visitId | itemId, quote }`, and link to its source.

### CH-10.R4 Open loops [P4.4, C1]
- **R4.1** THE SYSTEM SHALL list only what earlier visits left open: pending tests, follow-ups and referrals (rules on
  structured notes), and stopped medicines with their reason and watch-fors (rules over notes and doctor transcript
  lines, labelled "Rules mode").
- **R4.2** WHERE an LLM key exists THE SYSTEM SHALL also extract stopped medicines and watch-fors per visit, keep only
  items whose `sourceText` is grounded in the doctor's words (`isGrounded`), and cache them per visit and note version.
- **R4.3** WHEN a later record carries a result with a matching test name (`test-names.ts`) THE SYSTEM SHALL close
  that pending-test loop.

### CH-10.R5 Ask the record [P4.9, H4, C15]
- **R5.1** Doctor B SHALL ask by voice (mic or Wispr Flow) or text, in any of the 7 languages, and get an English
  answer with citations.
- **R5.2** THE SYSTEM SHALL retrieve chunks by keyword, synonym, drug-name and Indic-transliteration scoring, with no
  external service.
- **R5.3** WHERE an LLM key exists THE SYSTEM SHALL answer only from the retrieved chunks, drop citations with an
  unknown id or an ungrounded quote and sentences whose numbers or drug names are not in a cited chunk, and IF
  nothing survives THEN return the passages.
- **R5.4** WITH zero keys THE SYSTEM SHALL return the passages, labelled "Rules mode".
- **R5.5** `askRecord` SHALL keep its contract signature: audience `doctor` leaves out hidden entries, `patient`
  includes them.

### CH-10.R6 Doctor B adds to the record [P4.7, C2, C3]
- **R6.1** A signed-in Dictora doctor SHALL get "Start a consult": a visit for her at their hospital with
  `nextToken`, opened in the normal consult screen with its confirm gate.
- **R6.2** A guest SHALL get "Add a note" (typed or dictated), saved as a `guest_note` record item with its label.

### CH-10.R7 Panels and since last visit
- **R7.1** THE SYSTEM SHALL serve `similar` and `cover` after the share check and a view-log row, with the viewer's
  hospital (null for a guest) and the procedure from the newest visit's `plannedProcedures()`, and mount both panels.
- **R7.2** `sinceLastVisit` SHALL count her dose check-ins and feelings since her latest visit at the viewer's
  hospital, else since her latest visible visit.

## Voice path, fallback and states (C10, C11)

| Step | Voice | Fallback | States |
|---|---|---|---|
| Her approval | `askYesNo` in her language | Yes / No buttons; the card stays to answer later | speaking, listening, heard, unclear, no mic |
| Doctor's question | In-app mic (cloud or browser) or Wispr Flow into the box | Typing | listening, processing, heard, no mic; answer: loading, live, Rules mode, nothing found |
| Guest note | Wispr Flow or the mic | Typing | the same |

## Latency budget (C12)

| Interaction | Target | How |
|---|---|---|
| Brief, zero keys | ≤ 500 ms | Deterministic, from SQLite |
| Brief, first live extraction | ≤ 8 s, then cached | One call per visit in parallel, 8 s deadline, rules fallback |
| Ask, live | ≤ 4 s | Local retrieval, one LLM call; any failure returns the passages |
| Approval reaches the doctor | ≤ 3 s | Doctor page polls status every 2.5 s; her Share view polls every 3 s |

## Success measures
The demo check in the CH-10 brief runs end to end with zero keys; every brief line opens its source.
