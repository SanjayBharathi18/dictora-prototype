---
title: AGENTS
purpose: Rules for every coding agent (Claude Code, Cursor, Codex) working in this repo, and the map of the context files.
read-when: Always, before any task.
owns: hard rules, stack, context map, definition of done
---

# AGENTS — Dictora harness

Dictora is a **voice-first, patient-first health platform** for India, built for the
Scaler × Wispr Flow hackathon "India Runs on Voice" (Healthcare track). Round 2 shipped a
**voice scribe for OPD doctors**; from 10 Dec 2026 that scribe is the input to a record the patient owns,
which follows her to the next doctor and talks to her in her language
([ADR-007](specs/adr/ADR-007-patient-first-platform.md)). We are a finalist; the finale (13 Dec 2026) asks
us to "turn it into a finished product". The platform is defined in
[specs/product/platform.md](specs/product/platform.md); finale scope and order are in
[specs/product/finale-prd.md](specs/product/finale-prd.md).
Judges must be able to open a live link and see the whole flow in about 3 minutes.

Read this file first. Then read only the files that the task needs.

**This is a brownfield, spec-driven repo ([ADR-005](specs/adr/ADR-005-spec-driven-brownfield-workflow.md)).**
`docs/` describes what is true **now**. Every new feature, bug fix or enhancement starts as a
change folder in `specs/changes/` (requirements → design → tasks) and must obey
[specs/constitution.md](specs/constitution.md). When a change ships, fold its facts into `docs/`.
Start at [specs/README.md](specs/README.md).

## Context map

A fact lives in one file. Other files point to it. When two files disagree, the
file that **owns** the fact wins, and you fix the other file.

| Task | Read |
|---|---|
| Hackathon rules, dates, submission items, how judges review | [docs/brief.md](docs/brief.md) |
| Problem, users, impact, pilot metrics, risks | [docs/problem.md](docs/problem.md) |
| Product concept, glossary, personas, scope tiers, product rules | [docs/concept.md](docs/concept.md) |
| **Voice flows**: every voice interaction, command grammar, state machines, read-back | [docs/voice-flows.md](docs/voice-flows.md) |
| Job of Wispr Flow, Docker and the LLM; how they connect | [docs/integration.md](docs/integration.md) |
| Architecture, folders, data model, API, env vars, logging | [docs/system.md](docs/system.md) |
| LLM stages, JSON contracts, extraction rules, rule-based fallbacks | [docs/ai-pipeline.md](docs/ai-pipeline.md) |
| Runtime LLM system prompts (loaded by the server) | [prompts/runtime/](prompts/runtime/) |
| Design system: palette, type, spacing, components, motion | [docs/design.md](docs/design.md) |
| Screen-by-screen spec and wireframes | [docs/screens.md](docs/screens.md) |
| Printed and shared documents (Rx, lab slip, nursing sheet, patient sheet) | [docs/documents.md](docs/documents.md) |
| Build order, tiers, acceptance tests | [docs/plan.md](docs/plan.md) |
| Seed patients, the sample consultation, the demo story (the knee journey), video plan, deck outline | [docs/demo.md](docs/demo.md) |
| Set up Wispr Flow (humans) | [guides/wispr-flow-setup.md](guides/wispr-flow-setup.md) |
| Set up Docker, run locally, deploy the live link (humans) | [guides/docker-setup.md](guides/docker-setup.md) |
| Prerequisites and accounts checklist (humans) | [guides/setup-checklist.md](guides/setup-checklist.md) |
| **Spec workflow**: how changes, bugs and enhancements flow; IDs; status board | [specs/README.md](specs/README.md) |
| Non-negotiable principles every change must satisfy (C1–C21) and the PR gate | [specs/constitution.md](specs/constitution.md) |
| Finale strategy, scope (MoSCoW), roles and day plan | [specs/product/](specs/product/) |
| As-is state of the code, gaps, known bugs, risks | [specs/discovery/](specs/discovery/) |
| Where code lives; which file to open for a given change; where new modules go | [specs/discovery/codebase-map.md](specs/discovery/codebase-map.md) |
| What to build first when time is short (minimum winning set, cut order) | [specs/discovery/gap-analysis.md](specs/discovery/gap-analysis.md) §4 |
| A change you are building: its requirements, design and tasks | `specs/changes/CH-nn-*/` |
| Architecture decisions (why, alternatives, status) | [specs/adr/](specs/adr/) |
| Test levels, voice test matrix, clean-clone gate, demo runbook | [specs/quality/](specs/quality/) |
| Templates for a new change, bug report, enhancement or ADR | [specs/templates/](specs/templates/) |

## Hard rules (never break)

1. **Doctor is the author.** Dictora records and formats. It **never suggests** a
   diagnosis, a medicine, a dose, a test or a treatment that the doctor did not say.
   The LLM prompts forbid it, and the server drops any item that has no `source_text`.
2. **Nothing is final until the doctor confirms.** Every AI-filled value is a
   *draft* (violet "AI draft" marker) until the doctor confirms the note.
3. **Every medicine is read back.** Before confirm, each prescription row is read
   aloud (or shown for a tap) and the doctor says "yes" / "haan" or corrects it.
   A row with a missing dose, frequency or duration blocks confirm until it is fixed
   or the doctor explicitly accepts it ("as directed").
4. **Show the banner** on every clinical screen and printout:
   "Doctor-verified record. AI-assisted transcription."
5. **Consent first.** A consultation cannot start recording until patient consent is
   captured (spoken "yes" in the patient's language, or a tap by the doctor).
6. **Wispr Flow does real work** (see [docs/integration.md](docs/integration.md)). Every
   dictation field accepts Wispr Flow text. Do not hide or remove that path.
7. **The app must run with zero API keys.** With no keys (no `.env`, or
   keys that fail) it uses the rule-based parsers and the browser mic, and shows the
   "Demo data" / "Rules mode" / "Browser mic" badges.
   Never show scripted or rule output as live AI output.
8. **Docker first.** `docker compose up --build` must start the full app on
   `http://localhost:8080` after every merged change.
9. **No secrets in git, logs or the browser.** Keys are used on the server only and come from
   `.env` or the host's variables. No key lives in git: `npm run secrets:check` must pass. The
   Round 2 shared speech key (`server/builtin-keys.ts`) was removed (BUG-001,
   [ADR-001](specs/adr/ADR-001-remove-committed-speech-key.md)); it is still in old history, so the
   owner must revoke it at the provider.
10. **Credit and disclose.** Keep third-party licence notices. The README has a
    "How we used AI" section.
11. **The patient side has its own rules** (C15–C21 in [specs/constitution.md](specs/constitution.md)):
    every answer has a source; treatment questions go to the doctor; emergencies are rules-first; the
    patient controls sharing; provenance is always visible; others' cases are shown only de-identified and
    consented; cover answers are indicative, sourced and handed to a desk.

## Stack (fixed; change only before the build starts)

Same technology choices as the team's previous project. **Do not copy its look.**
The look is defined in [docs/design.md](docs/design.md).

| Layer | Choice | Notes |
|---|---|---|
| Frontend | Vite 8 + TypeScript (strict), **no UI framework** | Multi-page app: one folder per page under `src/`, each with `index.html` + `main.ts` |
| Backend | Node.js ≥ 22.18 running `.ts` directly + **Hono** (`@hono/node-server`) | One service. Serves `dist/`, the API, and the LLM calls |
| Validation | **zod** v4 | One schema per shape, in `shared/` |
| Storage | SQLite via **better-sqlite3** | File in `DATA_DIR` (Docker volume `/data`). Re-seeded demo data on empty DB |
| LLM | Google Gemini via REST (`fetch`, no SDK) | Model from `LLM_MODEL` (default `gemini-3.5-flash-lite`) + `LLM_FALLBACK_MODELS`. Fallback: rule-based parsers |
| Voice in | Cloud Indian-language speech service (in-app mic, server-side key) · **Wispr Flow** desktop dictation into every box · Web Speech API (fallback) | `src/voice/cloud.ts` → `/api/speech/transcribe`; see [docs/integration.md](docs/integration.md) |
| Voice out | Cloud text-to-speech for the patient's language · browser `speechSynthesis` fallback, behind `speak()` | `/api/speech/speak` |
| Tests | `node --test` for units and API tests, Playwright for the browser paths (`npm run test:e2e`) | CI: `.github/workflows/ci.yml` |
| Lint | ESLint 10 flat config with typescript-eslint (`npm run lint`); knip for unused files, exports and dependencies (`npm run knip`) | |
| Format | Prettier defaults | |
| Container | Multi-stage `Dockerfile` + `docker-compose.yml` | Port 8080, volume `/data` |

## Code rules

1. Each page's `main.ts` only wires modules together. Logic lives in modules
   (one concern per file, one folder per feature). Factories with closures, no classes.
2. Validate every external input at the boundary with zod: request bodies, LLM
   output, Wispr Flow text, local storage.
3. Pure functions for parsing (vitals, prescription lines, commands). Each has a
   `*.test.ts` with the examples from [docs/ai-pipeline.md](docs/ai-pipeline.md).
4. Every outbound call has a timeout (LLM: 20 s) and an `AbortSignal`. On failure,
   fall back to the rule-based parser and show "Rules mode" on that section.
5. Save drafts optimistically (debounced 800 ms). Never block the microphone on the network.
6. Semantic HTML and native elements (`<dialog>`, `<details>`, `<form>`, `<table>`).
   Every control has an accessible name and works with the keyboard.
7. No sound or speech output while a microphone is open. Stop mic tracks when recording ends.
8. Use CSS custom properties from [docs/design.md](docs/design.md) only. No raw hex in components.
9. One JSON log line per request with `requestId`, route, status, latency, `llmMode`.

## Definition of done (each work item)

- [ ] Works in Chrome/Edge on a 1280×800 laptop and a 1024×768 tablet (landscape).
- [ ] Works through `docker compose up --build` on a clean machine.
- [ ] Works with **no API keys** (demo/rules path) and with keys (live path).
- [ ] `npm run check` (tsc), `npm run lint`, `npm run knip`, `npm test`, `npm run format:check` and
      `npm run secrets:check` pass (CI runs them, plus `npm run build` and `npm run test:e2e`, on every push).
- [ ] The knee journey ([docs/demo.md](docs/demo.md) §3) still runs end to end: `server/journey.test.ts` passes.
- [ ] Docs updated if a fact changed (in the file that owns it).

## Workflow

1. Build in the order of the status board in [specs/README.md](specs/README.md) (Must before
   Should before Could). Do not build what no change folder lists. [docs/plan.md](docs/plan.md)
   records the Round 2 build (M0–M6).
2. Work one task at a time from a change's `tasks.md`. Write the failing test first for bugs.
   Tick the task and note the commit when done.
3. Small commits, Conventional Commit messages with the spec ID:
   `feat(CH-02.T5): …`, `fix(BUG-004): …`, `docs(CH-01): …`.
4. Found a bug? Add it to [specs/discovery/bug-backlog.md](specs/discovery/bug-backlog.md) using
   [the template](specs/templates/bug-report.md) before you fix it.
5. Shell on the team's machines is Windows PowerShell; scripts in `package.json`
   must be cross-platform (no bash-only syntax).
6. Give a reason in the commit message for each new dependency. Prefer the platform.
