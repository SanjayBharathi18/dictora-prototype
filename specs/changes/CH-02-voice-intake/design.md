---
change: CH-02
title: Voice intake on the patient's phone — Design
docs-touched: [docs/system.md §3 §4, docs/voice-flows.md §10, docs/screens.md (intake page, queue, Q&A tab), docs/ai-pipeline.md (intake stage)]
---

# CH-02 · Voice intake — Design

## Overview

A new patient-facing page `/intake/?c=<code>` runs a five-question voice interview in the patient's language. The code is a per-visit **capability**: it is the only thing the patient-facing API accepts ([ADR-003](../../adr/ADR-003-intake-capability-codes.md)).

On submit, the server runs an `intake` stage (live / rules / scripted, grounded) and stores the result on the visit. The doctor's queue shows "Intake ✓". The consult page merges the intake into the note as **drafts** on the client, which avoids server-side note writes that would race the doctor's autosave (frontend audit FE-12).

```mermaid
sequenceDiagram
  participant Ph as Patient phone (/intake)
  participant S as Server
  participant Q as Queue page (staff)
  participant C as Consult page (doctor)
  Ph->>S: GET /api/intake/:code
  S-->>Ph: {clinicName, firstName, token, language, state}
  Ph->>S: GET /api/intake/phrase/ta-IN/consent (cached audio)
  Ph->>S: POST /api/intake/:code/consent {answer:"yes", method}
  loop 5 questions
    Ph->>S: GET /api/intake/phrase/ta-IN/q_main_problem
    Ph->>S: POST /api/intake/:code/transcribe (WAV)
    S-->>Ph: {text, english, lang}
    Ph->>S: POST /api/intake/:code/speak {text:"You said …"}
  end
  Ph->>S: POST /api/intake/:code/submit {answers[]}
  S-->>Ph: 202 {state:"submitted"}
  S->>S: runIntake → ground → visit.intake_json, audit
  Q->>S: GET /api/queue (every 5 s)
  S-->>Q: row.intake = "done" → "Intake ✓"
  C->>S: GET /api/visits/:id (visit.intake)
  C->>C: merge intake items into note as drafts (once)
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Migration v2 | `server/db/connection.ts` (`MIGRATIONS`) | changed | Adds columns on `visit` and the `intake_session` table (see Data) |
| Code generator | `server/codes.ts` | new | 10-character Crockford base32 code from `crypto.randomBytes` (50 bits); retry on a UNIQUE collision |
| Repos | `server/db/repos.ts` (`visits.create`, new `intake` repo) | changed | Assign a code on create; lazy backfill for older rows; `intake.session(code)`, `bump(code, field)`, `saveResult(visitId, json)` |
| Intake routes | `server/routes/intake.ts` (mounted in `server/app.ts`) | new | Patient-facing API (below). Never returns internal IDs |
| Intake stage | `server/ai/intake-runner.ts` | new | `runIntake({answers, language, mode, llm, prompts, scriptKey})` → `{result, mode, warnings}`; live (prompt `intake.md`) / rules / scripted; grounding |
| Prompt loader | `server/ai/prompts.ts` (`PromptName` 7) | changed | Add `"intake"`; `prompts/runtime/intake.md` already exists |
| Schemas | `shared/schemas/api.ts`, `shared/schemas/llm.ts` | changed | `IntakeInfo`, `IntakeConsentInput`, `IntakeSubmitInput`, `IntakeResult`; `LlmIntake` (= `LlmQa` without `turns`); `Visit.intake` |
| Rules mapper | `shared/parse/intake-rules.ts` | new | Pure: question key → English question; "none" → "None reported."; skipped → "Not answered"; allergy and medicine mentions through the formulary matcher (`shared/clinical/match.ts`) |
| Strings | `shared/i18n/intake.ts` | new | 5 questions and about 20 UI strings × 7 languages; `reviewed: boolean` per language |
| Intake page | `src/intake/index.html`, `src/intake/main.ts` (wiring only) | new | Picked up automatically by `vite.config.ts` |
| Flow | `src/intake/flow.ts` | new | Pure state machine (testable with `node --test`) |
| View | `src/intake/view.ts` | new | Renders each state; big targets; native script |
| Audio | `src/intake/audio.ts` | new | Plays phrase clips (prefetches the next one); read-back TTS; never while the mic is open (C11) |
| Recorder | `src/voice/cloud.ts` (`transcribe` 14, `createChunkRecorder` 64, `listenOnceCloud` 152) | changed | `endpoint` option; cancellable `start()` (FE-04); typed outcome `ok \| silence \| blocked \| insecure \| error` instead of `null` |
| Offline queue | `src/intake/outbox.ts` | new | `localStorage["dictora:intake:<code>"]`; retry with backoff 1, 2, 4 … 30 s |
| Queue UI | `src/home/main.ts` (`renderQueue` 119–189, `load` 84) | changed | "Intake QR" action (dialog with QR, URL, Copy); "Intake ✓" chip; poll every 5 s while visible |
| Consult UI | `src/consult/render.ts` (`renderTalk` 243–380, tag mapping 50–51, done tick 144), `src/consult/main.ts` (`initialStage` 96–107, boot 61–107) | changed | Intake card; draft merge; allergy chips with **Add to profile**; poll for late intake while in Q&A |

## API contract

All routes live under `/api/intake`. Errors use the existing envelope `{error:{code,message,hint}}`. Every response carries `Cache-Control: no-store`, except phrase audio.

| Method + path | Request | Response | Errors | Limits |
|---|---|---|---|---|
| `GET /:code` | — | `IntakeInfo {clinicName, firstName, token, language, state: "open"\|"consented"\|"submitted"\|"declined"\|"expired"}` | 404 `not_found` (unknown code; same body for every miss) | 60/min per IP |
| `POST /:code/consent` | `{answer: "yes"\|"no", method: "voice"\|"tap", language: LangCode}` | `{state}` | 410 `expired` | 10 per code |
| `POST /:code/transcribe?lang=` | WAV body, ≤ 2 MB | `{text, english, lang}` | 409 `consent_required`; 410 `expired`; 429 `quota_exceeded` (40 per code); 503 `speech_unavailable` | 40 per code + CH-01 budgets |
| `POST /:code/speak` | `{text ≤ 300 chars, lang}` | `{audios: string[] (base64 WAV), mime}`, the same shape as `/api/speech/speak`, so `speakCloud` is reused | same as above | 60 per code |
| `GET /phrase/:lang/:key` | — | `audio/wav`; `Cache-Control: public, max-age=86400` | 404 unknown key | Key must exist in `shared/i18n/intake.ts`; arbitrary text is impossible. Served from the CH-07 phrase cache |
| `POST /:code/submit` | `IntakeSubmitInput {language, clientSubmitId, answers: [{key, original, english: string\|null, status: "answered"\|"none"\|"skipped"}] (exactly 5)}` | 202 `{state:"submitted"}` | 409 `consent_required`; 410 `expired`; 429 `quota_exceeded` (3 per code) | Replaces an earlier result; audited `intake_replaced` |

The staff side reuses existing routes:
- `GET /api/queue` rows gain `intake: "none"|"open"|"done"` and, for waiting or in-consultation visits, `intakeCode`.
- `GET /api/visits/:id` gains `visit.intake: IntakeResult | null`.

Without staff auth, the queue response is the only place codes appear. RISK-11 records this; the hospital deployment needs auth.

**Expiry** (R1.3): the code is valid only while the visit is `waiting` or `in_consultation` **and** `visit_date` is today in IST. Otherwise the response is 410 with `IntakeInfo.state = "expired"`, and the clinic name is still returned.

## Data

Migration v2 (SQLite cannot add a UNIQUE column, so we use an index):

```sql
ALTER TABLE visit ADD COLUMN intake_code TEXT;
ALTER TABLE visit ADD COLUMN intake_json TEXT;
ALTER TABLE visit ADD COLUMN intake_at TEXT;
CREATE UNIQUE INDEX visit_intake_code ON visit(intake_code);
CREATE TABLE intake_session (
  code TEXT PRIMARY KEY, visit_id TEXT NOT NULL REFERENCES visit(id),
  consent_json TEXT, transcribe_n INTEGER NOT NULL DEFAULT 0, speak_n INTEGER NOT NULL DEFAULT 0,
  submit_n INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
```

`IntakeResult` (stored in `intake_json`):

```ts
{
  language: LangCode, at: string, mode: "live"|"rules"|"scripted",
  chiefComplaint: string|null,
  items: QaItem[],                         // provenance "intake", sourceText = original answer
  mentioned: {allergies: string[], currentMeds: string[], chronic: string[]},
  answers: {key, status}[]                  // which answers were none or skipped
}
```

- **Stored:** the recognised text (original + English) inside `intake_json`, consent in `intake_session`, and audit events `intake_consent`, `intake_submit`, `intake_replaced`, plus `ai_fill` / `rules_fill` / `scripted_fill` with `stage:"intake"`.
- **Never stored:** audio (C5). Logs contain the first 3 characters of the code and no transcript text.

## The intake stage

| Mode | When | How |
|---|---|---|
| scripted | `scriptKey` present and `DEMO_MODE=on` (tour) | Fixture `ta-lakshmi:intake` from `shared/demo/lakshmi.ts` |
| live | `llmMode = live` | Prompt `intake.md`. Input `<language>` + `<answers>` (key, original, english). Output `LlmIntake`. Then `groundList` against the concatenated originals and English lines: anything not found is dropped, with the warning "Dropped N item(s) not found in what was said". Temperature 0, strict JSON |
| rules | otherwise, or the LLM fails | `intake-rules.ts`: the fixed English question per key; English answer = the STT translation (`english`), else the original with the `untranslated` flag (`stage-patch.ts` 82–93); chief complaint = the main-problem answer (≤ 80 chars); mentions through the formulary and allergy matchers |

The stage runs after the 202 has been sent (`queueMicrotask`) to keep the phone fast. A failure leaves `intake_json` with `mode:"rules"` and a warning, never empty.

## Merging into the consult (R6.3–R6.5)

- On consult boot, and on a 5 s poll while in Q&A with no intake yet: if `visit.intake` exists and `note.qa` has no item with `provenance:"intake"`, then append the intake items as drafts and set `chiefComplaint` if it is empty. This goes through `store.setNote`, so the normal autosave applies and there is no server-side note write.
- The intake card renders from `visit.intake`, not from `note.qa`. Deleting the drafts from the note therefore doesn't hide what the patient said.
- Allergy chips: "Allergy mentioned: penicillin" → **Add to profile** → `PATCH /api/patients/:id {allergies:[…]}` (existing route), then `refreshFlags`. An amoxicillin row turns red.
- Exclude intake items from the Q&A-done tick (`render.ts` 144) and from `initialStage` (`main.ts` 105). Otherwise a reload jumps to Diagnosis.
- The `qa` stage already receives `<existing_qa>` (`stage-runner.ts` 46). Intake items are in it, so the conversation summary won't repeat them (R6.5).

## UI and states (phone, 360×640 first)

| State | Shows (patient's language) | Voice | Buttons (≥ 64 px) |
|---|---|---|---|
| loading | Clinic name, spinner | — | — |
| expired | "This link has expired. Please ask at the desk." | spoken once | — |
| language | 7 native-script buttons (preselected) | — | language buttons |
| consent | Who hears the answers; the voice is not stored | phrase `consent` | ✓ Yes / ✗ No, 🔊 |
| declined | "Okay. The doctor will ask you in person." | spoken | — |
| question n/5 | Icon + large question + progress dots | phrase `q_<key>` (rate 0.9); mic stays closed until it ends | 🎤 Tap and speak, 🔊 Hear again, None (q3–5) |
| listening | "Listening…" + level meter | — | Tap again to stop |
| understanding | "Understanding…" | — | — |
| heard | Recognised text in the patient's script | "You said: …" (TTS), then a 4 s yes/no window | ✓ Correct, ↺ Say again |
| unclear | "I didn't hear that. Please try again." (after 3 tries: Skip) | spoken | 🎤, Skip |
| saving / retrying | "Saving…" | — | — |
| done | "Thank you. Your doctor will see your answers. Your token is 15." | spoken | — |
| mic denied / insecure | How to allow the microphone (with a picture), or "This page needs a secure link" | — | Type instead |

Text sizes: body ≥ 22 px, question ≥ 28 px; AA contrast; `lang` attribute set per language for screen readers and fonts.

## Error handling and fallbacks

| Failure | Detection | User sees | Recovery |
|---|---|---|---|
| Cloud STT 503/429/5xx | Typed outcome `error` with status | Silent switch to Web Speech (`listenOnce(lang)`) if supported; else the text box | Answers marked `english:null` → rules flag `untranslated`, or live LLM translates |
| Mic permission denied | `blocked` | Help card in the patient's language | Text box |
| Insecure context (http on a LAN IP) | `!isSecureContext` | "This page needs a secure (https) link" | Use the HTTPS live link |
| Phrase audio fails | `audio.onerror` | Extra-large question text | Continue (R9.3) |
| Submit fails | fetch error / 5xx | "Saving…" | Outbox retry; never re-asks (R5.4) |
| Code expires mid-flow | 410 | Expired state | — |
| LLM fails in the intake stage | Runner catch | (doctor side) "Rules mode" tag on the intake card | Rules result stored |

## Security and privacy

- Capability code only: 50 bits of entropy, expires the same day, per-code quotas, and a uniform 404 for misses (no enumeration oracle).
- Patient-facing responses contain only clinic name, first name, token, language and state (R7.1). An API test asserts the exact key set.
- Phrase audio is limited to fixed keys, so the TTS endpoint can't be used as a free relay.
- `Permissions-Policy: microphone=(self)` already exists (app middleware).

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | The code generator alphabet and length; 10k codes have no collision | `server/codes.test.ts` |
| Unit | Rules mapper: none / skipped / untranslated / allergy mention "penicillin" in Tamil and English / medicine mention | `shared/parse/intake-rules.test.ts` |
| Unit | Flow machine: retry ×3 → skip; none on q3–5 only; language switch replays the prompt; outbox retry | `src/intake/flow.test.ts` |
| Unit | Every language in `intake.ts` has all keys; `reviewed` is set for ta, hi, kn, en | `shared/i18n/intake.test.ts` |
| API | Lifecycle: info → transcribe before consent 409 → consent → transcribe ×40 then 429 → submit 202 → queue `intake:"done"` → second submit replaces (audit) → fourth submit 429 → after confirm, 410 | `server/app.test.ts` (fake speech client) |
| API | `GET /:code` key set is exactly `{clinicName, firstName, token, language, state}` | `server/app.test.ts` |
| API | The live intake stage with a fake LLM that invents an item → dropped with a warning | `server/app.test.ts` |
| E2E | Full intake with mocked transcription → "Intake ✓" → intake card | `e2e/intake.spec.ts` (CH-08.T7) |
| Manual / voice | Matrix row V6 (ta, kn, hi; elder voice; 3G); field sessions | [test-strategy.md](../../quality/test-strategy.md), [field-validation.md](../../product/field-validation.md) |

## Alternatives considered

- **Use the visit ID in the URL.** Rejected: the visit ID unlocks the full record through `GET /api/visits/:id` (FE-39, ADR-003).
- **Write the intake into the note on the server.** Rejected for now: it races the doctor's autosave and the current 409 handling overwrites (FE-12). The client-side merge is simpler and safe.
- **Reuse `/api/speech/*` directly.** Rejected: those routes aren't tied to a visit or consent and have no per-code quota.
