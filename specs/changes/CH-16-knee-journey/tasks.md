---
change: CH-16
title: The knee journey — Tasks
---

# CH-16 · The knee journey — Tasks

Rules: one task = one commit (`feat(CH-16.T<n>): …`), in order. Each commit passes `npm run check`, `npm test`
and `npm run format:check`. Phase A runs without CH-12; Phase B starts after `git merge feat/platform`.

## Phase A

- [x] **T1 — Requirements, design, tasks** (`docs(CH-16)`)
- [x] **T2 — BUG-127: seeded visits with a token from 501 start on their own day** (`fix(BUG-127)`)
  - Files: `server/db/seed-helpers.ts`, `server/demo-journey.test.ts`, `specs/discovery/bug-backlog.md`.
  - Satisfies: R2.1, R2.2
- [x] **T3 — Journey seed, After surgery step, routes**
  - Files: `shared/demo/knee-journey.ts`, `server/db/seed-journey.ts`, `server/routes/demo-journey.ts`,
    `server/db/seed.ts`, `server/app.ts`, `server/demo-journey.test.ts`.
  - Done when: after a reset nothing is at Banyan Tree; the step adds or moves the visits, labels them, is
    idempotent, and answers 404 / 403 / 409 as the reset does.
  - Satisfies: R1.1, R1.2, R2.1–R2.7, R7.1
- [x] **T4 — Demo steps box and its strings**
  - Files: `src/me/views/demo-steps.ts`, `src/me/views/home.ts` (one line), `shared/i18n/ui/journey.ts`,
    `src/me/strings.test.ts`.
  - Satisfies: R3.1–R3.4, R6.3
- [x] **T5 — The journey as one API test** (beats 1–6 and 9 real; 7, 8 and 10 as `test.todo` until Phase B)
  - Files: `server/journey.test.ts`.
  - Satisfies: R4.1
- [x] **T6 — One browser path with Playwright** (time-boxed 45 min)
  - Files: `package.json`, `package-lock.json`, `playwright.config.ts`, `e2e/patient-today.spec.ts`.
  - Satisfies: R5.1
- [x] **T7 — Runbook draft**
  - Files: `specs/quality/knee-journey-runbook.md`.
  - Satisfies: R6.1
- [x] **T8 — Fold the docs of CH-09 to CH-11 and CH-13 to CH-15** (`docs(CH-16)`)
  - Files: `docs/{system,screens,demo,ai-pipeline}.md`, `README.md`, `.env.example` (nothing to fold:
    CH-15 already added `P5_PATIENT_VIEW`), `specs/discovery/codebase-map.md`, `specs/README.md`.
  - Satisfies: R6.2

## Phase B (after CH-12 is merged)

- [x] **T9 — Merge feat/platform; beats 7, 8 and 10 for real**
  - Files: `server/journey.test.ts`, `server/demo-journey.test.ts` (who gets a forward), `src/me/strings.test.ts`
    (the talk view's `tp()` keys).
  - Satisfies: R4.1, R4.2
- [x] **T10 — "Shared record" link in the doctor shell; replies chip on her home**
  - Files: `src/lib/shell.ts`, `src/me/views/replies-chip.ts`, `src/me/views/home.ts` (one line);
    BUG-128: `src/styles/components.css`, `e2e/doctor-header.spec.ts`, `specs/discovery/bug-backlog.md`.
  - Satisfies: R6.1
- [x] **T11 — Fold CH-12's docs; final runbook** (`docs(CH-16)`)
  - Satisfies: R6.1, R6.2
- [x] **T12 — Final gate**: `check`, `test`, `format:check`, `secrets:check`; a production-like start
  (production packages only, fresh `DATA_DIR`) and the journey by curl. (`docs(CH-16)`)
  - Files: this file, `specs/README.md`.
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

- 2026-12-11 · T1 `7740f21` · requirements, design and tasks.
- 2026-12-11 · T2 `c79a913` · BUG-127: a past seeded visit starts at 09:30 + (token mod 60) × 8 min.
- 2026-12-11 · T3 `904f194` · journey seed (runs last) and `POST /api/demo/journey/after-surgery`.
- 2026-12-11 · T4 `ef80edd` · the Demo steps box; `journey.*` strings in 7 languages; strings test over every
  dictionary.
- 2026-12-11 · T5 `7c6a2c4` · `server/journey.test.ts`: beats 1–6 and 9 real, beats 7 and 10 up to CH-12, then
  revoke and the Hindi tour; 7, 8 and 10's CH-12 parts are `todo`.
- 2026-12-11 · T6 `5049f04` · Playwright 1.66 (dev dependency), one browser path; passed once in Chromium 160
  with the browser's libraries unpacked in user space (runbook §3).
- 2026-12-11 · T7 `2fc405b` · runbook draft.
- 2026-12-11 · T8 `940a270` · docs folded: system.md §2–§8, screens.md §10–§12, demo.md (cast, §3.1, BUG-127),
  ai-pipeline.md §10, README, codebase map, status board.
- 2026-12-11 · merge `b560ca5` · `feat/platform` (CH-12) merged; one conflict, the backlog's last rows (BUG-126, then
  BUG-127). The strings test learnt the talk view's `tp("…")` helper (`p2.` keys).
- 2026-12-11 · T9 `fb0070e` · beats 7, 8 and 10 real: the Tamil blood-thinner question answered from his discharge row;
  "Can I take my old pain tablet?" forwarded to **Dr Vikram** (his discharge prescribes paracetamol and tramadol;
  before After surgery it goes to Dr Ananya), quoting her "stop the diclofenac"; his reply (zero keys: English with
  a note) seen; "What is DVT?" after her yes; "நெஞ்சு வலிக்குது" → 108 and alerts for both doctors; "Better" and her
  questions in his brief. No `todo` left.
- 2026-12-11 · T10 `ab9b7ae` · the doctor header's **Shared record** link (before CH-12's Inbox); "Dr X replied" on her home
  (one chip per doctor with an unseen reply, to `#/talk`). The smoke test found BUG-128 (the demo header wider
  than 1280 px, badges off screen): logged, fixed in CSS, Playwright test; both e2e tests pass.
- 2026-12-11 · T11 `e0232b4` · CH-12 folded: system.md (layout, `thread_message`, the eleven routes, three codes, logging
  and limits), screens.md (`#/talk`, `/inbox/`, the header), voice-flows.md §13 (the patient app), ai-pipeline.md
  (intent, answer, education, emergencies first), demo.md, README, codebase map, status board. Runbook final:
  beats 7, 8 and 10 with exact words, who replies (Dr Vikram), zero keys versus keys. D5 settled.
- 2026-12-11 · T12 · final gate passed on `e0232b4`: `check`, `format:check`, `secrets:check` (531 files) and
  `test` (715 pass, 0 todo). Smoke: `npm run build`, then `npm start` on port 8116 in demo mode with a fresh
  `DATA_DIR` and no `.env`; the journey by curl (36 checks: beats 1–10, revoke, the Hindi tour) passes.
  Production-like start: a temp folder with `server`, `shared`, `prompts/runtime`, `dist` and `package.json`
  (no `*.test.ts`, as `.dockerignore`) and only the production packages, layout kept: `@hono/node-server`,
  `better-sqlite3`, `hono`, `zod` (what `npm ls --omit=dev --all --parseable` lists that it does not flag
  extraneous; this checkout's `node_modules` is shared) and `node-addon-api` (better-sqlite3's dependency in the
  lockfile). `NODE_ENV=production DEMO_MODE=on PORT=8116 node server/main.ts`: Rules mode, Browser mic, Demo data;
  the same 36 checks pass, the three pages load their assets, SIGTERM shuts down cleanly. No dev-only import and
  no missing file. Neither log has a phone number, a code, Tamil text or her words; access ids are masked.
