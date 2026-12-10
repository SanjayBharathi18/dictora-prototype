---
change: CH-09
title: Accounts, hospitals and the record — Design
docs-touched: [docs/system.md §3 §4 §6, docs/screens.md (patient app), specs/discovery/codebase-map.md §4]
---

# CH-09 · Accounts, hospitals and the record — Design

## Overview

One core migration adds hospitals, doctors, accounts, sessions, the record items table and check-ins. Phone + OTP
(with a demo code) gives a patient session; a demo picker gives a doctor session. The patient app `/me/` shows her
profiles, today's doses, her record timeline with source labels, and the visit view.

CH-09 also lays a **scaffold** so that CH-10 to CH-15 can be built in parallel without touching the same files:
per-feature migration, route, seed, string and view files, all created empty here and wired in once.

## The scaffold (contract for CH-10 to CH-16)

| Concern | Mechanism | Per-feature file (created empty by CH-09; owned by the change) |
|---|---|---|
| **Schema** | `server/db/connection.ts` runs the core `MIGRATIONS` (`user_version`), then each feature module's list, tracked in `schema_migration(feature TEXT, version INTEGER)`. A feature appends SQL strings to its own list and never edits a merged one | `server/db/migrations/{p4share,p4sources,p2,p3,p1,p5}.ts`, each `export const migrations: string[] = []` |
| **Routes** | `server/app.ts` mounts every feature router once | `server/routes/{p4-share,p4-sources,p2-assistant,p3-cover,p1-nearby,p5-similar}.ts`, each `export function xRoutes(d: Deps, limits: Limits): Hono` returning an empty router |
| **Seed** | `server/db/seed.ts` calls `seedPlatform(d)` (CH-09), then each feature's `seed(db)` in order, inside the same reset | `server/db/seed-{p4share,p4sources,p2,p3,p1,p5}.ts`, each `export function seed(db: Db): void {}` |
| **Interface text** | `shared/i18n/t.ts` merges every dictionary; `t(key, lang, vars?)` falls back to English, then to the key | `shared/i18n/ui/{core,p4share,p4sources,p2,p3,p1,p5}.ts`, each `export const ui: Dict = {}` (`Dict = Record<string, Partial<Record<LangCode, string>>>`) |
| **Patient app views** | `src/me/main.ts` routes `#/<view>` to a module exporting `render(ctx: ViewCtx): Promise<void>` | `src/me/views/{share,upload,record-visit,talk,nearby,cover,similar}.ts` start as stubs ("Coming soon") |
| **Doctor pages** | `src/record/` (shared record) and `src/inbox/` exist as stub pages, built by Vite | `src/record/*` is CH-10's; `src/record/panel-similar.ts` is CH-15's and `src/record/panel-cover.ts` is CH-13's (each `export async function renderX(host, ctx)`); `src/inbox/*` is CH-12's |
| **Data access** | `Deps` gains `db: Db`. A feature builds its own repo factory from `d.db` in its own `server/<feature>/` folder | — |

`ViewCtx = { api, session: MeSession, patient: Profile, lang: LangCode, t, go(view, params?), speak(text), askYesNo(prompt) }`,
exported from `src/me/ctx.ts`.

### Demo data: seed order, boot and reset (rule for feature tables)

- **Order.** `seed(d)` runs, in one transaction: the Round 2 patients and visits, then `seedPlatform(d)`
  (`server/db/seed-platform.ts`, data and fixed ids in `shared/demo/meenakshi.ts`), then every feature's
  `seed(db)` in `FEATURE_SEEDS` order (p4share, p4sources, p2, p3, p1, p5).
- **Boot (demo mode).** An empty database gets all of it. A database that already holds Round 2 data but has no
  platform seed (no `h-banyan` row; the hosted volume) gets `seedPlatform` and every feature seed once, in one
  transaction, and its own rows are not changed. Otherwise nothing runs. A feature merged after a database got
  its platform seed gets its own demo rows at the next demo reset.
- **Reset.** `resetDemo(d)` deletes the core tables children first: `checkin`, `record_item`,
  `account_patient`, `otp`, `account`, `nursing_task`, `transcript_segment`, `audit_event`, `note`, `visit`,
  `patient`, `idempotency`, `doctor`, `hospital`; then `seed(d)`. `session` and `schema_migration` stay, so a
  demo account or doctor signed in before a reset is still signed in after it (the ids are fixed).
- **Rule for feature tables.** Any foreign key from a feature table to a core table uses `ON DELETE CASCADE`:
  the reset deletes core rows without knowing feature tables, so a plain foreign key would make the reset fail
  (and roll back). Each feature `seed(db)` deletes its own rows first, so it is idempotent: it runs on an empty
  database, at every reset and once at boot, and a second call changes nothing. A feature row with no foreign
  key to a core table survives a reset unless its seed deletes it.

## Data (core migration 4)

```sql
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
ALTER TABLE visit ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
CREATE INDEX visit_hospital ON visit(hospital_id, visit_date);
CREATE TABLE account (id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, ui_language TEXT, created_at TEXT NOT NULL);
CREATE TABLE account_patient (account_id TEXT NOT NULL REFERENCES account(id), patient_id TEXT NOT NULL REFERENCES patient(id),
  role TEXT NOT NULL CHECK (role IN ('self','family')), relation TEXT, consent_json TEXT,
  created_at TEXT NOT NULL, removed_at TEXT, PRIMARY KEY (account_id, patient_id));
CREATE TABLE otp (phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE session (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('patient','doctor')),
  account_id TEXT, doctor_id TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE record_item (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
  kind TEXT NOT NULL CHECK (kind IN ('upload','recording','abha','guest_note')), title TEXT NOT NULL, item_date TEXT,
  source TEXT NOT NULL, author TEXT, file_path TEXT, mime TEXT, pages INTEGER, text TEXT, extract_json TEXT,
  extract_mode TEXT, hidden INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0, created_by TEXT,
  created_at TEXT NOT NULL);
CREATE INDEX record_item_patient ON record_item(patient_id, item_date);
CREATE TABLE checkin (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, visit_id TEXT, rx_item_id TEXT, medicine TEXT,
  due_at TEXT NOT NULL, answer TEXT NOT NULL CHECK (answer IN ('taken','not_taken','unsure')),
  method TEXT NOT NULL CHECK (method IN ('voice','tap')), by_account TEXT, feeling_json TEXT, created_at TEXT NOT NULL);
CREATE INDEX checkin_patient ON checkin(patient_id, due_at);
```

- **Tokens** stay unique per day across the deployment, which is enough for a one-deployment demo. Hospitals
  other than the default take tokens from 501 up (`nextToken(hospitalId, date)`). Per-hospital tokens are on the
  roadmap.
- **Phones** are normalised by `normalizePhone()` in `shared/patient/phone.ts`: the last 10 digits, starting 6–9.
- **Codes:** `sha256(phone + code + secret)`, with a per-boot random `secret`.
- **Sessions:** cookies `dx_pat` and `dx_doc` (httpOnly, SameSite=Lax, `Secure` when hosted). Patient sessions
  last 30 days; doctor sessions 12 hours.
- **Never stored or logged:** raw codes, or full phone numbers in logs (logged as `98xxxxxx21`).

## API

| Method & path | Body → Response | Errors |
|---|---|---|
| `POST /api/auth/otp` | `{ phone }` → `{ ok, expiresInSec, demoCode? }` | `invalid_body`, `rate_limited` (3 / 10 min per phone), `503 sms_unavailable` (`DEMO_MODE=off`) |
| `POST /api/auth/verify` | `{ phone, code }` → `{ account, profiles }` and sets `dx_pat` | `otp_invalid` (with `attemptsLeft`), `otp_expired` |
| `POST /api/auth/logout` | → `{ ok }` | — |
| `GET /api/me` | → `{ account: { id, phoneMasked, uiLanguage }, profiles: Profile[] }` | `401 auth_required` |
| `PATCH /api/me` | `{ uiLanguage }` → same as `GET /api/me` | |
| `POST /api/me/patients` | `{ name, ageYears, sex, preferredLanguage }` → `Profile` (patient with the account's phone, linked as `self`) | |
| `PATCH /api/me/patients/:pid` | `{ preferredLanguage }` → `Profile` | `403 forbidden` |
| `GET /api/me/patients/:pid/record` | → `{ profile, entries: TimelineEntry[] }` | `403` |
| `GET /api/me/patients/:pid/visits/:vid` | → `PatientVisit` (plan, transcript, label, hospital, doctor) | `403`, `404` |
| `GET /api/me/patients/:pid/visits/:vid/instructions?lang=` | → `{ text, mode }` (today's faithful instructions path, cached in the note) | `409 not_confirmed` |
| `PATCH /api/me/patients/:pid/visits/:vid` / `.../items/:iid` | `{ hidden }` → `{ ok }` | |
| `GET /api/me/patients/:pid/today?now=` | → `{ now, doses: Dose[], followUps: FollowUp[], demoClock }` (`now` is honoured only in demo mode) | |
| `POST /api/me/patients/:pid/checkins` | `{ visitId, rxItemId, dueAt, answer, method }` → `{ ok, id }` | |
| `GET /api/me/patients/:pid/family` | → `{ members: { accountId, phoneMasked, relation, since }[] }` | |
| `POST /api/me/patients/:pid/family` | `{ phone, relation, consent: { given, method, transcript, language } }` → `{ ok }` (self only) | `403`, `400 consent_required` |
| `POST /api/me/patients/:pid/family/:accountId/remove` | → `{ ok }` (self only) | |
| `GET /api/doctors` | → `{ doctors: { id, name, specialty, hospitalId, hospitalName }[] }` (demo only) | `404` when `DEMO_MODE=off` |
| `POST /api/auth/doctor` | `{ doctorId }` → `{ doctor, hospital }` and sets `dx_doc` (demo only) | `404` |
| `POST /api/auth/doctor/logout` | → `{ ok }` | |
| `GET /api/config` | adds `signedInDoctor: { id, name, hospitalId, hospitalName } \| null`; `clinic` and `doctor` come from the signed-in doctor when there is one | |
| `GET /api/queue`, `POST /api/visits` | scoped to the signed-in doctor's hospital (default `h-default`); a new visit records `hospital_id` and `doctor_id` | |

**Shapes** (`shared/schemas/platform.ts`):

- `Profile = { patientId, name, firstName, ageYears, sex, language, role, relation }`
- `TimelineEntry = { type: "visit" | "item", id, date, title, hospital, doctor, label: { key, text }, summary, hidden, demo }`
- `Dose = { visitId, rxItemId, medicine, dose, timing, dueAt, status: "due" | "missed" | "upcoming" | "taken" | "not_taken" }`

**Guards** (`server/auth/guard.ts`):

- `patientSession(c, d) → { accountId } | null`
- `requireAccess(c, d, pid) → { accountId, role }`: 401, then 403.
- `doctorSession(c, d) → { doctor, hospital } | null`

**Source labels:** `shared/record/provenance.ts`, `sourceLabel(key, meta)`, with the keys `doctor_confirmed`,
`transcript`, `patient_recording`, `ai_read_upload`, `abha_demo` and `guest_note`.

## Reminders

`shared/patient/reminders.ts` is pure: `dosesForDay(rxByVisit, day, now, checkins) → Dose[]`.

- **Which medicines:** the Rx rows of confirmed visits whose duration covers `day` (from the visit date). A row
  with no duration counts for 30 days.
- **Times:** pattern `a-b-c` → 08:00, 14:00, 20:00 for the non-zero slots; OD → 08:00; BD → 08:00, 20:00; TDS →
  08:00, 14:00, 20:00; HS → 21:00; SOS, STAT and OTHER → none.
- **Status:** `due` within ±60 minutes, `missed` once past, `upcoming` later today; a check-in overrides.

The spoken line per dose is built from `t()` phrases plus `WORDS` (timing words) from
`shared/i18n/instructions.ts`.

## UI (very basic, A4)

`src/me/` is one page:

- **Header:** her name, the language switcher, and the "Demo" badges.
- **`#/signin`:** phone → code; the demo code is shown in a labelled box.
- **`#/profiles`:** pick a profile, or create one.
- **`#/home`:** today's doses, each with "Taken" / "Not yet" and a mic button, plus Play to hear them; tiles for
  every view (stub views say "Coming soon").
- **`#/record`:** the timeline, with labels and a hide toggle.
- **`#/visit?id=`:** plan, instructions in her language with Play, and transcript.
- **`#/family`** and **`#/settings`.**

Yes/no uses `listenOnce` (Web Speech) or the cloud recorder, as `/api/config` says, then `parseYesNo`. The states
are listening, heard, unclear and no mic. A demo clock control appears when `demo` is on.
`src/public/me.webmanifest` and an icon make the app installable.

The shell header on the doctor pages gets a "Demo sign-in" select (from `/api/doctors`) and shows the signed-in
doctor.

## Security and privacy

- Every `/api/me/patients/:pid/*` route goes through `requireAccess`.
- Rate limits on OTP and verify.
- Same-origin writes, as today.
- Logs never contain codes, full phone numbers or her words.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | `normalizePhone`; `dosesForDay` (patterns, durations, check-ins, missed/due); `sourceLabel`; `t()` fallback | `shared/**/*.test.ts` |
| API | OTP issue → verify → `me`; wrong code and expiry; access 403 for a stranger; family invite → family sees the profile → removal → 403; hide; today with `now`; check-in; demo doctor sign-in scopes the queue; zero-change behaviour with no doctor | `server/platform.test.ts` |
| Regression | all existing tests; the Hindi tour flow (`/api/demo/tour`) | `server/app.test.ts` |
| Manual | sign in as Karthik (9000000022) → Amma → Tamil → today → answer by voice | runbook |

## Alternatives considered

- **Rebuild `visit` for per-hospital tokens:** a risky migration on live volumes; deferred.
- **One `user` table for doctors and patients:** doctors have no real auth yet; kept apart.
