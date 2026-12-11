---
change: CH-04
title: Fix batch — Tasks
---

# CH-04 · Fix batch — Tasks

Rules:
- One task = one or more commits. Each bug fix is committed separately as `fix(BUG-0nn): …`, with the CH-04 task in the body (`Refs: CH-04.T3`). Read [design.md](design.md) first.
- **Failing test first** for every bug in `shared/` or `server/`. For client bugs without a unit seam, the manual repro from the backlog entry goes into the PR description.
- After a merge, set each bug to `Fixed (<commit>)` in the [bug backlog](../../discovery/bug-backlog.md).
- `∥` = can run in parallel with the task before it. **Agent-friendly** = pure code with a test list. A coding agent can draft it, and a human reviews **every test case** and the diff, because these are safety fixes.
- **Merge order for `server/routes/visits.ts`** (several tasks touch it): T4 → T3 → T6 → T9.

## Tier 1 — minimum winning set, line 2 (≈ 13.5 h, by end of 10 Dec)

Fixes a juror can trigger, or that make a pitch claim false.

- [x] **T1 — Yes/no parser, skip read-back, empty note** · est. 1.5 h · R2 · agent-friendly · ✓ `fix/stabilise`
  - Files: `shared/parse/commands.ts` (26–29, 70–77), `shared/clinical/gates.ts`, `src/consult/main.ts` (1187–1196: skip marks the current pending rows `skipped`), `shared/parse/parsers.test.ts`, `shared/clinical/clinical.test.ts`
  - Done when:
    - "ji nahi", "जी नहीं", "nahi ji", "theek nahi hai", "இல்லை" and "ಇಲ್ಲ" → no.
    - "haan ji", "ji haan", "jee", "haan na" → yes.
    - "haan nahi" → null.
    - A row added after "Skip read-back" blocks confirm.
    - An empty note returns 422 `empty_note`.
  - Satisfies: RA.1, RA.8 (skip), RA.9 · fixes BUG-029, BUG-030, BUG-008

- [x] **T2 — Indic-safe grounding and Rx value checks** ∥ · est. 2.5 h · R2 · agent-friendly · ✓ `fix/stabilise`
  - Files: new `shared/clinical/verify.ts` + `verify.test.ts`; `shared/clinical/ground.ts` (re-export); `server/ai/stage-runner.ts` (`ground()` 117–158: Rx value checks, warnings, dropped-item logging without text)
  - Done when:
    - Both BUG-066 probe sentences are dropped against the fever-only transcript.
    - Tamil and Kannada pairs behave the same.
    - **Every scripted stage in `shared/demo/script.ts` drops zero items** (golden test).
    - `durationValue: 7` for "Cetirizine 10 at night" is nulled with a warning.
    - "2 weeks" → 14 days is accepted.
    - Both tours still run end to end.
  - Satisfies: RA.4, RA.5 (Rx part) · fixes BUG-066, BUG-067 (Rx)

- [x] **T3 — Allergy matcher and overrides keyed to the flagged value** ∥ · est. 2.5 h · R2 · agent-friendly (shared part) · ✓ `fix/stabilise`
  - Files:
    - new `shared/clinical/allergy.ts` + `allergy.test.ts`
    - `shared/clinical/enrich.ts` (85–146)
    - `shared/clinical/stage-patch.ts` (221–229: reset overrides when the drug changes)
    - `shared/schemas/note.ts` (`Override.value`)
    - `shared/schemas/api.ts` (`ConfirmInput`: allergy reason ≥ 3)
    - `server/routes/visits.ts` (confirm: override audits inside the transaction, after the gate)
    - `src/consult/main.ts` (1110–1131: the override stores the flag key; reason validation)
    - the `refreshFlags` call sites (pass `note.mentioned.allergies`)
  - Done when:
    - Cloxacillin and Penicillin V for a penicillin-allergic patient → red allergy flag.
    - Septran with "sulfa" mentioned today → red flag, labelled "mentioned today".
    - Paracetamol with a "painkiller" allergy → no flag.
    - An override for amoxicillin does not hide the flag for Augmentin.
    - A legacy override with `value: null` never hides an allergy flag.
    - A 422 confirm writes no override audit.
  - Satisfies: RA.6, RA.7 · fixes BUG-068, BUG-069, BUG-070

- [x] **T4 — Server consent gate and locked structure** · est. 1 h · R2 · ✓ `fix/stabilise`
  - Files:
    - new `server/consent.ts`
    - `server/routes/visits.ts` (segments, `/ai/structure`, consent on done visits)
    - `server/routes/speech.ts` (`visitId` with `mode=conversation`)
    - `server/http.ts` (status union + 403, 413, 415, 423)
    - `shared/schemas/api.ts` (`TranscribeQuery.visitId`)
    - `src/voice/cloud.ts` + `src/consult/main.ts` (send `visitId` in conversation mode; on 409 `consent_required` go to the Consent tab with a toast)
    - `server/app.test.ts`
  - Do: check that the current Hindi tour posts consent before its first `qa` call. If it doesn't, fix the tour step here and tell the CH-06 owner.
  - Done when:
    - API tests pass: qa before consent → 409; findings before consent → 200; segments before consent → 409; consent on a done visit → 409; structure on a locked note → 423; scripted qa without consent → 409.
    - The tour runs.
  - Satisfies: RA.2, RE.3 (server part) · fixes BUG-003, BUG-028 (server)

- [x] **T5 — Hinglish prescription parser** ∥ · est. 3 h · R3 with a coding agent; R2 reviews · agent-friendly · ✓ `fix/stabilise`
  - Files: `shared/parse/rx-line.ts` (`FREQ_MAP` 23–39, `TIMING_MAP` 41–48, strength 80–83, duration 148–158, drug-name pattern 58–78), `shared/parse/plan-router.ts` (95–98), `shared/clinical/match.ts` (`findDrugs` 67–80), `shared/parse/parsers.test.ts`
  - Done when:
    - Every row of the BUG-004 table parses as expected.
    - "Cetirizine 10 din mein do baar 5 din" → 10 mg, BD, 5 days.
    - "Dolo 650 din mein teen baar 3 din" and "Azee 500 ek din mein ek 3 din" parse correctly.
    - Both BUG-006 inputs give one Rx row with flags, and nothing goes to advice.
    - "Give O2 at 2 litres per minute" and "Pan masala band karo" create no medicine.
    - "Pantop 40 subah 5 din" → OD, 1-0-0, 5 days.
    - All existing parser tests pass, including `parsers.test.ts:101` (brand "Pan" with a strength).
  - Satisfies: RB.1–RB.4 · fixes BUG-004, BUG-005, BUG-006, BUG-078

- [x] **T6 — Share by code, no internal IDs** · est. 1 h · R2 · ✓ `fix/stabilise`
  - Files: `server/routes/visits.ts` (286–311 + new `/share/:code/instructions`), `shared/schemas/api.ts` (`ShareView`), `src/patient/main.ts` (21, 38), `server/app.ts` (log masking), `server/app.test.ts`
  - Done when:
    - The share response keys are within the allowed list (no `visitId`, `patientId`, `phone`, `mrn`).
    - Instructions load by code for a confirmed visit; an unconfirmed one gets 409.
    - The request log shows `/api/share/***`.
    - The patient page plays instructions on a phone.
  - Satisfies: RC.1 · fixes BUG-007

- [x] **T7 — Client safety: one question at a time, stray answers, delete last, patient language** · est. 2 h · R1 · ✓ `fix/stabilise`
  - Files:
    - `src/consult/main.ts`: `answerBusy` 393, 911–953; tap cancels the listener 1198–1231; `goto` cancels read-back 888–891, 1233–1305; delete last 841–846; language 86–94, 282–291
    - `src/consult/render.ts` (223: mic means Cancel while busy)
    - new `src/consult/last-added.ts` + test
    - `package.json` (add `"src/**/*.test.ts"` to `test` if CH-06.T1 hasn't yet)
  - Done when:
    - Clicking the mic during the consent question cancels it; there is no second POST.
    - A tap answer closes the mic before the next row is read.
    - Saying "ok" on the Plan tab after leaving read-back confirms nothing.
    - "Dictora delete last" on the Diagnose tab deletes the last diagnosis, and the toast names it.
    - Opening Lakshmi (Tamil) with the picker on Hindi leaves her Tamil, and the picker switches to Tamil.
  - Satisfies: RA.3, RA.8 (tab, delete), RE.2 · fixes BUG-017, BUG-032, BUG-038, BUG-035, BUG-043

## Tier 2 — Must, before the CH-02 and CH-03 writers merge (≈ 10 h, by 11 Dec 18:00)

- [x] **T8 — Request hardening** · est. 1.75 h · R2 · ✓ `fix/stabilise`
  - Files: new `server/hardening.ts` (body limits, same-origin, content type, security headers); `server/app.ts` (mount before routes); `server/app.test.ts`
  - Do: ship CSP as Report-Only. Walk every page plus both tours with DevTools open. Fix violations, then switch to enforcing (design §C4).
  - Done when:
    - Tests pass: 413 for a 3 MB transcribe (by `Content-Length`) and a 600 KB note PUT; 403 for `Sec-Fetch-Site: cross-site` and for a foreign `Origin`; 415 for a `text/plain` POST.
    - The Vite dev server still works.
    - Headers are present on pages (HSTS only when hosted).
  - Satisfies: RC.2, RC.3, RC.4 · fixes BUG-084, BUG-086, BUG-087

- [x] **T9 — Server data integrity** ∥ · est. 1.5 h · R2 · ✓ `fix/stabilise`
  - Files: `server/db/repos.ts` (`safeParse` per row, `mustNote`, today-only stats, `no_show` sweep), `server/routes/visits.ts` (use `mustNote`; skip corrupt rows in lists), `shared/clinical/stage-patch.ts` (integer vitals 106–110; `vitalsProvenance` 208), `server/app.test.ts` (53–57 updated on purpose)
  - Done when:
    - A corrupt note row is skipped by `/pharmacy`, and `GET /visits/:id` → 500 `note_corrupt`.
    - Stats count today only, and yesterday's waiting visit shows `no_show`.
    - `spo2: 97.5` from a fake LLM is saved as 98, and autosave succeeds.
    - Rules vitals are labelled "Rules".
  - Satisfies: RE.4, RE.5, RE.6, RF.3 · fixes BUG-079, BUG-100, BUG-089, BUG-072

- [x] **T10 — Client data integrity: serialised structure calls, read-only locked note** · est. 2 h · R1 · ✓ `fix/stabilise`
  - Files: new `src/consult/structure-queue.ts` + test; `src/consult/main.ts` (736–800, 692–715, 985–994); `src/consult/store.ts` (65: guard `mutate`); `src/consult/render.ts` (disabled inputs when locked)
  - Done when:
    - Unit tests pass: two overlapping calls keep both results; an edit during a call survives; an error removes only that call's quick items.
    - On a confirmed note, typing, "delete last" and Ctrl+Z change nothing and explain why.
  - Satisfies: RE.1, RE.3 (client) · fixes BUG-020, BUG-028

- [x] **T11 — Request timeouts, boot error screen, verified stamp** ∥ · est. 1.25 h · R1 · ✓ `fix/stabilise`
  - Files: `src/lib/api.ts` (timeout, safe JSON), new `src/lib/boot.ts`, each page's `main.ts` (wrap start-up), `src/consult/render.ts` (40–53, 307, 708, 798), `src/print/main.ts` (stamp)
  - Done when:
    - With the server stopped, every page shows "Can't reach Dictora" with Retry, not a blank page.
    - A request that hangs fails after 15 s with a toast.
    - A confirmed note shows "Doctor-verified · time" and no "AI draft" markers.
  - Satisfies: RF.1, RF.2 · fixes BUG-036, BUG-055

- [x] **T12 — Voice in a noisy hall** · est. 1.25 h · R1 · ✓ `fix/stabilise`
  - Files: `src/voice/cloud.ts` (95–115), new `src/voice/level.ts` + test (`percentile`), `src/consult/main.ts` (423–426: conversation cap 12 s)
  - Done when:
    - The unit test passes.
    - Voice matrix V2 (crowd noise at about 65 dB) detects pauses, and chunks are ≤ 12 s.
    - The 8 s auto-stop fires after silence.
  - Satisfies: RD.1 · fixes BUG-040

- [x] **T13 — Docs match the code** · est. 1.5 h · R3 · last, after T1–T12 · ✓ `fix/stabilise`
  - Files: `docs/system.md` §4, `docs/screens.md`, `docs/voice-flows.md`, `docs/design.md`, `docs/integration.md`, `docs/demo.md`; UI copy for `not_in_formulary` in `shared/clinical/enrich.ts`
  - Do: work through [current-state.md](../../discovery/current-state.md) § "Docs you cannot trust yet" and the frontend audit's D-xx list. Fix the docs, not the code, unless a D-xx is a bug.
  - Done when:
    - Each item there is fixed or marked "accepted drift".
    - The consent rule, the yes/no words, delete-last-per-tab and the new error codes are documented.
  - Satisfies: RG.1, RG.2 · fixes BUG-012, BUG-073

- [x] **T14 — Juror probe script** · est. 0.75 h · R3 · ✓ `fix/stabilise`
  - Files: new `scripts/juror-probe.ts` (renamed `scripts/safety-probe.ts` in CH-17; run with `node scripts/juror-probe.ts <baseUrl>`); `package.json` (`probe` script); [demo runbook](../../quality/demo-runbook.md) (T-24 h and show-morning step)
  - Do: the probe creates its own patient named "ZZ Probe" with a penicillin allergy, and checks:
    - "Tab Penicillin V 250 …" → red allergy flag;
    - "Pantop 40 subah 5 din" → OD and 5 days (rules), or the same values (live);
    - qa before consent → 409;
    - a confirmed visit's share response has no IDs;
    - an empty note → 422.

    It prints PASS or FAIL per check and exits non-zero on any failure. **Never run it during judging.** A demo reset removes its data.
  - Done when: it passes locally (zero keys) and on the live link.
  - Satisfies: success measures

## Should — stretch (≈ 11.25 h); start only when the minimum set is green

- [x] **T15 — Server Should batch** · est. 3.75 h · R2 · ✓ `fix/stabilise`
  - Covers:
    - prompt escaping (RC.5), with the live smoke test before and after;
    - on/off env values, MRN sequence, audit route (RC.6);
    - faithfulness (RA.10);
    - vitals value checks (RA.5, vitals part);
    - `after: null`, locked-only instructions with `preview`, confirm only for started visits (RF.5);
    - confirm takes a version (RE.8);
    - transactions (RE.8).
  - Done when: each has an API or unit test, and the existing tests are updated on purpose (design § Test plan).
  - Fixes BUG-088, BUG-081 (i, h, d), BUG-074, BUG-067 (vitals), BUG-075, BUG-076, BUG-077, BUG-091, BUG-099

- [x] **T16 — Client Should batch** · est. 4 h · R1 · ✓ `fix/stabilise`
  - Covers:
    - 409 merge by item ID (RE.7; the server returns `current` in the 409 body);
    - retry a failed write-up, unsaved badge with flush on page hide, mic text appended, Enter in the Add dialog, Send phone field, no duplicate submit, quick-add keeps user edits (RE.8);
    - failure toasts and Send-tab Retry (RF.4);
    - Wispr burst detection (RF.6).
  - Done when: `mergeNotes` has unit tests, and each bug's repro from the backlog no longer reproduces.
  - Fixes BUG-024, BUG-021, BUG-023, BUG-025, BUG-026, BUG-027, BUG-034, BUG-052, BUG-049, BUG-050, BUG-048

- [x] **T17 — Voice lifecycle Should batch** · est. 2 h (+1 h for RD.2 if CH-03 is cut) · R1 · ✓ `fix/stabilise`
  - Covers:
    - a tap during TTS;
    - the dock owner token;
    - Web Speech backoff;
    - `goto` cancels listeners;
    - a 10 s chunk timeout with "[…]";
    - RD.2: stop all speech, and the mic waits for speech to stop (only if CH-03 is a no-go; otherwise CH-03.T4).
  - Fixes BUG-044, BUG-045, BUG-047, BUG-051, BUG-062 (+ BUG-031)

- [x] **T18 — Rules-mode Q&A** · est. 1.5 h · R2 · agent-friendly · ✓ `fix/stabilise`
  - Files: `shared/parse/qa-rules.ts`; additive `untranslated` field on Q&A items; `shared/parse/parsers.test.ts`
  - Done when: a Hindi Q&A without English lines gives separate doctor and patient turns, keeps the original text with an "untranslated" label, fills the chief complaint, and lists metformin as a current medicine.
  - Satisfies: RB.5 · fixes BUG-009, BUG-010

## Estimate summary

| Tier | Tasks | Hours |
|---|---|---|
| Tier 1 (minimum set, line 2) | T1–T7 | ≈ 13.5 |
| Tier 2 (Must) | T8–T14 | ≈ 10 |
| Should | T15–T18 | ≈ 11.25 (+1) |
| **Total** | | **≈ 35** |

**If you are behind, cut in this order:**
1. T15–T18.
2. T13 down to the system.md API table and voice-flows only.
3. CSP enforcement: stay on Report-Only (T8).
4. T12 if CH-03 push-to-talk is a go.

Never cut T1–T6.

## Coverage check

| Requirement | Tasks |
|---|---|
| RA.1 | T1 |
| RA.2 | T4 |
| RA.3 | T7 |
| RA.4 | T2 |
| RA.5 | T2 (Rx), T15 (vitals) |
| RA.6, RA.7 | T3 |
| RA.8 | T1 (skip), T7 (tab, delete last) |
| RA.9 | T1 |
| RA.10 | T15 |
| RB.1–RB.4 | T5 |
| RB.5 | T18 |
| RC.1 | T6 |
| RC.2–RC.4 | T8 |
| RC.5, RC.6 | T15 |
| RD.1 | T12 |
| RD.2, RD.3 | T17 |
| RE.1 | T10 |
| RE.2 | T7 |
| RE.3 | T4 (server), T10 (client) |
| RE.4–RE.6 | T9 |
| RE.7 | T16 |
| RE.8 | T15 (server), T16 (client) |
| RF.1, RF.2 | T11 |
| RF.3 | T9 |
| RF.4, RF.6 | T16 |
| RF.5 | T15 |
| RG.1, RG.2 | T13 |
| Success measures | T14 |

## Log
- 2026-12-09: Tasks written. The Must estimate went up from ≈ 18 h (gap analysis, before the server audit) to ≈ 23.5 h. It is now split into Tier 1 (minimum set) and Tier 2.
- 2026-12-09: T1–T12 and T14–T18 done on `fix/stabilise`, in one squashed commit (team decision: no commit per bug). Every bug they list is `Fixed` in the backlog. T14 added `scripts/juror-probe.ts` (`npm run probe -- <url>`), with a test that runs it against the app with zero keys. T13 done the same day (BUG-012, BUG-073); all CH-04 tasks are now ticked.
