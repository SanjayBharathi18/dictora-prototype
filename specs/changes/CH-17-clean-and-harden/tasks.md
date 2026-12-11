---
change: CH-17
title: Clean and harden — Tasks
---

# CH-17 · Clean and harden — Tasks

Rules: one task = one or more commits (`chore(CH-17.Tn): …`, `refactor(CH-17.Tn): …`). Waves as in design.md.

- [x] **T1 — Decisions and spec** · integrator
  - A9–A11 in platform-discovery.md §5; this folder; status board row.
  - Satisfies: —
- [ ] **T2 — Remove the judge tour and the reset button** · wave 1, tour builder
  - Satisfies: R1.1–R1.3, R2.1, R2.2, R3.1, R5.4
- [ ] **T3 — Lint, dead-code check, CI and repo files** ∥ · wave 1, tooling builder
  - Satisfies: R4.1, R4.2, R5.1–R5.3
- [ ] **T4 — Merge wave 1, full gate** · integrator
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
