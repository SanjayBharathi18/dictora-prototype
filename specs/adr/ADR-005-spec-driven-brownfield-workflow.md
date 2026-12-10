---
adr: ADR-005
title: docs/ is current truth; specs/ holds deltas (requirements → design → tasks)
status: Accepted
date: 2026-12-09
---

# ADR-005 · Spec-driven brownfield workflow

## Context
The repo already has a strong "one fact, one owner" context harness in `docs/` and `AGENTS.md`, written
for a greenfield build. For the finale and beyond, three people and several AI coding agents will make
many changes in parallel on a working system. Writing changes straight into `docs/` mixes plans with
facts; writing no plans lets agents guess.

## Decision
Keep `docs/` as the description of the system **as it is**. Put every change in
`specs/changes/CH-xx-*/` as `requirements.md` (EARS) → `design.md` → `tasks.md`, governed by
`specs/constitution.md`, with a discovery baseline in `specs/discovery/`. When a change merges, update
the owning `docs/` file and mark the change Merged (see specs/README.md).

## Consequences
- Agents get small, unambiguous tasks with traceable requirement IDs.
- Slight overhead per change; mitigated by templates and by grouping small bug fixes under one change (CH-04).

## Alternatives
| Option | Why not |
|---|---|
| Edit docs/ directly as the plan | Facts and intentions mix; hard to review |
| Issue tracker only | Agents need the context next to the code |
