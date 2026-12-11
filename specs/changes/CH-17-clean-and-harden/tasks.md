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
- [ ] **T5 — Consult flow e2e spec, then split the consult page** · wave 2, consult builder
  - Satisfies: R4.4, R4.5
- [ ] **T6 — Other splits, one helper per fact, server test kit** ∥ · wave 2, modules builder
  - Satisfies: R4.3, R4.4
- [ ] **T7 — Merge wave 2; docs; final gate (production-like start, journey by curl, Playwright)** · integrator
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
