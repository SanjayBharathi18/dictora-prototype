---
change: CH-08
title: End-to-end regression — Playwright judge tour, intake and interpreter smoke
status: Proposed
priority: Should
owner: R3
depends-on: []
constitution: [C7, C13, C14]
---

# CH-08 · End-to-end regression — Requirements

## Why
Three people will change the consult flow quickly for four days. The judge tour is the demo's safety
net (C14) and it has no automated test (Playwright was planned in [docs/plan.md](../../../docs/plan.md) M5
but not built). One command must tell us "the demo still works".

## Requirements (EARS)

### CH-08.R1 Harness
- **R1.1** THE repo SHALL include Playwright (Chromium) as a dev dependency and `npm run e2e`, which builds the
  app, starts the server on a free port with `DEMO_MODE=on`, `LLM_MODE=scripted`, **no keys** and a temp
  `DATA_DIR`, runs the suite, and stops the server.
- **R1.2** THE microphone SHALL be faked with Chromium flags (`--use-fake-ui-for-media-stream`,
  `--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture=<wav>`), and cloud speech routes SHALL
  be mocked at the network layer (`page.route`) so no external service is called.
- **R1.3** THE suite SHALL finish in ≤ 3 minutes on a laptop and be cross-platform (Windows PowerShell + macOS).

### CH-08.R2 Tests
- **R2.1 Judge tour (Hindi and Tamil):** completes; asserts Cetirizine amber flag, amoxicillin red allergy flag,
  read-back states, confirm, Send tab shows patient-language instructions, the A5 print page contains the
  drug names in capitals, no console errors.
- **R2.2 Zero-key boot:** home shows "Rules mode" and "Browser mic" badges; `/readyz` 200.
- **R2.3 Intake (after CH-02):** open `/intake/?c=…` with mocked transcription → consent → 5 answers → submit →
  queue row shows "Intake ✓" → consult Q&A shows the intake card.
- **R2.4 Interpreter (after CH-03):** toggle on, one doctor turn (mocked `/api/speech/interpret`) and one patient
  turn render with speakers and the back-translation line.
- **R2.5 Confirm gate:** API-level test already exists; add a UI check that Confirm is disabled with a missing
  dose and enabled after a voice fix.

### CH-08.R3 (Could) CI
- **R3.1** A GitHub Actions workflow SHALL run `check`, `test`, `format:check` and `e2e` on pushes to `main` and on PRs.
