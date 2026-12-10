---
change: CH-08
title: End-to-end regression — Tasks
---

# CH-08 · End-to-end regression — Tasks

Rules:
- One task = one commit (`test(CH-08.T<n>): …`).
- T1–T4 can start on 9 Dec. Later tasks follow the features they test.

- [ ] **T1 — Harness** · est. 2.5 h · R3
  - Files:
    - new: `playwright.config.ts`, `e2e/support/fixtures.ts`, `e2e/support/mocks.ts`, `e2e/fixtures/tone-1s.wav`, `e2e/global-teardown.ts`
    - changed: `package.json` (dev dependency + scripts), `.gitignore` (`test-results/`, `playwright-report/`), `.prettierignore` if needed
  - Do: build everything as in [design.md](design.md): free port, temp `DATA_DIR`, no keys, fake-media flags, the guard fixture (console errors, external hosts).
  - Done when:
    - `npm run e2e` runs an empty smoke spec on Windows PowerShell and macOS.
    - The temp folder is removed afterwards.
  - Satisfies: R1.1, R1.2, R1.3 (harness)

- [ ] **T2 — Zero-key boot spec** · est. 0.5 h · R3 · after T1
  - Files: `e2e/boot.spec.ts`
  - Done when: it passes, and it fails if a key is accidentally configured (badge assertion).
  - Satisfies: R2.2

- [ ] **T3 — Confirm-gate UI spec** · est. 1 h · R3 · after T1
  - Files: `e2e/confirm-gate.spec.ts`
  - Done when: it passes against today's behaviour. Agree the expected UI (disabled button vs blocking toast) with R1 before writing it (docs drift D-37).
  - Satisfies: R2.5

- [ ] **T4 — Hindi tour spec** · est. 1.5 h · R3 · after T1 (fast mode after CH-06.T4)
  - Files: `e2e/tour-hindi.spec.ts`
  - Do:
    - Before CH-06.T4 lands, mark it `test.slow()` and run the old tour at real speed. The test still shows the restart bug (FE-01) as `test.fail()` until fixed.
    - After CH-06.T4, run it with `?tourSpeed=8` and remove `test.fail()`.
  - Done when: it passes in ≤ 40 s after CH-06.T4.
  - Satisfies: R2.1 (Hindi)

- [ ] **T5 — Tamil tour spec** · est. 1 h · R3 · after CH-06.T9
  - Files: `e2e/tour-tamil.spec.ts`
  - Satisfies: R2.1 (Tamil)

- [ ] **T6 — Presenter layout spec** · est. 0.5 h · R3 · after CH-06.T5
  - Files: `e2e/presenter.spec.ts`
  - Satisfies: CH-06.R4.3

- [ ] **T7 — Intake spec** · est. 1 h · R3 · after CH-02
  - Files: `e2e/intake.spec.ts`; extend `e2e/support/mocks.ts`
  - Satisfies: R2.3

- [ ] **T8 — Interpreter spec** · est. 1 h · R3 · after the CH-03 go decision (skip if cut)
  - Files: `e2e/interpreter.spec.ts`
  - Satisfies: R2.4

- [ ] **T9 — CI workflow (Could)** · est. 1 h · R2
  - Files: `.github/workflows/ci.yml`
  - Do:
    - Node 22, `npm ci`, `npm run check`, `npm test`, `npm run format:check`.
    - `npx playwright install --with-deps chromium`, then `npm run e2e`.
    - Upload `playwright-report/` on failure.
    - Triggers: push to `main` and pull requests.
  - Done when: a green run on a PR.
  - Satisfies: R3.1

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1–R1.3 | T1 |
| R2.1 | T4, T5 |
| R2.2 | T2 |
| R2.3 | T7 |
| R2.4 | T8 |
| R2.5 | T3 |
| R3.1 | T9 |

## Log
- 2026-12-09: Tasks written.
