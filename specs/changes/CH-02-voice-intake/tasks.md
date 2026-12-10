---
change: CH-02
title: Voice intake — Tasks
---

# CH-02 · Voice intake — Tasks

Rules:
- One task = one commit (`feat(CH-02.T<n>): …`). Read [design.md](design.md) first.
- Server tasks T1–T3 and strings T4 can run in parallel with client tasks T5–T6.
- Depends on CH-01.R4 (budgets) for production limits; until then, per-code quotas apply.
- Also depends on BUG "ji nahi = yes" (CH-04) for voice yes/no.

- [ ] **T1 — Migration v2, intake codes and repos** · est. 2 h · R2
  - Files: `server/db/connection.ts`, new `server/codes.ts` + `code.test.ts`, `server/db/repos.ts`, `shared/schemas/api.ts` (`Visit.intake`, queue row fields)
  - Do:
    - Add the migration SQL from the design.
    - Assign a code in `visits.create`; backfill lazily in the queue read for waiting or in-consultation rows without one.
    - Expose `intake` and `intakeCode` on queue rows and `visit.intake` on `GET /visits/:id`.
  - Done when:
    - Existing databases migrate (user_version 1 → 2) without data loss.
    - Tests pass.
    - `docker compose up` on an old volume works.
  - Satisfies: R1.1, R5.3 (storage)

- [ ] **T2 — Intake API** · est. 4 h · R2 · after T1
  - Files: new `server/routes/intake.ts`; `server/app.ts` (mount); `server/http.ts` (limiter reuse); `shared/schemas/api.ts` (`IntakeInfo`, `IntakeConsentInput`, `IntakeSubmitInput`); `server/app.test.ts`
  - Do:
    - Routes, quotas, expiry, the uniform 404 and `no-store`, as in the design.
    - The phrase route serves only known keys (temporary: live TTS + an in-memory map until the CH-07 cache lands).
    - Logs contain the code prefix only.
  - Done when: the API lifecycle test and the key-set test from the design pass.
  - Satisfies: R1.3, R2.2, R2.3 (server), R5.5, R7.1, R7.2, R7.3

- [ ] **T3 — Intake stage (live / rules / scripted)** · est. 3 h · R2 · after T2
  - Files:
    - new: `server/ai/intake-runner.ts`, `shared/parse/intake-rules.ts` + test
    - changed: `server/ai/prompts.ts` (`"intake"`), `shared/schemas/llm.ts` (`LlmIntake`), `server/routes/intake.ts` (call after the 202), `server/app.test.ts`
  - Do: implement the stage as in the design, with grounding and audit events. The scripted fixture key is `ta-lakshmi:intake` (data from CH-06.T7; use a placeholder fixture until then).
  - Done when:
    - The unit tests pass.
    - The fake-LLM invention test drops the invented item.
    - Rules mode works with no keys.
  - Satisfies: R5.2, R5.3

- [ ] **T4 — Intake strings in 7 languages** ∥ · est. 2 h · R3 + native speakers
  - Files: new `shared/i18n/intake.ts` + `intake.test.ts`
  - Do:
    - Write the English source first, short and kind, with no advice wording (voice-flows §10.5).
    - Draft the other languages with the app's translate route.
    - **Native speakers review ta, hi, kn**; set `reviewed:true` for those and en. te, bn and mr stay `reviewed:false`; the page shows a small "machine-translated" note for them.
  - Done when: the completeness test passes, and the reviewers' initials are recorded in a comment.
  - Satisfies: R3.1, R4.1 (content), R2.1 (content)

- [ ] **T5 — Recorder refactor: endpoint option, cancellable start, typed outcome** ∥ · est. 2.5 h · R1
  - Files: `src/voice/cloud.ts`; call sites in `src/consult/main.ts` (`startCloud` 414–462, `hear` 507–519) and `src/home/main.ts` (`quickListen` 211)
  - Do:
    - Add `transcribe(wav, lang, mode, {endpoint})`.
    - Add a `cancelled` flag so that `stop()` during `start()` stops the tracks once `getUserMedia` resolves (FE-04).
    - Return `{kind:"ok"|"silence"|"blocked"|"insecure"|"error", …}`.
    - Check `isSecureContext` (FE-25).
  - Done when:
    - The consult mic still works (manual V1, V3).
    - A double-click on the mic leaves no open stream (`chrome://media-internals` or the tab's recording indicator).
  - Satisfies: R4.3 (capture), R9.2; fixes FE-04 and FE-25 (record them as fixed in the backlog)

- [ ] **T6 — Intake page and flow** · est. 6 h · R1 · after T4, T5 (stub the API until T2)
  - Files: new `src/intake/index.html`, `main.ts`, `flow.ts` (+ `flow.test.ts`), `view.ts`, `audio.ts`, `outbox.ts`, `src/styles/intake.css`
  - Do:
    - Every state in the design table; prefetch the next phrase.
    - The mic never opens while audio plays.
    - A 4 s yes/no window after the read-back.
    - None on q3–5; skip after 3 failures; the outbox with backoff; language switch replays the prompt and PATCHes nothing until submit (the server saves the language with the submission).
  - Done when:
    - On a 360×640 Android phone over "Fast 3G" throttling, a full run takes ≤ 3 min with real speech.
    - Unit tests pass.
  - Satisfies: R2.1, R2.2, R2.3, R3.1, R3.2, R4.1–R4.6, R5.1, R5.4, R10.1, R10.2

- [ ] **T7 — Fallbacks** · est. 2 h · R1 · after T6
  - Files: `src/intake/main.ts`, `src/intake/view.ts`, `src/voice/webspeech.ts` (`listenOnce` 118)
  - Do: Web Speech fallback on 503, 429 or 5xx; the mic-denied help card; the text box; large text when phrase audio fails.
  - Done when: each row of the design's error table is checked manually (DevTools offline / block the route).
  - Satisfies: R9.1, R9.2, R9.3

- [ ] **T8 — Queue: Intake QR and "Intake ✓"** · est. 2 h · R1 · after T1
  - Files: `src/home/main.ts` (`renderQueue`, `load`), `src/index.html` (QR `<dialog>`), `src/styles/home.css`
  - Do:
    - An "Intake QR" action on waiting rows and in the add-patient success state.
    - The QR uses `cfg.publicUrl` (warn when it is localhost; FE-40).
    - Copy link; poll every 5 s while `document.visibilityState === "visible"`.
  - Done when: the badge appears within 10 s of submit without a reload.
  - Satisfies: R1.2, R6.1

- [ ] **T9 — Consult: intake card, draft merge, allergy chips** · est. 3 h · R1 · after T3
  - Files: `src/consult/render.ts` (`renderTalk`, done tick 144, tag 50–51), `src/consult/main.ts` (boot, `initialStage` 105, poll), `src/consult/store.ts` if needed
  - Do:
    - Card from `visit.intake` with the original text under each answer and the "Intake" marker.
    - A one-time draft merge into `note.qa` and `chiefComplaint`.
    - "Add to profile" (existing PATCH) → `refreshFlags`.
    - Exclude intake items from the Q&A done tick and `initialStage`.
    - Poll every 5 s while in Q&A with no intake.
  - Done when:
    - Penicillin added from intake turns an amoxicillin row red.
    - A reload doesn't duplicate drafts or jump stages.
  - Satisfies: R6.2, R6.3, R6.4, R6.5

- [ ] **T10 — Scripted intake mode for the tour** · est. 1.5 h · R1 · after T6 and CH-06.T7
  - Files: `src/intake/main.ts` (`&scripted=<script>` drives the same states with the story's answers and clips; submit carries `scriptKey`), `server/routes/intake.ts` (`scriptKey` honoured only with `DEMO_MODE=on`)
  - Done when: `&scripted=ta-lakshmi` completes with Wi-Fi off and needs no mic permission.
  - Satisfies: R11.1

- [ ] **T11 — Demo walk-in (Could)** · est. 2 h · R2 + R1 · cut first
  - Files: `server/routes/intake.ts` (`POST /api/intake/walkin {language}`, `DEMO_MODE` only, 20/day), `server/db/repos.ts`, `src/intake/main.ts` (`?walkin=1`), queue label "Walk-in (demo)"
  - Done when: three phones can start intakes at once from one printed QR.
  - Satisfies: R8.1, R8.2

- [ ] **T12 — Docs** · est. 1.5 h · R3 · last
  - Files:
    - `docs/system.md` §3 (data model: `intake_code`, `intake_json`, `intake_session`) and §4 (routes)
    - `docs/voice-flows.md` §10 (match the built flow; fix the URL drift D-44)
    - `docs/screens.md` (intake page, queue chip, intake card)
    - `docs/ai-pipeline.md` (intake stage)
  - Done when: no doc contradicts the code. The CH-02 status is set to Merged in [specs/README.md](../../README.md).

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1 | T1 |
| R1.2 | T8 |
| R1.3 | T2 |
| R2.1 | T4, T6 |
| R2.2, R2.3 | T2, T6 |
| R3.1 | T4, T6 |
| R3.2 | T6 |
| R4.1–R4.6 | T4, T5, T6 |
| R5.1 | T6 |
| R5.2, R5.3 | T1, T3 |
| R5.4 | T6 |
| R5.5 | T2 |
| R6.1 | T8 |
| R6.2–R6.5 | T9 |
| R7.1–R7.3 | T2 |
| R8.1, R8.2 | T11 |
| R9.1, R9.3 | T7 |
| R9.2 | T5, T7 |
| R10.1, R10.2 | T6 |
| R11.1 | T10 |

## Log
- 2026-12-09: Tasks written.
