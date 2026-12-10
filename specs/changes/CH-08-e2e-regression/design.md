---
change: CH-08
title: End-to-end regression — Design
docs-touched: [docs/plan.md (M5 acceptance), AGENTS.md (definition of done), specs/quality/test-strategy.md §1]
---

# CH-08 · End-to-end regression — Design

## Overview

Playwright drives the real built app (Hono serving `dist/`) in Chromium.

- **No external calls:** the server starts with no keys, and every cloud speech route is mocked at the browser network layer.
- **One command:** `npm run e2e` builds, starts the server on a free port with a temporary database, runs the suite and stops the server. It works the same on Windows PowerShell and macOS.

```mermaid
sequenceDiagram
  participant N as npm run e2e
  participant PW as Playwright
  participant S as node server/main.ts (temp DATA_DIR, no keys)
  participant B as Chromium (fake mic, autoplay allowed)
  N->>PW: playwright test
  PW->>S: webServer: build + start, wait for /readyz
  PW->>B: launch with fake-media flags
  B->>S: real requests (queue, visits, structure, confirm …)
  B--xS: /api/speech/* intercepted by page.route → canned JSON
  PW->>S: stop on exit
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Dependency | `package.json` devDependency `@playwright/test` | Reason (for the commit message): "e2e safety net for the judge tour (C14)" |
| Scripts | `package.json` | `"e2e": "vite build && playwright test"`; `"e2e:ui": "playwright test --ui"`; `"e2e:install": "playwright install chromium"` |
| Config | `playwright.config.ts` | Chromium only; `workers: 1` (one shared SQLite); `retries: 0` locally, 1 in CI; `webServer` (below); trace on first retry |
| Server env | inside `playwright.config.ts` | `PORT` = a free port picked at config load; `DATA_DIR` = `fs.mkdtempSync(os.tmpdir() + "/dictora-e2e-")`; `DEMO_MODE=on`; `LLM_MODE=scripted`; `USE_BUILTIN_KEYS=off`; `SPEECH_API_KEY=""`; `GEMINI_API_KEY=""`. Passed through `webServer.env`, never through shell syntax (cross-platform) |
| Fake media | `e2e/fixtures/tone-1s.wav` (16 kHz mono, < 40 KB) | Chromium args: `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture=<abs path>`, `--autoplay-policy=no-user-gesture-required` |
| Mocks | `e2e/support/mocks.ts` | `mockCloudSpeech(page, script)` routes `**/api/speech/transcribe`, `/speak`, `/translate` and (after CH-03) `/interpret` to canned responses taken from `shared/demo/*`. `asCloudConfig(page)` rewrites `/api/config` to `sttProvider:"cloud", tts:true`, so intake and interpreter UIs are enabled while the server still has no key |
| Guards | `e2e/support/fixtures.ts` | A Playwright fixture that fails the test on any `pageerror` or `console.error`, and on any request to a non-local host |
| Specs | `e2e/*.spec.ts` | See the test list |

## Test list

| Spec | Covers | Key assertions | Needs |
|---|---|---|---|
| `boot.spec.ts` | R2.2 | `/readyz` 200; header badges "Demo data", "Rules mode" (or "Demo" for scripted) and "Browser mic"; queue shows the seed tokens | — |
| `tour-hindi.spec.ts` | R2.1 | Start → language Hindi → `?tourSpeed=8`. Then: Cetirizine amber flag; amoxicillin red allergy flag; after "delete last" the amoxicillin row is gone **and Cetirizine remains**; read-back states go pending → confirmed; confirm locks the note; Send tab shows Hindi instructions; `/print/?doc=rx` contains the drug names in capitals; Close does **not** restart (URL and storage checked) | CH-06.T4 (before that: run the old tour with `test.slow()`) |
| `tour-tamil.spec.ts` | R2.1 | Same as above for `ta-lakshmi`, plus: intake card, "Add to profile" puts penicillin into the allergies, the interpreter lines carry the "Machine interpretation" label, Tamil instructions | CH-06.T9 (T10 for intake beats) |
| `confirm-gate.spec.ts` | R2.5 | Rx with a missing duration → Confirm does not lock, and the blocking reason is visible (button disabled per docs/design §5, or a blocking toast if CH-04 keeps click-to-check). After a fix by typed dictation ("for 5 days"), confirm succeeds | — |
| `intake.spec.ts` | R2.3 | `/intake/?c=<code>` (code from `POST /api/demo/tour`) → consent → 5 answers (mocked transcribe) → read-back → submit → queue row "Intake ✓" within 10 s → consult intake card shows English and original text | CH-02 |
| `interpreter.spec.ts` | R2.4 | Toggle on → doctor turn (mocked `/interpret`) → turn rendered with speaker "Doctor", Tamil text and back-translation line; a mocked number mismatch shows the amber flag | CH-03 |
| `presenter.spec.ts` | CH-06.R4.3 | At viewport 1280×720 with `?present=1`, `document.documentElement.scrollWidth <= innerWidth` on home, consult, the boards and Send | CH-06.T5 |

Time budget, ≤ 3 minutes total (R1.3):
- tours at `tourSpeed=8` take about 25 s each;
- the other specs take under 10 s each;
- the build takes about 20 s.

## Error handling

| Failure | What the developer sees |
|---|---|
| Server fails to start | `webServer` timeout (60 s) with the server's stderr |
| An unmocked external request | Test fails: "External request blocked: <host>" |
| A console error or page error | Test fails with the message and stack |
| A flaky wait | Use web-first assertions (`expect(locator).toBeVisible()`) only; never `waitForTimeout` except for tour pacing |

## Security and privacy

- No keys are used in e2e. `USE_BUILTIN_KEYS=off` keeps the old committed key out of tests even before CH-01 removes it.
- The temp `DATA_DIR` is deleted in `globalTeardown`.
- Traces and videos may contain demo data only (synthetic). `test-results/` and `playwright-report/` go into `.gitignore`.

## Alternatives considered

- **Cypress.** Its fake-media support is weaker, and Playwright is already named in AGENTS.md.
- **Mocking at the server (a fake speech client).** Rejected for e2e: browser-level `page.route` keeps the server untouched and also exercises the client error handling. Server fakes stay in `server/app.test.ts`.
