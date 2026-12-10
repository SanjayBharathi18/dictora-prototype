---
adr: ADR-002
title: Interpreter mode uses push-to-talk turns, not continuous diarization
status: Proposed
date: 2026-12-09
---

# ADR-002 · Push-to-talk turns for interpreter mode

## Context
Interpreter mode (CH-03) needs to know who is speaking (to choose translation direction and to label the
record) and must never record its own voice output. Speech-to-text has no speaker labels in the
real-time path; batch diarization exists (Sarvam "batch with diarization") but is batch-oriented and
adds latency. The demo happens in a noisy hall with two people near one laptop.

## Decision
Two explicit push-to-talk controls (Doctor / Patient), with keyboard (`F2`/`F3`) and foot-pedal
equivalents. Each release sends one utterance. The app speaks only when no control is held.

## Consequences
- Speaker labels are exact; the `qa` stage no longer guesses speakers for interpreter turns.
- Turn-taking is visible on a projector — good for the demo.
- Slightly more effort for users than ambient capture; ambient mode remains the default outside interpreter mode.

## Alternatives
| Option | Why not |
|---|---|
| Continuous capture + LLM speaker inference (today's Q&A) | Wrong-direction translations are unsafe; inference errors |
| Batch diarization | Latency incompatible with a ≤ 4 s turn |
| Two separate devices always | Pairing complexity; kept as a Could (CH-03.R6.2) |
