---
adr: ADR-006
title: Lead with a doctor-authored patient care thread; the scribe becomes its input
status: Superseded by ADR-007 (10 Dec 2026); the care thread lives on inside P2
date: 2026-12-09
---

# ADR-006 · Lead with the patient care thread, not the scribe

## Context

- Round 2 shipped Dictora as "a voice scribe for OPD doctors". The finale asks us to "turn it into a finished
  product" in front of investors, founders and a big-tech engineering leader.
- "AI scribe" is the most crowded idea in health AI, with large incumbents in India and abroad. Indian OPD
  doctors write prescriptions by hand quickly, so their own pain, and their willingness to pay, is low.
- The worst, most frequent pain in an Indian OPD visit is the patient's after the visit: instructions they can't
  read or didn't understand, often in a language that isn't theirs, and nobody to ask during days or years of
  treatment. For many of these patients voice is the only workable interface.
- The engine we built (consent, structuring, grounding, flags, read-back, the confirm gate, faithful
  translation, speech in 7 languages) already produces a doctor-verified, structured care plan, which is the
  right source of truth for anything the patient hears later.
- The previous finale plan (intake + live interpreter) was over capacity (≈ 108 h of Musts against
  ≈ 75–80 h), and the live interpreter was the riskiest thing we could put on stage.

## Decision

Position Dictora as **a prescription you can talk to**: a bilingual voice thread between the patient and the
doctor that opens at confirm and lasts until the follow-up. It explains each medicine, checks in at dose times,
takes the patient's questions, brings back the doctor's spoken replies in the patient's language, and gives the
doctor a "since last visit" summary.

The consult engine stays and becomes the input. The companion may only say what comes from the confirmed plan,
the doctor's own replies, doctor-approved standard answers, or fixed reviewed phrases (proposed C15–C18 in
[north-star.md](../product/north-star.md) §7).

The full reasoning, options and plan are in [north-star.md](../product/north-star.md).

## Consequences

- **Good:** voice where it is irreplaceable; a different category from the incumbents; a demo that is
  asynchronous and so survives a noisy hall; most of the engine and all of CH-04's safety work reused; an
  evidence test (teach-back with elders) that needs no doctors.
- **Bad:** new surfaces to build in three days (CH-09 to CH-14); a patient-facing agent raises new safety
  questions (emergency phrases, wrong translation of a doctor's reply) that need fixed phrases, rules-first
  red-flag detection and a faithfulness check on every reply.
- **We must also:** add C15–C18 to the constitution; cut CH-03 and CH-05; re-scope CH-02 to Could; replace
  CH-06's story with CH-14; move CH-07's phrase cache into CH-11; rewrite the finale PRD and the status board;
  run the teach-back test before 13 Dec.

## Alternatives

| Option | Why not |
|---|---|
| Polish the scribe | Safe but forgettable; competes head-on with incumbents; weak doctor pain in India |
| The visit in your language (intake + live interpreter) | Value still ends at the door; over capacity; live interpretation is fragile on stage and invites "why not Google Translate?" |
| Voice front door (call or WhatsApp the hospital for intake and tokens) | Hospital bots exist; intake is the organisers' example, so originality is low |
| Chemist counter (voice label from a photo of the Rx) | Needs handwriting OCR and a new engine; regulatory questions; doesn't reuse what we built |
