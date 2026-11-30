---
title: Backend core prompt
purpose: Detailed instruction prompt for building Dictora's backend core — data layer, stage runner, LLM client, grounding guard, enrichment, confirm gates, outputs and APIs.
read-when: Building or reviewing anything under server/ or shared/ (milestones M0, M1, M3, M4).
owns: backend implementation instructions (contracts themselves live in docs/system.md and docs/ai-pipeline.md)
---

# Backend core — instruction prompt (paste into the coding agent)

---

You are implementing the **backend core of Dictora**, a voice scribe for Indian OPD
doctors. The browser captures speech (Wispr Flow desktop dictation pastes text into
fields; the in-app mic sends short WAV chunks to `/api/speech/transcribe`, which the
server forwards to the cloud speech service; Web Speech is the fallback; a scripted
source plays the demo). **Audio is never stored.** The structuring core receives text and turns it into a safe,
structured English consultation note, then produces prescriptions, lab slips,
nursing tasks and patient-language instructions.

Contracts you must follow exactly:
- Data model, API table, env vars, folder layout: `docs/system.md`
- Stage contracts, schemas, enrichment, rules grammar, i18n data, formulary: `docs/ai-pipeline.md`
- Runtime system prompts: `prompts/runtime/*.md` (load from disk at boot; `_common.md` is prepended to each)
- Product rules and confirm gates: `docs/concept.md` §5
- Voice command grammar (parsed client-side, but the parser lives in `shared/` and is unit-tested): `docs/voice-flows.md` §5

## 1. Principles

1. **Safety over cleverness.** The model formats; it never decides. Code enforces this
   with the grounding guard, nullable fields, missing-field flags and confirm gates.
2. **Deterministic where it matters.** Commands, read-back text, frequency ↔ pattern,
   missing-field rules, allergy and LASA checks, and patient-instruction faithfulness
   checks are **pure functions** in `shared/` with unit tests. The LLM is used only for
   language understanding (Q&A, splitting and normalising dictation, translation).
3. **Always a fallback.** Every stage has a rules implementation. Live → on timeout,
   refusal, invalid JSON or no key → rules. The response says which mode produced it.
4. **Validate at every boundary** with zod: env, request bodies, DB JSON on read,
   LLM output, fixtures.
5. **Small modules, factories, no classes.** One concern per file. Pass dependencies
   (db, clock, runner, logger) as arguments so tests can swap them.

## 2. Build these modules

### 2.1 `server/config.ts`
- Parse `process.env` with zod; defaults from `docs/system.md` §6.
- Keys: `GEMINI_API_KEY` from env only (never committed). `SPEECH_API_KEY` from env,
  else the built-in speech prototype key (`server/builtin-keys.ts`) unless
  `USE_BUILTIN_KEYS=off`.
- Derive `llmMode`: explicit `LLM_MODE`, else `live` if a Gemini key exists, else `rules`.
- Export a frozen `Config`. Never log secret values (log `hasGeminiKey: true`).

### 2.2 `server/db/*`
- `connection.ts`: open `DATA_DIR/dictora.db`, `journal_mode=WAL`, `foreign_keys=ON`,
  `busy_timeout=3000`. Create `DATA_DIR` if missing.
- `migrations.ts`: `user_version`-based migrations; migration 1 = schema in `docs/system.md` §3.
- `seed.ts`: if `patient` is empty and `DEMO_MODE=on`, insert clinic, doctor, the six
  seed patients, past visits (with confirmed notes for tokens 11, 12 and Ramesh's 12 Oct visit)
  and today's queue from `docs/demo.md` §1. Visit dates use **today in Asia/Kolkata**.
  `--reset` flag wipes and re-seeds. Idempotent.
- Repos (`repo-*.ts`): plain functions taking `db`; prepared statements; JSON columns
  parsed with zod. `nextMrn()` → `DT-` + 6-digit sequence.
- Optimistic concurrency on `note`: `UPDATE … WHERE visit_id=? AND version=?`; 0 rows → 409.

### 2.3 `server/ai/prompts.ts`
- At boot read `prompts/runtime/*.md`; build `system = _common + "\n\n" + stage`.
  Fail readiness if a file is missing.

### 2.4 `server/ai/llm.ts` (live runner, Google Gemini)
- Plain `fetch` (no SDK) to `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
  with `systemInstruction`, `temperature: 0`, `responseMimeType: "application/json"`,
  `responseJsonSchema` from the zod schema (`z.toJSONSchema`), `thinkingConfig.thinkingLevel = cfg.LLM_THINKING`.
- Try `cfg.LLM_MODEL`, then `LLM_FALLBACK_MODELS` in order on 404/408/429/5xx, timeout or
  invalid JSON. Each model ≤ 10 s; whole call ≤ `LLM_TIMEOUT_MS` (20 s) and the caller's `signal`.
- zod-`safeParse` the output; if no model gives valid output → throw `LlmUnusable`
  (caller falls back to rules). Facts: `docs/integration.md` §3.
- Log per call: stage, model, latency ms, input/output tokens, outcome. Never log text.
- `renderStageInput` builds XML-tagged input: `<patient_language>`, `<transcript>` /
  `<dictation>`, `<existing_qa>` / `<existing_rx>`, `<formulary_hits>` (names from
  `shared/formulary.ts` whose normalised form appears in the text, fuzzy ≥ 0.85),
  `<language>`, `<confirmed_plan>` as relevant.

### 2.5 `server/ai/rules.ts` (rules runner) and `server/ai/scripted.ts`
- Rules runner wraps `shared/parse/*` and returns the same `Llm*` output shapes.
  `sourceText` = the clause text it parsed.
- Scripted runner: for the demo visit, return `fixtures/scripted-llm/<stage>-<n>.json`
  (n = call count for that visit+stage); for any other input, delegate to rules.

### 2.6 `server/ai/stage-runner.ts`
```
runStage(stage, input, { mode, signal }) → StagePatch
  1. raw = mode === "live" ? try live, catch → rules (mode="rules", warning)
         : mode === "scripted" ? scripted : rules
  2. ground(raw, inputText): drop any item whose sourceText is not a fuzzy substring
     (normalised: lower-case, collapse spaces, strip punctuation; token-set ratio ≥ 0.6)
     of the input. Add warning "dropped N ungrounded item(s)".
  3. enrich(raw, { patient, existingNote, formulary, lasa }) per docs/ai-pipeline.md §4–5.
  4. assign ids (uuid), provenance (= mode, or "intake"), flags.
  5. return { stage, mode, items, flags, warnings, latencyMs }
```
Write an audit event `ai_fill` / `rules_fill` with counts only.

### 2.7 `server/ai/enrich.ts` (pure, heavily tested)
- `matchFormulary(drugSpoken)` → `{ entry | null, score, runnerUp }` (normalise: strip
  form words and digits; exact generic/brand → Jaro-Winkler ≥ 0.88).
- `soundAlike(entry, runnerUp)` → LASA list hit or runner-up within 0.05 → amber flag.
- `normaliseStrength`, `fillPattern` (frequency ↔ 1-0-1), `routeFromForm` (formatting only).
- `missingFields(rx)` → per `docs/ai-pipeline.md` §5.
- `allergyCheck(rx, patient.allergies, formulary)` → red flag on generic or class match.
- `duplicateCheck(rx, existingRx)`.
- Return new objects; never mutate inputs.

### 2.8 `shared/readback.ts` (pure)
- `readBackText(row, index)` → English sentence exactly as in `docs/voice-flows.md` §7.
  Expand: OD "once daily, in the morning", BD "twice daily, morning and night",
  TDS "three times daily", HS "at bedtime", SOS "only when needed", mg "milligram",
  ml "millilitre", mcg "microgram", IM "intramuscular". Teen/ty numbers are spelled
  ("15 — one five"). Missing field → returns the flag prompt instead.

### 2.9 Patient instructions (`server/routes/ai.ts` → `/api/ai/instructions`)
1. Load the **confirmed** note (or current note if called from Review preview, marked draft).
2. Template text from `shared/i18n/instructions-templates.ts` (always computed).
3. If live: LLM `instructions` stage with `<confirmed_plan>` JSON (never the transcript).
4. `faithful(llmText, rx, followUp)`: every drug name (caps) and every number from
   strength/dose/duration/follow-up is present; no other digits appear.
   Fail (or no LLM) → the speech service's translation of the English template (must
   also pass `faithful`) → else the native template.
5. Cache in `note.patientInstructions[lang]`.

### 2.10 Confirm (`POST /api/visits/:id/confirm`)
In one SQLite transaction:
1. Load note; reject 409 if already locked.
2. Compute blocking flags: unresolved `missing_field` on Rx; any Rx `readBack === "pending"`;
   unresolved red `allergy`. Apply overrides from the body (each needs `reason`; write
   audit `override`). If any remain → `422 { blocking }`.
3. Lock note, set visit `done`, `confirmed_at`, `duration_seconds = confirmed_at − started_at`.
4. Create `nursing_task` rows from `plan.nursing`; generate `share_code`.
5. Audit `confirm` with counts. Return `{ visit, outputs: { rxUrl, labUrl?, nursingUrl?, shareUrl } }`.
Use an `Idempotency-Key` so a double tap does not double-create tasks.

### 2.11 Routes (`server/routes/*`)
- Exactly the table in `docs/system.md` §4. zod-validate every body and query.
- Error shape `{ error: { code, message, hint } }`; map zod errors to 400 with field paths.
- `/api/ai/*`: in-memory rate limit 30/min/IP; 20 s timeout via `AbortSignal.timeout`.
- `/api/queue` stats: waiting, done, avg duration of done visits (all days; one day with `?date=`), minutes saved
  (Σ max(0, 240 − duration) / 60), AI edit rate from audit.
- `/api/share/:code`: only first name, token, clinic name, date, instructions text, language.

### 2.12 `server/app.ts` and `server/main.ts`
- Hono app: request-id middleware, JSON access log, security headers + CSP from
  `docs/system.md` §7, routes, static `dist/` with SPA-less multi-page fallback
  (`/consult/` → `dist/consult/index.html`), 404 JSON for `/api/*`.
- `main.ts`: load config, open DB, migrate, seed, load prompts, start `@hono/node-server`
  on `0.0.0.0:PORT`; on SIGTERM stop accepting, wait for in-flight (max 10 s), close DB, exit 0.
- `--dev`: mount Vite dev middleware for hot reload.

## 3. Tests you must write (node --test)

| File | Cases |
|---|---|
| `shared/parse/*.test.ts` | Every row of `docs/voice-flows.md` §12 and `docs/ai-pipeline.md` §6 |
| `server/ai/enrich.test.ts` | Formulary exact/brand/fuzzy/none; LASA Clonazepam→Clonidine; allergy penicillin vs amoxicillin = red; SOS no duration flag; topical no dose flag; duplicate |
| `server/ai/stage-runner.test.ts` | Ungrounded item dropped; live failure → rules with warning; scripted fixture returned for demo visit |
| `shared/readback.test.ts` | Paracetamol sentence exact; teen number spelled; missing-field prompt |
| `server/routes/confirm.test.ts` | 422 with blocking list; override works and is audited; success creates nursing tasks once with same idempotency key |
| `server/routes/note.test.ts` | 409 on stale version |
| `server/ai/instructions.test.ts` | Faithfulness check rejects an added number or a missing drug |

## 4. Done when

- All tests above pass; `npm run check` clean.
- With no keys: the scripted demo produces the expected note; Rules mode handles the
  utterances in the test tables.
- With a Gemini key: the plan dictation from `docs/demo.md` returns 2 Rx, 2
  investigations, 1 nursing order, 2 advice, follow-up — with Cetirizine flagged.
- `docker compose up --build` → `/readyz` 200, seeded queue visible.

Report what you built, the exact verification commands and their results, and anything
left undone.
