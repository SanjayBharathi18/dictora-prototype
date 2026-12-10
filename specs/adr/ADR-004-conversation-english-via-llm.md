---
adr: ADR-004
title: When Live AI is on, the conversation's English line comes from the LLM, not a second STT call
status: Proposed
date: 2026-12-09
---

# ADR-004 · Conversation English via the LLM when live

## Context
`server/speech.ts` sends every conversation chunk to both `speech-to-text` (original words) and
`speech-to-text-translate` (English). At ₹0.49/min each, the second call doubles the biggest cost line
(≈ ₹2 of ≈ ₹7 per consult — see unit-economics.md). Gemini flash-lite translation of a short chunk costs
a fraction of a paisa and is fast.

## Decision
`CONVERSATION_ENGLISH=llm` (default when `llmMode=live`): one STT call + a short LLM translation per
chunk, with a 2.5 s timeout and automatic fallback to `speech-to-text-translate`. In Rules mode keep
the two-call path (no LLM available).

## Consequences
- ≈ −₹2 per consult; the live English line stays.
- Translation quality now depends on Gemini for Indic languages — verify on the voice matrix (V1, V2).
- Two code paths to test (live and rules).

## Alternatives
| Option | Why not |
|---|---|
| Sarvam text translate per chunk | ₹2 / 1,000 chars ≈ ₹6 per consult — worse |
| Drop the live English line; translate only at stop | Breaks "show what was heard, then what was understood" |
