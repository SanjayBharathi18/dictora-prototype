---
change: CH-15
title: P5 · Patients like this one — Tasks
---

# CH-15 · P5 · Patients like this one — Tasks

Rules: one task = one commit (`feat(CH-15.T<n>): …`), in order. Each commit passes `npm run check`, `npm test`
and `npm run format:check`.

- [x] **T1 — Requirements, design, tasks** (`docs(CH-15)`)
  - Files: `specs/changes/CH-15-patients-like-me/*.md`.
- [x] **T2 — Similarity, masking, explain, pipeline (pure)**
  - Files: `shared/similar/{similarity,masking,explain,match}.ts` (+ tests), `shared/schemas/similar.ts`,
    `shared/i18n/ui/p5.ts` (the phrase strings).
  - Done when: unit tests prove the k-check boundary, every ladder step, hiding, pool-wide masking, banded
    counts, every exclusion, and that phrases use shown fields only.
  - Satisfies: R2.3, R3.1–R3.4, R4.1, R4.2
- [x] **T3 — Her features from her record**
  - Files: `shared/similar/features.ts` (+ test), `server/similar/features.ts`, `server/similar.test.ts` (loader).
  - Done when: KL, HbA1c, BMI, ICD group, side and comorbidities are read with sources; medicines are never read;
    unknown stays unknown; doctors don't get hidden visits or items.
  - Satisfies: R1.1–R1.5, R2.1
- [x] **T4 — Schema and synthetic cohort**
  - Files: `server/db/migrations/p5.ts`, `server/db/seed-p5.ts`, `server/similar.test.ts` (seed tests).
  - Done when: ~150 cases at Banyan Tree, identical on every run, with the stated distributions; reset-safe.
  - Satisfies: R7.1
- [x] **T5 — Service, routes, doctor panel server, `P5_PATIENT_VIEW`**
  - Files: `server/similar/{similar,panel}.ts`, `server/routes/p5-similar.ts`, `server/config.ts`,
    `.env.example`, `server/similar.test.ts`.
  - Done when: API tests pass for notice → ok as Karthik, declined, doctor pending, hidden, summary view, too
    few, other hospital, no consent, no ids/dates/medicines in cases.
  - Satisfies: R2.1, R2.2, R3.2, R5.2–R5.4, R6.1
- [x] **T6 — Patient view `#/similar`**
  - Files: `src/me/views/similar.ts`, `shared/i18n/ui/p5.ts` (view strings).
  - Done when: the notice is spoken and answered by voice or tap; Play speaks Tamil fixed phrases; every state
    renders; smoke-tested on port 8115 as Karthik.
  - Satisfies: R4.1, R4.2, R5.1–R5.3, R6.1
- [x] **T7 — Doctor panel**
  - Files: `src/record/panel-similar.ts`.
  - Done when: the panel renders every status in English with a procedure picker and the labels.
  - Satisfies: R5.1, R5.4, R6.1

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | T3 |
| R2 | T2, T3, T5 |
| R3 | T2, T5 |
| R4 | T2, T6 |
| R5 | T5, T6, T7 |
| R6 | T5, T6, T7 |
| R7 | T4 |

## Log
- 2026-12-11: T1 done. Requirements (R1–R7, EARS), design (pipeline, weights, pool-wide masking ladder, API,
  tables, states, decisions, exact `docs/system.md` additions) and tasks.
- 2026-12-11: T2 done. Bands, weights and score; pool-wide k-check where every shown combination is shown for at
  least 5 cases (a rare case is never shown alone); similar cases picked, scored and explained from shown fields
  only; banded summary counts; phrase strings in 7 languages. 41 unit tests.
- 2026-12-11: T3 done. Her features with sources from profile, confirmed notes and read record items (KL,
  HbA1c, BMI, ICD group, side, diabetes, BP; negation and doubt; never medicines); the loader leaves out what
  she hid for doctors. 13 tests.
- 2026-12-11: T4 done. `outcome_case` and `p5_notice`; 150 synthetic TKR cases at Banyan Tree (10 recent, 7 RA,
  3 sensitive) and 4 at City District, the same every run. Calibrated on Meenakshi: 25 similar at Banyan Tree,
  "18 walked with a stick or better by 6 weeks", some hidden; City District too few. Cases shown pick the best
  of each kind first (match.ts) so the screen isn't eight alike. 6 tests.
- 2026-12-11: T5 done. `createSimilar` (notice, procedure, hospital, pool, audit), the two patient routes (30 a
  minute per client), `similarPanel` for CH-10, `P5_PATIENT_VIEW`. API tests: notice → ok as Karthik, too few
  at City District, bad queries, access, declined, doctor pending/ok/guest/hidden, summary view, eligibility,
  child, rate limit. 10 tests.
- 2026-12-11: T6 done. `#/similar`: demo and de-identified chips on every state; the notice (itemised, spoken,
  answered by voice or tap, auto-opened after a tap; family records her answer); declined with "Change my
  answer"; no operation, no hospital, too few (the reason only, with Play), under 18; ok with the hospital and
  operation and their source, the summary, Play (fixed phrases, then "not advice"), "Play in தமிழ்" for family
  reading in English, up to 8 cases with % similar, like you / different, time since surgery and the progress
  table, her compared details with source labels, "some hidden", "medicines never used", one-tap stop. 57 view
  strings in 7 languages. Play's heading now ends as a sentence. Smoke-tested on 8115 as Karthik: notice → yes →
  25 similar, "18 walked with a stick or better by 6 weeks", 8 cases at Banyan Tree; City District too few; bad
  links 400/404; stop → declined → yes again; nothing of hers in the server log.
- 2026-12-11: T7 done. `renderSimilar`: English panel with the demo and de-identified labels, a line for each
  state without cases (her OK pending, declined, no procedure, guest, too few, under 18), a procedure select
  over the curated list, the summary, each case's shown details with % similar, like her / different, time
  since surgery and progress, her compared details with sources, and Retry on errors. The demo label is now on
  every state in demo mode (server), and the KL grade is typed 0–4 in the schema. 1 test. The route itself is
  CH-10's, so the panel was checked by build and type-check here.
