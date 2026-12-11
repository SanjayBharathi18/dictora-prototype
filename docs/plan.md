---
title: Build plan
purpose: The order of work, milestones, acceptance tests per milestone, and the pre-submission checklist.
read-when: Starting work, choosing the next task, or deciding whether something is in scope.
owns: work items, order, milestones, acceptance criteria, cut list
---

# Build plan

## Build status (30 Nov 2026)

| Milestone | Status | Verified by |
|---|---|---|
| M0 Skeleton | Done, except Docker | `npm run check`, `/readyz`. **Docker build not run yet** (Docker is not installed on the build machine) |
| M1 Queue & patients | Done | API test + browser: quick-add parse, returning-patient lookup by phone |
| M2 Voice core | Done | Browser: consent TTS + answer, Wispr Flow-style paste burst filed, commands, F2/Alt/Ctrl hotkeys. Live mic needs a manual check on a machine with a microphone |
| M3 Stages & AI pipeline | Done. LLM is now Google Gemini (plain fetch, model fallbacks); consult tabs are Q&A → Diagnosis → Plan → Prescription → Send | Unit/API tests; browser tour |
| M4 Review, read-back, confirm, outputs | Done | Browser: read-back, confirm gate, A5 Rx, lab slip, nurse board, pharmacy, take-home page |
| M5 Judge tour & polish | Done, except Playwright e2e and the live deploy | Tour runs in ~2 min with no console errors at 1280 and 1440 px |
| M2b Cloud speech | Done: in-app mic uses the Indian-language cloud speech service (chunked WAV → `/api/speech/*`, translation, patient-language voice); Web Speech fallback; header "Patients speak" picker | Manual check with a microphone |
| M5b Send + hosting | Done: Send tab (WhatsApp / SMS links, copy message); `railway.json` for the live link | Browser |
| M6 Tier 2 | Partly: sound-alike flags, allergy check, take-home QR, repeat-last-Rx built. Not built: voice-edit LLM stage, intake kiosk, SMS/WhatsApp gateway | — |

Rule: finish a milestone end to end (works in `docker compose up --build` and on the
live link, tests pass) before starting the next. If time runs out, cut from the
bottom of the **cut list** (§4), never from Tier 1 safety items.

## M0 — Skeleton and container (target: 1–2 h)

- `package.json` (scripts from [system.md](system.md) §2), `tsconfig.json`, `src/tsconfig.json`,
  `vite.config.ts` (multi-page: every `src/*/index.html`), Prettier.
- `server/main.ts` + `app.ts`: Hono, `/healthz`, `/readyz`, `/api/config`, static `dist/`, JSON logs, SIGTERM.
- `server/config.ts`: zod-validated env with defaults ([system.md](system.md) §6).
- SQLite connection + migrations + seed ([demo.md](demo.md) §1).
- `src/styles/tokens.css` from [design.md](design.md); header + banner + badges component.
- Dockerfile + compose working ([guides/docker-setup.md](../guides/docker-setup.md)).

**Accept**: `docker compose up --build` → `http://localhost:8080` shows the header,
banner and "Demo data" badge; `/readyz` 200; data survives `docker compose restart`.

## M1 — Queue and patients (target: 2–3 h)

- Queue page with stats tiles, table, Start buttons.
- Add patient dialog: Quick-add box (Wispr Flow-ready) + F2 mic + form; `parseQuickAdd` rules; lookup; revisit card; create visit.
- APIs: queue, patients lookup/create/summary, visits create/start.

**Accept**: say/type "Token 17, Arjun Mehta, 33, male, phone 9000000017, Hindi" → row appears;
type phone 9845012345 → Ramesh found as returning patient.

## M2 — Voice core (target: 3–4 h)

- `VoiceSource` seam: `cloud` (chunked cloud STT), `webspeech` (fallback), `wispr-desktop` (burst detector), `scripted`.
- Mic button + state machine + level meter + earcons; `speak()` with voice fallback.
- `parseCommand()` + hotkeys; command toast.
- Consent stage (TTS + answer mode + tap fallback).

**Accept**: Chrome: consent spoken in Hindi, "haan" accepted; "Dictora next" moves stage;
Wispr Flow text "Dictora next" also works; a browser with no Web Speech and no cloud
speech shows "Live mic needs Chrome or Edge" in the mic dock.

## M3 — Consultation stages + AI pipeline (target: 5–6 h)

- Q&A: live transcript (original + English), segments saved, stop → `qa` stage → Doctor / Patient turns in English with originals, Clinical Q&A summary; mentioned chips.
- Diagnosis (findings + diagnosis in one box) / Plan / Prescription: Dictation boxes → rules draft → `/api/ai/structure` → merge.
- Server: stage runner (live/rules/scripted), prompts loader, zod outputs, grounding guard, enrichment
  (formulary, LASA, missing fields, frequency↔pattern, allergy), `StagePatch`.
- Plan router + "Filed under" toast (no filed-to chips); Rx table with flags; delete last + undo; autosave with version.
- All parser unit tests from [voice-flows.md](voice-flows.md) §12 and [ai-pipeline.md](ai-pipeline.md) §6.

**Accept**: the scripted consultation produces exactly the expected items; with a real
key the live path produces the same structure; with no key Rules mode still fills
vitals and the Rx rows.

## M4 — Review, read-back, confirm, outputs (target: 4–5 h)

- Prescription tab; read-back protocol; blocking list; confirm API with gates + overrides.
- Print: A5 Rx, lab slip, nursing sheet ([documents.md](documents.md)).
- Patient instructions: template layer + LLM layer + faithfulness check; Play.
- Pharmacy and nursing boards; share code + `/patient/` take-home page + QR; Send tab (WhatsApp / SMS / copy).

**Accept**: confirm blocked while Cetirizine lacks duration; fix by voice → read-back → confirm →
duration saved; A5 PDF looks right; Hindi instructions play; nurse board shows the injection.

## M5 — Judge tour, polish, deploy (target: 3–4 h)

> Round 2 history: the judge tour was removed on 11 Dec 2026 (decision A9, CH-17); the demo story is now the knee journey ([demo.md](demo.md) §3).

- Judge tour overlay driving the scripted source ([demo.md](demo.md) §3).
- Stats: minutes saved, % AI fields edited (from audit).
- `/flow-dictionary.txt`.
- Accessibility pass (keyboard, focus, labels, contrast), reduced motion, Large text toggle.
- Playwright e2e of the judge tour.
- Deploy live link; README with GIF, links, setup, "How we used Wispr Flow", "How we used AI".

**Accept**: a fresh person opens the live link on a laptop and finishes the tour in ≤ 3:30
without help; `npm test`, `npm run check`, e2e green.

## M6 — Tier 2 (only after M5 is live)

In this order: voice edits (`edit` stage) → intake kiosk → allergy/LASA polish →
take-home page polish → incremental Q&A while talking → server-side SMS / WhatsApp Business API.

## 4. Cut list (cut from the bottom first)

1. (keep) Consent, Q&A conversation, Diagnosis, Plan, Prescription with flags, read-back, confirm, Send, A5 Rx, patient voice, judge tour, Docker
2. Lab slip and nursing board
3. Pharmacy view
4. Take-home QR page
5. Stats "AI edits %"
6. Tier 2 items
7. Tier 3 items

## 5. Pre-submission checklist

- [ ] Live link HTTPS; mic works in Chrome desktop + Android Chrome; demo reset done.
- [ ] Judge tour ≤ 3:30, no console errors.
- [ ] Works with no keys (Rules/scripted) and with keys (Live AI).
- [ ] Wispr Flow dictation tested in every Dictation box on Windows and Mac.
- [ ] TTS voices checked for hi, kn, ta, te, bn, mr on the demo machine; fallbacks OK.
- [ ] README complete; video and deck links added; licence file (MIT) present.
- [ ] No secrets in the repo: `npm run secrets:check` passes. The Round 2 speech key (`server/builtin-keys.ts`) was removed (BUG-001) and must be revoked at the provider; it stays in old history (ADR-001). All keys live only in `.env` / host variables.
