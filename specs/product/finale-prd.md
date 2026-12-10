---
title: Finale PRD
purpose: Exactly what we build for 13 Dec, in what order, by whom, with cut lines and the definition of "ready". Two plans, depending on whether the organizers allow coding before the finale.
read-when: Planning the day, choosing the next task, deciding what to cut.
owns: finale goals, MoSCoW scope, schedule (Plan A / Plan B), roles, readiness criteria
---

# Finale PRD (13 Dec 2026)

## 1. Goal

Win the finale with **one flawless, emotional, voice-first story** ("Lakshmi's visit", [finale-strategy.md](finale-strategy.md) §2.2), **evidence from real users**, and a **business case that survives investor questions**.

### Non-goals

These are roadmap slides, not code: new specialties, ICD coding, claims packets, ABHA integration, a WhatsApp/SMS gateway, accounts, offline sync.

## 2. Scope (MoSCoW)

| Pri | Item | Spec | Why |
|---|---|---|---|
| **Must** | Live link in Live AI mode; committed key rotated and removed; models self-tested; usage caps | [CH-01](../changes/CH-01-demo-ready-hosting/requirements.md) | The demo and the judges' own try-out depend on it |
| **Must** | P0/P1 bugs from discovery | [CH-04](../changes/CH-04-fix-batch/requirements.md) | Demo-breaking and safety |
| **Must** | Voice intake on the patient's phone → English summary for the doctor | [CH-02](../changes/CH-02-voice-intake/requirements.md) | Theme fit; interactive demo; new value |
| **Must** | Stage demo: tour v2 story, presenter mode | [CH-06](../changes/CH-06-stage-demo/requirements.md) | Readable, reliable, rehearsable |
| **Must** (non-code) | Deck v2, field validation, demo runbook rehearsals | [field-validation.md](field-validation.md), [demo-runbook.md](../quality/demo-runbook.md) | Evidence and pitch |
| Should | Interpreter mode (push-to-talk, two languages) | [CH-03](../changes/CH-03-interpreter-mode/requirements.md) | The emotional peak; go/no-go gate |
| Should | Cost per consult: one STT call per chunk, TTS phrase cache, cost meter | [CH-07](../changes/CH-07-speech-cost/requirements.md) | Turns unit economics into a strength |
| Should | Playwright smoke of tour, intake and interpreter | [CH-08](../changes/CH-08-e2e-regression/requirements.md) | Safe fast changes |
| Could | Voice edit stage | [CH-05](../changes/CH-05-voice-edit/requirements.md) | A visible "built today by voice" feature for the finale day |
| Could | Judges' "walk-in" QR (each judge becomes a patient in the queue) | CH-02.R8 | Crowd moment |
| Won't | Everything in §1 Non-goals | — | Focus |

### Cut order (cut from the bottom first; never cut a Must's safety items)

1. CH-02.R8 walk-in QR
2. CH-05 voice edit
3. CH-07 one-call STT (keep the cost *meter* if cheap)
4. CH-08 interpreter smoke
5. CH-03 interpreter mode → scripted interpreter lines in the tour only
6. CH-06 impact meter

## 3. Readiness criteria ("ready for stage")

| # | Check | How |
|---|---|---|
| 1 | Live link shows **Live AI** and **Cloud speech** badges; tour finishes in ≤ 3:30 with no console errors | Laptop + phone, venue-like network |
| 2 | Intake: a person aged 50+ finishes all 5 questions **unaided** in their language on a mid-range Android phone over a hotspot in ≤ 3 min. The doctor screen shows the English summary ≤ 10 s after submit | Field session + rehearsal |
| 3 | (If CH-03) Interpreter: p50 turn ≤ 4 s, p90 ≤ 6 s; 10/10 rehearsal turns understood by a native speaker | Stopwatch log in the runbook |
| 4 | Clean clone → `docker compose up --build` → app on :8080 with **no `.env`** (Rules mode, browser mic) | Fresh VM or a teammate's laptop |
| 5 | `npm run check`, `npm test`, `npm run format:check` (and e2e if CH-08) green on `main` | CI or local |
| 6 | Deck v2 PDF ≤ 30 pages covering the organizers' 4 sections + evidence + unit economics + competition | Checklist in the private pitch notes |
| 7 | 3 full dress rehearsals, including one with Wi-Fi off (tour fallback) and one in a noisy room | Runbook log |
| 8 | No secrets in the repo or its history (the old key is revoked at the provider) | `git log -p -S` scan + provider console |

## 4. Roles (3 people)

Assign names at the stand-up. Each role owns its specs end to end.

| Role | Owns | Also |
|---|---|---|
| **R1 Voice and frontend** | CH-02 page, CH-03 UI, CH-06 presenter mode | Mic and TTS quality on real phones |
| **R2 Server, AI and infra** | CH-01, CH-02/03 server, CH-07, CH-04 server bugs, Railway | Model self-test, usage caps, logs |
| **R3 Product, pitch and QA** | Deck v2, field validation, demo runbook, CH-08 | Asks the organizers the open questions today; final say on cuts |

## 5. Schedule

**First, today (9 Dec):** R3 asks the organizers whether pre-finale coding is allowed (open question in [docs/brief.md](../../docs/brief.md)). Use **Plan A** if yes, **Plan B** if no or no answer by 10 Dec noon. *Specs and design work are planning, and are always fine.*

> **Re-planned on 9 Dec after discovery.** The task estimates show that the Musts together (≈ 108 h) don't fit in the ≈ 75–80 h we have. The tables below follow the **minimum winning set** in [gap-analysis.md](../discovery/gap-analysis.md) §4, which owns the build order and the cut list. If a table here and the gap analysis disagree, the gap analysis wins; fix this file.

### Plan A: building before the finale is allowed

Line numbers (L1–L14) refer to the minimum winning set.

| Day | R1 Voice/FE | R2 Server/AI | R3 Product/QA |
|---|---|---|---|
| **Wed 9** (eve) | CH-04.T7 client safety (L2); start CH-06.T1 tour engine (L3) | **CH-01.T0–T2**: rotate the key, Railway env, runtime checks B1–B3, B6, B7 (L1); CH-04.T1–T3 with a coding agent (L2) | Ask the organizers; book field sessions; start deck v2 |
| **Thu 10** | CH-06.T1–T4: tour engine, Hindi port, per-session tours (L3) | CH-04.T4, T6 (L2); CH-01.T3–T5, T8–T10 + CH-07.T7 (L4). **Morning: CH-03 go/no-go** (expected no-go) | CH-04.T5 parser with a coding agent, R2 reviews (L2); CH-02.T4 + CH-06.T7 strings with native speakers (L7); deck v2 draft; recruit 5 elders + 2 doctors |
| **Fri 11** | CH-02.T5–T6: recorder + intake page (L8); CH-04.T10–T11 (L9) | CH-04.T8–T9 (L5), then CH-02.T1–T3 intake server (L6). **12:00 capacity check** (cut list in the gap analysis) | Field sessions (patients); runbook; CH-04.T14 juror probe (L13) |
| **Sat 12** | CH-02.T8–T9 (L10); CH-06.T8–T10 + CH-02.T10 Tamil beats (L11, with R2) | CH-06.T5 presenter mode (L12); Railway warm-up; bug bash; stretch items only if L1–L14 are green | Doctor sessions; CH-04.T13 docs (L13); evidence slide; **3 dress rehearsals** (L14); **code freeze 22:00** |
| **Sun 13** | On site: polish; build CH-05 only if building on site is expected and everything else is green | On site: watch logs, keep spare keys and the hotspot ready | Pitch, Q&A, timing |

Load check: R2 carries the most hours (≈ 40). R3 takes CH-04.T5 because R3 already owns the utterance corpus, and the parser is pure code with a test list.

### Plan B: all coding happens on 13 Dec (about 12 hours on site)

Follows [gap-analysis.md](../discovery/gap-analysis.md) §5. Intake and interpreter are shown as specs and a clickable design, not built.

| Time | R1 | R2 | R3 |
|---|---|---|---|
| 07:30–08:30 | Set up; hotspot; mics | CH-01 config: env keys, model check, reset admin code | Confirm demo slot and format |
| 08:30–12:30 | CH-06.T1–T2: tour engine, script keys | CH-04.T1–T3 (yes/no, grounding, allergy) with a coding agent | Deck v2 from the prepared outline; demo script |
| 12:30–15:30 | CH-06.T3–T4: per-session tours, Hindi port | CH-04.T4 consent gate; CH-06.T5 presenter mode | Manual test passes; mentor feedback; clickable intake design for the pitch |
| 15:30–17:30 | Fixes from the test passes | Presenter polish; logs | Rehearsal 1–2 |
| 17:30–20:00 | **Freeze**; fixes from rehearsal only | Logs, keys, warm-up | Rehearsal 3; pitch |

## 6. After the finale (keep the repo honest)

- Revoke any demo-day keys. Archive merged change folders. Update `docs/plan.md` status.
- Turn judges' feedback into enhancement requests ([template](../templates/enhancement-request.md)).
