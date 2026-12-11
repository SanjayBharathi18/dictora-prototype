---
change: CH-16
title: The knee journey — Design
docs-touched: [docs/system.md §2 §4 §4.1 §8, docs/screens.md, docs/demo.md, docs/ai-pipeline.md, docs/voice-flows.md, README.md, .env.example, specs/discovery/codebase-map.md, specs/README.md]
---

# CH-16 · The knee journey — Design

## Overview

No new feature logic: a start state, one demo step that skips time, a box of demo controls, and the tests and
docs that hold the ten beats together. The step writes ordinary confirmed visits through the seed helpers, so
every feature reads them as it reads any visit.

```mermaid
sequenceDiagram
  participant K as Karthik (patient app)
  participant S as Server
  participant V as Dr Vikram (doctor pages)
  V->>S: beat 4: consult from the share, confirm (today, token 501)
  K->>S: Demo steps → POST /api/demo/journey/after-surgery
  S->>S: move the consult to today−20; add discharge at today−7 (+ planning visit if none)
  K->>S: Demo steps → 8 PM clock → GET today?now=…T20:00 → check-in
  V->>S: GET /api/record-access/:id/brief → since last visit (from the discharge)
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Journey data | `shared/demo/knee-journey.ts` (new) | Planning and discharge notes and transcripts, the dates, the label, the runbook link, `JourneyStatus` (zod) |
| Seed and step | `server/db/seed-journey.ts` (new) | `seed(db)`: removes the step's own visits; `afterSurgery(d)`, `journeyStatus(d)` |
| Routes | `server/routes/demo-journey.ts` (new) | `GET /api/demo/journey`, `POST /api/demo/journey/after-surgery` |
| Mount, seed order | `server/app.ts` (+2 lines), `server/db/seed.ts` (+2 lines) | Mounted with the reset's admin check; `journey` last in `FEATURE_SEEDS` |
| Seed helper | `server/db/seed-helpers.ts` | BUG-127: a token from 501 no longer starts the visit days later |
| Strings | `shared/i18n/ui/journey.ts` (new) | `journey.*` in 7 languages |
| Demo steps box | `src/me/views/demo-steps.ts` (new), 1 line in `src/me/views/home.ts` | Loaded only in demo mode |
| Tests | `server/demo-journey.test.ts`, `server/journey.test.ts`, `src/me/strings.test.ts` | Step rules; the ten beats; every dictionary key |
| Browser path | `playwright.config.ts`, `e2e/patient-today.spec.ts`, `package.json` | `npm run test:e2e` |
| Phase B | `src/lib/shell.ts` | "Shared record" link next to CH-12's inbox badge |

## API contract

- **`GET /api/demo/journey`** (demo mode only, else 404) → `JourneyStatus`:
  `{ afterSurgery: { done, label, visits: [{ kind: "planning" | "discharge", visitId, date, tokenNo, made: "added" | "moved" }] } }`,
  read from the `demo_time_skip` audit events of her visits.
- **`POST /api/demo/journey/after-surgery`** (no body) → `JourneyStatus["afterSurgery"] & { changed }`.
  Errors: 404 `not_found` (demo off); 403 `admin_only` (hosted, `x-demo-admin` missing or wrong, constant-time
  check shared with `/api/demo/reset`); 409 `demo_patient_missing` (reset first). Idempotent: once the
  discharge visit exists, `changed: false` and nothing is written.

## Data

No migration. One transaction:
1. **Dates (IST):** planning P = today − 20, discharge D = today − 7. With D at −7 every discharge medicine is due
   today (apixaban day 8 of 14, paracetamol day 8 of 10), the 2-week follow-up is inside the home's 7-day window,
   CH-14's 15-day PM-JAY note shows, and "since last visit" (from the discharge confirm) holds any check-in made
   today, whatever the hour.
2. **Move:** her confirmed Banyan Tree visits dated after P go to P: `visit_date`, a free token from 501, and
   `arrived_at`, `started_at`, `confirmed_at`, `consent_json.at` and segment times shifted by whole days.
   Their own audit events are left as they happened.
3. **Planning visit** `v-meenakshi-tkr-plan` at P, only if no confirmed Banyan Tree visit plans a TKR
   (`plannedProcedures`): X-ray KL IV in the findings, "Primary osteoarthritis of the right knee, severe (KL grade
   IV)", advice "Right total knee replacement" and "Physiotherapy before surgery", follow-up for the surgery
   date; six Tamil–English lines.
4. **Discharge visit** `v-meenakshi-discharge` at D: "Discharge after right total knee replacement"; final
   diagnosis "Status post right total knee replacement"; the contracts.md Rx (apixaban 2.5 mg 1-0-1 × 14 d,
   paracetamol 650 mg 1-1-1 after food × 10 d, pantoprazole 40 mg 1-0-0 before food × 14 d, calcium + vitamin
   D3 0-1-0 × 30 d, tramadol 50 mg SOS, amlodipine 5 mg OD and metformin 500 mg BD continued); advice
   physiotherapy with a walker, watch for calf swelling or breathlessness; follow-up in 2 weeks. Apixaban is
   not in the formulary: the note carries Dr Vikram's "keep as said" override.
5. Each visit added or moved gets an audit event `demo_time_skip` `{ label, kind, made, from? }`, actor
   `demo`. Both added visits: tokens from 501, consent in Tamil, transcript source `scripted`.

## UI and states

The box (`section.card`, after the home tiles): heading "Demo steps" with a Demo chip, a line saying the buttons
change demo data only. **After surgery** (her profile only): idle → working (disabled) → done ("Demo: time
skipped to after surgery", planning and discharge dates) or the error's message. Hosted, it asks for the demo
admin code first. **Set the demo clock to 8 PM**: writes `20:00` to the home clock's session key and redraws
home, which says the due doses. **Runbook**: link to the runbook on GitHub (new tab). Native buttons; the
status line is `aria-live`.

## Error handling and fallbacks

| Failure | Detection | User sees | Recovery |
|---|---|---|---|
| Demo data missing | patient, hospital or doctor row absent | "Reset the demo data first." | Reset |
| Hosted, no code | 403 `admin_only` | The server's message | Ask the team |
| Network | `ApiErr` | The message; button enabled again | Tap again |

## Security and privacy

Demo-mode routes only; hosted, the reset's admin code. The request log keeps the route only. Visit ids are
demo data and already open to staff pages (BUG-085).

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | Seed visits keep their own day with tokens from 501 (BUG-127) | `server/demo-journey.test.ts` |
| API | Step: adds both visits; moves a live consult; idempotent; 404 / 403 / 409; label in status | `server/demo-journey.test.ts` |
| API | Start state, beats 1–10 in order, revoke → 403, Hindi tour (dropped on 11 Dec, A9) | `server/journey.test.ts` |
| Unit | Every key of every dictionary in 7 languages; every key the app names exists | `src/me/strings.test.ts` |
| E2E | Sign-in → Amma → record → visit → instructions → "Did you take it?" by tap | `e2e/patient-today.spec.ts` |
| Manual | The ten beats, zero keys | `specs/quality/knee-journey-runbook.md` |

## Decisions

- **D1 · No second scripted consult.** Scripted mode is wired to the one Hindi script (`runTour` in
  `src/consult/main.ts`, exact match in `scriptedFor`). Beat 4 runs in Rules mode from dictated English: "Right
  total knee replacement under PM-JAY. Physiotherapy before surgery. Review after 2 weeks." gives two advice
  items and a follow-up, no Rx row, so confirm is not blocked.
- **D2 · Time skip by dates**, not a server clock: every feature keeps reading real today.
- **D3 · Label without a schema change.** A per-visit chip in her timeline needs a `TimelineEntry` field in
  CH-09's record.ts: a gap for the redesign. The Demo chip already marks each Banyan Tree visit.
- **D4 · Strings.** `shared/i18n/t.ts` is not ours: the box uses its own `createT` on the `journey`
  dictionary; registering it in `DICTIONARIES` is a two-line diff in the report.
- **D5 · Beat 7: who replies (settled in Phase B, by test).** CH-12 forwards a treatment question to the latest
  visit whose prescription or advice names the medicine. Before After surgery, "Can I take my old pain tablet?"
  goes to Dr Ananya Rao, who stopped the diclofenac. After it, the discharge (paracetamol, tramadol) is the
  latest such visit, so the same question goes to **Dr Vikram**, with her GP's "stop the diclofenac" quoted
  first: platform.md's beat 7 as written. The demo and the runbook use it; "Can I stop the blood thinner?" also
  goes to Dr Vikram (the apixaban row) and is the runbook's alternative. Both are pinned in
  `server/demo-journey.test.ts`; the journey test replies to the first.

## Docs touched (exact docs/system.md additions)

- **§2 layout:** `shared/demo/` + `knee-journey.ts (the After surgery visits, dates, label)`; `server/db/` +
  `seed-journey.ts (journey start state + After surgery)`; `server/routes/` + `demo-journey.ts`; root +
  `playwright.config.ts` and `e2e/patient-today.spec.ts (one browser path, npm run test:e2e)`; scripts table +
  `test:e2e`.
- **§4 API:** `GET /api/demo/journey` → `JourneyStatus` (demo only); `POST /api/demo/journey/after-surgery` →
  status + `changed`; hosted needs `x-demo-admin`; idempotent.
- **§4.1 errors:** `admin_only` (403) and `demo_patient_missing` (409) also come from After surgery.
- **§8 tests:** `npm run test:e2e` (Playwright, Chromium, own server on `E2E_PORT`, default 8126, its own data
  folder reset by the spec, zero keys; not in `npm test`).
- Plus the folded facts of CH-09 to CH-15 (and CH-12 in Phase B) from their own docs-touched sections, and
  CH-12's voice path in docs/voice-flows.md §13 (a section for the patient app).
