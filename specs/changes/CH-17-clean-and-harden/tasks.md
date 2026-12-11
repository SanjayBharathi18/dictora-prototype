---
change: CH-17
title: Clean and harden — Tasks
---

# CH-17 · Clean and harden — Tasks

Rules: one task = one or more commits (`chore(CH-17.Tn): …`, `refactor(CH-17.Tn): …`). Waves as in design.md.

- [x] **T1 — Decisions and spec** · integrator
  - A9–A11 in platform-discovery.md §5; this folder; status board row.
  - Satisfies: —
- [x] **T2 — Remove the judge tour and the reset button** · wave 1, tour builder
  - Satisfies: R1.1–R1.3, R2.1, R2.2, R3.1, R5.4
- [x] **T3 — Lint, dead-code check, CI and repo files** ∥ · wave 1, tooling builder
  - Satisfies: R4.1, R4.2, R5.1–R5.3
- [x] **T4 — Merge wave 1, full gate** · integrator
- [x] **T5 — Consult flow e2e spec, then split the consult page** · wave 2, consult builder
  - Satisfies: R4.4, R4.5
- [x] **T6 — Other splits, one helper per fact, server test kit** ∥ · wave 2, modules builder
  - Satisfies: R4.3, R4.4
- [x] **T7 — Merge wave 2; docs; final gate (production-like start, journey by curl, Playwright)** · integrator
  - Satisfies: R4.5, R6.1

## Coverage check
| Requirement | Tasks |
|---|---|
| R1.1–R1.3, R2.1–R2.2, R3.1 | T2 |
| R4.1, R4.2 | T3 (wave 2 fixes its own files) |
| R4.3 | T6 |
| R4.4 | T5, T6 |
| R4.5 | T5, T7 |
| R5.1–R5.3 | T3 |
| R5.4 | T2 |
| R6.1 | T7 |

## Log
- 2026-12-11 — T1 done: decisions A9–A11 and this spec.
- 2026-12-11 — T2 done (`chore/ch17-tour`, merged `91e3be8`): the judge tour, its coach marks, the scripted Hindi
  consultation, `/api/demo/tour` and the Reset button are gone; the Round 2 build prompts and CH-06 removed; docs and
  specs describe the knee case as the demo story. BUG-129 (a time-of-day test) fixed on the way (`e1e6b0c`).
- 2026-12-11 — T3 done (`chore/ch17-tooling`, merged `ca0aa75`): ESLint 10 + typescript-eslint, knip, CI (gate and
  e2e jobs), LICENSE, CONTRIBUTING, SECURITY, PR template, `.editorconfig`, `.nvmrc`; 135 exports un-exported, 18
  unused declarations and two dead files removed; the juror probe is now `scripts/safety-probe.ts`; `npm audit`: no
  advisories.
- 2026-12-11 — T4 done: wave 1 merged; check, lint, test (713), format, secrets, build and e2e (2) pass; knip lists
  six leftovers, owned by wave 2.
- 2026-12-11 — T5 done (`refactor/ch17-consult`, merged `f9f4cc1`): `e2e/consult.spec.ts` (consent by tap, Wispr Flow
  dictation, read-back, confirm, patient sheet) written first and green before and after; `src/consult/main.ts` went
  from 1,793 lines to 163 lines of wiring, and the logic is in one module per concern (`src/consult/*.ts`, `views/`).
- 2026-12-11 — T6 done (`refactor/ch17-modules`, merged `665aa96`): the scripted LLM mode removed (`LLM_MODE=scripted`
  is read as rules, with a warning); one helper per fact (item label, IST days, regex helpers, the profile guard and
  `?lang=`, the source-label chip, the demo's confirmed notes); the server test kit `server/test/kit.ts`; the cover,
  nearby, record-sources and patient word-list splits. BUG-130 fixed on the way (`9982df9`).
- 2026-12-11 — T7 done: wave 2 merged; BUG-131 (one chip table on the doctor side) and the docs (`9547cf5`); the
  Docker build leaves out `server/test/` (`31a51d3`); the test strategy's baseline brought up to date. Final gate on
  the merged branch: check, lint, knip, test (747), format, secrets, build and e2e (3) pass; a production-like start
  (prod dependencies only, no test files, zero keys) passes the knee journey by curl, 35/35, with a clean log (no
  errors, phone numbers or Tamil/Hindi text; access ids masked).
