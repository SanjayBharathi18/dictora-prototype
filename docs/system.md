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
Live mode only: client rules parse (instant draft, provenance "rules"; the result replaces it)
        │
        ▼ POST /api/ai/structure {visitId, stage, text, scripted, source}
server: zod validate → consent check (Q&A) → locked check → LLM (or rules/scripted)
        → zod validate output → grounding (drop items and values not said)
        → normalise + enrich (formulary match, LASA, allergy check, missing fields, 1-0-1)
        → return { patch: StagePatch, mode, warnings, latencyMs }
        ▼
client applies the patch to the note as it is now, in the order dictated,
        works out the flags again against the whole note, shows chips + flags, autosaves
```

On confirm the server works out the flags again with the same enrich code, so a stale flag
from the client never decides (§4). The read-back and override state still come from the
client's saved note (BUG-071, open).

## 2. Repository layout

As built (Tier 1):

```
dictora/
├─ AGENTS.md  CLAUDE.md  README.md
├─ Dockerfile  docker-compose.yml  .dockerignore  .env.example  .gitignore
├─ package.json  tsconfig.json  vite.config.ts  .prettierrc.json
├─ docs/  guides/  prompts/                      ← context harness
├─ prompts/runtime/*.md                          ← LLM system prompts, read by the server at boot
├─ prompts/runtime/platform/*.md                 ← patient-platform prompts (own common rules), platformPrompt(name)
├─ shared/                                       ← code used by server AND client
│  ├─ schemas/   note.ts (ConsultationNote) llm.ts (LLM outputs) api.ts (requests, patient, visit)
│  ├─ parse/     numbers words findings diagnosis diagnose-split rx-line plan-router carries-on commands quick-add qa-rules  (+ *.test.ts)
│  ├─ clinical/  formulary (drugs, LASA, tests) match (fuzzy) enrich (flags) allergy readback gates verify (grounding guard; ground.ts re-exports it) faithful stage-patch share-message (+ *.test.ts)
│  ├─ i18n/      languages (codes, consent text) instructions (patient-language templates + advice phrasebook)
│  │             t.ts + ui/{core,p4share,p4sources,p2,p3,p1,p5}.ts (patient-app text in 7 languages, CH-09)
│  ├─ patient/   phone (normalise to 10 digits) reminders (doses for a day) dose-line (spoken dose phrase)
│  ├─ record/    provenance (the six source labels, C19) procedures (curated TKR/THR, plannedProcedures)
│  ├─ schemas/   platform.ts (accounts, profiles, timeline, doses) ask.ts (ask-engine contract)
│  │             record-extract.ts (text read from record items)
│  └─ demo/      script.ts (judge-tour consultation + scripted Q&A) meenakshi.ts (the knee-journey cast and GP visits)
├─ server/
│  ├─ main.ts  app.ts  config.ts  http.ts  log.ts     (+ app.test.ts: API end-to-end)
│  ├─ hardening.ts     security headers, body limits, same-origin writes, content types
│  ├─ guard.ts         per-client rate limits      consent.ts   the consent gate
│  ├─ speech.ts        cloud speech client (transcribe, translate, speak)
│  ├─ db/      connection.ts (schema + migrations) repos.ts seed.ts seed-cli.ts seed-platform.ts
│  │           migrations/{p4share,p4sources,p2,p3,p1,p5}.ts and seed-{…}.ts (one per feature, CH-09 scaffold)
│  ├─ auth/    otp.ts (hashed codes) sessions.ts (dx_pat / dx_doc cookies) guard.ts (patientSession, requireAccess, doctorSession)
│  ├─ platform/ hospitals.ts (hospitals, doctors, nextToken) accounts.ts (accounts, profiles, family) record.ts (timeline) panel.ts
│  ├─ record/  ask.ts (ask engine) since.ts (since last visit)          ← stubs until CH-10
│  ├─ patient/ since-thread.ts                                          ← stub until CH-12
│  ├─ similar/ cover/  panel.ts each                                    ← stubs until CH-15 / CH-13
│  ├─ ai/      llm.ts (Gemini client; text, photos and PDFs) stage-runner.ts (live/rules/scripted + grounding) instructions.ts quick-add.ts prompt-input.ts prompts.ts platform-prompts.ts
│  └─ routes/  patients.ts visits.ts speech.ts auth.ts me.ts   (config, demo reset/tour are in app.ts)
│              p4-share p4-sources p2-assistant p3-cover p1-nearby p5-similar   (one router per feature, CH-09 scaffold)
├─ scripts/   secrets-check.ts (npm run secrets:check) juror-probe.ts (npm run probe)
└─ src/                                          ← Vite root
   ├─ index.html + home/main.ts   queue, add patient by voice, stats, judge tour start
   ├─ consult/   tabs Q&A (consent → talk) → Diagnosis → Plan → Prescription (read-back, confirm) → Send
   │             store (autosave) merge (409 three-way merge) structure-queue last-added render
   ├─ print/     A5 Rx · lab slip · nursing sheet · patient sheet (?doc=rx|lab|nursing|patient)
   ├─ patient/   take-home instructions (?code=)
   ├─ me/        the patient app (CH-09): one page, hash-routed views in views/ (sign-in, profiles, home/today,
   │             record, visit, family, settings; stubs for share, upload, record-visit, talk, nearby, cover, similar)
   ├─ record/    the shared record for doctor B (stub until CH-10; panel-similar / panel-cover for CH-15 / CH-13)
   ├─ inbox/     the doctor inbox (stub until CH-12)
   ├─ pharmacy/  nursing/
   ├─ voice/     dictation-box burst (Wispr Flow burst detection) live-text cloud (chunked mic → /api/speech) level (noise gate) stt-fallback webspeech speak mic-dock mic-errors (mic error → title + hint) scripted earcons
   ├─ lib/       dom api boot (start-up error card) shell (header, "Patients speak" picker) coach toast format prefs refresh (board auto-refresh) share-link
   ├─ styles/    tokens base components home consult boards print
   └─ public/    favicon.svg me.webmanifest me-icon.svg (the patient app is installable)
```

Also at the root: `railway.json` (live-link hosting). Not built yet: intake kiosk page,
Playwright e2e in the repo, SMS/WhatsApp gateway (Send uses `wa.me` / `sms:` links).

`package.json` scripts (cross-platform):

| Script | Command |
|---|---|
| `dev` | `node --use-system-ca --watch-path=server --watch-path=shared --env-file-if-exists=.env server/main.ts` (API on 8080, serves the last build) |
| `dev:web` | `vite` (hot-reload UI on 5173, proxies `/api` to 8080) |
| `serve` | `vite build` then start |
| `build` | `vite build` |
| `start` | `node --use-system-ca --env-file-if-exists=.env server/main.ts` |
| `check` | `tsc -p tsconfig.json && tsc -p src/tsconfig.json && tsc -p src/tsconfig.test.json` |
| `test` | `node --test "shared/**/*.test.ts" "server/**/*.test.ts" "scripts/**/*.test.ts" "src/**/*.test.ts"` |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` |
| `seed` | `node --env-file-if-exists=.env server/db/seed-cli.ts` (wipes and re-seeds the demo data in `DATA_DIR`) |
| `secrets:check` | `node scripts/secrets-check.ts`: fails when a file looks like it holds an API key. Prints file, line and pattern name, never the value |
| `probe` | `node scripts/juror-probe.ts <url>` (`npm run probe -- <url>`): checks the safety rules a juror may try against a running Dictora. Adds its own patient "ZZ Probe" and one visit, prints PASS or FAIL per check, exits 1 on any failure. Never run it during judging; a demo reset removes its data ([demo runbook](../specs/quality/demo-runbook.md)) |

`--use-system-ca` makes Node trust the OS certificate store (needed on networks with
TLS inspection, e.g. corporate Windows laptops).

## 3. Data model (SQLite)

All ids are text (`crypto.randomUUID()`), times are ISO strings (UTC), shown in IST.
Patient, consent and note JSON is checked with the zod schemas in `shared/schemas/` on
read. Writes store values the route already checked with zod (request bodies) or the
server built; the repo does not check them again. Audit payloads and idempotency replies
are not checked on read.
Core migrations are numbered and tracked in SQLite's `user_version`; each runs in one transaction.
Then each feature's own list (`server/db/migrations/<feature>.ts`) runs, counted by name in
`schema_migration`, so changes built in parallel never fight over `user_version` (CH-09). A feature table's
foreign keys to core tables cascade on delete, and each feature seed deletes its own rows first.

The default hospital (`h-default`) and doctor (`d-default`) are built at boot from the env clinic and
doctor (§6), so the Round 2 screens and printouts are unchanged when no doctor is signed in.

```sql
CREATE TABLE patient (
  id TEXT PRIMARY KEY, mrn TEXT UNIQUE NOT NULL,   -- DT-000123
  name TEXT NOT NULL, age_years INTEGER, sex TEXT CHECK (sex IN ('M','F','O')),
  phone TEXT, abha_number TEXT, preferred_language TEXT NOT NULL DEFAULT 'hi-IN',
  allergies_json TEXT NOT NULL DEFAULT '[]', chronic_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX patient_phone ON patient(phone);
CREATE TABLE visit (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
  visit_date TEXT NOT NULL, token_no INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting','in_consultation','done','no_show')),
  arrived_at TEXT, started_at TEXT, confirmed_at TEXT, duration_seconds INTEGER,
  consent_json TEXT, share_code TEXT UNIQUE, dispensed_at TEXT, teachback_at TEXT,
  UNIQUE (visit_date, token_no));
CREATE INDEX visit_patient ON visit(patient_id);
CREATE TABLE note (
  visit_id TEXT PRIMARY KEY REFERENCES visit(id),
  data_json TEXT NOT NULL,                        -- ConsultationNote
  version INTEGER NOT NULL DEFAULT 1, locked INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
CREATE TABLE transcript_segment (
  id TEXT PRIMARY KEY, visit_id TEXT NOT NULL, stage TEXT, speaker TEXT, lang TEXT,
  text TEXT NOT NULL, source TEXT, confidence REAL, at TEXT NOT NULL,
  english TEXT);                                  -- migration 2 (BUG-022)
CREATE INDEX segment_visit ON transcript_segment(visit_id, at);  -- migration 3 (BUG-101)
CREATE TABLE nursing_task (
  id TEXT PRIMARY KEY, visit_id TEXT NOT NULL, order_id TEXT NOT NULL, summary TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','done')), done_by TEXT, done_at TEXT,
  created_at TEXT NOT NULL, UNIQUE (visit_id, order_id));
CREATE TABLE audit_event (
  id TEXT PRIMARY KEY, visit_id TEXT, actor TEXT, type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}', at TEXT NOT NULL);
CREATE INDEX audit_visit ON audit_event(visit_id);
CREATE TABLE idempotency (key TEXT PRIMARY KEY, response_json TEXT NOT NULL, at TEXT NOT NULL);
-- migration 4 (CH-09): hospitals, doctors, accounts, sessions, record items, check-ins
CREATE TABLE schema_migration (feature TEXT PRIMARY KEY, version INTEGER NOT NULL);
CREATE TABLE hospital (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'hospital',
  ownership TEXT NOT NULL DEFAULT 'private' CHECK (ownership IN ('private','public')),
  address TEXT, city TEXT, state TEXT, pincode TEXT, phone TEXT, lat REAL, lng REAL,
  department TEXT, pmjay_json TEXT NOT NULL DEFAULT '{}', demo INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE doctor (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospital(id), name TEXT NOT NULL,
  qualification TEXT, specialty TEXT, reg_no TEXT, languages_json TEXT NOT NULL DEFAULT '[]',
  demo INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
ALTER TABLE visit ADD COLUMN hospital_id TEXT NOT NULL DEFAULT 'h-default';
ALTER TABLE visit ADD COLUMN doctor_id TEXT;
ALTER TABLE visit ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;     -- hidden from doctors she shares with
CREATE TABLE account (id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, ui_language TEXT, created_at TEXT NOT NULL);
CREATE TABLE account_patient (account_id TEXT NOT NULL REFERENCES account(id), patient_id TEXT NOT NULL REFERENCES patient(id),
  role TEXT NOT NULL CHECK (role IN ('self','family')), relation TEXT, consent_json TEXT,
  created_at TEXT NOT NULL, removed_at TEXT, PRIMARY KEY (account_id, patient_id));
CREATE TABLE otp (phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);   -- sha256(phone + code + per-boot secret)
CREATE TABLE session (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('patient','doctor')),
  account_id TEXT, doctor_id TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);  -- id = sha256(token)
CREATE TABLE record_item (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
  kind TEXT NOT NULL CHECK (kind IN ('upload','recording','abha','guest_note')), title TEXT NOT NULL, item_date TEXT,
  source TEXT NOT NULL, author TEXT, file_path TEXT, mime TEXT, pages INTEGER, text TEXT, extract_json TEXT,
  extract_mode TEXT, hidden INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0, created_by TEXT,
  created_at TEXT NOT NULL);
CREATE TABLE checkin (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, visit_id TEXT, rx_item_id TEXT, medicine TEXT,
  due_at TEXT NOT NULL, answer TEXT NOT NULL CHECK (answer IN ('taken','not_taken','unsure')),
  method TEXT NOT NULL CHECK (method IN ('voice','tap')), by_account TEXT, feeling_json TEXT, created_at TEXT NOT NULL);
```

- `record_item.extract_json` holds a `RecordExtract` (`shared/schemas/record-extract.ts`): each line read from
  the item with its page; `extract_mode` is `live`, `demo`, `none` or `failed`. `file_path` is relative to
  `DATA_DIR`.
- Tokens stay unique per day across the deployment; hospitals other than the default take tokens from 501 up
  (`nextToken(hospitalId, date)`).
- Never stored: raw sign-in codes, session tokens (only their SHA-256), audio.

- A new MRN is the next number after the highest `DT-nnnnnn`, read and written in one transaction.
- Creating a visit, deleting a visit, writing a batch of segments, caching patient instructions
  and the demo reset each run in one transaction.
- A note that fails to parse answers `500 note_corrupt` for that visit only. The pharmacy board
  logs it and leaves that visit out.

Audit `type` values: `consent`, `dictation`, `ai_fill`, `rules_fill`, `scripted_fill`, `edit`,
`delete`, `readback_yes`, `readback_no`, `readback_skip`, `override`, `confirm`, `print`,
`play_patient`, `command`, `send_rx` (payload `{ channel }`: `whatsapp`, `sms`, or `copy`
when the copy worked; BUG-053). The browser may post only the types in the `POST /audit` row of §4.
The seed also writes `seed` (no visit, actor `system`) and `ai_fill` with `seed: true` for
each seeded confirmed visit.

Stats (`GET /api/queue`), always for one day:

| Stat | Definition |
|---|---|
| `avgConsultSec` | Mean `duration_seconds` of the day's done visits that have one; null when none |
| `minutesSavedToday` | Sum of (`BASELINE_CONSULT_SEC` − duration, never below 0) over those visits, in minutes |
| `aiEditRate` | Edits of live-AI items (`edit` events with `aiFilled: true`) ÷ items filled by the live AI (sum of `items` in `ai_fill` events), capped at 1. Rules, demo and intake items count in neither. Null when the live AI filled nothing that day. The seed's `ai_fill` events (`seed: true`, 6 items per seeded confirmed visit) count too, so a freshly seeded day shows 0%, not "—" |
| `wisprDictations` | `dictation` events with `source: "wispr"` |
| `waiting`, `inConsultation`, `done` | Visits of the day by status |

### 3.1 ConsultationNote (zod, `shared/schemas/note.ts`)

```ts
const Provenance = z.enum(["ai", "rules", "scripted", "intake", "doctor"]);
const FlagKind = z.enum(["missing_field", "sound_alike", "not_in_formulary", "low_confidence", "allergy", "duplicate", "untranslated"]);
const Flag = z.object({
  kind: FlagKind, field: z.string().nullable(), message: z.string(), severity: z.enum(["amber", "red"]),
  options: z.array(z.string()).default([]),   // chips, e.g. the formulary name to pick
  key: z.string().optional(),                 // what exactly was flagged (kind, field, drug, allergen)
});
// The doctor's "keep as said" for one flag. Matched on the flag's key; null (old notes) never silences an allergy flag.
const Override = z.object({ kind: FlagKind, field: z.string().nullable(), reason: z.string(),
  value: z.string().nullable().default(null) });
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
  formularyId: z.string().nullable(), form: z.enum(["tablet", "capsule", "syrup", "suspension", "injection", "drops", "ointment", "cream", "inhaler", "sachet", "gel", "gargle", "other"]).nullable(),
  strength: z.string().nullable(),            // "650 mg", "5 mg/5 ml"
  dose: z.string().nullable(),                // "1 tablet", "5 ml", "2 puffs"
  frequency: z.enum(["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "Q4H", "Q6H", "Q8H", "WEEKLY", "OTHER"]).nullable(),
  pattern: z.string().nullable(),             // "1-0-1" (morning-afternoon-night), "1-1-1", "0-0-1"
  timing: z.enum(["after_food", "before_food", "with_food", "empty_stomach", "bedtime", "any"]).nullable(),
  route: z.enum(["oral", "IM", "IV", "SC", "topical", "inhalation", "eye", "ear", "nasal", "PR", "SL", "other"]).nullable(),
  durationValue: z.number().nullable(), durationUnit: z.enum(["days", "weeks", "months"]).nullable(),
  instructions: z.string().nullable(), readBack: z.enum(["pending", "confirmed", "skipped"]).default("pending"),
  overrides: z.array(Override).default([]) });

const Investigation = z.object({ ...Base, name: z.string(), category: z.enum(["lab", "imaging", "cardiac", "other"]),
  specifics: z.string().nullable(), urgency: z.enum(["routine", "urgent"]) });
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

Grounding drops any item (conversation turn, Q&A item, exam finding, diagnosis, plan item)
whose `sourceText` was not said, and nulls Rx numbers and vitals that were not said. Rules:
[ai-pipeline.md](ai-pipeline.md) §5.

## 4. API

All bodies validated by zod. Errors: `{ error: { code, message, hint, ...extra } }` — `hint`
tells the user what to do next. Every response has an `x-request-id` header. Only confirm
accepts `Idempotency-Key`: a repeat with the same key gets the first answer back.

| Method & path | Body → Response | Notes |
|---|---|---|
| `GET /api/queue?date=` | → `{ date, visits: QueueRow[], total, stats: QueueStats }` | No `date` (or empty): the latest 500 visits (`ALL_DAYS_MAX`), newest day first, then by token; `date` in the reply is today (IST); `total` counts all visits. With `date`: that day only, and `total` equals the list length (BUG-101). Stats are always for one day, counted in SQL: the day asked for, else today (§3). First marks `waiting` visits from earlier days `no_show` |
| `POST /api/patients/lookup` | `{ phone?, abha?, name?, age? }` → `{ matches: PatientSummary[] }` | Order: phone, ABHA, name + age ±2 |
| `POST /api/patients` | `PatientInput` → `201 Patient` | New MRN |
| `GET /api/patients/:id/summary` | → `{ patient, lastVisit: { date, diagnosis[], rx[], rxItems } \| null }` | Last confirmed visit before today. For the revisit card and "last time" queries |
| `PATCH /api/patients/:id` | partial → `Patient` | Allergies/chronic chips, phone, `preferredLanguage`. Changes **only the fields sent** (no defaults applied) |
| `POST /api/ai/quick-add` | `{ text ≤ 500, scripted? }` → `{ fields, mode: "rules"\|"live" }` | Add-patient by voice. Rules first; the LLM only when live and the rules found no name. Rate-limited as AI. See [ai-pipeline.md](ai-pipeline.md) |
| `POST /api/visits` | `{ patientId, tokenNo }` → `201 Visit` | Status `waiting`. `200` with the existing visit when this patient already has that token today; `409 token_taken` when another patient has it |
| `GET /api/visits/:id` | → `{ visit, patient, lastVisit, note, version, locked }` | Opens the consult page |
| `POST /api/visits/:id/start` | → `Visit` | `in_consultation`; `started_at` is set once |
| `POST /api/visits/:id/consent` | `{ given, method: "voice"\|"tap", language, transcript }` → `Visit` | Audit `consent`. `409 locked` once the visit is done |
| `POST /api/visits/:id/segments` | `SegmentInput[]` (≤ 200; each may carry `english`, ≤ 4000 chars, nullable) → `{ ok, count }` | Needs consent (`409 consent_required`). Stored in one transaction. The client posts each line as it is said |
| `GET /api/visits/:id/segments` | → `{ segments: { speaker, lang, text, english, source, at }[] }` | Ordered by `at`, then by insert order. 404 for an unknown visit. The consult page rebuilds the transcript with it after a reload (BUG-022) |
| `PUT /api/visits/:id/note` | `{ note, version }` → `{ version }` | `409 version_conflict` with the current `version` → the client runs a three-way merge ([screens.md](screens.md) §9). `409 locked` when confirmed |
| `POST /api/visits/:id/audit` | `{ type, payload ≤ 2 KB }` → `{ ok }` | `type`: `edit`, `delete`, `readback_yes`, `readback_no`, `readback_skip`, `override`, `print`, `play_patient`, `dictation`, `command`, `send_rx`. 404 for an unknown visit |
| `POST /api/ai/structure` | `{ visitId, stage: "qa"\|"findings"\|"diagnosis"\|"plan", text ≤ 20000, scripted?, source? }` → `{ patch: StagePatch, mode, warnings[], latencyMs }` | The core; see [ai-pipeline.md](ai-pipeline.md). Q&A needs consent (`409 consent_required`); a confirmed note answers `423 locked`. Audits `ai_fill` / `rules_fill` / `scripted_fill` and `dictation` |
| `POST /api/ai/instructions` | `{ visitId, language }` → `{ text, mode: "cached"\|"live"\|"translated"\|"template" }` | Patient-language instructions, cached in the note. `409 not_confirmed` until the note is confirmed |
| `POST /api/visits/:id/confirm` | `{ overrides?: { itemId, override }[], version? }` → `{ visit, shareCode, shareUrl }` | Gates in [concept.md](concept.md) §5. `422 blocked` with `blocking: { itemId, kind, field, message }[]`; `409 version_conflict` (with `version`) when `version` is not the note's current one; `409 locked` when already confirmed. An allergy override needs a reason of ≥ 3 characters (else `400 invalid_body`). One transaction: override audits, lock, `done`, share code, nursing tasks, audit `confirm`. `durationSeconds` is null when the visit was never started, else at least 1 |
| `POST /api/visits/:id/mark` | `{ field: "dispensed"\|"teachback" }` → `Visit` | Pharmacy buttons; each time is set once |
| `GET /api/pharmacy?date=` | → `{ date, rows: (QueueRow & { note })[] }` | The day's done visits, newest confirm first. Empty `date` = today |
| `GET /api/nursing?date=&status=` | → `{ date, tasks }` | Each task has `tokenNo`, `patientName`, `allergies`, `ageYears`, `sex`. `status` is empty, `pending` or `done`, else `400 invalid_query`. Empty `date` = today |
| `POST /api/nursing/:id/done` | `{ by? }` → `{ ok }` | `ok` is false when the task was already done; 404 for an unknown task |
| `GET /api/share/:code` | → `{ firstName, tokenNo, date, language, languages, clinic, doctor, instructions, rx[] }` | Take-home page. No internal ids or contact details. 404 when unknown; `404 expired` 30 days after confirm |
| `GET /api/share/:code/instructions?lang=` | → `{ text, cached }` | Another language for the take-home page. `400 invalid_query` for an unknown `lang`; `409 not_confirmed`. Rate-limited as AI |
| `POST /api/speech/transcribe?mode=conversation\|dictation&lang=&visitId=` | raw `audio/wav` (1,000 B – 2 MB) → `{ text, english, lang }` | Cloud STT; see [integration.md](integration.md) §2. A conversation chunk with `visitId` needs consent |
| `POST /api/speech/speak` | `{ text ≤ 3000, lang }` → `{ audios: base64 WAV[], mime }` | Cloud TTS. `503 speech_unavailable` when TTS is off |
| `POST /api/speech/translate` | `{ text ≤ 3000, from, to }` → `{ text }` | |
| `GET /api/config` | → `{ llmMode, sttProvider: "cloud"\|"browser", tts, defaultPatientLanguage, demo, hosted, publicUrl, clinic, doctor, signedInDoctor }` | Page badges, patient-language default. `hosted` = `PUBLIC_URL` or `RAILWAY_PUBLIC_DOMAIN` is set. `publicUrl` is null when not hosted |
| `POST /api/demo/tour` | → `{ patient, tokenNo }` or `409 demo_patient_missing` | The demo patient (Ramesh) and a free token for today: 14, or 901+ when 14 is taken. Deletes nothing, so tours on a shared link never touch another judge's visit. Only when `DEMO_MODE=on` (else 404) |
| `POST /api/demo/reset` | → `{ ok }` | Deletes all rows and re-seeds the demo data, in one transaction. Only when `DEMO_MODE=on` (else 404). Hosted: needs header `x-demo-admin` equal to `DEMO_ADMIN_CODE`, else `403 admin_only` |
| `POST /api/auth/otp` | `{ phone }` → `{ ok, expiresInSec, demoCode? }` | CH-09. Phone normalised to 10 digits. 3 codes per phone and 20 per client per 10 min; 30 verify tries per client per 10 min (`429 rate_limited`). `demoCode` only when `DEMO_MODE=on` (shown as "Demo code"); otherwise `503 sms_unavailable` |
| `POST /api/auth/verify` | `{ phone, code }` → `{ account, profiles }` + `dx_pat` cookie | Creates the account, links patients with that phone as `self`. `400 otp_invalid` (with `attemptsLeft`), `400 otp_expired`. Cookie: httpOnly, SameSite=Lax, path `/api`, `Secure` when hosted, 30 days |
| `POST /api/auth/logout` | → `{ ok }` | Ends the patient session |
| `GET /api/doctors` | → `{ doctors: { id, name, specialty, hospitalId, hospitalName }[] }` | Demo doctors for the "Demo sign-in" picker. 404 when `DEMO_MODE=off` |
| `POST /api/auth/doctor` / `…/doctor/logout` | `{ doctorId }` → `{ doctor, hospital }` + `dx_doc` cookie (12 h) | Demo only (404 otherwise). While signed in, the queue, new visits and `/api/config` use that doctor's hospital |
| `GET` / `PATCH /api/me` | → `{ account: { id, phoneMasked, uiLanguage }, profiles: Profile[] }` | `401 auth_required` without a session. `PATCH` sets `uiLanguage` |
| `POST /api/me/patients` | `{ name, ageYears, sex, preferredLanguage }` → `Profile` | Creates her own profile (`self`) with the account's phone |
| `PATCH /api/me/patients/:pid` | `{ preferredLanguage }` → `Profile` | Every `/api/me/patients/:pid/*` route answers `403 forbidden` without live access (C18) |
| `GET /api/me/patients/:pid/record` | → `{ profile, entries: TimelineEntry[] }` | Her visits at every hospital and her record items, newest first, each with one source label (C19) |
| `GET /api/me/patients/:pid/visits/:vid` | → `PatientVisit` | Plan, transcript (original + English), label, hospital, doctor |
| `GET /api/me/patients/:pid/visits/:vid/instructions?lang=` | → `{ text, mode }` | The faithful instructions path (C5), cached in the note. `409 not_confirmed` |
| `PATCH /api/me/patients/:pid/visits/:vid`, `…/items/:iid` | `{ hidden }` → `{ ok }` | Hide from doctors she shares with; never deletes |
| `GET /api/me/patients/:pid/today?now=` | → `{ now, doses, followUps, demoClock }` | Doses from confirmed prescriptions (`1-0-1` → 08:00, 14:00, 20:00; OD 08:00; HS 21:00; SOS none). `now` only in demo mode |
| `POST /api/me/patients/:pid/checkins` | `{ visitId, rxItemId, dueAt, answer, method }` → `{ ok, id }` | "Did you take it?", by voice or tap |
| `GET` / `POST /api/me/patients/:pid/family`, `POST …/family/:accountId/remove` | invite: `{ phone, relation, consent }` → `{ ok }` | Only `self` invites or removes; the invite needs her recorded yes (`400 consent_required`) |
| `GET /healthz`, `GET /readyz` | → `{ ok }` | `readyz` answers 503 until the server is ready |
| `GET /flow-dictionary.txt` | → text | Word list for the Wispr Flow dictionary ([integration.md](integration.md)) |

There is no `GET /visits/:id/note`, `/api/stats/today` or `/api/ai/edit` (Tier 2 idea, not built).
Any other `/api` path answers `404 not_found`.

`StagePatch` (`shared/clinical/stage-patch.ts`) is one of: `{ stage: "qa", chiefComplaint,
conversation, qa, mentioned }`, `{ stage: "findings", vitals, vitalsProvenance, exam, notes }`,
`{ stage: "diagnosis", diagnosis }`, `{ stage: "plan", rx, investigations, nursing, advice,
followUp, referral }`. Items carry ids, provenance and their flags.

### 4.1 Error codes

| Status | `code` | When |
|---|---|---|
| 400 | `bad_json` / `invalid_body` | Body is not JSON / fails the zod schema |
| 400 | `invalid_query` | Bad query: transcribe `mode` or `lang`, nursing `status`, share `lang` |
| 400 | `empty_audio` / `audio_too_long` | Audio under 1,000 bytes / over 2 MB |
| 403 | `cross_site` | A write from another site (§7) |
| 403 | `admin_only` | Hosted demo reset without the admin code |
| 400 | `otp_invalid` / `otp_expired` | Wrong sign-in code (extra `attemptsLeft`) / expired or out of tries |
| 400 | `consent_required` | Family invite without her recorded yes |
| 401 | `auth_required` | A patient or doctor route without a session |
| 403 | `forbidden` | A profile the signed-in account has no live access to |
| 503 | `sms_unavailable` | Phone sign-in with `DEMO_MODE=off` (no SMS provider) |
| 404 | `not_found` | Unknown id or `/api` path; demo routes when `DEMO_MODE=off` |
| 404 | `expired` | Share link more than 30 days after confirm |
| 409 | `consent_required` | Conversation capture (Q&A structure, segments, conversation audio) before consent is given. Dictation never needs it |
| 409 | `locked` | Note, consent or confirm on a confirmed visit |
| 409 | `version_conflict` | Stale note version on `PUT /note` or confirm; extra `version` |
| 409 | `token_taken` | Token already used today by another patient |
| 409 | `not_confirmed` | Patient instructions asked for before confirm |
| 409 | `demo_patient_missing` | Tour started without the demo patient |
| 413 | `payload_too_large` | Body over the route's limit (§7) |
| 415 | `unsupported_media_type` | Not JSON; for transcribe, not `audio/*` or `application/octet-stream` |
| 422 | `blocked` | Confirm gates fail; extra `blocking` |
| 423 | `locked` | `/ai/structure` on a confirmed note |
| 429 | `rate_limited` | Over the per-client limit (§7) |
| 429 | `speech_busy` | Speech provider busy; `Retry-After` header (provider's value, else 5 s), extra `upstream`, `retryAfter` |
| 500 | `note_corrupt` | That visit's stored note no longer fits the schema |
| 500 | `server_error` | Anything unexpected (logged) |
| 502 | `speech_failed` | Speech provider failed, timed out or sent an unreadable reply; extra `upstream`, `reason` |
| 503 | `speech_unavailable` | No speech key, TTS off, or the provider refused the key |
| any | `http_error` | An error the web framework (Hono) raised with its own status; hint "Try again." |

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
// src/voice/speak.ts — one voice at a time; stopSpeaking() ends it, even while it waits for audio
export function speak(text: string, lang: string, opts?: { rate?: number; signal?: AbortSignal }):
  Promise<{ spoken: boolean; blocked?: boolean; stopped?: boolean }>;   // blocked: the browser refused sound
export function canSpeak(lang: string): Promise<boolean>;   // cloud voice or installed browser voice
// server/ai/stage-runner.ts
export type StageRunner = (stage: Stage, input: StageInput, signal: AbortSignal) => Promise<StageResponse>;
// implementations: live (Gemini), rules, scripted
// server/speech.ts
export type Speech = { transcribe(audio, mode, hint); speak(text, lang); translate(text, from, to, signal?) };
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
| `PUBLIC_URL` | empty | Base of share/QR links. Empty → `https://$RAILWAY_PUBLIC_DOMAIN` if set. With neither, the pages build the link from the address they were opened with (`/api/config` `publicUrl` is null), and confirm's `shareUrl` says `http://localhost:$PORT` |
| `RAILWAY_PUBLIC_DOMAIN` | set by Railway | Used for share links when `PUBLIC_URL` is empty |
| `DEMO_MODE` | `on` | Seed demo queue on empty DB; show judge tour; allow `/api/demo/reset`. On/off values are case-insensitive (`on`, `off`, `true`, `false`, `yes`, `no`, `1`, `0`) |
| `DEMO_ADMIN_CODE` | empty | Code for `POST /api/demo/reset` on a hosted deployment (header `x-demo-admin`). Empty → reset is refused there. Local runs need no code |
| `LOG_LEVEL` | `info` | `error` keeps errors only; `warn` (or `warning`) drops info lines; any other value, `debug` included, logs everything. Case-insensitive |
| `TRUST_PROXY` | `railway` on Railway, else `off` | Which header names the client for rate limits: `railway` = `X-Real-IP`; `on` = the right-most `X-Forwarded-For` hop (a generic proxy); `off` = the socket address. The raw `X-Forwarded-For` is never trusted (BUG-041) |
| `USE_BUILTIN_KEYS` | — | **Deprecated, ignored** (the committed speech key was removed, BUG-001). Logs `config_deprecated` at startup |
| `LLM_MODE` | empty | `live` \| `rules` \| `scripted`. Empty → `live` if a Gemini key exists, else `rules` |
| `GEMINI_API_KEY` | empty | Google Gemini. Never committed: set it in `.env` or the host's variables. Empty → Rules mode |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | First model tried |
| `LLM_FALLBACK_MODELS` | `gemini-3.1-flash-lite,gemini-3.8-flash` | Tried in order on a busy or missing model, a timeout or invalid JSON. Rules: [integration.md](integration.md) §3 |
| `LLM_THINKING` | `low` | `minimal` \| `low` \| `medium` \| `high` |
| `LLM_TIMEOUT_MS` | `20000` | Whole LLM call, all models together. Per-model budgets: [integration.md](integration.md) §3 |
| `STT_PROVIDER` | empty | `cloud` \| `browser`. Empty → `cloud` if a speech key exists, else `browser` |
| `SPEECH_API_KEY` | empty | Cloud speech service. Never committed: set it in `.env` or the host's variables. Empty → Browser mic and the browser voice |
| `SPEECH_API_BASE` | the service's endpoint | Base URL of the cloud speech service |
| `SPEECH_TIMEOUT_MS` | `15000` | Per speech provider call, a retry included |
| `SPEECH_STT_MODEL` | empty | Pins the speech-to-text model (`model` on `speech-to-text`). Empty → not sent: the provider's default (BUG-095) |
| `SPEECH_STT_TRANSLATE_MODEL` | empty | Pins the model of `speech-to-text-translate` (English output: dictation, and the English line of a conversation chunk). Empty → provider default |
| `SPEECH_TRANSLATE_MODEL` | empty | Pins the text translation model (`translate`). Empty → provider default |
| `SPEECH_TTS_MODEL`, `SPEECH_TTS_SPEAKER` | empty | Pin the text-to-speech model and voice (`model`, `speaker` on `text-to-speech`). Empty → provider defaults. Check names in the provider's docs with your own key before setting them |
| `TTS` | `on` | Cloud voice for the patient's language (needs a speech key) |
| `DEFAULT_PATIENT_LANGUAGE` | `hi-IN` | Default of the "Patients speak" picker and new patients |
| `CLINIC_NAME`, `CLINIC_ADDRESS`, `CLINIC_PHONE`, `CLINIC_DEPARTMENT` | demo values | Printed header |
| `DOCTOR_NAME`, `DOCTOR_QUALIFICATION`, `DOCTOR_REG_NO`, `DOCTOR_SPECIALTY` | demo values | Printed header |
| `BASELINE_CONSULT_SEC` | `240` | Baseline consult time for the "minutes saved" stat |

## 7. Logging, privacy, security

- One JSON line per `/api` request: `{ t, level, msg: "request", reqId, method, path, status, ms, llmMode }`.
  Share codes are masked in the path (`/api/share/***`). Error lines go to stderr.
  Never log transcript text, names or phone numbers (log lengths, counts, ids and field names only).
  Other events: `llm_call`, `llm_model_failed`, `llm_failed`, `speech_call`, `speech_failed`,
  `grounding_changed`, `quick_add_ungrounded`, `instructions_unfaithful`, `config_deprecated`.
- No audio stored. Audio chunks pass through the server to the speech service and are
  dropped. Transcripts and notes stay in the container's volume.
- API keys (Gemini, speech) are server-only: never sent to the browser, never logged.
  `npm run secrets:check` fails when a file in the repo looks like it holds a key.
- `/api/share/:code` codes are 10 random base64url characters; the take-home page shows the
  first name and token only. A link expires 30 days after confirm.
- Headers on every response: `x-request-id`, `x-content-type-options: nosniff`,
  `referrer-policy: same-origin`, `permissions-policy: microphone=(self)`,
  `x-frame-options: DENY` and a Content Security Policy (`default-src 'self'; script-src 'self';
  style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:;
  font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self';
  form-action 'self'`). Hosted only: `strict-transport-security: max-age=15552000`.
- Writes (`POST`, `PUT`, `PATCH`, `DELETE` on `/api`) must come from Dictora's own pages:
  `Sec-Fetch-Site: cross-site`, an `Origin` of another host, or `Origin: null` → `403 cross_site`.
  Own hosts are `Host`, `X-Forwarded-Host` and the public URL's host; a local run also accepts
  any `localhost` / `127.0.0.1` port (the Vite dev proxy). Writes must be JSON (transcribe:
  `audio/*` or `application/octet-stream`), else `415 unsupported_media_type`.
- Body limits (writes only): transcribe 2,000,000 bytes; `PUT /visits/:id/note` 512 KB;
  `/api/ai/*` and `/visits/:id/segments` 256 KB; everything else 64 KB. Over → `413 payload_too_large`.
- Rate limits (in memory, per client; the client is found as `TRUST_PROXY` says, §6). Over →
  `429 rate_limited`.

  | Limit | Counts | Per minute |
  |---|---|---|
  | AI | `/ai/structure`, `/ai/instructions`, `/ai/quick-add`, `/share/:code/instructions`: 1 each | 40 |
  | Speech | Units of upstream work: a conversation chunk 2, a dictation chunk 1; speak 1 per 450-character part; translate 1 per 900-character part | 120 |

  A provider 5xx is retried once inside the same request and is not counted again
  (BUG-119, won't fix; [integration.md](integration.md) §2).
- Route deadlines: `/ai/structure` and `/ai/quick-add` end after `LLM_TIMEOUT_MS` + 2 s;
  `/ai/instructions` and `/share/:code/instructions` after `LLM_TIMEOUT_MS` + 5 s (under the
  browser's 30 s). A browser that disconnects ends the work too. The browser waits 15 s for an
  API call and 30 s for an AI call.
- There is no login yet: anyone with the link can read the queue and change records
  (BUG-085, open).

## 8. Tests

| Kind | What |
|---|---|
| Unit (`node --test`) | All parsers in `shared/parse/` with the utterances in [voice-flows.md](voice-flows.md) §12 and [ai-pipeline.md](ai-pipeline.md) §6; `readback.ts`; enrich (formulary, LASA, allergy, missing fields); grounding (`verify.ts`); faithfulness (`faithful.ts`); confirm gates; patient-language templates; zod schemas |
| Browser modules (`node --test`, `src/**/*.test.ts`) | Pure client modules: merge, structure queue, delete-last, share link, burst detection, live text, noise gate, STT fallback, Web Speech restarts, cloud recorder start/stop and chunk timeouts, mic error messages |
| Server | Routes with an in-memory SQLite; LLM client and model chain with a fake fetch; speech client and its error mapping; rate limits; logging; quick-add grounding; stage runner; 409 version conflict; confirm 422; patient PATCH changes only sent fields |
| Scripts | `scripts/secrets-check.test.ts`; `scripts/juror-probe.test.ts` runs the juror probe against the app with zero keys |
| E2E (Playwright, Chromium) | Not in the repo yet. Planned: judge tour end to end in scripted mode; asserts Rx row amber flag, read-back, confirm, print page content |
| Manual | Cloud mic in Hindi, Tamil + English (conversation and dictation); Browser-mic fallback; Wispr Flow dictation into each Dictation box; cloud and browser voices on Windows + Android Chrome |
