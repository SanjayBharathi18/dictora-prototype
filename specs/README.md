---
title: Specs — how we change Dictora
purpose: The spec-driven workflow for taking the Round 2 prototype to the 13 Dec finale and beyond. Index of every spec, its status and its owner.
read-when: Before starting any feature, bug fix or enhancement. Agents: read this after AGENTS.md.
owns: spec workflow, ID scheme, change index and status board
---

# Specs: how we change Dictora

Dictora is a **brownfield** project. A working prototype exists, and [`docs/`](../docs/) describes it. This folder holds the **changes** we make to it.

| Folder | Role | Lifetime |
|---|---|---|
| [`docs/`](../docs/) | **Current truth.** How the system works today. One fact, one owner file (see [AGENTS.md](../AGENTS.md)) | Updated when a change lands |
| `specs/discovery/` | **Baseline.** What we verified on 9 Dec 2026: what works, what is broken, where the code is | Snapshot; refresh after big changes |
| `specs/product/` | **Why and what.** Finale strategy, scope, roadmap, unit economics | Living |
| `specs/changes/CH-xx-*/` | **Deltas.** One folder per change: `requirements.md` → `design.md` → `tasks.md` | Archived after merge |
| `specs/quality/` | Test strategy, demo runbook | Living |
| `specs/adr/` | Architecture decisions (why we chose X over Y) | Permanent |
| `specs/templates/` | Copy these to start a change, bug or ADR | Permanent |
| `specs/_internal/` | Pitch, jury and finale-day plans. **Git-ignored**: never push to the public repo | Private |

## 1. The flow

```
 idea / bug / judge feedback
          │
          ▼
 ┌──────────────────┐   EARS acceptance criteria, linked to the constitution.
 │ requirements.md  │   "WHEN the patient taps Yes THE SYSTEM SHALL …"
 └────────┬─────────┘
          ▼  review: does it serve the finale story? (product/finale-prd.md)
 ┌──────────────────┐   Components, API contracts (zod), data, sequence,
 │    design.md     │   error states, test plan. Points at the docs/ it changes.
 └────────┬─────────┘
          ▼
 ┌──────────────────┐   Small, ordered, checkable tasks. Each names its files,
 │     tasks.md     │   the requirement IDs it satisfies and a "done when".
 └────────┬─────────┘
          ▼  implement one task at a time (agent or human), commit per task
 ┌──────────────────┐   `npm run check && npm test && npm run format:check`,
 │      verify      │   the knee journey still runs, Docker still starts with zero keys
 └────────┬─────────┘
          ▼
 update the owning docs/ file → mark the change "Merged" below → archive
```

Rules:

1. **No code without a task.** A task without a requirement is a smell. A requirement without a task is unfinished planning.
2. **The constitution wins.** If a requirement conflicts with [constitution.md](constitution.md), change the requirement.
3. **Docs follow code.** When a change lands, update the `docs/` file that owns the fact in the same PR (for example, a new route goes in `docs/system.md` §4).
4. **Bugs go through the backlog.** Log every bug in [discovery/bug-backlog.md](discovery/bug-backlog.md) with the [bug template](templates/bug-report.md) fields. Small fixes need no change folder; group them under CH-04.
5. **Enhancements** start as an [enhancement request](templates/enhancement-request.md). If they are accepted, they become a change folder.

## 2. IDs

| Thing | Format | Example | Where |
|---|---|---|---|
| Constitution principle | `C<n>` | `C3` | [constitution.md](constitution.md) |
| Change | `CH-<nn>` | `CH-02` | `changes/CH-02-voice-intake/` |
| Requirement | `CH-<nn>.R<n>` | `CH-02.R3` | `requirements.md` |
| Acceptance criterion | `CH-<nn>.R<n>.<m>` | `CH-02.R3.2` | `requirements.md` |
| Task | `CH-<nn>.T<n>` | `CH-02.T5` | `tasks.md` |
| Bug | `BUG-<nnn>` | `BUG-007` | [bug-backlog.md](discovery/bug-backlog.md) |
| Risk | `RISK-<nn>` | `RISK-03` | [risk-register.md](discovery/risk-register.md) |
| Decision | `ADR-<nnn>` | `ADR-002` | `adr/` |

Commit messages carry the ID: `feat(CH-02.T5): kiosk question audio cache`, `fix(BUG-004): map "subah shaam" to BD`.

## 3. Change index and status board

> **Phase 1, stabilise: done.** Every backlog bug is fixed, committed as `adbf91a` on `fix/stabilise` (10 Dec).
>
> **Phase 2, the patient-first platform** ([ADR-007](adr/ADR-007-patient-first-platform.md), defined in
> [product/platform.md](product/platform.md)):
> - CH-09 to CH-16, built in the order below on `feat/platform`, one commit per task.
> - Nothing is cut (A5). Very basic, testable UI until everything works; the redesign comes after (A4).
> - CH-02, CH-03, CH-05 and CH-07 are parked; CH-08 is retargeted to the knee journey (A8). CH-06, the stage
>   demo and its tour engine, is dropped, with the judge tour (A9). Where a parked or re-scoped change mentions the
>   tour or CH-06, that part is void.
>
> Decision IDs (A5, B1, P4.2, …) refer to [product/platform-discovery.md](product/platform-discovery.md) §5.

The build order and the reasoning are in [product/finale-prd.md](product/finale-prd.md) and [product/platform.md](product/platform.md) §9.

| ID | Change | Priority | Status | Spec | Depends on |
|---|---|---|---|---|---|
| CH-01 | Demo-ready hosting and key hygiene: Live AI on the live link, rotate the committed key, model self-test, usage budgets, demo status | **Must** | In progress: T1, T4, T6, T8, T10 done; T2 needs the owner's push protection; T0 (keys), T3, T5, T7, T9 open | [req](changes/CH-01-demo-ready-hosting/requirements.md) · [design](changes/CH-01-demo-ready-hosting/design.md) · [tasks](changes/CH-01-demo-ready-hosting/tasks.md) | — (T0 is manual) |
| CH-02 | Voice intake on the patient's own phone, in their language, shown to the doctor in English | Could | **Parked** (A8) | [req](changes/CH-02-voice-intake/requirements.md) · [design](changes/CH-02-voice-intake/design.md) · [tasks](changes/CH-02-voice-intake/tasks.md) | CH-01, CH-04 |
| CH-03 | Interpreter mode: doctor and patient talk across languages with push-to-talk | Could | **Parked** (A8) | [req](changes/CH-03-interpreter-mode/requirements.md) · [design](changes/CH-03-interpreter-mode/design.md) · [tasks](changes/CH-03-interpreter-mode/tasks.md) | CH-01, CH-02.T5 |
| CH-04 | Fix batch from discovery: safety, privacy, rules parser, voice lifecycle, data integrity | **Must** | **Done** (`adbf91a`) | [req](changes/CH-04-fix-batch/requirements.md) · [design](changes/CH-04-fix-batch/design.md) · [tasks](changes/CH-04-fix-batch/tasks.md) | — |
| CH-05 | Voice edits: "Dictora, change cetirizine to 5 days" | Could | **Parked** (A8) | [req](changes/CH-05-voice-edit/requirements.md) · [design](changes/CH-05-voice-edit/design.md) · [tasks](changes/CH-05-voice-edit/tasks.md) | — |
| CH-06 | Stage demo: hardened tour engine, presenter mode, impact meter | Should | **Dropped (A9)** | — | — |
| CH-07 | Speech cost and latency: usage ledger, phrase cache, one STT call per chunk | Could | **Parked** (A8) | [req](changes/CH-07-speech-cost/requirements.md) · [design](changes/CH-07-speech-cost/design.md) · [tasks](changes/CH-07-speech-cost/tasks.md) | CH-01 |
| CH-08 | End-to-end regression with Playwright | Should | **Re-scoped** (A8): CH-16 adds Playwright with one browser path of the knee journey (`npm run test:e2e`) | [req](changes/CH-08-e2e-regression/requirements.md) · [design](changes/CH-08-e2e-regression/design.md) · [tasks](changes/CH-08-e2e-regression/tasks.md) | — |
| CH-09 | Accounts, hospitals and the record: phone + OTP, profiles and family, hospitals and doctors, the patient app shell, the timeline with labels and hiding, UI text in 7 languages, reminders | **Must** | **Done** (11 Dec) | [folder](changes/CH-09-accounts-and-record/) | — |
| CH-10 | P4 · Share and the next-doctor brief: QR sharing with approval, guest view, brief, open loops, ask the record | **Must** | **Done** (merged `87394ce`, integration `5b528ea`) | [folder](changes/CH-10-next-doctor-brief/) | CH-09 |
| CH-11 | Record sources: uploads read by AI, the patient's own recordings, ABHA (demo) | **Must** | **Done** (merged `9e2c811`) | [folder](changes/CH-11-record-sources/) | CH-09 |
| CH-12 | P2 · Talk to my prescription: emergencies, answers with sources, ask my doctor, education, check-ins | **Must** | **Done** (merged `da41eaa`, integration `45684a5`) | [folder](changes/CH-12-talk-to-my-prescription/) | CH-09 (codes against the CH-10 ask-engine contract) |
| CH-13 | P3 · Is it covered here: PM-JAY 70+ in Karnataka, four answers, checklist, desk | **Must** | **Done** (merged `10a9f2e`) | [folder](changes/CH-13-is-it-covered/) | CH-09 |
| CH-14 | P1 · My medicines nearby: real pharmacies, demo stock, prices, send ahead | **Must** | **Done** (merged `c432a4c`) | [folder](changes/CH-14-medicines-nearby/) | CH-09 |
| CH-15 | P5 · Patients like this one: similarity, masking, k-check, synthetic cohort | **Must** | **Done** (merged `b3c1e77`) | [folder](changes/CH-15-patients-like-me/) | CH-09 |
| CH-16 | The knee journey: full seed, end-to-end test, runbook | **Must** | **Done** (merged `52ba734`, strings registered `239f5e6`; final gate passed on the merged branch) | [folder](changes/CH-16-knee-journey/) | All of the above |
| CH-17 | Clean and harden: no judge tour or reset button, lint, dead-code check, CI, one helper per fact, module splits (A9–A11) | **Must** | **Done** (merged `f9f4cc1`, `665aa96`; final gate passed on the merged branch) | [folder](changes/CH-17-clean-and-harden/) | CH-16 |

Status values: `Proposed` → `Approved` → `In progress` → `Merged` (or `Cut`, `Parked`, `Re-scoped`, `Dropped`).

## 4. How an AI coding agent uses this folder

Paste the following into Claude Code, Cursor or Codex. Dictating it with Wispr Flow is fine.

```
Read AGENTS.md, then specs/README.md and specs/constitution.md.
Implement task <CH-xx.Tn> from specs/changes/<folder>/tasks.md.
Read only the files the task lists plus the docs/ sections its design.md points to.
Stop after the task: run npm run check, npm test, npm run format:check.
Tick the task box, and add one line under "Log" in tasks.md: what changed and why.
Do not start the next task.
```

For a bug:

```
Fix BUG-<nnn> from specs/discovery/bug-backlog.md.
Write a failing test first if the bug is in shared/ or server/.
Keep the fix inside the files listed under "Fix location" unless you explain why not.
```

## 5. Where to start

1. [discovery/current-state.md](discovery/current-state.md): what Dictora is today, verified.
   Then [discovery/codebase-map.md](discovery/codebase-map.md): where the code lives, and which file to open for a given change.
2. [product/finale-strategy.md](product/finale-strategy.md): how we win on 13 Dec.
3. [product/finale-prd.md](product/finale-prd.md): exactly what we build, in what order, with cut lines.
4. The change folders, in the order of the status board. Use the minimum winning set in [discovery/gap-analysis.md](discovery/gap-analysis.md) §4 to decide what to build first: the Musts together don't fit in the time we have.
