---
change: CH-03
title: Interpreter mode — Design
docs-touched: [docs/voice-flows.md (new interpreter section), docs/system.md §3 §4, docs/screens.md §2.2, docs/integration.md §2]
---

# CH-03 · Interpreter mode — Design

## Overview

Interpreter mode is a push-to-talk layer inside the Q&A tab ([ADR-002](../../adr/ADR-002-push-to-talk-interpreter.md)).

- **Doctor turn:** a single streaming request, `POST /api/speech/interpret`, does STT → protected translation → TTS on the server. It streams events back so the English text shows in about 1.5 s and audio follows.
- **Patient turn:** reuses the existing conversation transcription.

Every turn is saved as a transcript segment with a known speaker. When the mode is stopped, the existing `qa` stage summarises the turns without inferring speakers.

```mermaid
sequenceDiagram
  participant D as Doctor (holds F2)
  participant B as Consult page
  participant S as Server
  participant X as Speech service
  D->>B: hold → speak → release
  B->>S: POST /api/speech/interpret?visitId&from=en-IN&to=ta-IN (WAV)
  S->>X: STT-translate (→ English)
  S-->>B: {"type":"english", …}
  S->>S: protect drug names + numbers
  S->>X: translate en→ta
  S-->>B: {"type":"translated", …}
  par
    S->>X: TTS ta (sentence 1…n)
    S-->>B: {"type":"audio", seq, b64} …
  and
    S->>X: translate ta→en (back-translation)
    S-->>B: {"type":"back", text, changed[]}
  end
  S-->>B: {"type":"done", timings}
  B->>B: play audio as it arrives; amber flag if changed[] is not empty
  B->>S: POST /visits/:id/segments {speaker:"doctor", source:"interpreter", english, original}
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Interpret route | `server/routes/speech.ts` | changed | `POST /speech/interpret` streams NDJSON events (`hono/streaming`); consent gate; budgets |
| Interpreter service | `server/interpret.ts` | new | `interpret(audio, from, to, signal)` async generator. Steps: STT-translate → protect → translate → restore → parallel TTS per sentence + back-translation → compare. Records per-step timings |
| Term guard | `shared/clinical/term-guard.ts` | new | Pure: `protect(text)` → `{masked, tokens}` (drug names via the formulary matcher, numbers with units); `restore(masked, tokens)`; `changedTerms(english, back)` → numbers and drug names that are missing or different |
| Speech client | `server/speech.ts` (`createSpeech`) | changed | Expose the STT-translate call directly (`toEnglish(audio)`, one call) so the interpreter does not use the two-call conversation path |
| Config | `server/config.ts`, `/api/config` | changed | `INTERPRETER` env (`onOff`, default on) → `cfg.interpreter = INTERPRETER && sttProvider === "cloud" && tts` |
| Segment schema | `shared/schemas/api.ts` (`SegmentInput` 122–130) | changed | Add `english?: string`, `original?: string`; add `"interpreter"` to the `source` enum |
| Segment storage | `server/db/connection.ts` (next migration), `server/db/repos.ts` (313–319) | changed | `transcript_segment.english TEXT`; `GET /api/visits/:id/segments` (also fixes FE-10) |
| Structure context | `shared/schemas/api.ts` (`StructureInput`), `server/ai/stage-runner.ts` | changed | `context?: {turnsKnown?: boolean}`. When true, the runner drops `turns` from the `qa` patch (the turns are already recorded) |
| Push-to-talk recorder | `src/voice/cloud.ts` | changed | `recordUntilStop()`: the chunk recorder with voice detection off; one WAV on release; reject under 0.4 s; 30 s cap. Uses the CH-02.T5 cancellable start |
| Voice arbiter (minimal) | `src/consult/voice-session.ts` | new | The one place that owns "mic open" and "speaking". `holdToTalk(role)` stops TTS first (C11); a TTS request waits until no control is held. Wraps the existing `startCloud`, `stopMic` and `speakOut` (no big refactor of `main.ts`) |
| Interpreter UI | `src/consult/interpreter.ts`, `src/consult/render.ts` (`renderTalk` 243–380), `src/consult/index.html` (Q&A header 25–31), `src/styles/consult.css` | new / changed | Toggle; two push-to-talk buttons; turn cards with states; replay; amber check; the "Machine interpretation" label |
| Print | `src/print/main.ts` | changed | The label on any sheet that includes the conversation (R4.3) |

## API contract

### `POST /api/speech/interpret?visitId=<id>&from=<LangCode>&to=<LangCode>`

- **Body:** WAV, 0.4–30 s, ≤ 2 MB.
- **Gates:**
  - 503 `speech_unavailable` (no key or TTS off)
  - 404 `feature_off` (`INTERPRETER=off`)
  - 409 `consent_required` (the visit has no consent "yes")
  - 423 `locked` (the note is confirmed)
  - 429 `budget_exceeded` / `rate_limited` (CH-01.R4)
- **Response:** `200 application/x-ndjson`, one JSON object per line, validated on the client with zod:

```ts
type InterpretEvent =
  | { type: "english"; text: string; ms: number }
  | { type: "translated"; text: string; lang: LangCode; protectedTerms: string[]; ms: number }
  | { type: "audio"; seq: number; b64: string; mime: "audio/wav"; last: boolean }
  | { type: "back"; text: string; changed: string[]; ms: number }
  | { type: "done"; timings: { sttMs: number; translateMs: number; ttsFirstMs: number; totalMs: number } }
  | { type: "error"; step: "stt" | "translate" | "tts" | "back"; code: string; message: string };
```

Event order rules:
- `english` always comes first.
- An `error` at `stt` ends the stream.
- An error at `translate` is followed by `done` (the client shows the English with Retry).
- An error at `tts` still sends `back`.
- `back` may arrive before or after the audio.

**Patient turn:** the existing `POST /api/speech/transcribe?mode=conversation&lang=<patient>` returns `{text, english, lang}`. No new route.

**Logging:** one line per turn with `visitId`, timings and the `changed` count. **No text** (C5).

## Term protection (R2.4) and the amber check (R2.3)

1. `protect(english)` replaces every drug name the formulary matcher finds, and every number (including units such as "500 mg", "5 days", "1-0-1"), with tokens `⟦1⟧`, `⟦2⟧` … It keeps the originals.
2. Translate the masked text, then `restore` it.
   - If any token is missing or duplicated after translation, translate the unmasked text instead and add every protected term to `changed[]`. That shows amber: better a false alarm than a silent change.
3. Back-translate the restored patient-language text to English. `changedTerms(english, back)` compares the sets of numbers (normalised: "five" → 5) and drug names (formulary-normalised).
   - Any term missing from the back-translation → `changed[]` → the amber flag "Check: number or medicine may have changed".
4. Drug names stay in Latin script in the patient-language text, which is what pharmacists and patients see on the Rx anyway.

## Data

| Change | Detail |
|---|---|
| Migration | `ALTER TABLE transcript_segment ADD COLUMN english TEXT;` Migration numbers are assigned at merge time: append to `MIGRATIONS` in merge order and never edit a merged migration (CH-02 also adds one) |
| Segment row | `{speaker: "doctor"\|"patient", lang, text: original, english, source: "interpreter", stage: "talk"}` |
| Note | Unchanged schema. Turns enter `note.conversation` (`ConversationTurn`, `note.ts` 47–53) through `mutate()` with provenance `ai` and `originalLang` |
| Audio | Never stored on the server. The client keeps doctor-turn audio in memory for replay during the visit only (R5.3) |

## UI and states

- **Toggle** in the Q&A header: "Interpreter · Doctor: English ⇄ Patient: தமிழ்".
  - Disabled with "Consent first" until consent (R1.2).
  - Hidden when `cfg.interpreter` is false.
- **Push-to-talk buttons** replace the dock mic in interpreter mode:
  - Doctor (left, teal, "Hold F2"); Patient (right, native script "நோயாளி", "Hold F3").
  - Pointer down/up and key down/up; `keydown` repeat is ignored.
  - Lost focus or `blur` while held counts as a release.
- **Turn card states:**

| State | Shows |
|---|---|
| recording | Meter + timer on the held button |
| interpreting | The English line appears in about 1.5 s |
| speaking | Large patient-language text + 🔊 animation |
| done | "Patient heard: <back-translation>" in small grey text |
| amber | Border + "Check: number or medicine may have changed" + the changed terms highlighted |
| failed | English text + error + **Retry** (re-sends the same WAV) + "Read it out yourself" |
| unclear | "Didn't catch that. Hold and speak again." Nothing is saved |

- After a doctor turn finishes playing, the Patient button pulses for 3 s (R2.5).
- A patient turn shows the English line large with the original under it. "Read aloud for doctor" is off by default (R3.3).
- **Stop** happens on toggle off, "Dictora stop" or Next. It runs `qa` with `context.turnsKnown = true`, and the summary items appear as AI drafts (R4.2).
- Label: "Machine interpretation: confirm important details" sits under the turn list and on prints that include the conversation (R4.3).
- **Presenter mode (CH-06):** each turn emits `dictora:caption {original, originalLang, english}` for the caption bar.

## Error handling and fallbacks

| Failure | Detection | User sees | Recovery |
|---|---|---|---|
| STT fails or is empty | `error` at stt / empty text | "Didn't catch that…" | Hold again |
| Translate fails | `error` at translate | English line + Retry + "Read it out yourself" | Retry, or continue in ambient mode |
| TTS fails | `error` at tts | Patient-language text, large, for the patient to read | Replay later |
| Turn exceeds 8 s overall | Client timer | "Taking longer than usual…" + Retry | (R5.4) |
| Network drop mid-stream | Reader error | Failed state | Retry with the cached WAV |
| Consent missing | 409 | Toggle disabled | Capture consent |
| Budget exceeded | 429 `budget_exceeded` | "Interpreter paused: daily limit reached" | Ambient mode / Wispr Flow |

## Security and privacy

- `visitId` is required, and consent is checked on the server (closes the "speech routes are not tied to a visit" gap for this path).
- There is still no staff auth (RISK-11).
- No audio and no text in logs. Budgets from CH-01.R4 apply per IP and globally.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | `protect` / `restore` round-trip; a missing token falls back and flags all; `changedTerms` catches "500 mg" → "50 mg", a dropped drug name, and "5 days" → "five days" (not a change) | `shared/clinical/term-guard.test.ts` |
| API | `/speech/interpret` with a fake speech client: event order; 409 without consent; 404 when `INTERPRETER=off`; 423 when locked; a translate error yields english + error + done | `server/app.test.ts` |
| API | `qa` with `context.turnsKnown` returns no `turns` | `server/app.test.ts` |
| E2E | Toggle → doctor turn (mocked NDJSON) → card with speaker, Tamil text and back line; a mocked changed number shows amber | `e2e/interpreter.spec.ts` (CH-08.T8) |
| Manual / voice | Go/no-go: 10 + 10 turns, noisy room, hotspot, stopwatch log | [demo-runbook.md](../../quality/demo-runbook.md) §4 |

## Alternatives considered

- **Client-orchestrated (STT, then translate, then TTS as three calls from the browser).** Rejected: three round trips on a venue network break the p50 ≤ 4 s budget.
- **Ambient two-speaker diarisation instead of push-to-talk.** Rejected for the finale: noisy hall, overlapping speech, speaker errors ([ADR-002](../../adr/ADR-002-push-to-talk-interpreter.md)).
- **WebSocket streaming STT.** Better latency, but a new protocol and failure modes 3 days before the finale. Revisit in the pilot.
