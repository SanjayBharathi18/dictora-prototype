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
 │      verify      │   judge tour still runs, Docker still starts with zero keys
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

> **Phase 1, stabilise (team decision, 9 Dec): all bugs first, then improvements.**
> - **What gets fixed:** every bug in [discovery/bug-backlog.md](discovery/bug-backlog.md), in severity order (P0 → P1 → P2 → P3).
> - **How:** in place, with the smallest change. This includes bugs that the tables below schedule inside feature changes, such as the judge-tour bugs (CH-06.T1–T4) and the recorder bugs (CH-02.T5). Those are fixed in the current code; the rewrites wait.
> - **Not in this phase:**
>   - manual work: key rotation, host variables, the volume;
>   - designs for after the finale: BUG-071, BUG-085;
>   - cost and performance improvements: BUG-063, BUG-094, BUG-096. They move to Phase 2. (BUG-101 was small enough to fix in Phase 1. BUG-095 got env pins that send nothing until set; choosing the values needs a key.)
> - **Commits:** all fixes land as **one squashed commit** on the branch `fix/stabilise`, not one commit per bug. The backlog marks each one `Fixed (fix/stabilise)`.
> - **Phase 2, improve:** CH-02, CH-03, CH-05, the CH-06 features and CH-07, re-planned once Phase 1 is done.

Priority is for the 13 Dec finale (MoSCoW). The reasoning is in [product/finale-prd.md](product/finale-prd.md).

| ID | Change | Priority | Status | Spec | Depends on |
|---|---|---|---|---|---|
| CH-01 | Demo-ready hosting and key hygiene: Live AI on the live link, rotate the committed key, model self-test, usage budgets, demo status | **Must** | In progress: T1, T4, T6, T8, T10 done on `fix/stabilise`; T2 needs the owner's push protection; T0 (keys), T3, T5, T7, T9 open | [req](changes/CH-01-demo-ready-hosting/requirements.md) · [design](changes/CH-01-demo-ready-hosting/design.md) · [tasks](changes/CH-01-demo-ready-hosting/tasks.md) | — (T0 is manual, **today**) |
| CH-02 | Voice intake on the patient's own phone, in their language, shown to the doctor in English | **Must** | Proposed | [req](changes/CH-02-voice-intake/requirements.md) · [design](changes/CH-02-voice-intake/design.md) · [tasks](changes/CH-02-voice-intake/tasks.md) | CH-01 (budgets), CH-04 (yes/no fix) |
| CH-03 | Interpreter mode: doctor and patient talk across languages with push-to-talk | Should | Proposed (go/no-go 11 Dec 20:00) | [req](changes/CH-03-interpreter-mode/requirements.md) · [design](changes/CH-03-interpreter-mode/design.md) · [tasks](changes/CH-03-interpreter-mode/tasks.md) | CH-01, CH-02.T5 |
| CH-04 | Fix batch from discovery: safety, privacy, rules parser, voice lifecycle, data integrity | **Must** (P0/P1) | **Done** on `fix/stabilise` (all tasks; 9 Dec) | [req](changes/CH-04-fix-batch/requirements.md) · [design](changes/CH-04-fix-batch/design.md) · [tasks](changes/CH-04-fix-batch/tasks.md) | — |
| CH-05 | Voice edits: "Dictora, change cetirizine to 5 days" | Could | Proposed | [req](changes/CH-05-voice-edit/requirements.md) · [design](changes/CH-05-voice-edit/design.md) · [tasks](changes/CH-05-voice-edit/tasks.md) | All Musts merged |
| CH-06 | Stage demo: hardened tour engine, judge tour v2 ("Lakshmi's visit"), presenter mode, impact meter | **Must** | Proposed | [req](changes/CH-06-stage-demo/requirements.md) · [design](changes/CH-06-stage-demo/design.md) · [tasks](changes/CH-06-stage-demo/tasks.md) | CH-02 for the intake beat only (T1–T8 start now) |
| CH-07 | Speech cost and latency: usage ledger, phrase cache, one STT call per chunk | Should | Proposed | [req](changes/CH-07-speech-cost/requirements.md) · [design](changes/CH-07-speech-cost/design.md) · [tasks](changes/CH-07-speech-cost/tasks.md) | CH-01; CH-03.T1 for T5 |
| CH-08 | End-to-end regression: Playwright judge tours + intake + interpreter smoke | Should | Proposed | [req](changes/CH-08-e2e-regression/requirements.md) · [design](changes/CH-08-e2e-regression/design.md) · [tasks](changes/CH-08-e2e-regression/tasks.md) | Follows the features it tests |

Status values: `Proposed` → `Approved` → `In progress` → `Merged` (or `Cut`).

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
