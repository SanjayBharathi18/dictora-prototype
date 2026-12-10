---
change: CH-06
title: Stage demo — Design
docs-touched: [docs/demo.md §2–§3, docs/screens.md §1 §8, docs/design.md §5, docs/system.md §4]
---

# CH-06 · Stage demo — Design

## Overview

Three parts:

1. **A hardened tour engine.** The existing tour is a 130-line `runTour` inside `src/consult/main.ts` (1445–1574) with fixed sleeps. It becomes a small engine that runs a list of **beats**. Each beat awaits its own result and can pause, skip or fail cleanly.
2. **Two scripts on that engine**: `ta-lakshmi` (new, default) and `hi-ramesh` (the Round 2 story, ported).
3. **Stage chrome**: presenter mode with a caption bar, an impact meter, hotkeys and a Demo menu.

Scripted stage outputs move from "exact transcript match" to an explicit **script key**. That makes the tour deterministic in every LLM mode.

```mermaid
sequenceDiagram
  participant P as Presenter
  participant H as Home page
  participant R as Tour runner (sessionStorage)
  participant S as Server (DEMO_MODE=on)
  participant C as Consult page
  P->>H: Start judge tour (Tamil)
  H->>S: POST /api/demo/tour {script:"ta-lakshmi"}
  S-->>H: {visitId, patientId, intakeCode}
  H->>R: start(script, ids) → beat 1
  loop each beat
    R->>R: show coach card, mark inert
    R->>S: action (scripted intake / structure with scriptKey / confirm …)
    S-->>R: result (mode "scripted")
    R->>R: await min duration → next beat (or stop on failure)
  end
  R->>C: navigate when a beat's page differs (state survives in sessionStorage)
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Tour types | `src/tour/types.ts` | new | `TourScript {id, lang, label, beats}`; `Beat {id, page, coach:{title, body}, run(ctx), minMs, timeoutMs?}`; `TourState {script, beat, visitId, patientId, intakeCode, startedAt, status}` |
| Tour runner | `src/tour/runner.ts` | new | Status machine: `idle → running ⇄ paused → done \| failed`, plus `handover` (R3.2). Persists `TourState` in `sessionStorage["dictora:tour:v2"]`. Controls: `start`, `pause`, `resume`, `next`, `prev`, `exit`, `retry`. On each page load, `resumeOn(page)` runs the current beat if its `page` matches, otherwise navigates to it. Single-instance guard (R9.2) |
| Beat context | `src/tour/context.ts` | new | What beats may call: `ctx.api`, `ctx.speakClip(lineId)`, `ctx.typeAndFile(stage, text, scriptKey)` (awaits filing), `ctx.addTurn(…)`, `ctx.confirm()` (throws on 422), `ctx.highlight(selector)`, `ctx.caption(…)`. Each consult-page capability is registered by `consult/main.ts` at boot, so beats never reach into module internals |
| Scripts | `src/tour/scripts/ta-lakshmi.ts`, `src/tour/scripts/hi-ramesh.ts` | new | Beat lists. `hi-ramesh` is a straight port of the current steps 1–9 |
| Hotkeys | `src/tour/hotkeys.ts` | new | Space, →, ←, P (also Alt+P), L, Ctrl+Alt+R. Ignored while focus is in `input`, `textarea`, `select` or `[contenteditable]`. Registered only when `cfg.demo` (R9.7) |
| Coach | `src/lib/coach.ts` | changed | Adds Prev / Next, a beat counter ("4 / 12"), a failure state with **Retry / Skip / Exit** (R9.4) and a handover state ("Live — press L to resume") |
| Story data | `shared/demo/lakshmi.ts` | new | All tour lines with stable `lineId`s: consent, 5 intake Q&A pairs (ta + en), 2 interpreter turns, dictations, read-back lines, instruction text. Plus fixture outputs per stage (`LlmQa`, `LlmFindings`, `LlmDiagnosis`, `LlmPlan`, intake). **Each fixture `sourceText` is a verbatim substring of its dictation** |
| Script registry | `shared/demo/index.ts` | new | `DEMO_SCRIPTS = {"hi-ramesh": DEMO, "ta-lakshmi": LAKSHMI}`; `fixtureFor(scriptKey)` |
| Scripted runner | `server/ai/stage-runner.ts` (`scriptedFor` 35–38) | changed | `scriptedFor(stage, text, scriptKey?)`: a `scriptKey` hit returns the fixture; the old exact-match path stays for the Round 2 tour until it is ported |
| Structure input | `shared/schemas/api.ts` (`StructureInput` 135–142) | changed | Optional `scriptKey: z.string().regex(/^[a-z]{2}-[a-z]+:[a-z-]+$/)`. The server honours it **only** when `DEMO_MODE=on`; otherwise 400 `script_not_allowed` |
| Demo tour route | `server/app.ts` (93–96), `server/db/seed.ts` (`clearTourVisit` 222–226) | changed | `POST /api/demo/tour {script}` resets that story's state and returns its IDs (R9.5, R8.1) |
| Tour audio | `src/public/tour-audio/<script>/<lineId>.<ext>`, `manifest.json` | new (generated, committed) | Static clips for every patient-language line (R2.2) |
| Audio generator | `scripts/gen-tour-audio.ts` | new | Dev-time only. Reads the story data, calls the speech service with the developer's own key from the environment, writes clips + manifest (text sha256 per clip). `--check` mode lists stale or missing clips |
| Speak seam | `src/voice/speak.ts` (`speak` 69) | changed | `speak(text, lang, {clip?})`: try the clip, then cloud TTS, then browser TTS, then return `{spoken:false}` so the caller shows the text large (R2.3) |
| Presenter mode | `src/lib/presenter.ts`, `src/styles/tokens.css`, `src/styles/consult.css`, `src/styles/components.css` | new / changed | `:root.presenter` class. `?present=1`, P / Alt+P; `sessionStorage["dictora:presenter"]` (R4.2). Applied before `/api/config` loads (no flash) |
| Caption bar | `src/lib/caption.ts` | new | Fixed bottom bar, two lines (original script + English). Listens to the `dictora:caption` window event, emitted by `addSegment`, interpreter turns (CH-03) and tour lines |
| Impact meter | `src/consult/impact.ts`, Send tab in `render.ts` (`renderDone` 1134), tour end card | new / changed | Renders `GET /api/visits/:id/impact` |
| Impact route | `server/routes/visits.ts`, `server/db/repos.ts` | changed | Computes consult time, typed words, dictation counts by source, intakes today; `costInr` from the CH-07 ledger when it exists |
| Demo menu | `src/lib/shell.ts` (`renderHeader` 91) | changed | `<details>` menu, only when `cfg.demo`: Start tour (Tamil / Hindi), Reset demo, Presenter mode, Show intake QR (token 15) |
| Phone frame | `src/intake/` (from CH-02) | changed | `&frame=1` draws a 390×780 bezel. `&scripted=ta-lakshmi` plays the scripted answers and posts `{type:"dictora:intake-done"}` to `window.parent` |

## API contract

### `POST /api/demo/tour` (changed; `DEMO_MODE=on` only, else 404)

```ts
const DemoTourInput = z.object({ script: z.enum(["ta-lakshmi", "hi-ramesh"]).default("hi-ramesh") });
const DemoTourOutput = z.object({
  script: z.string(),
  patientId: z.string(),
  visitId: z.string(),        // a NEW visit for this tour session, status "waiting"
  token: z.number(),          // shown in coach copy and on the queue (≥ 900 for tour sessions)
  intakeCode: z.string().nullable(), // CH-02 code for the visit; null until CH-02 lands
});
```

Effects. **Revised 9 Dec after audit SV-11 / BUG-064:** several judges can run tours on the shared live link at the same time, so a tour must **never delete or reset shared rows**.

- Each call creates a **tour session**: a new patient copied from the story patient (Lakshmi: 62 F, Tamil, hypothyroid, no allergy on file; Ramesh: penicillin allergy) and a new waiting visit today with the next free token ≥ 900. Both rows carry `demo_tag = "tour:<sessionId>"`.
- The seed patients (token 14 Ramesh, token 15 Lakshmi) stay untouched for live demos.
- The story text never hard-codes a token number. Coach copy uses `{token}`, and the intake "thank you" clip omits the number, which is shown on screen instead.
- The queue shows tour-session rows only to the tab that owns the session (filter by `demo_tag` passed from `TourState`). Other users' queues hide `tour:*` rows.
- Clean-up: tour rows older than today are deleted at boot. `POST /api/demo/reset` (admin-only on hosted deployments, CH-01) deletes rows with `demo_tag IS NOT NULL` and re-seeds, **in one transaction** (BUG-092).
- Data change: add a `demo_tag TEXT` column to `patient` and `visit`, appended to `MIGRATIONS` at merge time. Seed rows get `demo_tag = "seed"`.

### `POST /api/ai/structure` (changed)

Adds an optional `scriptKey` (format `<script>:<stage>[-<n>]`, for example `ta-lakshmi:plan`).

| Condition | Result |
|---|---|
| `DEMO_MODE=on` and the key exists | `{patch, mode:"scripted", warnings:[], latencyMs}` built from the fixture, after the normal `ground()` and `toPatch()` |
| `DEMO_MODE=off` | 400 `script_not_allowed` |
| Unknown key | 400 `unknown_script` |

The badge and toasts say "Demo data" (C6).

### `GET /api/visits/:id/impact` (new)

```ts
const Impact = z.object({
  consultSec: z.number().nullable(),        // startedAt → confirmedAt
  typedWords: z.number(),                   // dictation audit events with source "typed"
  voiceDictations: z.number(),              // sources cloud | webspeech | wispr
  wisprDictations: z.number(),
  scriptedDictations: z.number(),           // > 0 means show the "Demo run" chip
  patientLang: LangCode,
  costInr: z.number().nullable(),           // CH-07 ledger; null if absent
  priceTableDate: z.string().nullable(),
});
```

To count words, the `dictation` audit event (`visits.ts` 146–150) gains `words` (whitespace-token count). Older events fall back to `chars / 5`.

`GET /api/queue` stats gain `intakesToday: number` (visits with `intake_json` today, CH-02) and `avgCostInr: number | null` (CH-07).

## Data

- No new tables.
- The story fixtures are code (`shared/demo/lakshmi.ts`): fictional, no personal data.
- Tour audio files are generated from fictional text and contain no personal data (C5).
- `sessionStorage` keys: `dictora:tour:v2` (the `TourState` JSON), `dictora:presenter` ("1").
- The old `dictora:tour` flag is removed on boot (migration: delete if present).

## Tour v2 beat sheet (`ta-lakshmi`)

Target 3:00, hard max 3:30. `minMs` gives pacing; actual time = max(minMs, action time).

| # | Page | Coach (≤ 14 words, benefit-first) | Action | minMs | Fails if |
|---|---|---|---|---|---|
| 1 | home | "Lakshmi, 62, speaks only Tamil. She's token {token}." | Highlight her row (the session's token) | 4000 | — |
| 2 | home (phone frame) | "She answers five questions in Tamil while she waits." | Open the frame `&scripted=ta-lakshmi`; await `intake-done` (timeout 60 s) | 25000 | Timeout; submit error |
| 3 | home | "The doctor's queue shows her intake is ready." | Reload the queue; highlight "Intake ✓" | 3000 | No chip within 10 s |
| 4 | consult | "Her answers arrive in English. Penicillin allergy spotted." | Open the visit; highlight the intake card + allergy chip | 5000 | No intake card |
| 5 | consult | "One tap adds the allergy to her record." | Click **Add to profile** programmatically; await PATCH | 2500 | PATCH error |
| 6 | consult (consent) | "Consent asked in Tamil. Nothing records without it." | `speakClip("consent")`; scripted "ஆமாம்" (yes); POST consent | 6000 | POST error |
| 7 | consult (Q&A) | "Doctor asks in English. Lakshmi hears Tamil." | Interpreter turn 1 (clip + caption); on **L**, hand over to live CH-03 | 9000 | — |
| 8 | consult (Q&A) | "She answers in Tamil. The doctor reads English." | Interpreter turn 2 | 9000 | — |
| 9 | consult (diagnose) | "The doctor dictates findings. Dictora files them." | `typeAndFile("findings"/"diagnosis", …, "ta-lakshmi:findings")` | 8000 | Filing error |
| 10 | consult (plan) | "The plan is spoken in one breath and sorted." | `typeAndFile("plan", …, "ta-lakshmi:plan")` | 9000 | Filing error |
| 11 | consult (Rx) | "Amoxicillin? Penicillin allergy — Dictora stops it." | File the amoxicillin line; await the red flag; "Dictora delete last" deletes **that row by ID** | 9000 | No red flag; wrong row |
| 12 | consult (Rx) | "Every medicine is read back before signing." | Read-back with scripted "yes" × N (clip for each read-back line) | 12000 | Row still pending |
| 13 | consult | "The doctor confirms. Nothing was final until now." | `ctx.confirm()`; on 422, **fail the beat** with the blocking list (R9.4) | 2500 | 422 / error |
| 14 | consult (Send) | "Lakshmi hears her instructions in Tamil, and can replay them." | Instructions clip + QR + impact meter | 14000 | — |
| 15 | pharmacy → nursing | "The pharmacist and nurse get typed orders. No handwriting." | Open the boards for 4 s each | 8000 | — |
| 16 | end card | Impact meter + "Try it: scan to speak your language" + Reset | — | — | — |

Sum of minMs ≈ 2:16, leaving about 45 s headroom for action time. Rehearsal decides cuts: beat 15 goes first, then beat 5 merges into 4.

Feature switches:
- **CH-03 cut or `INTERPRETER=off`:** beats 7–8 become two scripted ambient segments (the Round 2 Q&A mechanism) with the coach text "Dictora listens to both of them and writes the summary."
- **CH-02 not merged:** beats 2–3 are skipped, and beat 4 shows the Q&A from the scripted conversation instead of an intake card.

## UI and states

- **Coach card states:** running (title, body, beat counter, Pause, Prev, Next, Exit); paused ("Paused — Space to resume"); failed (red border, reason, Retry / Skip / Exit); handover ("Live mode — press L to return to the script"); done (end card).
- **Inert:** while running, `main` gets the `inert` attribute except `[data-tour-allow]` (coach, caption bar, Demo menu). Highlights use an outline ring, not an overlay, so the projector shows the real UI.
- **Presenter mode:**
  - Tokens: type scale ×1.4, raise `--c-ink-3` to ink-2 contrast, borders 2 px, no shadows.
  - Consult grid: the rail becomes a top bar; the dock help text is hidden; the mic is 120–140 px; transcript text uses `--t-xl`.
  - Toasts move to top-centre (also fixes the coach overlap at < 1448 px).
  - Phone numbers are fully masked.
  - Must fit 1280×720 with no horizontal scroll (R4.3).
  - **Before restyling, replace the raw hex values** listed in docs drift D-39 with tokens; otherwise presenter mode cannot recolour them.
- **Caption bar:** 2 lines, each at `--t-xl`. The original script line on top, English below. Fades after 6 s of no new caption. Hidden outside presenter mode unless `?captions=1`.
- **Impact meter (Send tab + end card):** four tiles:
  1. "3 min 05 s consult"
  2. "0 words typed"
  3. "Tamil"
  4. "₹3.40 AI cost" (CH-07; tooltip shows the price-table date)

  A "Demo run" chip appears when `scriptedDictations > 0` (C6: never present scripted output as live).

## Error handling and fallbacks

| Failure | Detection | User sees | Recovery |
|---|---|---|---|
| A beat's request fails or times out (15 s default) | Promise rejects | Coach failed state with the reason | Retry beat / Skip / Exit |
| Confirm blocked (422) | `ctx.confirm()` throws with `blocking[]` | "Tour stopped: amoxicillin still flagged" | Retry after fixing, or Exit. **Never** "complete" |
| Clip missing or fails to load | `audio.onerror` / 404 | Large text of the line in the caption bar | Continue (R2.3) |
| Autoplay blocked (`NotAllowedError`) | `play()` rejects | "Tap to enable sound" button on the coach | Tap, then continue |
| Navigated away mid-beat | `pagehide` | — | On the next load `resumeOn(page)` re-runs the current beat. Beats are idempotent: they check state first, e.g. "consent already given → skip POST" |
| `DEMO_MODE=off` | `cfg.demo === false` | No tour button, no menu, no hotkeys | — |
| A second tab starts a tour | `TourState.status === "running"` with a fresh heartbeat (< 10 s) | Toast "A tour is already running in another tab" | Exit it there |

## Security and privacy

- `scriptKey` and `/api/demo/*` work only with `DEMO_MODE=on`, so production deployments can't inject canned output.
- Tour clips and fixtures are fictional. The generator never runs in Docker or in CI and is not imported by the server or the client bundle. The API key comes only from the developer's environment (C8).
- Presenter mode masks phone numbers.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | Every `ta-lakshmi` and `hi-ramesh` fixture passes `groundList` with zero drops against its dictation text | `shared/demo/demo.test.ts` |
| Unit | Runner: start→next→pause→resume→fail→retry→exit transitions; double start ignored; exit clears storage | `src/tour/runner.test.ts` (pure state machine, run with `node --test`) |
| API | `POST /api/demo/tour {script:"ta-lakshmi"}` twice → same state; Lakshmi allergies `[]`; 404 when `DEMO_MODE=off` | `server/app.test.ts` |
| API | `/ai/structure` with `scriptKey`: 200 scripted with `DEMO_MODE=on`; 400 `script_not_allowed` when off; 400 `unknown_script` | `server/app.test.ts` |
| API | `/visits/:id/impact` counts typed words and sources | `server/app.test.ts` |
| E2E | Both tours complete; no console errors; Close does not restart; double click starts one tour | `e2e/tour.spec.ts` (CH-08) |
| E2E | Presenter mode at 1280×720: no horizontal scroll (`scrollWidth ≤ innerWidth`) | `e2e/presenter.spec.ts` |
| Manual | 3 dress rehearsals: Wi-Fi off (scripted) and on (live beats via L); timing log | [demo-runbook.md](../../quality/demo-runbook.md) §4 |

## Alternatives considered

- **Keep exact-transcript matching for fixtures.** Rejected: any extra segment (a judge clicks the mic) silently switches to live or rules output (frontend audit FE-36).
- **Record a video as the fallback.** Rejected as the primary path, because judges value a live product. Kept as a last resort on the backup laptop.
- **Generate tour audio at runtime with TTS.** Rejected: it needs the network and costs latency on stage. Static clips are deterministic (R2.2).
