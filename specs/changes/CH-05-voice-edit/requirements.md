---
change: CH-05
title: Voice edits — "Dictora, change cetirizine duration to 5 days"
status: Proposed
priority: Could (good candidate to build live on finale day)
owner: R2 (server), R1 (UI)
depends-on: [CH-01]
constitution: [C1, C2, C3, C10, C11]
---

# CH-05 · Voice edits — Requirements

## Why
Today a doctor fixes a row by re-dictating the whole medicine or tapping a cell. A spoken edit is
faster and is the "Tier 2" item already designed in [docs/voice-flows.md](../../../docs/voice-flows.md)
and [docs/ai-pipeline.md](../../../docs/ai-pipeline.md) (`edit` stage); the prompt
`prompts/runtime/edit.md` exists but is not loaded. It is small, visible and safe — a good feature to
build **live, by voice, on finale day** if the organizers expect on-site building.

## Requirements (EARS)

### CH-05.R1 Recognise an edit
- **R1.1** WHEN a dictation (in-app mic, Wispr Flow or typed) on the Plan or Prescription tab starts with the wake
  word and an edit verb — "Dictora change / make / set / remove / delete / add allergy" — THE SYSTEM SHALL
  treat it as an edit instruction, not as new content.
- **R1.2** THE existing fixed commands ("Dictora delete last", "next", "confirm"…) SHALL keep priority.

### CH-05.R2 Turn the instruction into a safe patch
- **R2.1** THE server SHALL expose `POST /api/ai/edit { visitId, instruction, noteVersion } → { ops, summary, mode }`.
- **R2.2** **Live:** Gemini with `edit.md` returns JSON Patch ops. **Rules:** a deterministic grammar handles:
  change `<drug>` duration/dose/frequency/timing to `<value>`; make `<drug>` after/before food; remove
  `<drug|test|advice>`; add allergy `<name>`.
- **R2.3** THE SYSTEM SHALL apply ops to a copy of the note, allow only whitelisted paths
  (`/plan/rx/<i>/{strength,dose,frequency,pattern,timing,route,durationValue,durationUnit,instructions}`,
  `remove /plan/rx/<i>`, `remove /plan/investigations/<i>`, `remove /plan/advice/<i>`, `/plan/followUp/*`,
  patient allergy add), validate the result with the `ConsultationNote` zod schema, and re-run enrichment
  (missing fields, allergy, LASA).
- **R2.4** IF the instruction is ambiguous or names nothing that exists, THEN THE SYSTEM SHALL return no ops and
  a question ("Which one — Paracetamol or Pantoprazole?") with the candidates.
- **R2.5** THE SYSTEM SHALL never add a new medicine through an edit unless the instruction fully states it; then
  `sourceText` = the instruction and unspecified fields are null (C1).

### CH-05.R3 The doctor approves
- **R3.1** THE UI SHALL show the summary as a diff ("CETIRIZINE: duration — → 5 days") with **Apply** (voice "yes" /
  "haan" or button) and **Cancel**; nothing changes before Apply (C2).
- **R3.2** WHEN applied, every edited Rx row SHALL return to `readBack: "pending"` (C3), flags SHALL be recomputed,
  an `edit` audit event SHALL be written, and an **Undo** chip SHALL show for 8 s.

## Latency budget
| Interaction | Target |
|---|---|
| Rules edit → diff shown | ≤ 300 ms |
| Live edit → diff shown | ≤ 4 s (rules result shown first when it matches) |

## Success measures
- The tour's "fix Cetirizine" beat works with "Dictora change cetirizine to one tablet for 5 days".
- Unit tests: 12 edit utterances (English + Hinglish) → expected ops; path whitelist rejects others.
