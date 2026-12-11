---
title: Codebase map
purpose: Where things live, how the layers depend on each other, and which files to open for a given change.
read-when: Before starting any task in specs/changes/; when a bug report names a behaviour but not a file.
owns: folder map, layering rules, "where to change X" index, where planned modules go
---

# Codebase map (9 Dec 2026)

This map is for finding your way. It does **not** own facts about behaviour:
- behaviour that is true today → `docs/`, corrected by [current-state.md](current-state.md);
- line-level detail → the two audits:
  - [frontend audit](audits/frontend-audit-2026-12-09.md) §1 for `src/` and the `shared/` files the client uses;
  - [server audit](audits/server-audit-2026-12-09.md) §1 for `server/` and `shared/`.

**Line numbers drift.** The audits and the change designs cite lines as of 9 Dec. Search for the function name before you edit.

## 1. Folders

```
dictora-prototype/
├── AGENTS.md / CLAUDE.md     agent harness: hard rules, stack, code rules, workflow (read first)
├── README.md                 judge-facing readme ("How we used AI")
├── Dockerfile, docker-compose.yml, railway.json   one-command start on :8080, volume /data
├── .env.example              every env var, no values (C7: the app starts without .env)
├── package.json              scripts: dev, build, start, check (tsc ×2), test (node --test), format
├── server/                   Hono API + LLM and speech clients + SQLite (Node ≥ 22 runs .ts directly)
│   ├── main.ts               boot: config → DB → seed → prompts → LLM → speech → serve
│   ├── app.ts                middleware (log, headers), error envelope, /api/config, /api/demo/*, static dist/
│   ├── config.ts             env → zod → derived modes (llmMode, sttProvider, tts, publicUrl)
│   ├── http.ts               Deps type, ApiError, body() + zod, rate limiter
│   ├── speech.ts             speech provider client: transcribe / translate / speak
│   ├── builtin-keys.ts       committed key: to be deleted (CH-01.T1). Never print its value
│   ├── routes/               patients.ts · visits.ts (queue, consult, confirm, boards, share) · speech.ts
│   ├── ai/                   llm.ts (Gemini REST, model chain) · stage-runner.ts (scripted → live → rules, grounding) · instructions.ts · prompts.ts
│   └── db/                   connection.ts (migrations) · repos.ts (row ↔ API objects) · seed.ts (demo data, reset, tour)
├── shared/                   pure TypeScript used by server AND client (no I/O)
│   ├── schemas/              note.ts (ConsultationNote) · llm.ts (LLM output contracts) · api.ts (API bodies, entities)
│   ├── parse/                rules engine: numbers, findings, diagnosis, rx-line, plan-router, commands (wake word, yes/no), qa-rules, quick-add
│   ├── clinical/             formulary, match (drug spotting), enrich (flags), stage-patch (patch ↔ note), gates, ground, faithful, readback, share-message
│   ├── i18n/                 languages + consent text · patient-instruction templates
│   └── demo/                 script.ts (judge-tour utterances + scripted outputs)
├── src/                      Vite multi-page client, strict TS, no framework
│   ├── index.html + home/    queue, add patient by voice, judge tour steps 1–2
│   ├── consult/              main.ts (1,574 lines: the whole consult) · render.ts (DOM) · store.ts (state + autosave)
│   ├── print/ patient/ pharmacy/ nursing/   one page each
│   ├── voice/                cloud.ts (chunk recorder + voice detector) · webspeech.ts · speak.ts (TTS seam) · dictation-box.ts (Wispr burst) · mic-dock.ts · earcons · scripted
│   ├── lib/                  api.ts (fetch wrapper) · shell.ts (config, header, badges, banner) · coach.ts (tour card) · dom.ts (h()) · toast · prefs · format
│   └── styles/               tokens.css (design tokens) · base · components · consult · home · boards · print
├── prompts/runtime/          LLM system prompts loaded at boot (intake.md and edit.md exist but nothing loads them)
├── docs/                     current truth (see the AGENTS.md context map)
├── guides/                   human setup guides (Wispr Flow, Docker, accounts)
├── specs/                    spec-driven workflow: constitution, product, discovery, changes, adr, quality, templates
│   └── _internal/            pitch and jury notes. Git-ignored; never push
└── submission/               Round 2 deck and product brief (PDF + HTML)
```

Size today: `src/` ≈ 8.1K lines; `server/` + `shared/` ≈ 5.9K lines.

The hot spots are `src/consult/main.ts` (1,574) and `src/consult/render.ts` (1,267). Don't split them before the finale (C14).

## 2. Layering rules (confirmed by grep on 9 Dec; keep them true)

```
src/ ──imports──▶ shared/ ◀──imports── server/
  ✗ src/ never imports server/ (and never builtin-keys.ts)
  ✗ shared/ never imports server/ or src/, and does no I/O (no fetch, no fs, no DOM)
```

- **One clinical engine on both sides.** The client runs the same `applyPatch`, `refreshFlags` and `blockingIssues` as the server (`src/consult/store.ts` → `shared/clinical/*`). So a change to a gate or flag in `shared/` changes **both** the confirm API and the on-screen blockers. Test it in `shared/`, then check the consult UI.
- **Boundaries are zod.** Request bodies (`shared/schemas/api.ts`), LLM output (`shared/schemas/llm.ts`) and stored notes (`shared/schemas/note.ts`) are all parsed. Schema changes are **additive with defaults** so that old rows still parse (CH-04.T9 makes reads tolerant).
- **Dependencies are injected.** Routes get `Deps` (`server/http.ts`): `cfg`, `repos`, `llm | null`, `speech | null`, `prompts`. Tests pass `llm: null` and `speech: null` today. A fake `LlmCall` can be injected (see [test-strategy.md](../quality/test-strategy.md) §1).
- **Modes are honest.** Every stage result carries `mode` (`live`, `rules` or `scripted`) and item `provenance`. The UI badges come from `/api/config` plus the per-call mode. Never label rules or scripted output as live (C9).

## 3. Where to change X

| I want to change… | Open first | Also check | Tests |
|---|---|---|---|
| What counts as "yes" / "no" (consent, read-back) | `shared/parse/commands.ts` (`parseYesNo`) | `src/consult/main.ts` (`waitAnswer`, `askConsent`, `runReadBack`) | `shared/parse/parsers.test.ts` |
| A voice command ("Dictora next / delete last / …") | `shared/parse/commands.ts` (`TABLE`, `parseCommand`) | `src/consult/main.ts` (`runCommand`) | `parsers.test.ts` |
| How a spoken prescription is parsed (rules mode) | `shared/parse/rx-line.ts` (`FREQ_MAP`, `TIMING_MAP`, `parseRxLine`) | `shared/parse/plan-router.ts` (`classifyClause`, `parsePlan`), `shared/parse/numbers.ts` | `parsers.test.ts` (Rx lines, plan router) |
| Drug recognition, brands, sound-alikes | `shared/clinical/formulary.ts`, `shared/clinical/match.ts` (`findDrugs`, `bestFuzzy`) | `server/ai/stage-runner.ts` (formulary hints in `renderInput`) | `parsers.test.ts`, `clinical.test.ts` |
| Flags on an Rx row (missing field, allergy, LASA, formulary) | `shared/clinical/enrich.ts` (`computeRxFlags`) | `shared/clinical/allergy.ts` (CH-04.T3, new), `src/consult/render.ts` (`flagChip`) | `clinical.test.ts`, `allergy.test.ts` |
| What blocks confirm | `shared/clinical/gates.ts` (`blockingIssues`) | `server/routes/visits.ts` (confirm), `src/consult/render.ts` (`renderReview`) | `clinical.test.ts`, `server/app.test.ts` (confirm 422) |
| Grounding (drop items not said) | `shared/clinical/ground.ts` → `shared/clinical/verify.ts` (CH-04.T2) | `server/ai/stage-runner.ts` (`ground`) | `verify.test.ts`, scripted-stage golden test |
| An LLM stage: prompt, contract, fallback | `prompts/runtime/<stage>.md`, `shared/schemas/llm.ts` | `server/ai/stage-runner.ts` (`rulesFor`, `scriptedFor`, `renderInput`), `server/ai/prompts.ts` (`PromptName`), `docs/ai-pipeline.md` | `app.test.ts` with a fake `LlmCall` |
| Model choice, timeouts, fallback chain | `server/ai/llm.ts` (`PER_MODEL_MS`, `RETRYABLE`, loop) | `server/config.ts` (`LLM_MODEL`, `LLM_FALLBACK_MODELS`), `server/ai/model-health.ts` (CH-01.T3, new) | fake `fetch` tests (CH-01.T3) |
| Speech provider calls (STT, translate, TTS) | `server/speech.ts` | `server/routes/speech.ts` (limits, error mapping), `src/voice/cloud.ts`, `src/voice/speak.ts` | runtime checks B1, B7 ([runbook](../quality/demo-runbook.md)) |
| Mic recording, pauses, chunking | `src/voice/cloud.ts` (`createChunkRecorder`, `onAudio`) | `src/consult/main.ts` (`startCloud`, `stopMic`, `afterMic`), `src/voice/mic-dock.ts` | `src/voice/level.test.ts` (CH-04.T12); voice matrix V1, V2 |
| TTS playback and stopping | `src/voice/speak.ts` | `src/consult/main.ts` (`speakOut`) | voice matrix V5, V8 |
| Wispr Flow burst detection | `src/voice/dictation-box.ts` | `src/consult/main.ts` (`onDictation`) | voice matrix V4 |
| How a stage result merges into the note | `shared/clinical/stage-patch.ts` (`toPatch`, `applyPatch`) | `src/consult/main.ts` (`structureMany` → `src/consult/structure-queue.ts`, CH-04.T10) | `clinical.test.ts`, `structure-queue.test.ts` |
| Autosave, versions, 409 | `src/consult/store.ts` (`doSave`, `setNote`) | `server/routes/visits.ts` (note PUT), `server/db/repos.ts` (`notes.put`) | `app.test.ts` (stale PUT 409) |
| Consent | `src/consult/main.ts` (`askConsent`, `saveConsent`), `shared/i18n/languages.ts` (`CONSENT_TEXT`) | `server/routes/visits.ts` (consent route), `server/consent.ts` (CH-04.T4, new) | `app.test.ts` (consent gate) |
| Read-back | `shared/clinical/readback.ts` (`readBackText`) | `src/consult/main.ts` (`runReadBack`, `skipReadBack`), `gates.ts` | `clinical.test.ts` |
| The consult screen layout or a panel | `src/consult/render.ts` (`renderTalk`, `renderExam`, `renderDx`, `renderPlan`, `renderRx`, `renderReview`, `renderDone`) | `src/consult/index.html`, `src/styles/consult.css`, `docs/screens.md`, `docs/design.md` | manual at 1280×800 and 1024×768 |
| Colours, type, spacing | `src/styles/tokens.css` | `docs/design.md` (owns the tokens), presenter overrides (CH-06.T5) | visual check |
| Header, badges, banner | `src/lib/shell.ts` (`initShell`, `modeBadges`, `renderHeader`) | `/api/config` in `server/app.ts` | — |
| Queue page, add patient, lookup | `src/home/main.ts`, `src/index.html` | `server/routes/patients.ts` (lookup, quick-add), `shared/parse/quick-add.ts` | `parsers.test.ts` (quick add) |
| Printed sheets | `src/print/main.ts` (`rxSheet`, `labSheet`, `nursingSheet`, `patientSheet`) | `docs/documents.md` | manual print preview |
| Patient take-home page and share | `src/patient/main.ts` | `server/routes/visits.ts` (share), `server/ai/instructions.ts`, `shared/i18n/instructions.ts`, `shared/clinical/faithful.ts` | `app.test.ts` (share), `clinical.test.ts` (faithfulness) |
| Pharmacy / nursing boards | `src/pharmacy/main.ts`, `src/nursing/main.ts` | `server/routes/visits.ts` (`/pharmacy`, `/nursing`, `mark`) | — |
| Database tables, migrations | `server/db/connection.ts` (`MIGRATIONS`) | `server/db/repos.ts`; append a migration at merge time, never edit a merged one | migration test (first change that adds one) |
| Demo data, reset, judge tour | `server/db/seed.ts`, `shared/demo/script.ts` | `server/app.ts` (`/api/demo/*`), `src/home/main.ts` (`startTour`), `src/consult/main.ts` (`runTour`), `src/lib/coach.ts` → `src/tour/*` (CH-06) | Hindi tour e2e (CH-08) |
| Env vars | `server/config.ts` (`Env`) | `.env.example`, `docs/system.md` §6, `guides/docker-setup.md` | `app.test.ts` (keys) |
| Request limits, headers, rate limits | `server/http.ts` (`createRateLimiter`), `server/app.ts` (middleware) | `server/guard.ts` (CH-01.T4, new), `server/hardening.ts` (CH-04.T8, new) | `app.test.ts` |
| Logging | `server/log.ts`, request log in `server/app.ts` | never log transcript text, keys or share codes | — |
| Patient-app text (7 languages) | `shared/i18n/ui/<feature>.ts` | `shared/i18n/t.ts` (`DICTIONARIES`) | `src/me/strings.test.ts`, `shared/i18n/t.test.ts` |
| Sharing: QR, code, her yes, revoke | `server/record/share.ts`, `server/routes/p4-share.ts` | `src/me/views/share.ts`, `src/record/claim.ts` | `server/p4share.test.ts` |
| The next doctor's brief, open loops, ask the record | `shared/record/{brief,open-loops,retrieve,verify-answer}.ts` | `server/record/{ask,extract,since}.ts`, `src/record/{brief-view,ask-view}.ts` | `server/p4share.test.ts`, `shared/record/*.test.ts` |
| Uploads, recordings, ABHA (demo) | `server/routes/p4-sources.ts`, `server/record/{items,read-upload,summarise-recording,abha-demo}.ts` | `src/me/views/{upload,record-visit}.ts`, `src/me/sources/` | `server/p4sources.test.ts` |
| Talk to my prescription (P2): emergencies, intent, answers, forwards, the inbox | `shared/patient/{emergency,intent,drug-classes,answer-templates}.ts`, `server/patient/assistant.ts` | `server/patient/{inbox,translate,education,thread}.ts`, `src/me/views/talk.ts`, `src/inbox/inbox-view.ts` | `server/p2.test.ts`, `shared/patient/*.test.ts`, `server/demo-journey.test.ts` (who gets a forward) |
| PM-JAY answers (P3) | `shared/cover/{pmjay-facts,pmjay-rules}.ts` | `server/cover/pmjay.ts`, `src/me/views/cover.ts`, `src/record/panel-cover.ts` | `server/cover.test.ts`, `shared/cover/*.test.ts` |
| Medicines nearby (P1) | `server/nearby/pharmacies.ts`, `shared/nearby/rank.ts` | `server/nearby/data/` (README: sources, licences), `src/me/views/nearby.ts` | `server/nearby.test.ts` |
| Patients like me (P5) | `shared/similar/{similarity,masking,match}.ts` | `server/similar/similar.ts`, `src/me/views/similar.ts`, `src/record/panel-similar.ts` | `server/similar.test.ts` |
| The knee journey: start state, After surgery, Demo steps | `server/db/seed-journey.ts`, `shared/demo/knee-journey.ts` | `shared/demo/meenakshi.ts`, `server/routes/demo-journey.ts`, `src/me/views/demo-steps.ts`, the [runbook](../quality/knee-journey-runbook.md) | `server/demo-journey.test.ts`, `server/journey.test.ts` |
| The browser path (Playwright) | `e2e/patient-today.spec.ts`, `playwright.config.ts` | `package.json` (`test:e2e`) | `npm run test:e2e` |

## 4. Where planned modules go

New files that the change designs create. Put new code here, so parallel work doesn't collide.

| Change | New files |
|---|---|
| CH-01 | `server/guard.ts` (client IP, limiters), `server/budget.ts`, `server/metrics.ts`, `server/ai/model-health.ts`, `server/speech-health.ts`, `scripts/secrets-check.ts` |
| CH-02 | `server/codes.ts` (capability codes), `server/routes/intake.ts`, `server/ai/intake-runner.ts`, `shared/parse/intake-rules.ts`, `shared/i18n/intake.ts`, `shared/demo/lakshmi.ts`, `src/intake/` (`index.html`, `main.ts`, `flow.ts`, `view.ts`, `audio.ts`, `outbox.ts`); recorder changes in `src/voice/cloud.ts` |
| CH-03 | `server/interpret.ts` + the interpret route in `server/routes/speech.ts`, `shared/clinical/term-guard.ts`, `src/consult/interpreter.ts`, `src/consult/voice-session.ts` (minimal arbiter) |
| CH-04 | `shared/clinical/verify.ts`, `shared/clinical/allergy.ts`, `server/consent.ts`, `server/hardening.ts`, `src/consult/structure-queue.ts`, `src/consult/last-added.ts`, `src/voice/level.ts`, `src/lib/boot.ts`, `scripts/juror-probe.ts` |
| CH-05 | `shared/parse/edit-rules.ts`, `shared/clinical/edit-ops.ts`, `server/ai/edit-runner.ts`, `src/consult/edit-diff.ts` |
| CH-06 | `src/tour/` (`types.ts`, `runner.ts`, `context.ts`, `hotkeys.ts`, `scripts/hi-ramesh.ts`, `scripts/ta-lakshmi.ts`), `shared/demo/index.ts`, `src/lib/presenter.ts`, `src/lib/caption.ts`, `src/consult/impact.ts`, `scripts/gen-tour-audio.ts` |
| CH-07 | `server/usage.ts`, `server/pricing.ts`, `server/tts-cache.ts`, `shared/i18n/phrases.ts`, `src/voice/trim.ts` |
| CH-08 | `e2e/` (Playwright config, `support/fixtures.ts`, `support/mocks.ts`, `fixtures/tone-1s.wav`, specs) |
| CH-09 (built) | `server/auth/`, `server/platform/`, `server/routes/{auth,me}.ts`, `server/db/seed-platform.ts`, `shared/patient/`, `shared/record/provenance.ts`, `shared/i18n/t.ts` + `ui/core.ts`, `shared/schemas/platform.ts`, `shared/demo/meenakshi.ts`, `src/me/`; plus the **scaffold** below |
| Platform seams (built) | `shared/schemas/{ask,record-extract}.ts`, `shared/record/procedures.ts`, `server/ai/platform-prompts.ts` + `prompts/runtime/platform/`, image input in `server/ai/llm.ts`; stubs `server/record/{ask,since}.ts` (CH-10) and `server/patient/since-thread.ts` (CH-12) |
| CH-10 (built) | `server/record/{share,ask,extract,since,record}.ts`, `shared/record/{chunks,retrieve,brief,open-loops,verify-answer,test-names,qr}.ts`, `shared/schemas/record.ts`, `src/record/*` (not the two panels), `src/me/views/share.ts` |
| CH-11 (built) | `server/record/{items,read-upload,summarise-recording,abha-demo}.ts`, `shared/record/demo-files.ts`, `shared/schemas/sources.ts`, `src/me/views/{upload,record-visit}.ts`, `src/public/demo-docs/` |
| CH-12 (built) | `server/patient/{assistant,education,inbox,translate,since-thread}.ts`, `server/patient/data/medlineplus.json`, `shared/patient/{emergency,intent,drug-classes,answer-templates}.ts`, `shared/schemas/patient.ts`, `src/me/views/talk.ts`, `src/inbox/*` |
| CH-13 (built) | `server/cover/{pmjay,read-card,panel}.ts`, `shared/cover/{pmjay-facts,pmjay-rules,parse-cover,draft-request}.ts`, `shared/schemas/cover.ts`, `src/me/views/cover.ts`, `src/record/panel-cover.ts` |
| CH-14 (built) | `server/nearby/{pharmacies.ts,data/}`, `shared/nearby/{item-key,rank,geo,send-ahead}.ts`, `shared/schemas/nearby.ts`, `src/me/views/nearby.ts` |
| CH-15 (built) | `server/similar/{features,similar,panel}.ts`, `shared/similar/{similarity,masking,explain}.ts`, `shared/schemas/similar.ts`, `src/me/views/similar.ts`, `src/record/panel-similar.ts` |
| CH-16 | `server/db/seed-journey.ts`, `server/routes/demo-journey.ts`, `shared/demo/knee-journey.ts`, `shared/i18n/ui/journey.ts`, `src/me/views/demo-steps.ts`, `server/{journey,demo-journey}.test.ts`, `e2e/patient-today.spec.ts`, `playwright.config.ts`, `specs/quality/knee-journey-runbook.md` |

**The platform scaffold (CH-09).** Each feature from CH-10 to CH-15 owns one file of each kind, created empty by
CH-09, so parallel builds never edit the same file:

| Concern | Per-feature file | Wired once in |
|---|---|---|
| Schema | `server/db/migrations/{p4share,p4sources,p2,p3,p1,p5}.ts` | `server/db/connection.ts` (`FEATURE_MIGRATIONS`) |
| Routes | `server/routes/{p4-share,p4-sources,p2-assistant,p3-cover,p1-nearby,p5-similar}.ts` | `server/app.ts` |
| Seed | `server/db/seed-{p4share,p4sources,p2,p3,p1,p5}.ts` | `server/db/seed.ts` (`FEATURE_SEEDS`) |
| Patient-app text | `shared/i18n/ui/{p4share,p4sources,p2,p3,p1,p5}.ts` | `shared/i18n/t.ts` |
| Patient-app views | `src/me/views/{share,upload,record-visit,talk,nearby,cover,similar}.ts` | `src/me/main.ts` |
| Doctor panels | `src/record/panel-{similar,cover}.ts`, `server/{similar,cover}/panel.ts` | The CH-10 page and routes |

**Shared by two changes (coordinate):**
- `shared/demo/lakshmi.ts`: CH-02 and CH-06.
- `shared/clinical/term-guard.ts`: CH-03 creates it, and CH-07 reuses it.
- `src/voice/cloud.ts`: CH-02.T5 recorder first, then CH-04.T12, then CH-07.

The exact paths are in each change's `design.md`. If two changes need the same file, the [gap analysis](gap-analysis.md) §2 says who goes first.
