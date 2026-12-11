---
change: CH-09
title: Accounts, hospitals and the record — Tasks
---

# CH-09 · Accounts, hospitals and the record — Tasks

Rules: one task = one commit (`feat(CH-09.T<n>): …`), in order.

- [x] **T1 — Core migration, feature migration runner, `Deps.db`** · ✓ `feat/platform`
  - Files: `server/db/connection.ts`, `server/db/migrations/*.ts`, `server/http.ts`, `server/main.ts`, tests that
    build `Deps`.
  - Done when: a fresh and an existing database both migrate, and the feature lists run once each.
  - Satisfies: R1.1, R1.2
- [x] **T2 — Hospitals, doctors, demo doctor sign-in, config and queue scoping** · ✓ `feat/platform`
  - Files: `server/platform/hospitals.ts`, `server/routes/auth.ts`, `server/app.ts`, `server/routes/visits.ts`,
    `src/lib/shell.ts`.
  - Done when: signing in as Dr Vikram scopes the queue to Banyan Tree; with no doctor, all old tests pass.
  - Satisfies: R1.3, R1.4
- [x] **T3 — Phone + OTP, accounts, sessions, guard** · ✓ `feat/platform`
  - Files: `shared/patient/phone.ts`, `server/auth/*.ts`, `server/routes/auth.ts`.
  - Satisfies: R2.1–R2.5, R3.1
- [x] **T4 — Profiles, family, record timeline, visit view, hiding** · ✓ `feat/platform`
  - Files: `server/routes/me.ts`, `server/platform/record.ts`, `shared/record/provenance.ts`,
    `shared/schemas/platform.ts`.
  - Satisfies: R3.2–R3.4, R4.1–R4.4
- [x] **T5 — Reminders and check-ins** · ✓ `feat/platform`
  - Files: `shared/patient/reminders.ts` (+ test), `server/routes/me.ts`.
  - Satisfies: R5.1–R5.4
- [x] **T6 — Interface text in 7 languages** · ✓ `feat/platform`
  - Files: `shared/i18n/t.ts`, `shared/i18n/ui/*.ts`.
  - Satisfies: R6.2
- [x] **T7 — Patient app `/me/`** · ✓ `feat/platform`
  - Files: `src/me/*`, `src/public/me.webmanifest`.
  - Satisfies: R6.1, R6.3, R6.4
- [x] **T8 — Scaffold for CH-10 to CH-15** · ✓ `feat/platform`
  - Files: the per-feature route, seed, migration, string and view stubs; `src/record/` and `src/inbox/` stub
    pages.
  - Done when: everything builds, and each stub is reachable.
  - Satisfies: the design's scaffold table
- [x] **T9 — Seed: hospitals, doctors, Meenakshi, Karthik, three GP visits** · ✓ `feat/platform`
  - Files: `server/db/seed-platform.ts`, `shared/demo/meenakshi.ts`, `server/db/seed.ts`.
  - Satisfies: R7.1, R7.2
- [x] **T10 — Tests and docs** · ✓ `feat/platform`
  - Files: `server/platform.test.ts`, `docs/system.md`, `specs/discovery/codebase-map.md`.
  - Done when: `npm run check`, `npm test` and `npm run format:check` pass, and the Hindi tour still runs.

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | T1, T2 |
| R2 | T3 |
| R3 | T3, T4 |
| R4 | T4 |
| R5 | T5 |
| R6 | T6, T7 |
| R7 | T9 |

## Log
- 2026-12-10: T1 done. Core migration 4 appended (hospitals, doctors, accounts, profiles, OTP, sessions, record items, check-ins; `visit` gains `hospital_id`, `doctor_id`, `hidden`). `migrate()` then runs each feature list in `server/db/migrations/*.ts` once, counted by name in `schema_migration`. `Deps` gains `db`. Tested on a fresh database and on one already at `user_version` 3 (`server/db/connection.test.ts`).
- 2026-12-10: T2 done. `h-default` and `d-default` are written from the env at every boot (`ensureDefaults`). Demo doctor sign-in (`GET /api/doctors`, `POST /api/auth/doctor`, `/logout`; 404 with `DEMO_MODE=off`) sets `dx_doc` (httpOnly, SameSite=Lax, `Secure` when hosted; only a hash is stored). `/api/config` gains `signedInDoctor`; queue, pharmacy, nursing, lookup and last visit are scoped to the doctor's hospital (default `h-default`); new visits carry `hospital_id` and `doctor_id`, and a left-out token is the hospital's next (501 up away from the default). The shell has a "Demo sign-in" select; the queue shows the hospital.
- 2026-12-10: T3 done. `normalizePhone` / `maskedPhone` (`shared/patient/phone.ts`). `POST /api/auth/otp` issues a 6-digit code (hashed with a per-boot secret, 5 min, 5 tries; 3 per phone and 20 per client in 10 min; the code is in the reply only with `DEMO_MODE=on`, else `503 sms_unavailable`); `POST /api/auth/verify` makes the account, links her patients by phone as `self` and sets `dx_pat` (30 days); `POST /api/auth/logout`. Guards: `patientSession`, `requirePatient`, `requireAccess` (401, then 403), `requireDoctor`. `GET /api/me` and `POST /api/me/patients` (R2.5) start `server/routes/me.ts`. `ApiError` gains 401.
- 2026-12-10: T4 done. `server/routes/me.ts`: `PATCH /api/me` (own language), `PATCH /api/me/patients/:pid` (her language), `record` (confirmed visits at every hospital plus `record_item` rows, newest first, one label each), `visits/:vid` (plan, transcript, labels), `visits/:vid/instructions` (the faithful path, cached; shared with the take-home page as `visitInstructions`), hiding of visits and items (self only), family list, invite (a recorded yes first, else `400 consent_required`; self only) and removal (access ends at once; audited without phone numbers). Labels come from `sourceLabel()` (`shared/record/provenance.ts`), English until T6.
- 2026-12-10: T5 done. `shared/patient/reminders.ts` (pure, tested): `dosesForDay` (course from the visit date, 30 days when none; pattern slots 08/14/20, OD/BD/TDS/QID/HS, bedtime 21:00, no reminder for SOS/STAT/OTHER and interval or weekly rows; due ±60 min, missed, upcoming; the latest check-in wins, "unsure" keeps the time status; one row per medicine, the newest visit's), `followUpsDue` (within 7 days, latest visit only). `GET /api/me/patients/:pid/today?now=` (`now` only in demo mode) and `POST .../checkins` (medicine, due time in UTC, answer, voice or tap, by which account).
- 2026-12-10: T6 done. `shared/i18n/t.ts`: `t(key, lang, vars?)` over every dictionary (her language, then English, then the key; `{name}` placeholders), `createT`, `duplicateKeys`. `shared/i18n/ui/core.ts` has 151 CH-09 strings in all 7 languages (machine-quality, needs review); `p4share`, `p4sources`, `p2`, `p3`, `p1`, `p5` are empty, one per feature, each with its own key prefix. Source labels now come from `t()` with the date in her language. `shared/patient/dose-line.ts` builds the spoken dose line from `say.*` phrases and `WORDS`. Tests check fallback, no duplicate keys, all 7 languages and matching placeholders.
- 2026-12-10: T7 done. `/me/` is one page (`src/me/`): `main.ts` maps `#/<view>` to each view's `render(ctx: ViewCtx)` (`ctx.ts`); `app.ts` keeps the session, the open profile and the language (the account's, else the profile's), and draws the header (language switcher, honest badges), Back and the banner. Views: sign-in (phone, then the code; the demo code in a labelled box), profiles (pick or create), home (today's doses with Taken / Not yet / voice, Play, said once on opening; follow-ups; tiles; demo clock in demo mode), record (labels, hide toggle for self), visit (plan via `rxInstructionLine`, instructions with Play, transcript), family (add after a yes by voice or tap; remove), settings; seven "Coming soon" stubs. Yes/no (`yesno.ts`): says the question, then `listenOnce` or `listenOnceCloud` and `parseYesNo`, with the states listening, heard, unclear and no mic, and two big buttons. `src/public/me.webmanifest` + `me-icon.svg`. Every string is `t()` (a test checks the keys).
- 2026-12-10: T8 done. Routers `server/routes/{p4-share,p4-sources,p2-assistant,p3-cover,p1-nearby,p5-similar}.ts` (`p4ShareRoutes` … `p5SimilarRoutes(d, limits): Hono`, empty) are mounted once under `/api`. Seeds `server/db/seed-{p4share,p4sources,p2,p3,p1,p5}.ts` (`seed(db)`, empty) run in that order through `FEATURE_SEEDS` / `seedFeatures(db)` in `server/db/seed.ts`. Doctor pages `src/record/` and `src/inbox/` are stubs; `src/record/panel-ctx.ts` (`PanelCtx`), `panel-similar.ts` (`renderSimilar(host, ctx)`) and `panel-cover.ts` (`renderCover(host, ctx)`) say "Coming soon". Server panels `server/similar/panel.ts` (`similarPanel(d, input)`) and `server/cover/panel.ts` (`coverPanel(d, input)`) take `PanelInput` (`server/platform/panel.ts`) and return `{ status: "not_built" }`; CH-10 serves them under `/api/record-access/:accessId/similar` and `/cover`. The migration lists, dictionaries and `/me/` views were laid in T1, T6 and T7. A test checks the wiring.
- 2026-12-10: T9 done. `shared/demo/meenakshi.ts` holds the story with fixed ids (`h-banyan`, `d-vikram`, `p-meenakshi`, `v-meenakshi-1..3`, `a-meenakshi`, `a-karthik`, item ids such as `m3-rx-metformin`); `server/db/seed-platform.ts` (`seedPlatform(d)`, `hasPlatformSeed(db)`) writes it: Banyan Tree (private, PM-JAY orthopaedics) and Dr Vikram Shetty, City District Hospital placed in Bengaluru, Meenakshi (72 F, ta-IN, 9000000021, sulfa allergy, T2DM, HTN) with three confirmed visits by Dr Ananya Rao 120, 90 and 60 days back (notes checked by the schema, flags as the consult page works them out, Tamil–English transcripts), her account and Karthik's (9000000022, family, son, her recorded yes). `seed(d)` = Round 2, then the platform, then `FEATURE_SEEDS`, in one transaction; `seedIfEmpty(d)` also gives an older database with Round 2 data the platform seed once (`"platform"`); `resetDemo(d)` empties the core tables children first, keeps sessions. Seeds take `SeedDeps = { cfg, db, repos }` (helpers moved to `server/db/seed-helpers.ts`). The design states the rule for feature tables (foreign keys to core tables cascade; seeds delete their own rows first). Found and fixed BUG-123 ("1 மாதங்கள்"). The queue test counts 10 visits (7 + her 3).
- 2026-12-11: T10 done by the integrator (the builder's session ended after T9). API tests were written with each
  task (`server/platform.test.ts`); 328 tests pass with the platform seams merged. `docs/system.md` §2–§4 and
  `codebase-map.md` §4 now describe CH-09, the scaffold and the seams. Smoke test with zero keys: demo OTP sign-in
  as Karthik, Amma's record, today's doses, Tamil instructions, doctor list, `/me/`, `/record/`, `/inbox/`, and the
  Hindi tour (`POST /api/demo/tour` → Ramesh, token 14).
