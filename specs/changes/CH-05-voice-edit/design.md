---
change: CH-05
title: Voice edits — Design
docs-touched: [docs/voice-flows.md §5 (command grammar), docs/system.md §4, docs/ai-pipeline.md (edit stage)]
---

# CH-05 · Voice edits — Design

**Priority: Could.** Build only after every Must is merged. The prompt `prompts/runtime/edit.md` already exists but isn't loaded.

## Overview

"Dictora, change cetirizine to 5 days" becomes a **proposed** change. The server returns ID-based edit operations, a human-readable diff and nothing else; **it saves nothing** (C2). The doctor says "yes" or taps Apply. The client then applies the operations through the normal store, autosave and audit.

Operations target items **by ID, not by array index**. Index paths, which the LLM produces, are converted on the server. This keeps edits correct even if the note changed while the request was in flight (frontend audit FE-08).

```mermaid
sequenceDiagram
  participant D as Doctor
  participant B as Consult page
  participant S as Server
  D->>B: "Dictora, change cetirizine to 5 days"
  B->>B: parseCommand → {intent:"edit", text}
  B->>S: POST /api/ai/edit {visitId, instruction, noteVersion}
  S->>S: rules grammar or LLM(edit.md) → whitelist → apply to a copy → validate → enrich
  S-->>B: {ops, diff, summary, mode} or {ops:[], question}
  B->>D: diff panel "CETIRIZINE: duration — → 5 days" + spoken summary
  D->>B: "haan" / Apply
  B->>B: apply ops by id → readBack "pending" → refreshFlags → autosave → audit "edit" → Undo chip (8 s)
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Command intent | `shared/parse/commands.ts` (`parseCommand` 85–107) | changed | Wake word + an edit verb (change, make, set, remove, delete, add allergy) → `{intent:"edit", text}`. Checked **after** the fixed commands (R1.2). Plan and Prescription tabs only |
| Value parsers | `shared/parse/rx-line.ts` | changed | Export `parseFrequency`, `parseDuration`, `parseTiming`, `parseDose` (pulled out of `parseRxLine` 58–197, same behaviour) |
| Rules grammar | `shared/parse/edit-rules.ts` | new | Pure `parseEdit(instruction, note) → EditProposal`. Patterns: change/set/make `<drug>` `<field>` to `<value>`; make `<drug>` after/before food / at bedtime / empty stomach; `<drug>` for `<n>` days; remove/delete `<drug \| test \| advice>`; add allergy `<name>`. Drugs are matched against rows by `generic`, `brand` and `drugSpoken` through `matchDrugName` (`shared/clinical/match.ts`) |
| Edit ops | `shared/clinical/edit-ops.ts` | new | Types + `applyEditOps(note, ops)` (pure, by ID); `whitelisted(op)`; `diffOf(before, after, ops)` → labelled rows |
| Edit schemas | `shared/schemas/api.ts`, `shared/schemas/llm.ts` | changed | `EditInput`, `EditOutput`, `EditOp`; `LlmEdit {ops: JsonPatchOp[], summary}` |
| Route | `server/routes/visits.ts` (next to `/ai/structure`) | changed | `POST /api/ai/edit` |
| LLM stage | `server/ai/edit-runner.ts`, `server/ai/prompts.ts` (`PromptName` + `"edit"`) | new / changed | Live: prompt + note + instruction → `LlmEdit` → index paths converted to IDs → whitelist. Failure → rules |
| Diff UI | `src/consult/edit-diff.ts`, `src/consult/render.ts` | new / changed | Inline panel above the Rx table; Apply / Cancel; voice yes/no through the existing answer window |

## API contract

`POST /api/ai/edit`

```ts
EditInput  = z.object({ visitId: z.string(), instruction: z.string().min(3).max(500), noteVersion: z.number().int() });

EditOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), list: z.literal("rx"), id: z.string(),
             field: z.enum(["strength","dose","frequency","pattern","timing","route","durationValue","durationUnit","instructions"]),
             value: z.union([z.string(), z.number(), z.null()]) }),
  z.object({ op: z.literal("remove"), list: z.enum(["rx","investigations","advice"]), id: z.string() }),
  z.object({ op: z.literal("setFollowUp"), value: FollowUp.omit({ id: true, sourceText: true, provenance: true, flags: true }).partial() }),
  z.object({ op: z.literal("addAllergy"), name: z.string().min(2).max(60) }),
  z.object({ op: z.literal("addRx"), item: LlmRx }),   // only when the instruction fully states it (R2.5)
]);

EditOutput = z.object({
  ops: z.array(EditOp),
  summary: z.string(),
  diff: z.array(z.object({ label: z.string(), before: z.string(), after: z.string() })),
  mode: z.enum(["live", "rules"]),
  question: z.object({ text: z.string(), candidates: z.array(z.string()) }).nullable(),
});
```

| Case | Result |
|---|---|
| Stale `noteVersion` | 409 `version_conflict` (the client refetches and asks again) |
| Note locked | 423 `locked` |
| Ambiguous or nothing matches | 200 with `ops: []` and `question` (R2.4) |
| An op outside the whitelist | Dropped, with the warning "Ignored a change Dictora may not make" |
| An `addRx` the instruction does not fully state (no drug, or no dose/frequency/duration words) | Dropped (R2.5) |

The result is validated: `applyEditOps` on a copy must pass `ConsultationNote.parse`, and enrichment runs on the copy so that `diff` can show new flags ("⚠ allergy: penicillin").

Rate limit: the existing AI limiter (40/min), later the CH-01 budgets.

## Data

- Nothing new is stored by the route.
- On Apply, the client writes the note through autosave and posts the audit event `edit` `{ops: count, fields, mode}` through the existing `POST /visits/:id/audit`, without free text.
- `addAllergy` on Apply calls the existing `PATCH /api/patients/:id`.

## UI and states

- **Panel states:**
  - thinking ("Working out the change…")
  - proposal: the diff rows, spoken summary, Apply (Enter / "yes" / "haan") and Cancel (Esc / "no")
  - question: candidates as buttons, plus "say the row number"
  - nothing: "I couldn't find that. Say the medicine name or row number."
- **After Apply:**
  - edited rows flash, and their read-back shows "pending" (C3);
  - flags are recomputed;
  - an Undo chip shows for 8 s, using the existing undo snapshot (`main.ts` `undo` 985).
- The panel blocks other dictation into the Rx tab while open (avoids the races in FE-08 and FE-27).

## Error handling and fallbacks

| Failure | User sees | Recovery |
|---|---|---|
| LLM fails or times out | Rules result; "(Rules mode)" in the summary | — |
| Rules can't parse | The "nothing" state | Rephrase, or edit the cell by tap |
| 409 | "The note changed. Trying again…" | One automatic retry with the fresh version |
| Network | Toast | Edit by tap |

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | Grammar: 20 utterances (English + Hinglish: "cetirizine paanch din kar do", "pantop khane se pehle") → expected ops; ambiguous "change the tablet to 5 days" with 2 rows → question | `shared/parse/edit-rules.test.ts` |
| Unit | `applyEditOps` by ID; whitelist; `addRx` without dose words is dropped; an edited row resets `readBack` | `shared/clinical/edit-ops.test.ts` |
| API | Stale version 409; locked 423; a fake LLM returning `/plan/rx/0/generic` (not whitelisted) → dropped; LLM index paths converted to IDs | `server/app.test.ts` |
| Manual | Wispr Flow dictation of an edit; voice "haan" applies; Undo restores | voice matrix V10 |

## Alternatives considered

- **Apply on the server and return the new note.** Rejected: server writes race the client autosave (FE-12), and C2 wants nothing to change before Apply.
- **Index-based JSON Patch end to end.** Rejected: indices shift when rows are added or deleted during the request.
- **Server-side apply** (`POST /api/ai/edit/apply`: re-validate, write and audit in one transaction; server audit §5.3). This gives stronger audit integrity: the server, not the client, records what was accepted (see BUG-071). Adopt it after the finale together with server-side read-back evidence. For the finale, the client-side apply above reuses the existing autosave and is less code.
