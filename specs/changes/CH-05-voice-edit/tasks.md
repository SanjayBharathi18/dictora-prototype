---
change: CH-05
title: Voice edits — Tasks
---

# CH-05 · Voice edits — Tasks

**Could.** Start only when every Must in [specs/README.md](../../README.md) is merged and the demo is frozen-ready. This change is cut first.

- [ ] **T1 — Export value parsers; rules grammar** · est. 3 h · R2
  - Files: `shared/parse/rx-line.ts` (export `parseFrequency`, `parseDuration`, `parseTiming`, `parseDose`; no behaviour change), new `shared/parse/edit-rules.ts` + `edit-rules.test.ts`
  - Done when: the 20-utterance test passes, and the existing `parsers.test.ts` is unchanged and green.
  - Satisfies: R2.2 (rules), R2.4, R2.5

- [ ] **T2 — Edit ops: apply, whitelist, diff** ∥ · est. 2 h · R2
  - Files: new `shared/clinical/edit-ops.ts` + `edit-ops.test.ts`; `shared/schemas/api.ts` (`EditOp`, `EditInput`, `EditOutput`)
  - Satisfies: R2.3, R3.2 (readBack reset logic)

- [ ] **T3 — Route and live stage** · est. 3 h · R2 · after T1, T2
  - Files: `server/routes/visits.ts`, new `server/ai/edit-runner.ts`, `server/ai/prompts.ts` (`"edit"`), `shared/schemas/llm.ts` (`LlmEdit`), `server/app.test.ts`
  - Done when: the API tests in the design pass, and rules mode works with no keys.
  - Satisfies: R2.1, R2.2 (live), R2.3

- [ ] **T4 — Edit intent in the command parser** ∥ · est. 1 h · R1
  - Files: `shared/parse/commands.ts`, `shared/parse/parsers.test.ts`
  - Done when:
    - Fixed commands still win ("Dictora delete last" stays `delete_last`).
    - "Dictora change cetirizine to 5 days" → `edit`.
    - Plain dictation is unaffected.
  - Satisfies: R1.1, R1.2

- [ ] **T5 — Diff panel, Apply / Cancel, Undo** · est. 3 h · R1 · after T3, T4
  - Files: new `src/consult/edit-diff.ts`; `src/consult/main.ts` (`runCommand` 818 → edit), `src/consult/render.ts`
  - Done when:
    - Voice "haan" applies, Esc cancels and Undo restores.
    - The edited row's read-back is pending.
    - The audit event is written.
  - Satisfies: R3.1, R3.2

- [ ] **T6 — Docs** · est. 0.5 h · R3
  - Files: `docs/voice-flows.md` §5, `docs/system.md` §4, `docs/ai-pipeline.md`

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1, R1.2 | T4 |
| R2.1 | T3 |
| R2.2 | T1, T3 |
| R2.3 | T2, T3 |
| R2.4, R2.5 | T1 |
| R3.1 | T5 |
| R3.2 | T2, T5 |

## Log
- 2026-12-09: Tasks written.
