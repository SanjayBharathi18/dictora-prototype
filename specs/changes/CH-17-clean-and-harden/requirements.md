---
change: CH-17
title: Clean and harden — Requirements
---

# CH-17 · Clean and harden — Requirements

**Why.** Before the redesign, the code base should read like an established product: no hackathon-only
machinery, no dead code or duplicate helpers, a linter, a dead-code check, CI and the usual repo files. Decisions
A9–A11 in [platform-discovery.md §5](../../product/platform-discovery.md). Order after this change: design →
build the design → end-to-end testing.

**Behaviour stays the same** except for what R1 and R2 remove.

## R1 · The judge tour is gone, and so is the idea behind it (A9)
- **R1.1** No page shall offer a judge tour, a guided tour or coach marks, or play the scripted Hindi
  consultation.
- **R1.2** The server shall not serve `POST /api/demo/tour`. Code that existed only for the tour shall be removed.
- **R1.3** The docs, specs, AGENTS.md and README shall not describe a judge tour or guided tour as part of the
  product. The demo story is the knee case: [the runbook](../../quality/knee-journey-runbook.md) and the video.

## R2 · No reset button (A9)
- **R2.1** No page shall show "Reset demo data".
- **R2.2** A reset shall stay available as `npm run seed` (the CLI) and as the admin-only `POST /api/demo/reset`,
  which the tests and operations use.

## R3 · Starting data (A10)
- **R3.1** The knee case (Meenakshi, Karthik, Dr Vikram and her records) and the Round 2 doctor queue stay as
  built-in starting data, labelled as demo (C9). The Demo steps box stays.

## R4 · Code hygiene (A11)
- **R4.1** `npm run lint` (ESLint with typescript-eslint) shall pass with no errors.
- **R4.2** `npm run knip` shall report no unused files, exports or dependencies. Each deliberate exception is
  explained in its config.
- **R4.3** Each fact shall have one helper: record-item labels and "summarised", and the server test harness.
- **R4.4** Where a module mixes concerns, it shall be split into cohesive modules: the consult page and its
  renderer, the cover view, the record-sources route and the nearby view. Data files (dictionaries, rule tables)
  may stay long.
- **R4.5** All tests shall pass before and after each refactor: unit, API, `server/journey.test.ts` and the
  Playwright specs. A Playwright spec shall cover the doctor's consult flow before that page is split.

## R5 · SDLC (A11)
- **R5.1** CI (GitHub Actions) shall run check, lint, knip, test, format:check, secrets:check and build on every
  push and pull request, and the Playwright specs in a separate job.
- **R5.2** The repo shall have LICENSE (MIT), CONTRIBUTING.md, SECURITY.md, a pull-request template,
  `.editorconfig` and `.nvmrc`.
- **R5.3** `npm audit --omit=dev` shall report no high or critical advisory, or each one shall be written down.
- **R5.4** Files that no longer describe the product shall be removed: the Round 2 kick-off build prompts, and the
  CH-06 stage-demo change, which is dropped.

## R6 · Docs
- **R6.1** `docs/` and `specs/discovery/codebase-map.md` shall describe the code as it is after the clean-up:
  layout, scripts and modules.
