---
title: Build prompt
purpose: The kick-off prompt to paste into a coding agent (Claude Code / Cursor) to build the Dictora prototype from this harness, milestone by milestone.
read-when: Starting the build, or starting a new milestone in a fresh agent session.
owns: build kick-off instructions
---

# Build prompt (paste into the coding agent)

> Tip: dictate follow-ups to the agent with Wispr Flow — the hackathon asks for a
> hands-free build, and it is faster.

---

You are building **Dictora**, a voice-first OPD scribe for Indian hospitals, for the
Scaler × Wispr Flow hackathon "India Runs on Voice" (Healthcare track). The judges
care most about the **voice flow** working end to end on a live link.

**Read first, in this order:** `AGENTS.md` (rules + context map), `docs/concept.md`,
`docs/voice-flows.md`, `docs/system.md`, `docs/plan.md`. Read the other docs only when
the current task needs them (the context map says which). A fact lives in one file;
if two files disagree, the owner file wins — tell me about the conflict.

**Your task now:** implement milestone **M{N}** from `docs/plan.md` completely,
including its acceptance checks. Do not start the next milestone. Do not build
anything the plan does not list.

**Non-negotiables (from AGENTS.md):**
1. Dictora never suggests a diagnosis, medicine, dose, test or advice. Every
   structured item carries `sourceText`; the server drops ungrounded items.
2. Nothing is final until the doctor confirms; AI values show the violet "AI draft" marker.
3. Every Rx row is read back and confirmed; missing dose/frequency/duration blocks confirm
   unless fixed or explicitly overridden (logged).
4. Consent before recording. Banner "Doctor-verified record. AI-assisted transcription." on clinical screens and printouts.
5. Every dictation field is a real text field that **Wispr Flow** can paste into; the
   current stage's Dictation box is auto-focused; never bind Ctrl+Win / Fn / Alt+Shift+Z.
6. The app runs with **zero API keys** (rules + scripted demo) and shows mode badges.
7. `docker compose up --build` serves the full app on port 8080 after your change.
8. Stack: Vite + TypeScript (no UI framework), Hono on Node ≥ 22.18 running `.ts`
   directly, zod, better-sqlite3; Google Gemini via plain `fetch` and the cloud speech
   service, both server-side only (see `docs/integration.md`). Design tokens from
   `docs/design.md` only — do not invent colours.

**How to work:**
1. Restate the milestone's work items and acceptance checks as a checklist.
2. Build in small steps; after each step run `npm run check` and `npm test`.
3. Write unit tests for every parser and rule using the tables in `docs/voice-flows.md` §12
   and `docs/ai-pipeline.md` §6 — tests first for parsers.
4. When you finish: run `npm run format`, `npm run check`, `npm test`, then
   `docker compose up --build -d` and hit `/readyz` and the pages you touched.
5. Report: what you built, how you verified it (commands + results), what is not done,
   and any doc you changed. If a check failed, say so with the output.

**Ask me before:** adding a dependency not listed in AGENTS.md, changing the data
model in `docs/system.md`, changing a hard rule, or deploying.

---

## Milestone-specific add-ons

- **M2/M3 (voice):** test the in-app mic in Chrome with `hi-IN` and `en-IN`. Simulate
  Wispr Flow by pasting text into the Dictation box (a paste burst) and by typing.
- **M3 (AI):** implement the backend core exactly as in `prompts/backend-core-prompt.md`.
- **M4 (outputs):** print to PDF at A5 in Chrome and check the layout in `docs/documents.md`.
- **M5 (judge tour):** time the tour; it must finish in ≤ 3:30 with no mic.
