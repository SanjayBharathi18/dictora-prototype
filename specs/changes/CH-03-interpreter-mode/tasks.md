---
change: CH-03
title: Interpreter mode — Tasks
---

# CH-03 · Interpreter mode — Tasks

Rules:
- One task = one commit (`feat(CH-03.T<n>): …`). Read [design.md](design.md) first.
- **Timebox:** T1–T6 must be done by **11 Dec 18:00** for the 20:00 go/no-go. If the gate says no-go, stop here, keep `INTERPRETER=off`, and move on (CH-06 uses scripted turns).
- Depends on CH-01 (budgets, models) and CH-02.T5 (cancellable recorder).

- [ ] **T1 — Term guard** ∥ · est. 2 h · R2
  - Files: new `shared/clinical/term-guard.ts` + `term-guard.test.ts`
  - Done when: the unit cases in the design pass, including Hindi number words ("paanch din") and drug brand/generic pairs from the formulary.
  - Satisfies: R2.3, R2.4 (logic)

- [ ] **T2 — Interpret service and streaming route** · est. 4 h · R2 · after T1
  - Files:
    - new: `server/interpret.ts`
    - changed: `server/speech.ts` (one-call `toEnglish`), `server/routes/speech.ts` (`/speech/interpret`), `server/config.ts` (`INTERPRETER`), `shared/schemas/api.ts` (`InterpretEvent`, `AppConfig.interpreter`), `server/app.test.ts`
  - Do:
    - Gates; NDJSON events; per-step timings; TTS per sentence with the first sentence sent as soon as it is ready; back-translation in parallel; a log line without text.
  - Done when:
    - API tests pass.
    - With a real key: `curl` with a 5 s English WAV prints events in order, and `ttsFirstMs` ≤ 3,500 on good Wi-Fi.
  - Satisfies: R2.1 (server), R2.2, R2.3, R2.4, R5.4 (server errors), R1.2 (server gate)

- [ ] **T3 — Segments with English and known speakers** ∥ · est. 2 h · R2 · **partly done** in CH-04 (BUG-022, `fix/stabilise`): the `english` column (migration 2), `POST` stores it, `GET /visits/:id/segments` returns segments in order, and the consult page rehydrates the transcript after a reload. Still to do here: `original` and source `interpreter`
  - Files: `server/db/connection.ts` (migration: `english` column), `server/db/repos.ts`, `server/routes/visits.ts` (`POST /visits/:id/segments` accepts `english`, `original`, source `interpreter`; new `GET /visits/:id/segments`), `shared/schemas/api.ts`, `server/app.test.ts`
  - Done when: segments round-trip with `english`, and the consult page can rehydrate the transcript after a reload (FE-10; record it as fixed).
  - Satisfies: R4.1

- [ ] **T4 — Push-to-talk recorder and minimal voice arbiter** · est. 3 h · R1 · after CH-02.T5
  - Files: `src/voice/cloud.ts` (`recordUntilStop`), new `src/consult/voice-session.ts`, `src/voice/speak.ts` (stop token across sentences, FE-20)
  - Do:
    - Holding a control stops TTS first.
    - TTS never starts while a control is held.
    - Reject recordings under 0.4 s.
    - Treat `blur` while held as a release.
  - Done when (manual):
    - Pressing Doctor during playback stops the audio within 100 ms and records.
    - No sound plays while a button is held.
  - Satisfies: R5.1, R5.2, R2.1 (capture), R3.1 (capture)

- [ ] **T5 — Interpreter UI** · est. 5 h · R1 · after T2, T4
  - Files: new `src/consult/interpreter.ts`; `src/consult/render.ts` (`renderTalk`), `src/consult/index.html`, `src/consult/main.ts` (wiring only), `src/styles/consult.css`
  - Do:
    - The toggle (disabled before consent; hidden when `!cfg.interpreter`).
    - Two push-to-talk buttons with F2 / F3.
    - The NDJSON reader with zod validation.
    - Turn cards with all the design's states; replay from memory; the Patient pulse; "Read aloud for doctor"; captions event.
  - Done when: a doctor turn and a patient turn work end to end with a real key, and every failure state can be forced from DevTools (block the route / go offline).
  - Satisfies: R1.1, R1.2, R1.3, R2.2, R2.5, R3.2, R3.3, R5.4 (UI)

- [ ] **T6 — Stop → summary without speaker inference; label** · est. 2 h · R2 + R1 · after T3, T5
  - Files: `shared/schemas/api.ts` (`StructureInput.context`), `server/ai/stage-runner.ts` (drop `turns` when `turnsKnown`), `src/consult/interpreter.ts` (stop triggers), `src/print/main.ts` (label)
  - Done when:
    - Stopping after 4 turns gives Q&A drafts and no duplicate turns.
    - The label shows in the turn list and on the patient sheet / Rx print that includes the conversation.
  - Satisfies: R4.2, R4.3

- [ ] **T7 — Go/no-go run (11 Dec 20:00)** · est. 1.5 h · R3 + a native Tamil speaker
  - Files: [demo-runbook.md](../../quality/demo-runbook.md) §4 log; this file's Log
  - Do: 10 doctor turns + 10 patient turns, in a noisy room, on a hotspot. Record the timings from the `done` events and the understanding score.
  - Done when: a decision is recorded here and in [specs/README.md](../../README.md). On no-go, set `INTERPRETER=off` in `.env.example` and on Railway.
  - Satisfies: Go/no-go gate

- [ ] **T8 — Replay and "Say it simpler" (Could)** · est. 2 h · R2 + R1 · only after go and after the Musts
  - Files: `server/routes/speech.ts` (`/speech/interpret/simplify`: LLM rewrite of the English into plain words, then the same pipeline), `src/consult/interpreter.ts`
  - Satisfies: R5.3

- [ ] **T9 — Docs** · est. 1 h · R3 · last
  - Files: `docs/voice-flows.md` (interpreter section, keys, states), `docs/system.md` §3 §4, `docs/screens.md` §2.2, `docs/integration.md` §2
  - Done when: the docs match the code, and the README status is set to Merged or Cut.

R6.1 (one laptop) is satisfied by the design: a single mic and no pairing. R6.2 (phone pairing) is a **Could** that is not designed or scheduled.

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1, R1.3 | T5 |
| R1.2 | T2, T5 |
| R2.1 | T2, T4 |
| R2.2 | T2, T5 |
| R2.3, R2.4 | T1, T2 |
| R2.5 | T5 |
| R3.1 | T4 |
| R3.2, R3.3 | T5 |
| R4.1 | T3 |
| R4.2, R4.3 | T6 |
| R5.1, R5.2 | T4 |
| R5.3 | T8 |
| R5.4 | T2, T5 |
| R6.1 | design (no task) |
| R6.2 | not scheduled (Could) |
| Gate | T7 |

## Log
- 2026-12-09: Tasks written.
