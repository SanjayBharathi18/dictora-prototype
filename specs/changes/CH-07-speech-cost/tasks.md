---
change: CH-07
title: Speech cost and latency — Tasks
---

# CH-07 · Speech cost and latency — Tasks

Rules:
- One task = one commit (`feat(CH-07.T<n>): …`). Read [design.md](design.md) first.
- **Should:** T1–T3 feed the CH-06 impact meter and the cost slide, so do them first. T5–T7 only if time allows before the freeze.

- [ ] **T1 — Usage ledger and metering** · est. 3 h · R2
  - Files: `server/db/connection.ts` (migration `usage_event`), new `server/usage.ts`; `server/speech.ts` (meter + context), `server/ai/llm.ts` (tokens), `server/routes/speech.ts` (`visitId` query), `src/voice/cloud.ts` + `src/voice/speak.ts` (send `visitId`), `server/app.test.ts`
  - Done when:
    - A live consult produces usage rows for each provider call.
    - No text is stored (a test asserts the columns).
    - Metering failure never fails a request.
  - Satisfies: R1.1

- [ ] **T2 — Pricing, usage route and daily average** · est. 2 h · R2 · after T1
  - Files: new `server/pricing.ts` + test; `server/routes/visits.ts` (`/visits/:id/usage`), `server/db/repos.ts` (stats `avgCostPerConsultInr`), `shared/schemas/api.ts`
  - Done when: the route returns totals and `priceDate`, and the queue stats show the average for today's confirmed visits.
  - Satisfies: R1.2, R1.3

- [ ] **T3 — Phrase registry, TTS cache and phrase route** · est. 3 h · R2 + R1
  - Files:
    - new: `shared/i18n/phrases.ts` + test, `server/tts-cache.ts`
    - changed: migration `tts_cache`; `server/routes/speech.ts` (phrase route), `server/routes/intake.ts` (CH-02 phrase route delegates here), `src/voice/speak.ts` (`speakPhrase`, per-visit read-back cache), `src/consult/main.ts` (consent and fixed prompts use `speakPhrase`)
  - Done when:
    - The second consent playback makes no provider call (usage row `cached`).
    - The browser serves the repeat from cache (DevTools shows `304` or memory cache).
  - Satisfies: R2.1, R2.2

- [ ] **T4 — Warm-up fills the cache** · est. 0.5 h · R2 · after T3 and CH-01.T7
  - Files: `server/app.ts` (`/api/demo/warmup` calls `ttsCache.warm(languages, keys)`)
  - Done when: after warm-up, a full Tamil intake makes 0 TTS calls for questions.
  - Satisfies: R2.3

- [ ] **T5 — One STT call per conversation chunk** · est. 3 h · R2 · after T1 and CH-03.T1 (term guard)
  - Files: `server/speech.ts` (`transcribe` conversation path), `server/config.ts` (`CONVERSATION_ENGLISH`), new `prompts/runtime/translate.md`, `server/ai/prompts.ts` (`"translate"`), `server/app.test.ts`
  - Done when:
    - The API tests pass: 1 STT + 1 LLM; fallback on timeout; English chunk = 1 call.
    - The p50 English-line latency is ≤ 2.5 s on Wi-Fi (`/api/demo/status`).
  - Satisfies: R3.1, R3.2, R3.3, R3.4

- [ ] **T6 — Trim silence before upload** ∥ · est. 1.5 h · R1
  - Files: new `src/voice/trim.ts` + `trim.test.ts`; `src/voice/cloud.ts` (`encodeWav` / chunk emit)
  - Done when:
    - Unit tests pass.
    - In a manual check, the average uploaded seconds per chunk drop (usage rows) and recognition does not get worse (V1, V3).
  - Satisfies: R4.1

- [ ] **T7 — Pin provider models and voices** ∥ · est. 1 h · R2
  - Files: `server/config.ts` (`SARVAM_*` vars), `server/speech.ts` (send `model` / `speaker` when set), `.env.example`, `/api/demo/status` (effective values)
  - Done when: the status shows the pinned values, and empty values use the provider defaults (no request change).
  - Satisfies: R5.1

- [ ] **T8 — Measure and update the economics** · est. 1 h · R3 · after T1–T5
  - Do:
    - Run the live Hindi consult 3× with `CONVERSATION_ENGLISH=stt` and 3× with `llm`.
    - Record `totals.inr`, audio seconds and latency.
    - Update [unit-economics.md](../../product/unit-economics.md) with the measured numbers and the method.
  - Done when: the cost slide numbers come from measurements, not estimates.

- [ ] **T9 — Docs** · est. 0.5 h · R3 · last
  - Files: `docs/system.md` §3 (tables) §4 (routes) §6 (env), `docs/integration.md` §2 (speech path)

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1 | T1 |
| R1.2, R1.3 | T2 |
| R2.1, R2.2 | T3 |
| R2.3 | T4 |
| R3.1–R3.4 | T5 |
| R4.1 | T6 |
| R5.1 | T7 |

## Log
- 2026-12-09: Tasks written.
