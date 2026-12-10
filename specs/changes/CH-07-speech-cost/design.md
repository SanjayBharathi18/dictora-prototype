---
change: CH-07
title: Speech cost and latency — Design
docs-touched: [docs/system.md §3 §4 §6, docs/integration.md §2, specs/product/unit-economics.md]
---

# CH-07 · Speech cost and latency — Design

## Overview

Make cost visible first, then cut it.

1. **Meter.** Every speech and LLM call writes a usage row (no text). This yields cost per visit and a daily average, which feed the CH-06 impact meter and the deck's cost slide.
2. **Cache fixed phrases.** Consent, intake questions and system prompts are synthesised once and served from SQLite and the browser cache.
3. **One STT call per conversation chunk** when an LLM is available ([ADR-004](../../adr/ADR-004-conversation-english-via-llm.md)). The English line comes from a fast, grounded Gemini translation, with the old two-call path as fallback.
4. **Trim silence** before upload, and **pin provider models** so behaviour doesn't drift on finale day.

```mermaid
flowchart LR
  A[conversation chunk WAV] --> B{conversationEnglish}
  B -- llm --> C[STT original 1 call] --> D{lang en?}
  D -- yes --> E[english = original]
  D -- no --> F[LLM translate ≤2.5 s] --> G{term guard ok?}
  G -- yes --> H[english]
  G -- no / timeout --> I[STT-translate fallback]
  B -- stt --> J[today: STT + STT-translate in parallel]
  C & F & I & J --> K[(usage_event)]
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Usage ledger | `server/db/connection.ts` (migration), `server/usage.ts` | new | `meter.record(event)`; queries by visit and by day |
| Speech client | `server/speech.ts` (`createSpeech`, `call`, `transcribe` 77–95) | changed | Inject `meter` and `context {visitId?, intakePrefix?}`; one row per provider call (with `cached` outcome for cache hits); model and voice pins (R5); conversation path switch (R3) |
| LLM client | `server/ai/llm.ts` | changed | Pass `usageMetadata` tokens and the model to `meter` (already logged at 101–107) |
| Pricing | `server/pricing.ts` | new | Default price table with `source` and `date`; overridden by `PRICES_JSON`; `costInr(event)` |
| Usage route | `server/routes/visits.ts` | changed | `GET /api/visits/:id/usage`; queue stats gain `avgCostPerConsultInr` |
| Phrase registry | `shared/i18n/phrases.ts` | new | Fixed phrase keys → text per language. Includes `CONSENT_TEXT` (moved from `languages.ts` 21–36 or re-exported), the CH-02 intake strings, read-back prompts ("Say yes if correct"), error prompts |
| TTS cache | `server/tts-cache.ts`, migration `tts_cache` | new | Key = sha256(text) + lang + voice + model; LRU at 500 entries; `get` / `put` / `evict`; hit and miss counters for status |
| Phrase route | `server/routes/speech.ts` | changed | `GET /api/speech/phrase/:lang/:key` → `audio/wav` with an ETag equal to the cache key and `Cache-Control: public, max-age=86400`. CH-02 `/api/intake/phrase/…` calls the same function |
| Translate prompt | `prompts/runtime/translate.md`, `server/ai/prompts.ts` (`"translate"`) | new / changed | "Translate to English. Keep medicine names, numbers and units exactly. Output `{english}`." |
| Term guard | `shared/clinical/term-guard.ts` (from CH-03.T1) | reused | `changedTerms(original, english)`. Numbers or drug names lost → fall back to STT-translate |
| Client speak | `src/voice/speak.ts` | changed | `speakPhrase(key, lang)` uses the phrase route (the browser caches it); `speak(text)` stays for dynamic text; a per-visit in-memory cache for read-back lines (fixes FE-52) |
| Silence trim | `src/voice/trim.ts` (pure) + `src/voice/cloud.ts` (`encodeWav` 217) | new / changed | Trim leading and trailing silence > 300 ms, keeping 150 ms of padding |
| Visit context | `src/voice/cloud.ts` (`transcribe` 14), `src/voice/speak.ts` | changed | Send `visitId` (query) on speech calls from the consult page, so usage is attributed |

## API contract

**`GET /api/visits/:id/usage`**

```ts
{
  items: [{ at, kind: "stt"|"stt_translate"|"translate"|"tts"|"llm", model, audioSec, chars, tokensIn, tokensOut, ms, outcome: "ok"|"error"|"cached", inr }],
  totals: { inr, audioSec, ttsChars, translateChars, llmTokensIn, llmTokensOut },
  priceDate: "2026-12-09",
  priceSource: "provider pricing pages, read 2026-12-09"
}
```

**Speech routes:** `/api/speech/transcribe`, `/speak`, `/translate` (and `/interpret` from CH-03) accept an optional `visitId` query parameter. An unknown ID is ignored for metering and never fails the call.

**`GET /api/speech/phrase/:lang/:key`:**
- 404 for an unknown key; 503 `speech_unavailable` without a key.
- The client falls back to browser TTS of the same text, which the client also has in `shared/i18n/phrases.ts`.

## Data

```sql
CREATE TABLE usage_event (id TEXT PRIMARY KEY, visit_id TEXT, intake_prefix TEXT, kind TEXT NOT NULL, model TEXT,
  audio_sec REAL, chars INTEGER, tokens_in INTEGER, tokens_out INTEGER, ms INTEGER, outcome TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX usage_visit ON usage_event(visit_id);
CREATE TABLE tts_cache (key TEXT PRIMARY KEY, lang TEXT NOT NULL, voice TEXT, model TEXT, audio BLOB NOT NULL,
  bytes INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, last_used_at TEXT NOT NULL);
```

- No transcript text in `usage_event` (R1.1).
- `tts_cache` holds only registry phrases, never patient content (R2.2). The cache function accepts **keys, not free text**.
- Usage rows are kept for 30 days (pruned at boot).

**Default price table (`server/pricing.ts`, INR, read 9 Dec 2026; verify before quoting on a slide):**

| Kind | Unit | Price | Note |
|---|---|---|---|
| `stt` | per audio minute | ₹0.49 | Pay as you go; ₹0.38 at the Business tier |
| `stt_translate` | per audio minute | ₹0.49 | Assumed equal to STT: **verify** |
| `translate` | per 1,000 chars | ₹2.00 | |
| `tts` | per 1,000 chars | ₹2.00 | Bulbul v4 Flash |
| `llm` | per 1M tokens in / out | configurable USD × `USD_INR` (default 85) | Set from the current Gemini price page; mark "estimate" |

## Expected effect (for the deck; replace with measured numbers in T8)

| Path | Calls per 10 s conversation chunk | Approx. cost per 8-min consult |
|---|---|---|
| Today (always 2 STT calls) | 2 | ≈ ₹7 |
| LLM English (non-English chunk) | 1 STT + 1 LLM | ≈ ₹3.5 |
| LLM English (English chunk) | 1 STT | lower |
| + phrase cache | consent and fixed prompts ≈ ₹0 after the first run | − ₹0.3–0.5 |

Source and method: [unit-economics.md](../../product/unit-economics.md).

## Error handling and fallbacks

| Failure | Detection | Result |
|---|---|---|
| LLM translation times out (> 2.5 s) or errors | `AbortSignal.timeout(2500)` / throw | STT-translate for that chunk; log `conv_english_fallback` |
| The term guard finds changed numbers or drug names | `changedTerms` is not empty | STT-translate for that chunk |
| A phrase cache write fails | SQLite error | Serve audio without caching; log |
| A phrase key is missing in a language | Registry lookup | Fall back to the English phrase plus a log warning (and the completeness test catches it in CI) |
| Metering fails | catch | Never fails the user request; log `usage_write_failed` |

## Security and privacy

- The phrase route only accepts registry keys, so it can't be used as a free TTS relay.
- Usage rows contain no text and no IPs.
- Cached audio contains only fixed phrases.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | `costInr` for each kind; `PRICES_JSON` override; `trimSilence` keeps 150 ms padding and never trims speech frames | `server/pricing.test.ts`, `src/voice/trim.test.ts` |
| Unit | The phrase registry is complete for 7 languages | `shared/i18n/phrases.test.ts` |
| API | Fake speech client: conversation with `llm` mode makes 1 STT call + 1 LLM call; an LLM timeout leads to an STT-translate call; an English chunk makes 1 call total; the usage route totals are correct | `server/app.test.ts` |
| API | Phrase cache: the first request is a miss (provider called), the second a hit (not called); LRU eviction at the limit | `server/app.test.ts` |
| Manual | Live Hindi tour before and after: compare `totals.inr` and the latency p50 from `/api/demo/status` | T8 |

## Alternatives considered

- **Translate the STT text with the speech provider's text translation.** ₹2 per 1,000 chars costs more than an STT-translate call for short chunks.
- **Ask the STT provider for "both" in one call.** Not offered as of 9 Dec. Re-check the provider docs; it would replace R3.
- **Cache dynamic TTS (instructions) globally.** Rejected: patient-specific content (R2.2).
