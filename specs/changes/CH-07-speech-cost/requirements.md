---
change: CH-07
title: Speech cost and latency — usage ledger, phrase-audio cache, one STT call per chunk
status: Proposed
priority: Should
owner: R2
depends-on: [CH-01]
constitution: [C7, C8, C12, C13]
---

# CH-07 · Speech cost and latency — Requirements

## Why
At today's Sarvam list prices a consult costs about **₹7** as built, mostly because every conversation
chunk is sent to **two** speech-to-text endpoints and fixed phrases (consent) are re-synthesised every
visit ([unit-economics.md](../../product/unit-economics.md) §2). Investors will ask; the product should
answer on screen. The same changes cut latency (cached audio starts instantly) and protect the demo.

## Requirements (EARS)

### CH-07.R1 Usage ledger and cost per visit
- **R1.1** THE SYSTEM SHALL record, per visit (and per intake code), every metered call: endpoint, audio
  seconds sent, characters translated, characters synthesised, LLM input/output tokens (from the
  provider's usage metadata), latency ms, and outcome — **no transcript text**.
- **R1.2** THE SYSTEM SHALL compute cost from a single price table in config (`PRICES_JSON` or
  `server/pricing.ts` defaults with the source date) and expose `GET /api/visits/:id/usage →
  { items, totals: { inr, audioSec, ttsChars, translateChars, llmTokensIn, llmTokensOut }, priceDate }`.
- **R1.3** THE stats endpoint SHALL include `avgCostPerConsultInr` for confirmed visits today (used by CH-06.R5).

### CH-07.R2 Phrase-audio cache
- **R2.1** THE SYSTEM SHALL cache synthesised audio for fixed phrases — consent prompts, intake questions
  and prompts, read-back prompts, error prompts — keyed by `(sha256(text), lang, voice, model)`, stored in
  SQLite (or `DATA_DIR/tts-cache/`), served without calling the provider on a hit.
- **R2.2** THE cache SHALL be bounded (default 500 entries, LRU) and SHALL never store dynamic patient
  content (answers, instructions with names) unless scoped to a visit and deleted at end of day.
- **R2.3** `POST /api/demo/warmup` (CH-01.R5) SHALL pre-fill the cache for the 7 languages.

### CH-07.R3 One STT call per conversation chunk
- **R3.1** WHERE `llmMode` is `live` and `CONVERSATION_ENGLISH` is `llm` (default when live), THE SYSTEM SHALL
  call only `speech-to-text` (original words) per conversation chunk and produce the English line with
  a fast LLM translation call (same Gemini client, JSON `{english}`), grounded to the original.
- **R3.2** WHERE `llmMode` is `rules` (no LLM) or `CONVERSATION_ENGLISH=stt`, THE SYSTEM SHALL keep today's
  parallel `speech-to-text` + `speech-to-text-translate` path.
- **R3.3** IF the LLM translation fails or times out (2.5 s), THEN THE SYSTEM SHALL fall back to
  `speech-to-text-translate` for that chunk and log the fallback.
- **R3.4** THE live transcript SHALL still show the English line under each chunk; its latency target is
  ≤ 2.5 s after the chunk is cut.

### CH-07.R4 Trim silence before upload
- **R4.1** THE browser capture SHALL trim leading and trailing silence longer than 300 ms from each chunk before
  encoding, keeping 150 ms padding, without changing the chunk boundaries' pause logic.

### CH-07.R5 Pin provider models
- **R5.1** THE SYSTEM SHALL allow pinning Sarvam model/voice per call type via env (`SARVAM_STT_MODEL`,
  `SARVAM_STT_TRANSLATE_MODEL`, `SARVAM_TRANSLATE_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_VOICE_<LANG>`),
  defaulting to the provider's defaults, and SHALL report the effective values in `/api/demo/status`.

## Latency budget
| Interaction | Target |
|---|---|
| Cached phrase audio start | ≤ 200 ms |
| Conversation chunk → English line (LLM path) | ≤ 2.5 s |

## Success measures
- The cost meter shows ≤ ₹4 for the tour-length live consult (vs ≈ ₹7 before).
- Unit tests prove the ledger never stores transcript text.
