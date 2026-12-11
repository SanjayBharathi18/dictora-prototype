---
change: CH-16
title: The knee journey — Tasks
---

# CH-16 · The knee journey — Tasks

Rules: one task = one commit (`feat(CH-16.T<n>): …`), in order. Each commit passes `npm run check`, `npm test`
and `npm run format:check`. Phase A runs without CH-12; Phase B starts after `git merge feat/platform`.

## Phase A

- [ ] **T1 — Requirements, design, tasks** (`docs(CH-16)`)
- [ ] **T2 — BUG-127: seeded visits with a token from 501 start on their own day** (`fix(BUG-127)`)
  - Files: `server/db/seed-helpers.ts`, `server/demo-journey.test.ts`, `specs/discovery/bug-backlog.md`.
  - Satisfies: R2.1, R2.2
- [ ] **T3 — Journey seed, After surgery step, routes**
  - Files: `shared/demo/knee-journey.ts`, `server/db/seed-journey.ts`, `server/routes/demo-journey.ts`,
    `server/db/seed.ts`, `server/app.ts`, `server/demo-journey.test.ts`.
  - Done when: after a reset nothing is at Banyan Tree; the step adds or moves the visits, labels them, is
    idempotent, and answers 404 / 403 / 409 as the reset does.
  - Satisfies: R1.1, R1.2, R2.1–R2.7, R7.1
- [ ] **T4 — Demo steps box and its strings**
  - Files: `src/me/views/demo-steps.ts`, `src/me/views/home.ts` (one line), `shared/i18n/ui/journey.ts`,
    `src/me/strings.test.ts`.
  - Satisfies: R3.1–R3.4, R6.3
- [ ] **T5 — The journey as one API test** (beats 1–6 and 9 real; 7, 8 and 10 as `test.todo` until Phase B)
  - Files: `server/journey.test.ts`.
  - Satisfies: R4.1
- [ ] **T6 — One browser path with Playwright** (time-boxed 45 min)
  - Files: `package.json`, `package-lock.json`, `playwright.config.ts`, `e2e/patient-today.spec.ts`.
  - Satisfies: R5.1
- [ ] **T7 — Runbook draft**
  - Files: `specs/quality/knee-journey-runbook.md`.
  - Satisfies: R6.1
- [ ] **T8 — Fold the docs of CH-09 to CH-11 and CH-13 to CH-15** (`docs(CH-16)`)
  - Files: `docs/{system,screens,demo,ai-pipeline}.md`, `README.md`, `.env.example`,
    `specs/discovery/codebase-map.md`, `specs/README.md`.
  - Satisfies: R6.2

## Phase B (after CH-12 is merged)

- [ ] **T9 — Merge feat/platform; beats 7, 8 and 10 for real**
  - Files: `server/journey.test.ts`.
  - Satisfies: R4.1, R4.2
- [ ] **T10 — "Shared record" link in the doctor shell; replies chip on her home**
  - Files: `src/lib/shell.ts`, `src/me/views/demo-steps.ts` or `home.ts`.
  - Satisfies: R6.1
- [ ] **T11 — Fold CH-12's docs; final runbook** (`docs(CH-16)`)
  - Satisfies: R6.1, R6.2
- [ ] **T12 — Final gate**: `check`, `test`, `format:check`, `secrets:check`; a production-like start
  (production packages only, fresh `DATA_DIR`) and the journey by curl.
  - Satisfies: R7.1

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1–R1.2 | T3 |
| R2.1–R2.7 | T2, T3 |
| R3.1–R3.4 | T4 |
| R4.1–R4.2 | T5, T9 |
| R5.1 | T6 |
| R6.1 | T7, T10, T11 |
| R6.2 | T8, T11 |
| R6.3 | T4 |
| R7.1 | T3, T12 |

## Log
