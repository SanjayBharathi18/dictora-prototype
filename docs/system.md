---
title: System
purpose: Architecture, repository layout, data model, API, the VoiceSource seam, env vars, logging and tests.
read-when: Writing server or client code, schemas, routes or the Dockerfile.
owns: folder layout, data model, API contract, env vars, seams, logging, test plan
---

# System

## 1. Architecture

One Node.js service in one container:

- **Hono** serves the API (`/api/*`), health routes, and the built static pages (`dist/`).
- **SQLite** (better-sqlite3, WAL mode) stores everything in `DATA_DIR/dictora.db`.
- **LLM client** (Google Gemini, `server/ai/llm.ts`) structures text; **rules engine**
  is the always-on fallback.
- **Speech client** (`server/speech.ts`) proxies the cloud speech service: the browser
  posts short WAV chunks to `/api/speech/transcribe` and gets text back; the server also
  does text-to-speech and translation for the patient's language. Keys stay on the server.
- The **browser** records the mic (`src/voice/cloud.ts`), falls back to Web Speech, and
  plays voice through `speak()`. Wispr Flow desktop pastes text into any box.
  **Audio is never stored.** Details: [integration.md](integration.md).

Request flow for one dictation:

```
Dictation box (text) ──► client parseCommand() ── command? ──► run command locally
        │ no
        ▼
client rules parse (instant draft, provenance "rules")
        │
        ▼ POST /api/ai/structure {visitId, stage, text, noteVersion}
server: zod validate → LLM (or rules/scripted) → zod validate output
        → enrich (formulary match, LASA, allergy check, missing fields, 1-0-1)
        → return StagePatch
        ▼
client merges patch into note (provenance "ai"), shows chips + flags, autosaves
```

## 2. Repository layout

As built (Tier 1):

```
dictora/
├─ AGENTS.md  CLAUDE.md  README.md
├─ Dockerfile  docker-compose.yml  .dockerignore  .env.example  .gitignore
├─ package.json  tsconfig.json  vite.config.ts  .prettierrc.json
├─ docs/  guides/  prompts/                      ← context harness
├─ prompts/runtime/*.md                          ← LLM system prompts, read by the server at boot
├─ shared/                                       ← code used by server AND client
│  ├─ schemas/   note.ts (ConsultationNote) llm.ts (LLM outputs) api.ts (requests, patient, visit)
│  ├─ parse/     numbers findings diagnosis diagnose-split rx-line plan-router commands quick-add qa-rules  (+ parsers.test.ts)
│  ├─ clinical/  formulary (drugs, LASA, tests) match (fuzzy) enrich (flags) readback gates ground faithful stage-patch share-message (+ clinical.test.ts)
│  ├─ i18n/      languages (codes, consent text) instructions (patient-language templates + advice phrasebook)
│  └─ demo/      script.ts (judge-tour consultation + scripted Q&A)
├─ server/
│  ├─ main.ts  app.ts  config.ts  http.ts  log.ts     (+ app.test.ts: API end-to-end)
│  ├─ speech.ts        cloud speech client (transcribe, translate, speak)
│  ├─ builtin-keys.ts  shared speech prototype key (see integration.md §5)
│  ├─ db/      connection.ts (schema + migrations) repos.ts seed.ts seed-cli.ts
│  ├─ ai/      llm.ts (Gemini client) stage-runner.ts (live/rules/scripted + grounding) instructions.ts prompts.ts
│  └─ routes/  patients.ts visits.ts speech.ts   (config, demo reset/tour are in app.ts)
└─ src/                                          ← Vite root
   ├─ index.html + home/main.ts   queue, add patient by voice, stats, judge tour start
   ├─ consult/   tabs Q&A (consent → talk) → Diagnosis → Plan → Prescription (read-back, confirm) → Send
   ├─ print/     A5 Rx · lab slip · nursing sheet · patient sheet (?doc=rx|lab|nursing|patient)
   ├─ patient/   take-home instructions (?code=)
   ├─ pharmacy/  nursing/
   ├─ voice/     dictation-box (Wispr Flow burst detection) cloud (chunked mic → /api/speech) webspeech speak mic-dock scripted earcons
   ├─ lib/       dom api shell (header, "Patients speak" picker) coach toast format prefs
   ├─ styles/    tokens base components home consult boards print
   └─ public/    favicon.svg
```

Also at the root: `railway.json` (live-link hosting). Not built yet: intake kiosk page,
Playwright e2e, SMS/WhatsApp gateway (Send uses `wa.me` / `sms:` links).

`package.json` scripts (cross-platform):

| Script | Command |
|---|---|
| `dev` | `node --use-system-ca --watch-path=server --watch-path=shared --env-file-if-exists=.env server/main.ts` (API on 8080, serves the last build) |
| `dev:web` | `vite` (hot-reload UI on 5173, proxies `/api` to 8080) |
| `serve` | `vite build` then start |
| `build` | `vite build` |
| `start` | `node --use-system-ca --env-file-if-exists=.env server/main.ts` |
| `check` | `tsc -p tsconfig.json && tsc -p src/tsconfig.json` |
| `test` | `node --test "shared/**/*.test.ts" "server/**/*.test.ts"` |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` |
| `seed` | `node --env-file-if-exists=.env server/db/seed-cli.ts` (wipes and re-seeds the demo data in `DATA_DIR`) |

`--use-system-ca` makes Node trust the OS certificate store (needed on networks with
TLS inspection, e.g. corporate Windows laptops).

## 3. Data model (SQLite)

All ids are text (`crypto.randomUUID()`), times are ISO strings (UTC), shown in IST.
JSON columns are validated with the zod schemas in `shared/schemas/` on read and write.

```sql
CREATE TABLE clinic (id TEXT PRIMARY KEY, name TEXT, address TEXT, phone TEXT, department TEXT);
CREATE TABLE doctor (id TEXT PRIMARY KEY, name TEXT, qualification TEXT, reg_no TEXT,
                     specialty TEXT, clinic_id TEXT REFERENCES clinic(id));
CREATE TABLE patient (
  id TEXT PRIMARY KEY, mrn TEXT UNIQUE,            -- DT-000123
  name TEXT NOT NULL, age_years INTEGER, sex TEXT CHECK (sex IN ('M','F','O')),
  phone TEXT, abha_number TEXT, preferred_language TEXT DEFAULT 'hi-IN',
  allergies_json TEXT DEFAULT '[]', chronic_json TEXT DEFAULT '[]',
  created_at TEXT, updated_at TEXT);
CREATE INDEX patient_phone ON patient(phone);
CREATE TABLE visit (
  id TEXT PRIMARY KEY, patient_id TEXT REFERENCES patient(id), doctor_id TEXT REFERENCES doctor(id),
  visit_date TEXT, token_no INTEGER,
  status TEXT CHECK (status IN ('waiting','in_consultation','done','no_show')),
  arrived_at TEXT, started_at TEXT, confirmed_at TEXT, duration_seconds INTEGER,
  consent_json TEXT, share_code TEXT UNIQUE, intake_json TEXT,
  UNIQUE (visit_date, doctor_id, token_no));
CREATE TABLE note (
  visit_id TEXT PRIMARY KEY REFERENCES visit(id),
  data_json TEXT NOT NULL,                        -- ConsultationNote
  version INTEGER NOT NULL DEFAULT 1, locked INTEGER NOT NULL DEFAULT 0, updated_at TEXT);
CREATE TABLE transcript_segment (
  id TEXT PRIMARY KEY, visit_id TEXT, stage TEXT, speaker TEXT, lang TEXT,
  text TEXT, source TEXT, confidence REAL, at TEXT);
CREATE TABLE nursing_task (
  id TEXT PRIMARY KEY, visit_id TEXT, order_id TEXT, summary TEXT,
  status TEXT CHECK (status IN ('pending','done')), done_by TEXT, done_at TEXT, created_at TEXT);
CREATE TABLE audit_event (
  id TEXT PRIMARY KEY, visit_id TEXT, actor TEXT, type TEXT, payload_json TEXT, at TEXT);
CREATE TABLE idempotency (key TEXT PRIMARY KEY, response_json TEXT, at TEXT);
```

Audit `type` values: `consent`, `dictation`, `ai_fill`, `rules_fill`, `edit`, `delete`,
`readback_yes`, `readback_no`, `readback_skip`, `override`, `confirm`, `print`, `play_patient`,
`command`, `send_rx` (payload `{ channel }`: WhatsApp, SMS or copy).
The "% AI fields edited" metric = edits on fields whose last fill was `ai_fill` ÷ `ai_fill` count.

### 3.1 ConsultationNote (zod, `shared/schemas/note.ts`)

```ts
const Provenance = z.enum(["ai", "rules", "scripted", "intake", "doctor"]);
const Flag = z.object({
  kind: z.enum(["missing_field", "sound_alike", "not_in_formulary", "low_confidence", "allergy", "duplicate"]),
  field: z.string().nullable(), message: z.string(), severity: z.enum(["amber", "red"]),
  resolved: z.boolean().default(false), resolution: z.enum(["fixed", "override"]).nullable().default(null),
});
const Base = { id: z.string(), sourceText: z.string().min(1), provenance: Provenance, flags: z.array(Flag).default([]) };

const QaItem = z.object({ ...Base, question: z.string(), answer: z.string(),
  originalText: z.string(), originalLang: z.string(), speakerInferred: z.boolean() });

// One cleaned-up turn of the doctor–patient conversation, in English, with the original words.
const ConversationTurn = z.object({ ...Base, speaker: z.enum(["doctor", "patient"]),
  english: z.string(), original: z.string(), originalLang: z.string() });

const Vitals = z.object({
  bpSystolic: z.number().int().nullable(), bpDiastolic: z.number().int().nullable(),
  pulse: z.number().int().nullable(), tempValue: z.number().nullable(), tempUnit: z.enum(["F", "C"]).nullable(),
  spo2: z.number().int().nullable(), respRate: z.number().int().nullable(),
  weightKg: z.number().nullable(), heightCm: z.number().nullable(), sugarMgDl: z.number().nullable(),
  sugarType: z.enum(["random", "fasting", "pp"]).nullable() });
const ExamFinding = z.object({ ...Base, system: z.enum(["General", "ENT", "Throat", "Chest", "CVS", "Abdomen", "CNS", "Skin", "Musculoskeletal", "Eye", "Other"]), finding: z.string() });

const DiagnosisItem = z.object({ ...Base, text: z.string(), kind: z.enum(["provisional", "differential", "rule_out", "final"]) });

const RxItem = z.object({ ...Base,
  drugSpoken: z.string(), generic: z.string().nullable(), brand: z.string().nullable(),
  formularyId: z.string().nullable(), form: z.enum(["tablet", "capsule", "syrup", "suspension", "injection", "drops", "ointment", "cream", "inhaler", "sachet", "gel", "other"]).nullable(),
  strength: z.string().nullable(),            // "650 mg", "5 mg/5 ml"
  dose: z.string().nullable(),                // "1 tablet", "5 ml", "2 puffs"
  frequency: z.enum(["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "Q4H", "Q6H", "Q8H", "WEEKLY", "OTHER"]).nullable(),
  pattern: z.string().nullable(),             // "1-0-1" (morning-afternoon-night), "1-1-1", "0-0-1"
  timing: z.enum(["after_food", "before_food", "with_food", "empty_stomach", "bedtime", "any"]).nullable(),
  route: z.enum(["oral", "IM", "IV", "SC", "topical", "inhalation", "eye", "ear", "nasal", "PR", "SL", "other"]).nullable(),
  durationValue: z.number().nullable(), durationUnit: z.enum(["days", "weeks", "months"]).nullable(),
  instructions: z.string().nullable(), readBack: z.enum(["pending", "confirmed", "skipped"]).default("pending") });

const Investigation = z.object({ ...Base, name: z.string(), category: z.enum(["lab", "imaging", "cardiac", "other"]),
  specifics: z.string().nullable(), urgency: z.enum(["routine", "urgent"]).default("routine") });
const NursingOrder = z.object({ ...Base, type: z.enum(["injection", "nebulization", "dressing", "iv_fluid", "vitals_check", "ecg", "sample_collection", "oxygen", "other"]),
  details: z.string(), drug: z.string().nullable(), dose: z.string().nullable(), route: z.string().nullable(), when: z.string().nullable() });
const AdviceItem = z.object({ ...Base, text: z.string() });
const FollowUp = z.object({ ...Base, afterValue: z.number().nullable(), afterUnit: z.enum(["days", "weeks", "months"]).nullable(), condition: z.string().nullable() });
const Referral = z.object({ ...Base, to: z.string(), reason: z.string().nullable() });

export const ConsultationNote = z.object({
  chiefComplaint: z.string().nullable(),
  conversation: z.array(ConversationTurn).default([]),   // Q&A tab: Doctor / Patient turns
  qa: z.array(QaItem), findings: z.object({ vitals: Vitals, vitalsProvenance: Provenance.nullable().default(null),
                                            exam: z.array(ExamFinding), notes: z.string().nullable() }),
  diagnosis: z.array(DiagnosisItem),
  plan: z.object({ rx: z.array(RxItem), investigations: z.array(Investigation), nursing: z.array(NursingOrder),
                   advice: z.array(AdviceItem), followUp: FollowUp.nullable(), referral: Referral.nullable() }),
  mentioned: z.object({ allergies: z.array(z.string()), currentMeds: z.array(z.string()), chronic: z.array(z.string()) }),
  patientInstructions: z.record(z.string(), z.string()).default({}),   // lang → text
  readBackSkipped: z.boolean().default(false),
});
```

Grounding drops any `conversation` turn whose `sourceText` is not in the transcript.

## 4. API

All bodies validated by zod. Errors: `{ error: { code, message, hint } }` — `hint`
tells the user what to do next. Mutating routes accept `Idempotency-Key`.

| Method & path | Body → Response | Notes |
|---|---|---|
| `GET /api/queue?date=` | → `{ visits: QueueRow[], stats: { waiting, done, avgConsultSec, minutesSavedToday, aiEditRate } }` | No `date`: every day, newest day first (the queue home, "Previous queue"). With `date`: that day only. `date` in the reply is the requested day, else today (IST) |
| `POST /api/patients/lookup` | `{ phone?, abha?, name?, age? }` → `{ matches: PatientSummary[] }` | Order: phone, ABHA, name+age±2 |
| `POST /api/patients` | `PatientInput` → `Patient` | New MRN |
| `GET /api/patients/:id/summary` | → `{ patient, lastVisit: { date, diagnosis[], rx[] } \| null }` | For revisit card and "last time" queries |
| `PATCH /api/patients/:id` | partial → `Patient` | Allergies/chronic chips, phone, `preferredLanguage`. Changes **only the fields sent** (no defaults applied) |
| `POST /api/visits` | `{ patientId, tokenNo }` → `Visit` | Status `waiting` |
| `POST /api/visits/:id/start` | → `Visit` | `in_consultation`, `started_at` |
| `POST /api/visits/:id/consent` | `{ given, method, language, transcript? }` → `Visit` | Audit |
| `POST /api/visits/:id/segments` | `TranscriptSegment[]` → `{ ok }` | Batched every 3 s |
| `GET /api/visits/:id/note` | → `{ note, version, locked }` | |
| `PUT /api/visits/:id/note` | `{ note, version }` → `{ version }` | 409 on version mismatch → client refetches and re-applies |
| `POST /api/ai/structure` | `{ visitId, stage: "qa"\|"findings"\|"diagnosis"\|"plan"\|"quick_add", text, context? }` → `StagePatch` | The core; see [ai-pipeline.md](ai-pipeline.md) |
| `POST /api/ai/edit` (Tier 2) | `{ visitId, instruction }` → `{ ops: JsonPatchOp[], summary }` | Doctor approves before apply |
| `POST /api/ai/instructions` | `{ visitId, language }` → `{ text }` | Patient-language instructions, cached in note |
| `POST /api/visits/:id/confirm` | `{ overrides?: {itemId, reason}[] }` → `{ visit, outputs }` or `422 { blocking: Flag[] }` | Gates in [concept.md](concept.md) §5; creates nursing tasks, share code |
| `GET /api/pharmacy?date=` | → confirmed Rx list by token | |
| `GET /api/nursing?date=&status=` | → tasks | |
| `POST /api/nursing/:id/done` | `{ by }` → task | |
| `GET /api/share/:code` | → patient-safe instructions (no other PHI than first name + token) | For take-home page |
| `GET /api/stats/today` | → stats | |
| `POST /api/speech/transcribe?mode=conversation\|dictation&lang=` | raw `audio/wav` (≤ 2 MB) → `{ text, english, lang }` | Cloud STT; see [integration.md](integration.md) §2 |
| `POST /api/speech/speak` | `{ text, lang }` → `{ audios: base64 WAV[], mime }` | Cloud TTS |
| `POST /api/speech/translate` | `{ text, from, to }` → `{ text }` | |
| `GET /api/config` | → `{ llmMode, sttProvider: "cloud"\|"browser", tts: bool, defaultPatientLanguage, demo: bool, clinic, doctor }` | Page badges, patient-language default |
| `POST /api/demo/reset` | → `{ ok }` | Re-seeds today's demo queue; only when `DEMO_MODE=on` |
| `GET /healthz`, `GET /readyz` | | |

`StagePatch` = `{ stage, mode: "live"|"rules"|"scripted", items: {...}, flags: Flag[], warnings: string[], latencyMs }`.

## 5. Seams (the only places with swappable implementations)

```ts
// src/voice/voice-source.ts
export type VoiceSource = {
  kind: "cloud" | "webspeech" | "wispr-desktop" | "scripted";
  start(opts: { lang: string; mode: "conversation" | "dictation" | "answer"; signal: AbortSignal }): void;
  stop(): void;
  on(event: "interim" | "final" | "level" | "state" | "error", cb: (e: any) => void): () => void;
};
export function transcribe(source: VoiceSource, opts: …): AsyncIterable<FinalSegment>;
// src/voice/speak.ts
export function speak(text: string, lang: string, opts?: { rate?: number; signal?: AbortSignal }): Promise<void>;
export function canSpeak(lang: string): Promise<boolean>;   // cloud voice or installed browser voice
// server/ai/stage-runner.ts
export type StageRunner = (stage: Stage, input: StageInput, signal: AbortSignal) => Promise<StagePatch>;
// implementations: live (Gemini), rules, scripted
// server/speech.ts
export type Speech = { transcribe(audio, mode, lang); speak(text, lang); translate(text, from, to) };
```

The seam above is the design shape; in the code the in-app mic is `src/voice/cloud.ts`
(chunked cloud STT) with `src/voice/webspeech.ts` as the fallback, chosen by
`sttProvider` from `/api/config`. `wispr-desktop` is passive: it wraps the Dictation
box's paste/input bursts so the rest of the app treats Flow text like any other final segment.

## 6. Environment variables (`.env.example` is the source)

| Var | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Railway injects its own; the app listens on it |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` (`/data` in Docker) | SQLite location |
| `PUBLIC_URL` | empty | Base of share/QR links. Empty → `https://$RAILWAY_PUBLIC_DOMAIN` if set, else `http://localhost:$PORT` |
| `RAILWAY_PUBLIC_DOMAIN` | set by Railway | Used for share links when `PUBLIC_URL` is empty |
| `DEMO_MODE` | `on` | Seed demo queue on empty DB; show judge tour; allow `/api/demo/reset` |
| `LOG_LEVEL` | `info` | |
| `USE_BUILTIN_KEYS` | `on` | Use the shared speech prototype key in `server/builtin-keys.ts` when `SPEECH_API_KEY` is empty. `off` → zero keys (Rules mode + Browser mic) |
| `LLM_MODE` | empty | `live` \| `rules` \| `scripted`. Empty → `live` if a Gemini key exists, else `rules` |
| `GEMINI_API_KEY` | empty | Google Gemini. Never committed: set it in `.env` or the host's variables. Empty → Rules mode |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | First model tried |
| `LLM_FALLBACK_MODELS` | `gemini-3.1-flash-lite,gemini-3.8-flash` | Tried in order on busy/missing model, timeout or invalid JSON |
| `LLM_THINKING` | `low` | `minimal` \| `low` \| `medium` \| `high` |
| `LLM_TIMEOUT_MS` | `20000` | Whole LLM call (each model ≤ 10 s) |
| `STT_PROVIDER` | empty | `cloud` \| `browser`. Empty → `cloud` if a speech key exists, else `browser` |
| `SPEECH_API_KEY` | built-in | Cloud speech service; overrides the built-in key |
| `SPEECH_API_BASE` | the service's endpoint | Base URL of the cloud speech service |
| `SPEECH_TIMEOUT_MS` | `15000` | Per speech request |
| `TTS` | `on` | Cloud voice for the patient's language (needs a speech key) |
| `DEFAULT_PATIENT_LANGUAGE` | `hi-IN` | Default of the "Patients speak" picker and new patients |
| `CLINIC_NAME`, `CLINIC_ADDRESS`, `CLINIC_PHONE`, `CLINIC_DEPARTMENT` | demo values | Printed header |
| `DOCTOR_NAME`, `DOCTOR_QUALIFICATION`, `DOCTOR_REG_NO`, `DOCTOR_SPECIALTY` | demo values | Printed header |
| `BASELINE_CONSULT_SEC` | `240` | Baseline consult time for the "minutes saved" stat |

## 7. Logging, privacy, security

- One JSON line per request: `{ t, reqId, method, path, status, ms, llmMode, stage? }`.
  Never log transcript text, names or phone numbers (log lengths and ids only).
- No audio stored. Audio chunks pass through the server to the speech service and are
  dropped. Transcripts and notes stay in the container's volume.
- API keys (Gemini, speech) are server-only: never sent to the browser, never logged.
- `/api/share/:code` codes are 10 random base32 chars; pages show first name + token only.
- Headers: `x-content-type-options: nosniff`, `referrer-policy: same-origin`,
  `permissions-policy: microphone=(self)`. The browser only calls our own origin.
- Rate limits (in-memory, per IP): `/api/ai/*` 40 req/min, `/api/speech/*` 120 req/min.

## 8. Tests

| Kind | What |
|---|---|
| Unit (`node --test`) | All parsers in `shared/parse/` with the utterances in [voice-flows.md](voice-flows.md) §12 and [ai-pipeline.md](ai-pipeline.md) §6; `readback.ts`; enrich (formulary, LASA, allergy, missing fields); confirm gates; zod schemas |
| Server | Routes with an in-memory SQLite; LLM client with a fake runner; 409 version conflict; confirm 422; patient PATCH changes only sent fields |
| E2E (Playwright, Chromium) | Judge tour end to end in scripted mode; asserts Rx row amber flag, read-back, confirm, print page content |
| Manual | Cloud mic in Hindi, Tamil + English (conversation and dictation); Browser-mic fallback; Wispr Flow dictation into each Dictation box; cloud and browser voices on Windows + Android Chrome |
