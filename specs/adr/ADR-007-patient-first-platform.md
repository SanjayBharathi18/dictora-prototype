---
adr: ADR-007
title: A patient-first platform on one record; the scribe becomes its input
status: Accepted
date: 2026-12-10
supersedes: ADR-006
---

# ADR-007 · A patient-first platform on one record

## Context

- "AI scribe" is the most crowded idea in health AI, and Indian OPD doctors feel little pain writing
  prescriptions by hand ([ADR-006](ADR-006-patient-care-thread.md) §Context).
- ADR-006 proposed a single patient care thread. On 10 Dec the team widened it into five patient-first ideas
  (P1–P5), and answered the question bank in rounds. Every answer is in
  [platform-discovery.md](../product/platform-discovery.md) §5.
- The engine we built already turns speech into a doctor-verified record, safely, in 7 languages. That is the
  right source of truth for anything a patient or a later doctor sees.

## Decision

- **One record.** Dictora becomes a patient-first platform built on one record. It belongs to the patient and to
  the hospitals that made each visit [B1].
- **The scribe is the input.** The consult screen stays as the main way doctor-confirmed visits enter that
  record. The patient's own recordings, uploads and ABHA (demo) records are the other sources, each labelled
  [P4.1].
- **Five features read from it:**
  - P4, the next doctor knows my story (the main idea);
  - P2, talk to my prescription, which absorbs ADR-006's care thread [A6];
  - P1, my medicines nearby;
  - P3, is it covered here (PM-JAY);
  - P5, patients like this one.
- **Seven new principles** (C15–C21 in the [constitution](../constitution.md)) govern what the patient side may
  say and show.

The full definition is in [platform.md](../product/platform.md).

## Consequences

- **Good:**
  - Voice is used where it's irreplaceable: elders at home, and doctors asking a record.
  - It's a category the scribe incumbents don't occupy.
  - Most of the engine (grounding, faithfulness, consent, read-back, speech) is reused.
  - P1, P3 and P5 are deterministic, so they work with zero keys.
- **Bad:**
  - Eight changes to build in about two and a half days.
  - New privacy questions: P5's per-case display needs legal advice before any real use.
  - P3 depends on fast-changing scheme rules, many of them news-sourced.
- **We must also:**
  - keep the Round 2 flows and the Hindi tour working [B6];
  - park CH-02, CH-03, CH-05 and CH-07, and retarget CH-06 and CH-08 to the new journey [A8];
  - label all demo data (C9);
  - re-check the P3 facts before 13 Dec.

## Alternatives

| Option | Why not |
|---|---|
| ADR-006's care thread alone | Folded into P2. On its own it is too narrow for the team's vision of a record that follows the patient |
| Polish the scribe | Crowded, weak doctor pain, forgettable |
| A document locker for patients | Already exists (ABHA apps, DigiLocker, Eka). Without the doctor's words, voice in her language and the next-doctor brief, it's a filing cabinet |
