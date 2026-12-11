---
title: Finale PRD
purpose: What we build for 13 Dec, in what order, how we know it's ready, and what comes after. The platform itself is defined in platform.md.
read-when: Planning the next task; checking readiness for the stage.
owns: the finale goal, build order and schedule, readiness criteria, roles
status: Rewritten 10 Dec 2026 for the patient-first platform (ADR-007). The previous plan (intake + interpreter, "Lakshmi's visit") is in git history.
---

# Finale PRD (13 Dec 2026)

## 1. Goal

Win with a patient-first platform that works end to end on one journey: Meenakshi's knee
([platform.md](platform.md) §5). That means all five ideas and the foundation they stand on, working and
testable, then a redesign, then a 1–2 minute marketing video.

## 2. Scope

- **In:** everything in [platform.md](platform.md), changes CH-09 to CH-16. Nothing is cut [A5].
- **Parked:** CH-02, CH-03, CH-05 and CH-07 [A8].
- **Kept as they are:** the Round 2 screens [B6].

## 3. Order

| Phase | What | When |
|---|---|---|
| 1 · Build | CH-09 → CH-10 ∥ CH-11 → CH-12 → CH-15 ∥ CH-13 ∥ CH-14 → CH-16, with very basic UI [A4] | Now. The user tests each change as it lands |
| 2 · Rethink and redesign | The user rethinks the look and feel of the whole platform, then decides the redesign | After phase 1 |
| 3 · Video | A world-class 1–2 minute marketing video [A2] | After the redesign |

The code freeze in C14 (12 Dec, 22:00 IST) stands unless the team moves it.

## 4. Ready for the stage

- [ ] Every beat of the journey ([platform.md](platform.md) §5) works on a phone (patient) and a laptop (doctor).
- [ ] It runs on the live link with keys (live AI and speech), and through `docker compose up --build` with zero
  keys (rules and demo, honestly labelled).
- [ ] The knee journey runs end to end as a test: `server/journey.test.ts` (C14).
- [ ] C1–C21 hold, and every demo-data view is labelled (C9).
- [ ] `npm run check`, `npm test`, `npm run format:check` and `npm run secrets:check` pass.

## 5. Roles

Claude builds from the specs, one task per commit on `feat/platform`, and never pushes without asking. The user
tests each change and steers [A3, A7].

## 6. After the finale

See the roadmap in [platform.md](platform.md) §10.
