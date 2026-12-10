---
change: CH-06
title: Stage demo — Tasks
---

# CH-06 · Stage demo — Tasks

Rules:
- One task = one commit (`feat(CH-06.T<n>): …`). Work in order unless the task is marked ∥ (can run in parallel).
- T1–T8 and T12 do **not** need CH-02 and can start on 9 Dec.
- Read [design.md](design.md) first. The frontend audit line references are relative to commit `c1a1391`.

- [ ] **T1 — Tour runner, types and coach upgrade** · est. 4 h · R1
  - Files:
    - new: `src/tour/types.ts`, `src/tour/runner.ts`, `src/tour/runner.test.ts`
    - changed: `src/lib/coach.ts`
  - Do: implement the runner as a pure state machine over an injected storage, so it can be tested with `node --test`:
    - statuses `idle / running / paused / failed / handover / done`
    - `start`, `pause`, `resume`, `next`, `prev` (re-shows the previous card without re-running side effects), `exit`, `retry`, `resumeOn(page)`
    - single-instance guard with a 10 s heartbeat
    - a per-beat timeout (default 15 s)

    In the coach: Prev / Next, a beat counter, and the failed and handover states.
  - Also: add `"src/**/*.test.ts"` to the `test` script in `package.json`. The runner file must not touch the DOM at import time.
  - Also: add a `speed` multiplier, read from `?tourSpeed=<n>` and honoured only when `cfg.demo` is true. It divides every `minMs`, so CH-08 can run both tours inside its 3-minute budget.
  - Done when: unit tests cover every transition, double start, and exit-clears-storage. `npm test` passes.
  - Satisfies: R9.1, R9.2, R9.4, R6.1 (engine side)

- [ ] **T2 — Script-key fixtures on the server** ∥ · est. 3 h · R2
  - Files:
    - `shared/schemas/api.ts` (`StructureInput`)
    - `server/ai/stage-runner.ts` (`scriptedFor`)
    - new: `shared/demo/index.ts`, `shared/demo/demo.test.ts`
    - `server/routes/visits.ts` (`/ai/structure`)
    - `server/app.test.ts`
  - Do:
    - Add the optional `scriptKey`; `DEMO_MODE=off` → 400 `script_not_allowed`; an unknown key → 400 `unknown_script`.
    - Add fixtures for `hi-ramesh:findings`, `:diagnosis`, `:plan` and `:rx-1/2` from the current tour dictations.
    - Keep the existing Q&A exact-match path.
  - Done when:
    - The API tests in the design's test plan pass.
    - The grounding test shows zero drops for every fixture.
  - Satisfies: R9.8

- [ ] **T3 — Demo tour route returns IDs; story reset; seed times** ∥ · est. 2 h · R2
  - Files: `server/app.ts` (`/api/demo/tour`, `/api/demo/reset`), `server/db/connection.ts` (migration: `demo_tag` on `patient` and `visit`), `server/db/seed.ts` (`clearTourVisit` → `createTourSession`, `resetDemo` in one transaction, `addDoneVisit` times), `server/db/repos.ts` (queue filter by `demo_tag`), `server/app.test.ts`
  - Do:
    - `DemoTourInput` / `DemoTourOutput` as designed. **Each tour creates its own patient and visit (token ≥ 900, `demo_tag`)** and never deletes shared rows (BUG-064). Reset deletes demo-tagged rows only, in one transaction (BUG-092).
    - Fix the seed times so that `arrivedAt ≤ startedAt ≤ confirmedAt`, including history visits.
  - Done when:
    - Two tours in a row create two sessions, and the first stays reachable (no 404).
    - The seed visits 14 and 15 are untouched.
    - 404 when `DEMO_MODE=off`.
    - A seed test asserts the time order.
  - Satisfies: R8.1, R8.2, R9.5; fixes BUG-011, BUG-064, BUG-092

- [ ] **T4 — Port the Hindi tour to the engine; remove the old tour** · est. 4 h · R1 · after T1–T3
  - Files:
    - new: `src/tour/context.ts`, `src/tour/scripts/hi-ramesh.ts`
    - changed: `src/home/main.ts` (`startTour` 389–417, auto-start 82), `src/consult/main.ts` (`runTour` 1445–1574, `touring` 82, URL param 293), `src/voice/dictation-box.ts` (`type()` returns the submit promise, 102–111)
  - Do:
    - `typeAndFile` awaits `onDictation`. "Delete last" deletes the amoxicillin row **by ID**.
    - Select Ramesh by the returned `patientId`.
    - Add `inert` outside `[data-tour-allow]`. Gate the tour button on `cfg.demo`.
    - Delete the old `dictora:tour` flag and the `tour=1` handling.
  - Done when:
    - The Hindi tour runs end to end in Rules **and** Live mode with a throttled network ("Slow 3G" in DevTools).
    - Close and reload do not restart the tour.
    - Double click starts one tour.
    - A forced 422 stops at the confirm beat with Retry / Skip / Exit.
  - Satisfies: R1.1 (Hindi option), R9.1–R9.7

- [ ] **T5 — Presenter mode and caption bar** ∥ · est. 4 h · R1
  - Files:
    - new: `src/lib/presenter.ts`, `src/lib/caption.ts`
    - changed: `src/styles/tokens.css`, `src/styles/components.css` (raw hex → tokens first), `src/styles/consult.css`, `src/lib/toast.ts`, `src/lib/shell.ts`, `src/consult/main.ts` (emit `dictora:caption` in `addSegment` 631)
  - Do:
    - Tokenise the raw hex values (docs drift D-39).
    - Add `:root.presenter` overrides and the presenter grid.
    - Move toasts to top-centre in presenter or tour mode.
    - Build the caption bar.
    - Support `?present=1`, P / Alt+P, and session persistence.
  - Done when: at 1280×720 with presenter mode on:
    - there is no horizontal scroll on home, consult, the boards or the Send tab;
    - the caption is readable from 8 m (manual check);
    - `npm run check` passes.
  - Satisfies: R4.1, R4.2, R4.3

- [ ] **T6 — Presenter hotkeys and Demo menu** · est. 2 h · R1 · after T1, T5
  - Files: new `src/tour/hotkeys.ts`; `src/lib/shell.ts` (`renderHeader`)
  - Do:
    - Hotkeys: Space, →, ←, P, L, Ctrl+Alt+R (confirm dialog → `POST /api/demo/reset`).
    - Hotkeys are ignored in editable elements and registered only when `cfg.demo`.
    - Demo menu items: Start tour (Tamil / Hindi), Reset, Presenter mode, Show intake QR (enabled after CH-02).
  - Done when:
    - Every hotkey works on home and consult.
    - Typing "p" in the Plan box does not toggle presenter mode.
    - No collision with Wispr Flow (`Ctrl+Win`, `Fn`, `Alt+Shift+Z`).
  - Satisfies: R6.1, R6.2

- [ ] **T7 — Lakshmi story data and fixtures** ∥ · est. 3 h · R3 + a native Tamil speaker
  - Files: new `shared/demo/lakshmi.ts`; `shared/demo/demo.test.ts`
  - Do:
    - Write every line in English first: consent, 5 intake answers, 2 interpreter turns, findings, diagnosis, plan, the amoxicillin line, read-backs and instructions.
    - Draft the Tamil text with the app's own `/api/speech/translate`; then **a native Tamil speaker reviews and corrects it**. Record the reviewer's initials in a comment.
    - Write fixture outputs whose `sourceText` values are verbatim substrings of the dictations.
    - Keep the story clinically plausible: acute pharyngitis; amoxicillin blocked by the penicillin allergy; the doctor then chooses an alternative *the doctor says*. Dictora never suggests one (C1).
  - Done when: the grounding test passes with zero drops, and the reviewer has signed off.
  - Satisfies: R1.2 (content), R1.3, R3.1 (content)

- [ ] **T8 — Tour audio generator, clips and the speak fallback chain** · est. 3 h · R2 · after T7
  - Files:
    - new: `scripts/gen-tour-audio.ts`, `src/public/tour-audio/ta-lakshmi/*`, `src/public/tour-audio/hi-ramesh/*`, `manifest.json`
    - changed: `src/voice/speak.ts`, `package.json` (`"tour:audio": "node --env-file-if-exists=.env scripts/gen-tour-audio.ts"`, `"tour:audio:check"`)
  - Do:
    - Generate one clip per patient-language line. Use a compressed codec if the TTS API offers one; total ≤ 6 MB.
    - The manifest stores a text sha256 per clip.
    - `speak(text, lang, {clip})` tries the clip, then cloud TTS, then browser TTS, then `{spoken:false}`.
    - On `NotAllowedError`, return `{spoken:false, reason:"autoplay"}`.
  - Done when:
    - With Wi-Fi off, every Tamil line plays from a clip.
    - Deleting one clip shows that line as large text and the tour continues.
    - `tour:audio:check` reports 0 stale clips.
  - Satisfies: R2.2, R2.3

- [ ] **T9 — Tamil tour beats (all except intake and handover)** · est. 5 h · R1 · after T4, T7, T8
  - Files: new `src/tour/scripts/ta-lakshmi.ts`; `src/home/main.ts` (language choice on Start); consult hooks in `src/tour/context.ts`
  - Do:
    - Beats 1 and 3–16 from the design's beat sheet, with each `minMs`.
    - Before CH-02 and CH-03 land, use the feature-switch fallbacks.
    - The language choice defaults to Tamil.
  - Done when:
    - The full tour runs in ≤ 3:30 with Wi-Fi off. The red allergy flag appears, read-back passes, confirm succeeds and the Tamil instructions play.
    - No console errors.
  - Satisfies: R1.1, R1.2, R2.1, R3.1

- [ ] **T10 — Intake beat with the phone frame** · est. 2 h · R1 · after CH-02 (intake page)
  - Files: `src/intake/main.ts` (`frame=1`, `scripted=` mode, `postMessage`), `src/tour/scripts/ta-lakshmi.ts` (beats 2–3), `src/home/main.ts` ("Show on screen" dialog with an `<iframe>`)
  - Done when:
    - Beat 2 plays the five scripted Tamil answers in the frame and submits.
    - The queue shows "Intake ✓" within 10 s.
    - The frame also works stand-alone for a judge's own phone.
  - Satisfies: R7.1, R1.2 (intake beats)

- [ ] **T11 — Live interpreter handover (L)** · est. 1.5 h · R1 · after CH-03 go decision (skip if CH-03 is cut)
  - Files: `src/tour/runner.ts` (handover state), `src/tour/scripts/ta-lakshmi.ts` (beats 7–8)
  - Done when: **L** at beat 7 pauses the script and enables the live push-to-talk; **L** again resumes at beat 9.
  - Satisfies: R3.2

- [ ] **T12 — Impact meter** ∥ · est. 3 h · R2 (route) + R1 (UI)
  - Files:
    - server: `server/routes/visits.ts` (impact route; add `words` to the `dictation` audit event 146–150), `server/db/repos.ts` (stats `intakesToday`, `avgCostInr`)
    - shared: `shared/schemas/api.ts`
    - client: new `src/consult/impact.ts`; `src/consult/render.ts` (`renderDone`), `src/home/main.ts` (`renderStats`, also render the existing `wisprDictations` stat, docs drift D-32)
    - tests: `server/app.test.ts`
  - Done when:
    - The Send tab shows 4 tiles after confirm.
    - A scripted run shows the "Demo run" chip.
    - The cost tile is hidden until CH-07.
    - The API test passes.
  - Satisfies: R5.1, R5.2

- [ ] **T13 — Rehearse, cut and update the docs** · est. 3 h · R3 · last
  - Files: `docs/demo.md` (tour v2 + run sheet), `docs/screens.md` §1 §8, `docs/design.md` §5 (presenter tokens), `docs/system.md` §4 (routes), [demo-runbook.md](../../quality/demo-runbook.md) §4 log
  - Done when:
    - 3 logged rehearsals of ≤ 3:30: Wi-Fi off, Wi-Fi on, and a noisy room.
    - Cuts are applied, and the docs match the code.
  - Satisfies: success measures

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1 | T4, T9 |
| R1.2 | T7, T9, T10 |
| R1.3 | T7 |
| R2.1 | T9 |
| R2.2, R2.3 | T8 |
| R3.1 | T7, T9 |
| R3.2 | T11 |
| R4.1–R4.3 | T5 |
| R5.1, R5.2 | T12 |
| R6.1 | T1, T6 |
| R6.2 | T6 |
| R7.1 | T10 |
| R8.1, R8.2 | T3 |
| R9.1–R9.7 | T1, T4 |
| R9.8 | T2 |

## Log
- 2026-12-09: Tasks written from the requirements and the frontend audit.
