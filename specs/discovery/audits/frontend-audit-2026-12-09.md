# Dictora frontend audit (brownfield), 9 Dec 2026

**Scope and method.** I read `src/`, every `shared/` file the client imports, and only the server routes the client depends on. I made no changes and did not run the app. Line numbers refer to the working tree at HEAD `c1a1391`. **CONFIRMED** means I traced the code path end to end. **SUSPECTED** means the outcome depends on the browser, network or room acoustics and needs a runtime check.

---

## 1. Module map

### 1.1 Pages (`src/`)

| File | LOC | Responsibility | Key functions (line) | Depends on |
|---|---|---|---|---|
| `src/index.html` | 113 | Queue page markup: hero (tour and add buttons), stats, "Previous queue" table, Add-patient `<dialog>` form | — | `home/main.ts` |
| `src/home/main.ts` | 417 | Queue and stats, add patient by voice (quick-add box, Speak button / F2), returning-patient lookup, reset demo, judge-tour steps 1–2 | `load` 84, `renderStats` 95, `renderQueue` 119, `openAdd` 191, `quickListen` 211, `quickAdd` 243, `doLookup` 278, `renderLookup` 293, `usePatient` 343, `addToQueue` 353, `startTour` 389 | lib/shell, api, dom, format, toast, coach, prefs; voice/dictation-box, webspeech, cloud, earcons, scripted; shared/i18n/languages, parse/quick-add, demo/script |
| `src/consult/index.html` | 118 | Consult layout: rail, tabs, 6 panels (`consent`, `talk`, `diagnose`, `plan`, `review`, `done`), dock area | — | `consult/main.ts` |
| `src/consult/main.ts` | 1574 | Holds the whole consult: boot, stage machine, mic control (cloud and Web Speech), consent, Q&A, dictation→structure, commands and hotkeys, edits / undo / flags, read-back, confirm, Send, TTS, print, judge-tour steps 3–9 | `goto` 341, `micToggle` 379, `startCloud` 414, `onCloudText` 470, `hear` 507, `startRecognizer` 521, `stopMic` 586, `afterMic` 620, `addSegment` 631, `onTalkText` 655, `processTalk` 673, `onDictation` 692, `structureMany` 733, `runCommand` 818, `speakOut` 898, `askConsent` 911, `saveConsent` 955, `mutate` 977, `undo` 985, `deleteItem` 996, `editRx` 1030, `editText` 1090, `flagAction` 1105, `repeatLastRx` 1159, `skipReadBack` 1187, `waitAnswer` 1198, `runReadBack` 1233, `confirm` 1307, `loadDone` 1346, `sendToPatient` 1377, `playInstructions` 1422, `openPrint` 1438, `runTour` 1445 | store, render, all `voice/*`, `lib/*`, `qrcode`, shared parse / clinical / i18n / demo |
| `src/consult/render.ts` | 1267 | DOM renderers; every store emit triggers a full re-render via `replace()` | `Handlers` 16, `provTag` 40, `renderRail` 55, `renderTabs` 140, `renderConsent` 197, `renderTalk` 243, `renderExam` 403, `renderDx` 455, `editInput` 511, `flagChip` 538, `rxCell` 635, `rxTable` 674, `renderPlan` 776, `renderRx` 886, `renderReadBack` 904, `renderReview` 973 (confirm area 1071–1131), `renderDone` 1134 | store types, lib/dom, format, shared readback, gates, languages |
| `src/consult/store.ts` | 123 | State container and autosave | `STAGES` 8, `Segment` 15, `Ui` 25, `State` 40, `createStore` 55 (`doSave` 64, `setNote` 103, `saveNow` 114) | lib/api, shared stage-patch (`refreshFlags`) |
| `src/print/main.ts` (+ `index.html` 18) | 403 | A5 sheets (rx, lab, nursing, patient), DRAFT stamp, QR code, `?auto=1` print | `rxSheet` 150, `labSheet` 281, `nursingSheet` 342, `patientSheet` 366, doc select 392 | lib/api, dom, format, qrcode, shared readback, languages |
| `src/patient/main.ts` (+16) | 91 | Take-home page opened by share code; language switch; Play | `load` 34, Play 47, select 52 | lib/api, dom, format, voice/speak, languages |
| `src/pharmacy/main.ts` (+22) | 130 | Today's confirmed prescriptions; Play for patient; teach-back; dispensed; 10 s poll | `load` 16, `card` 26, `mark` 124 | lib/shell, api, dom, format, toast, voice/speak, readback |
| `src/nursing/main.ts` (+31) | 82 | Today's nursing tasks (Pending / Done); Done button; 10 s poll | `load` 24, `card` 35 | lib/shell, api, dom, format |

### 1.2 Voice modules, helpers, styles

| File | LOC | Responsibility | Key exports (line) | Depends on |
|---|---|---|---|---|
| `src/voice/cloud.ts` | 239 | Records the mic with Web Audio (ScriptProcessor), cuts chunks at pauses with a simple voice detector, encodes 16 kHz WAV, posts to `/api/speech/transcribe` | `transcribe` 14 (25 s timeout), `createChunkRecorder` 64 (`onAudio` 93, `start` 119, `stop` 132), `listenOnceCloud` 152, `encodeWav` 217 | lib/api (`ApiErr`) |
| `src/voice/webspeech.ts` | 183 | Web Speech fallback | `speechRecognitionAvailable` 24, `createRecognizer` 35 (auto-restart 71–83), `listenOnce` 118, `startLevelMeter` 147 (opens a second `getUserMedia` stream) | — |
| `src/voice/speak.ts` | 150 | TTS seam: cloud voice, then browser `speechSynthesis` | `configureVoice` 12, `voiceFor` 32, `canSpeak` 46, `isSpeaking` 50, `stopSpeaking` 54, `speak` 69, `speakCloud` 110 (20 s fetch timeout) | — |
| `src/voice/dictation-box.ts` | 113 | Textarea with Wispr Flow hint; burst detection (700 ms); Enter submits | `createDictationBox` 14 (`submit` 59, input handler 69, Enter 87, `setLive` 98, `type` 102) | lib/dom |
| `src/voice/mic-dock.ts` | 87 | Mic button states, label (aria-live), level bar, timer, "●" in tab title, language chip | `createMicDock` 5 (`setState` 36), `MicState` 3 | lib/dom |
| `src/voice/scripted.ts` | 28 | Scripted voice for the tour | `wait` 1, `playWords` 12 | — |
| `src/voice/earcons.ts` | 39 | Start / stop / done tones; honours the "sound" pref | `earcon` 35 | lib/prefs |
| `src/lib/api.ts` | 51 | fetch wrapper; maps the error envelope to `ApiErr`; **no timeout** | `ApiErr` 1 (class), `api` 15 | — |
| `src/lib/coach.ts` | 92 | Judge-tour card (popover); tour flag in sessionStorage | `tourActive` 6, `setTour` 14, `createCoach` 23 (pause 41, exit 50, `front` 57, `step` 68, `gate` 74, `finish` 78), `TOUR_STEPS` 4 | lib/dom |
| `src/lib/shell.ts` | 143 | Global CSS, `/api/config`, header (nav, badges, "Patients speak" picker, sound and Large-text toggles), banner | `initShell` 14, `modeBadges` 37, `languagePicker` 67, `renderHeader` 91 | api, dom, prefs, voice/speak |
| `src/lib/toast.ts` | 45 | Toast popover host; at most 2 toasts; 4 s (8 s with an action) | `toast` 19 | dom |
| `src/lib/prefs.ts` | 32 | localStorage `dictora:*`; patient language; fires `patientlang` event | `getPref` 4, `setPref` 12, `getPatientLang` 24, `setPatientLang` 29 | shared languages |
| `src/lib/dom.ts` | 139 | Lucide icons, `h()` element builder (text nodes only, no innerHTML anywhere in `src/`), `$`, `replace`, `param` | `icon` 92, `h` 102, `replace` 132, `param` 137 | lucide |
| `src/lib/format.ts` | 38 | IST date / time and duration formatting, phone mask | `fmtDuration`, `fmtDurationLong`, `fmtDate`, `fmtTime`, `sexLabel`, `maskPhone` | — |
| `src/styles/*.css` | 2287 | tokens 71 (Large text 61, reduced motion 65), base 95, components 845 (mic 592–720, toasts 727, coach 794), consult 866 (breakpoints 1439 / 1180 / 900 px), home 101, boards 96, print 213 | — | — |
| `src/tsconfig.json`, `src/public/favicon.svg` | 11, 1 | — | — | — |

### 1.3 `shared/` files in the client bundle

| File | LOC | Used by the client for |
|---|---|---|
| `schemas/api.ts` | 184 | Types: `LangCode`, `Patient`, `Visit` (no `intake` field), `QueueStats` (incl. `wisprDictations` 93), `SegmentInput` 122 (no `english`), `StructureInput` 135 (text max 20000, no `context`), `AppConfig` 172 |
| `schemas/note.ts` | 269 | `ConsultationNote`; `Provenance` 3 already includes `"intake"`; `Flag` 17 has `options`; `RxItem.overrides` |
| `schemas/llm.ts` | 137 | `StageName` (`qa`, `findings`, `diagnosis`, `plan`), `LlmQuickAdd`, `LlmQa` |
| `i18n/languages.ts` | 36 | `LANGUAGES` (7), `languageName`, `nativeName`, `CONSENT_TEXT` |
| `parse/commands.ts` | 107 | `parseCommand` 85 (wake word plus 3 contexts), `parseYesNo` 70 |
| `parse/plan-router.ts`, `findings.ts`, `diagnosis.ts`, `diagnose-split.ts` | 201 / 138 / 55 / 30 | Instant rules draft before the AI result (live mode only, `main.ts` 742–751) |
| `parse/quick-add.ts`, `rx-line.ts`, `numbers.ts` | 81 / 227 / 159 | Quick-add fields; `frequencyFromPattern` / `patternFromFrequency` in `editRx` |
| `clinical/stage-patch.ts` | 259 | `toPatch` 48, `applyPatch` 190 (merges Rx rows by `formularyId`, 219–235), `refreshFlags` 256 |
| `clinical/enrich.ts`, `match.ts`, `formulary.ts` | 153 / 154 / 248 | `computeRxFlags` 70 (overrides filter 146), `normalizeRx`, `matchDrugName` |
| `clinical/readback.ts` | 153 | `readBackText` 61 (flag-first wording), label helpers |
| `clinical/gates.ts` | 30 | `blockingIssues` 11 |
| `clinical/share-message.ts` | 52 | `shareMessage` 9, `normalizeMobile` 49 |
| `demo/script.ts` | 117 | `DEMO` 25 (incl. the scripted Q&A output 35–97), `renderTranscript` 100 |
| `parse/qa-rules.ts` | 98 | Type `TranscriptLine` only |

---

## 2. Implemented flows

### 2.1 Queue home and add patient by voice
- **Boot.** `initShell("queue")` (`home/main.ts` 20) loads `/api/config`, then renders the header, badges and banner (`shell.ts` 14–35). `load()` (84) calls `GET /api/queue` (all days).
  - Stats (95–117): Waiting, Seen, Avg, "Saved vs 4-min baseline", "AI fields edited by doctor", projected finish time.
  - Table (119–189): "Today" date label, Returning and allergy chips, Start / Resume / View links. The next waiting row gets the primary button.
- **Reset demo** (51–59) appears only when `cfg.demo`. The **tour button is always shown and wired** (`index.html` 25, `home` 50).
- **Add dialog.**
  - `openAdd` (191–205): proposes the next free token for today, defaults language to the header picker, focuses the quick-add box.
  - Quick-add box (34–39), Wispr Flow path: burst → `quickAdd` (243–255) → rules `parseQuickAdd` fills fields (violet `ai-filled`) → `POST /ai/quick-add` → fills again → toast "Heard …" → `doLookup` (278) → `renderLookup` (293). A single exact phone match is auto-selected (338–340).
  - "Speak" button or F2 while the dialog is open (40–47, 74–79): `quickListen` (211) uses `listenOnceCloud("en-IN", 12 s, dictation)` or `listenOnce("en-IN", 10 s)`.
  - Manual edits schedule a lookup after 400 ms (61–65, 273). Submit (67–72, 353–387): `POST /patients` if new, then `POST /visits`, then reload.

### 2.2 Consultation

**Boot (`main.ts` 61–107).**
- Loads `/config`, then `GET /visits/:id`, and auto-starts the visit if it is waiting (77–79).
- `touring = tourActive() || ?tour=1` (82).
- `syncPatientLanguage` PATCHes the patient's `preferredLanguage` to the header language on every unconfirmed open (86–94).
- The initial stage is guessed from note contents (96–107): locked → `done`; no consent → `consent`; any Rx / tests / advice → `review`; any diagnosis or exam → `plan`; any conversation or Q&A → `diagnose`; else `talk`.

**Stage machine.**
- `STAGES` = talk, diagnose, plan, review (`store.ts` 8–13). Consent is a gate inside Q&A; `done` is the Send tab.
- `goto` (341–356):
  - locked → only `review` / `done`; unlocked → `done` becomes `review`;
  - `talk` without consent → `consent`;
  - stops the mic, sets the dock idle (or blocked if consent was declined), focuses the dictation box after 50 ms.
- Next / back step through `STAGES` (`runCommand` 825–831). Tabs: Send is disabled until locked; only Prescription stays enabled when locked (`render.ts` 140–195).

**Mic states.**
- `micToggle` (379–402) branches: stop if open → blocked if no engine → consent stage runs `askConsent` → talk without consent is redirected to consent → otherwise `startCloud` or `startRecognizer`.
- **Cloud** (414–462):
  - recorder silence threshold 1.0 s (conversation) / 1.3 s (dictation), min chunk 1.5 s, max 24 s (`cloud.ts` 64–149);
  - each chunk is transcribed in parallel; results are applied in order through the `cloudQueue` chain (427–438);
  - `onCloudText` (470–493) checks for a command first, then appends a segment (talk) or live text into the box (dictation);
  - errors only toast, throttled to one per 8 s (495–504).
- **Web Speech** (521–578): interim and final results; network or not-allowed errors are handled (550–564).
- Dictation auto-stops after 8 s without level above 0.12 (580–584).
- `stopMic` (586–604) waits for the cloud queue, then `afterMic` (620–629): talk → `processTalk`; dictation → `box.submitNow`.
- Dock states: idle / listening / processing / blocked / speaking (`mic-dock.ts` 36–71).
- Answer mode (consent, read-back) uses `listenOnceCloud` / `listenOnce` through `hear()` (507–519) and is not tracked as "mic open".

**Wispr Flow burst handling** (`dictation-box.ts` 69–92).
- Paste, drop, replacement, or `insertText` longer than 3 characters counts as a "Wispr" burst: submit after 700 ms of no input.
- Any other keystroke counts as typing: wait for Enter, which submits as "typed".
- `submit` clears the box (59–67). `setLive` overwrites the box with mic text (98–100; `processedUpTo` is never set). `type()` simulates typing for the tour (102–111).

**Commands and hotkeys.**
- `parseCommand` (`commands.ts` 85–107):
  - conversation context: only phrases starting with the wake word;
  - dictation context: wake word, or an exact match of 4 words or fewer;
  - `delete N` is supported.
- `runCommand` (818–896): audit POST for every command, then intents next / back / go / stop / listen / delete_last (always the last Rx row) / delete_row / read_back / confirm / last_visit / repeat_rx / allergies / print / play_patient / send / start_next / yes / no / repeat.
- Hotkeys (251–280): F2 mic; Alt+→ / Alt+← next / back; Ctrl/Cmd+Enter confirm; Ctrl/Cmd+Z undo (outside text fields); Esc stops mic and TTS.
- **Undocumented:** holding Shift while recording in Q&A forces speaker = Patient, and releasing Shift resets it to Auto (274–280).

**Q&A.**
- `addSegment` (631–653) POSTs each segment immediately; `english` is not sent.
- Talk box: `onTalkText` (655–671) parses "Dr: / Pt:" prefixes.
- `processTalk` (673–690) builds `renderTranscript(fresh)`, calls the `qa` stage, and `applyPatch` adds turns, Q&A items, chief complaint and "mentioned" chips (`render.ts` 243–380). A new allergy chip PATCHes the patient (1140–1148). There is also a "Write it up now" button (244).

**Dictation → structure.**
- `onDictation` (692–715): command check, then section prefixes (findings / dx route to that stage; rx, test, nurse, advice, follow-up route to `plan`).
- `structureMany` (733–798):
  - live mode shows an instant rules draft (not saved);
  - parallel `POST /ai/structure` calls, one per stage;
  - patches applied in order **onto the `before` snapshot**;
  - sets the undo snapshot, highlights new items, toasts "Filed under …" with Undo and "(Rules mode)"; on error reverts to `before`.

**Autosave and versioning** (`store.ts`).
- `setNote` recomputes flags, then a debounced 800 ms `PUT {note, version}` (103–113), serialised through a promise chain.
- 409 `version_conflict`: adopts the server version and re-PUTs the local note (74–81), which overwrites the other writer.
- Other errors leave the note dirty and are swallowed silently (82–85, 110). `saveNow` is used by confirm (114–119).

**Read-back** (`runReadBack` 1233–1305; panel `render.ts` 904–971).
- Up to 12 rounds. Each round takes the first row not yet confirmed: highlight it, speak `readBackText` (en-IN, local voice preferred), then:
  - allergy flag → toast and stop;
  - missing field → listen 7 s → `structure("plan", generic + said)` → loop again;
  - otherwise `waitAnswer(5 s)` (1198–1231): a voice yes / no ends it; silence leaves it waiting for a tap. Yes marks the row confirmed (with audit); No opens the dose editor (with audit).
- Ends with "All medicines confirmed. Say confirm to finish."
- Skip is tap-only and logged; it marks all pending rows skipped and sets `readBackSkipped` (1187–1196).

**Confirm gate and overrides.**
- `blockingIssues` (`gates.ts` 11–30): missing-field, allergy or not-in-formulary flags, plus pending read-back unless skipped.
- `confirm` (1307–1344):
  - if only read-back is pending → run read-back, then re-check;
  - otherwise toast and speak the count;
  - then `saveNow`, `POST /confirm` with idempotency key `confirm-{visit}-{version}`, lock, `goto("done")`, `loadDone`.
- Overrides (`flagAction` 1105–1138) push `{kind, field, reason}` onto `rx.overrides`. Allergy reason comes from `window.prompt`; "As directed" adds to instructions. `computeRxFlags` hides overridden flags (`enrich.ts` 146). The server re-checks and returns 422 (`visits.ts` 208–220).

**Send tab** (`loadDone` 1346; `render.ts` 1134–1267).
- QR from `shareUrl`, `POST /ai/instructions`, then `shareMessage`.
- WhatsApp: `window.open("https://wa.me/91<phone>?text=…")` (1406). SMS: `location.href = "sms:+91<phone>?body=…"` (1409). Copy: clipboard (1381–1388).
- A changed phone is PATCHed (1396–1400). Audit `send_rx` (1401; not for Copy).
- Play: `canSpeak`, then `speak(rate 0.9)` (1422–1436). Print buttons open `/print/` (1438). Next patient goes to `/`.

### 2.3 Print
- Loads `/config` and `GET /visits/:id` (`print/main.ts` 25–28). Doc switcher buttons are shown only for docs that apply (42–63).
- Sheets: Rx (150) with C/O, O/E, Dx, Rx table, tests, advice, follow-up, referral, QR, signature, banner footer; lab (281); nursing (342); patient (366, calls `/ai/instructions`).
- Unconfirmed notes get a DRAFT stamp (400). `?auto=1` prints after 400 ms (403). QR uses `location.origin` (36).

### 2.4 Pharmacy and nursing boards
- **Pharmacy:** `GET /pharmacy` (today's done visits) as cards with allergies, Rx lines, "Play for patient" (`/ai/instructions` then `speak`), Print, "Patient repeated dosage ✓" and "Mark dispensed" (`POST /visits/:id/mark`). Re-polls every 10 s (`pharmacy/main.ts` 16–130).
- **Nursing:** `GET /nursing`, Pending and Done columns, Done → `POST /nursing/:id/done {by: "Sister on duty"}`, 10 s poll (`nursing/main.ts`).

### 2.5 Patient take-home page
- `/config` (errors ignored) and `GET /share/:code` (`patient/main.ts` 27–30). Shows token, first name, date, clinic / doctor, instructions text, a 72 px Play button (rate 0.85), and a language select that fetches `/ai/instructions` for other languages (34–60). Errors show "Instructions not found" (81–90).

---

## 3. Judge tour

### 3.1 How it works
- **Start** (home): `startTour` (`home/main.ts` 389) does `setTour(true)` (sessionStorage `dictora:tour`), creates the coach, `POST /demo/tour` (deletes **today's token-14 visit, whoever it belongs to**, `seed.ts` 222–226), reloads the queue, runs steps 1–2, then navigates to `/consult/?visit=…&tour=1` (416).
- **Consult**: `touring` is true from the flag or the URL (82); `runTour` (1445–1574) drives real app functions with scripted input:
  - consent answer via `playWords`;
  - talk lines via `playWords` + `addSegment`;
  - dictations via `DictationBox.type()`, which submits as "scripted";
  - read-back with scripted "yes" answers.
- **Scripted AI output exists only for Q&A**: the server returns `DEMO.qaOutput` when the transcript text exactly matches `renderTranscript(DEMO.talk)` (`stage-runner.ts` 35–38). Diagnosis, plan and Rx dictations go to rules, or **to Gemini when `LLM_MODE` is live** (`stage-runner.ts` 82–99).
- **Coach** (`coach.ts`): Pause / Resume only takes effect at step boundaries (`gate`); Exit calls `setTour(false)` and then `location.reload()`; `finish` renames Exit to "Close". There is no Next button.

### 3.2 Timeline (worked out from the code; total ≈ 2:00–2:30)

| Step | Code | Fixed waits | Network / TTS dependency |
|---|---|---|---|
| 1 Queue | home 394–400 | 4.5 s | `/demo/tour`, `/queue` |
| 2 Add patient | home 401–416 | 0.8 s + typing 58 chars × 28 ms + **2.2 s** | `/ai/quick-add` → `/patients/lookup` must finish inside 2.2 s (not awaited) |
| 3 Consent | main 1454–1464 | 0.6 s + 1.2 s | Cloud TTS of consent (fetch ≤ 20 s, ~10–12 s audio); `POST consent` |
| 4 Q&A | main 1465–1493 | 0.8 s; 63 words at 5.5 w/s ≈ 11.5 s; 8 × 0.25 s; 3.5 s | 8 × `POST segments`; `qa` (scripted fixture) |
| 5 Diagnosis | main 1495–1504 | 0.6 s + ~148 chars × 11 ms + **3.2 s** | 2 × `/ai/structure` (rules or **live LLM**), not awaited |
| 6 Plan | main 1506–1515 | 0.4 s + ~225 chars × 9 ms + **4.2 s** | `/ai/structure` (rules or live), not awaited |
| 7 Prescription | main 1517–1535 | 0.4 + 57×14 ms + **3.2 s**, "delete last", 1.4 s, 45×18 ms + **2.6 s** | 2 × `/ai/structure`, not awaited; "delete last" assumes amoxicillin is already the last row |
| 8 Read-back + confirm | main 1537–1546 | 0.5 + 0.6 + 0.8 s | Local English TTS per row (~6–8 s); confirm; `/ai/instructions` (live LLM 2–6 s) |
| 9 Send | main 1547–1567 | 0.3 s | Cloud TTS of instructions (fetch ≤ 20 s, ~25–35 s audio) |

### 3.3 Fragile points during a live demo
1. **The `tour=1` URL parameter restarts the tour.** Exit, the final "Close", or a reload all reload the page with `tour=1` still in the URL, so the tour runs again from step 4.
   - The restart duplicates conversation, Q&A, exam, diagnosis, tests, nursing and advice.
   - On a confirmed visit it replays a garbled tour.
   - Refs: `main.ts` 82, 293, 1446; `coach.ts` 50–54, 78–85; home 416.
2. **Fixed sleeps after fire-and-forget requests.** `type()` → `submit` → `void onDictation` (`dictation-box.ts` 110; `main.ts` 150–162), so the tour does not wait for results.
   - In Live AI mode or on slow Wi-Fi, "delete last" can remove Cetirizine instead of Amoxicillin.
   - The lost-update race (FE-08) can bring rows back or drop them.
   - Read-back then stops on an allergy or missing field, confirm fails, **and the tour still runs step 9 and shows "complete"** (1543–1567).
3. **Returning-patient lookup must finish within 2.2 s** (home 409–413). If it does not, the tour creates a duplicate "Ramesh Kumar" **without the penicillin allergy**.
   - After that, phone lookup returns 2+ matches, so auto-select (only for exactly one match, 338–340) never triggers again. Every later tour also creates a duplicate until someone clicks "Reset demo data".
4. **Exact transcript match for the Q&A fixture.** Any extra segment (a judge clicks the mic or types during step 4) breaks the match and falls back to live / rules output (`stage-runner.ts` 36).
5. **sessionStorage auto-start.** Opening the Queue page mid-tour restarts the tour and deletes the in-progress token-14 visit (home 82).
6. **No guard against double-click** on "Start judge tour" (home 50): two tours type into the same textarea at once.
7. **Tour button shows even when `DEMO_MODE=off`.** `/demo/tour` then returns 404 (`app.ts` 93–96), the error is unhandled, the coach card stays empty, and the tour retries on every home load.
8. **Cloud TTS can stall the tour.** Steps 3 and 9 can each wait up to 20 s on flaky Wi-Fi. Autoplay rejections are swallowed and reported as "spoken" (`speak.ts` 142, 149), so audio may silently not play.
9. **No input blocking during the tour.** Mic, tabs and typing stay live and create races. Pause is coarse; there is no skip.
10. **Coach and toasts share the bottom edge.** The toast host is re-raised in the top layer on every toast (`toast.ts` 10–15), so at widths under ~1448 px toasts can cover the right part of the coach. At 1024×768 the coach and the fixed mic dock also cover content (SUSPECTED).

---

## 4. Doc drift

| # | Doc (section, line) | Doc says | Code (file:line) | Kind | Status (9 Dec) |
|---|---|---|---|---|---|
| D-01 | screens §1 l.50 | Tour button only when `DEMO_MODE=on`; Reset in a ⚙ menu | Tour button always visible (`index.html` 25; home 50); Reset is a ghost button next to the title (home 51–59) | different | Fixed (code, BUG-019: tour button only with `DEMO_MODE=on`; docs match) |
| D-02 | screens §1 l.48 | "Dictora start next" works on the queue | No voice commands on home | missing | Fixed (docs: no voice on the queue page) |
| D-03 | screens §1.1 l.65, 71 | "Dictora yes" uses the found profile; [Create new] button | Only auto-select of a single phone match (home 338–340) | partial | Fixed (docs: screens §1.1, concept §3.1) |
| D-04 | screens §2.1 l.83; voice-flows §8.1 l.255 | Consent Play auto-plays once | Only on button or mic (`render.ts` 223; `main.ts` 393); auto only in the tour (1462) | missing | Fixed (docs: no auto-play; only the tour plays it) |
| D-05 | voice-flows §3 l.110, §8 l.260 | Answer mode 6 s (consent) / 4 s (read-back) | 7 s cloud consent (930), 6 s Web Speech (939), 5 s read-back (1276), 7 s missing field (1259) | different | Fixed (docs: 7 s / 6 s / 5 s / 7 s) |
| D-06 | screens §2.2 l.106 | Q/A rows: edit, delete, original text | Delete only; `originalText` not shown (`render.ts` 322–351) | partial | Fixed (docs: delete only; original not shown) |
| D-07 | screens §2.2 l.108 | Intake Q&A at the top with "Intake" label | Only the label mapping exists (`render.ts` 50–51) | missing (Tier 2) | Fixed (docs say intake is not built) |
| D-08 | screens §2.3 l.117 | Click any bullet to edit | Only diagnosis (`render.ts` 468–479); `editText` ignores exam / advice / qa (`main.ts` 1090–1103) | partial | Fixed (docs: only the diagnosis is editable) |
| D-09 | screens §2.4 l.125; voice-flows §6 l.217 | "→ Section" chip for 4 s; tap the chip to move the item | Toast "Filed under…" and highlight only (`main.ts` 775–789) | missing | Fixed (docs: toast + highlight, no chip; design §5 too) |
| D-10 | screens §2.5 l.147–149 | Full record summary includes conversation and referral | Neither shown (`render.ts` 996–1070) | partial | Fixed (docs list the summary sections) |
| D-11 | screens §2.6 l.171 | Every send channel is audited | Copy returns before the audit call (`main.ts` 1381–1389 vs 1401) | partial | Fixed (code, BUG-053: Copy is audited; docs match) |
| D-12 | screens table l.23 | `doc=all` | Falls back to Rx (`print/main.ts` 392–399) | missing | Fixed (code, BUG-053: `doc=all` built; docs match) |
| D-13 | screens §5 l.192 | Pharmacy shows first name | Full name (`pharmacy/main.ts` 38) | different | Fixed (docs: full name) |
| D-14 | screens §6 l.200–201 | "Dictora done token 14"; inline vitals input; doctor on card | None (`nursing/main.ts` 35–79) | missing | Fixed (docs: tap only, no inline vitals, no doctor) |
| D-15 | screens §8 l.213 | Coach has Next / Pause / Exit | Pause / Exit only (`coach.ts` 28–29) | partial | Fixed (docs: Pause / Resume / Exit) |
| D-16 | screens §9 l.223 | No consent → mic disabled + "Recording off" banner | Q&A dock blocked (`main.ts` 349), but dictation tabs keep the in-app mic; no banner | partial | Fixed (docs: consent rule, no banner) |
| D-17 | screens §9 l.224; voice-flows §11 l.321 | LLM down → "Rules mode" badge, toast once | Header badge is fixed from `/config` (`shell.ts` 40–50); "(Rules mode)" added to every toast (`main.ts` 784) | partial | Fixed (docs: badge from `/config`; "(Rules mode)" in the toast) |
| D-18 | voice-flows §5.2 l.168 | `delete_last` removes the last item in the current section | Always the last Rx row (`main.ts` 841–846) | different | Fixed (code: delete last per tab; docs match) |
| D-19 | voice-flows §5.2 l.174, §7 l.238 | "repeat" repeats the last TTS / re-reads the row | Only replays read-back text (892–894); `waitAnswer` ignores "repeat" (1226–1227) | partial | Fixed (docs). Code gap stays: an unclear read-back answer waits for a tap |
| D-20 | voice-flows §7 l.237 | "No" opens the row editor with the mic on that row, re-read after the fix | Opens the dose editor and returns (1285–1292) | partial | Fixed (docs: opens the dose editor and stops) |
| D-21 | voice-flows §11 l.316; integration §2.5 l.140 | Cloud STT failure falls back to the browser mic | Toast only (`main.ts` 495–504); server hint even says "Using the browser microphone instead" (`routes/speech.ts` 20) | missing | Fixed (code, BUG-033: switches to the browser mic; docs match) |
| D-22 | voice-flows §11 l.317 | 8 s silence → "Didn't hear anything" hint | Stops silently (583, 620–629) | partial | Fixed (docs: no hint) |
| D-23 | voice-flows §11 l.318 | Low-confidence words underlined with alternatives | None (confidence only posted, 647) | missing | Fixed (docs say not built) |
| D-24 | voice-flows §11 l.322 | Offline → drafts kept locally + "Offline — will sync" badge | None (`store.ts` 82–85) | missing | Fixed (docs: autosave retry + "Not saved yet"; no offline badge) |
| D-25 | voice-flows §11 l.323 | Unknown command → toast with 5 common commands | Wake word + unknown phrase is treated as content (`commands.ts` 100–106) | missing | Fixed (docs: stays as content, no toast) |
| D-26 | voice-flows §8 l.267 | Consent texts in `shared/i18n/consent.ts` | In `shared/i18n/languages.ts` 21–36 | path | Fixed (docs) |
| D-27 | system §4 l.219 | Segments batched every 3 s | One POST per segment (`main.ts` 634–650) | different | Fixed (docs: one POST per line) |
| D-28 | system §4 l.221 | 409 → refetch and re-apply | Overwrites with the local note (`store.ts` 74–81) | different | Fixed (code: three-way merge; docs match) |
| D-29 | system §4 l.225 | Confirm returns `{visit, outputs}` | Returns `{visit, shareCode, shareUrl}` (`visits.ts` 235–239) | different | Fixed (docs) |
| D-30 | system §4 | API table | Not documented but used: `GET /visits/:id`, `POST /visits/:id/audit`, `/visits/:id/mark`, `/demo/tour`, `/ai/quick-add`; documented `context?` is missing from `StructureInput` (`api.ts` 135–142) | both ways | Fixed (docs: API table) |
| D-31 | integration §1.1 item 2 l.67 | Box re-focused after each dictation | Only on tab entry (`main.ts` 353–354) | partial | Fixed (docs: focus on tab entry only) |
| D-32 | integration §1.1 item 6 l.73–75 | Wispr chip on items + "Wispr dictations" stat | Stat is returned by the API (`api.ts` 93) but not rendered (home 95–117); no chip | missing | Fixed (docs: count not shown, no chip) |
| D-33 | integration §1.1 item 6 | Burst = ≥ 3 words within 50 ms, no keydown | Based on `inputType` (`dictation-box.ts` 71–75) | different | Fixed (docs: `src/voice/burst.ts` rules) |
| D-34 | design §5 l.128 | Mic dock has language pills | No pills (voice-flows §9 removed them); design.md is stale | doc vs doc | Fixed (docs: design §5) |
| D-35 | design §5 l.131 | Stage tabs: arrow-key navigation | None (`render.ts` 140–195) | missing | Fixed (code, BUG-058: arrow keys; docs match) |
| D-36 | design §5 l.132; concept §5.3 | AI-draft marker disappears on confirm | Markers stay on the locked note (`provTag` / `ai-draft` used without a lock check, `render.ts` 40–53, 307, 708, 798) | partial | Fixed (code, BUG-055: no markers on a confirmed note; docs match) |
| D-37 | design §5 l.142 | Confirm button disabled while blocked | Always enabled; checks on click (`render.ts` 1125–1130) | different | Fixed (docs: always enabled + blocking list) |
| D-38 | design §4 l.118 | Touch targets ≥ 48 px | 28–44 px (see FE-49) | different | Fixed (code, BUG-060: ≥ 48 px on touch screens; docs match) |
| D-39 | AGENTS code rule 8 | CSS tokens only, no raw hex | Raw hex in `components.css` 33, 232, 242, 513, 614, 749, 758, 802, 811, 820, 826; `consult.css` 112, 122; `home.css` 63 | different | Left open: a code rule, not a doc fact (raw hex is still in the CSS) |
| D-40 | AGENTS code rules 1 / 2 / 4 / 7 | main.ts only wires; no classes; zod at every boundary; every call has a timeout; no sound while a mic is open | `consult/main.ts` is 1574 LOC; `ApiErr` is a class (`api.ts` 1–13); responses are cast, not validated (`api.ts` 50, `cloud.ts` 43); no timeout in `api()` (23–28); earcon plays after `recognizer.start` (`main.ts` 569–570) | different | Left open: AGENTS.md is outside the docs task. `api()` now has timeouts (BUG-036); the rest stands |
| D-41 | demo §2 l.28–30 | Scripted voice ~3 words/s; fixtures in `fixtures/scripted-llm/` | Talk plays at 5.5 w/s (1477); only a Q&A fixture exists; no fixtures folder | different | Fixed (docs) |
| D-42 | demo §3 l.107 | End card includes "Reset demo" | Try it live / A5 Rx / Nurse board / Pharmacy (1554–1567) | partial | Fixed (docs) |
| D-43 | AGENTS definition of done vs plan l.19 | Must work on a 1024×768 tablet | Tour verified only at 1280 / 1440 px | gap | Left open: needs a tour run on a 1024×768 tablet |
| D-44 | screens l.27 vs voice-flows §10 l.301 | Intake URL `?visit=` vs `?token=14` | Not built | doc vs doc | Fixed (docs agree: `?token=`, not built) |
| D-45 | — | — | Built but undocumented: Shift-hold speaker override (274–280), "Write it up now" (`index.html` 43), rail Read out / Repeat Rx (`render.ts` 114–131), teach-back mark | both ways | Fixed (docs) |

---

## 5. Bugs and risks

Severity values: demo-breaking, data-loss, functional, UX, a11y, perf.

| ID | Sev | Status | file:line | What happens | Repro idea | Suggested fix |
|---|---|---|---|---|---|---|
| FE-01 | demo-breaking | CONFIRMED | `main.ts` 82, 293, 1446; `coach.ts` 50–54, 78–85; home 416 | Exit, final "Close" or reload keeps `tour=1` in the URL, so the tour restarts. Notes get duplicated items, including **two diclofenac injection orders on the nurse board**. | Run the tour, click "Close" on the completion card | Remove `tour` from the URL with `history.replaceState` at tour start; Exit should navigate without the param; make `runTour` idempotent |
| FE-02 | demo-breaking | CONFIRMED path (likely in Live AI) | `main.ts` 1502–1534, 1543–1553; `dictation-box.ts` 110; `stage-runner.ts` 35–38 | Fixed sleeps after requests the tour does not await. Non-Q&A stages hit Gemini in live mode. "Delete last" can hit the wrong row. Confirm can fail but the tour still plays step 9 and shows "complete". | `LLM_MODE=live` or a throttled network, run the tour | Return the submit promise from `type()` and await it; add scripted fixtures for findings / diagnosis / plan; stop the tour with a message if confirm fails |
| FE-03 | demo-breaking | CONFIRMED path | home 409–413, 338–340; `repos.ts` 144–146 | Lookup slower than 2.2 s → duplicate Ramesh without the allergy. From then on, auto-select never fires again. | Throttle the network for one tour, then run it again normally | Await `quickAdd` + lookup; have `/demo/tour` return Ramesh's id; dedupe by MRN |
| FE-04 | demo-breaking | CONFIRMED | `cloud.ts` 118–134, 171–189; `main.ts` 440–455 | `stop()` during a pending `start()` does nothing. The mic then opens and keeps recording with the UI showing idle; chunks still land in the transcript or box. Also happens when `listenOnceCloud` times out during the permission prompt. | Double-click the mic (under ~200 ms), or press Esc / switch tab during the permission prompt | Add a `cancelled` flag in the recorder (stop the tracks once `getUserMedia` resolves); in `startCloud`, if `cloudRec !== rec`, `await rec.stop()` |
| FE-05 | demo-breaking | CONFIRMED | `main.ts` 393, 911–953; `render.ts` 223 | `askConsent` can run twice: the mic shows "Stop listening", but clicking it (or "Ask again") replays TTS into the open mic and starts a second listener; consent can be POSTed twice. | Click the mic while the consent answer is being listened for | Busy flag; in answer mode the mic button cancels; disable buttons |
| FE-06 | demo-breaking | CONFIRMED | home 50, 389–417 | Double-clicking "Start judge tour" runs two tours typing into one textarea; can create a garbled patient. | Double-click the button | Disable the button / guard flag |
| FE-07 | demo-breaking | CONFIRMED | home 82, 49–50, 392; `app.ts` 93–96 | Visiting the Queue page mid-tour restarts the tour and deletes the in-progress visit. With `DEMO_MODE=off`: unhandled 404, empty coach, retries on every load. | Click "Queue" in the header during the tour | Gate the button on `cfg.demo`; start only on explicit action; try/catch and clear the flag |
| FE-08 | data-loss | CONFIRMED | `main.ts` 739–773, 791 | `structureMany` applies patches onto the `before` snapshot. Edits, deletes, read-back ticks or another dictation that land during the call are overwritten; an error reverts everything. | Live AI: two Wispr bursts in quick succession, or stop the Q&A mic then dictate in Diagnosis right away | Serialise structure calls; apply onto `store.get().note` when the result arrives; remove only this call's draft items |
| FE-09 | data-loss | CONFIRMED | `main.ts` 683, 790–794; `api.ts` 138 | `processedSegments` is advanced before the API call; on failure the conversation can never be written up. Transcripts over 20k characters are rejected with 400. | Go offline, stop the Q&A mic, then click "Write it up now" → "Nothing new" | Advance only on success; split long transcripts |
| FE-10 | data-loss | CONFIRMED | `main.ts` 113, 634–649; `repos.ts` 313–319; `api.ts` 122–130 | Live transcript is lost on reload: the client never reloads segments (the server has no list method), and `english` is never persisted. | Record Q&A, reload before stopping | Persist `english`; add `GET /visits/:id/segments`; hydrate on load |
| FE-11 | data-loss | CONFIRMED | `store.ts` 82–85, 106–113 | Autosave failures are silent; no retry, no offline badge, no `beforeunload`. Edits made within 800 ms of leaving the page are lost. | Edit a cell, click a header link immediately | Retry with backoff, an "Unsaved" badge, `beforeunload` / `pagehide` flush with `fetch` keepalive |
| FE-12 | data-loss | CONFIRMED | `store.ts` 74–81 | 409 is handled by overwriting the server note with the local one (two tabs, or future intake / server writes, are lost). | Open the same visit in two tabs and edit both | Refetch and merge (or prompt) |
| FE-13 | data-loss | CONFIRMED | `dictation-box.ts` 98–100; `main.ts` 491, 529, 547 | Mic text replaces anything typed but not yet submitted in the box (`processedUpTo` is never set). | Type "BP 120/80", press F2, speak | Capture the existing text as a prefix when the mic starts |
| FE-14 | data-loss | CONFIRMED | `index.html` 66, 69; home 67–72 | Pressing Enter in any Add-patient field closes the dialog and discards input: the ✕ button is the form's default submit button (`method="dialog"`). | Type a name, press Enter | Make ✕ `type="button"` with a click handler that closes, or make "Add to queue" the first submit button |
| FE-15 | data-loss | CONFIRMED | `render.ts` 1138–1148; `main.ts` 1414–1419, 1362–1375 | Send-tab phone field resets while the doctor types, whenever instructions or the message arrive (full re-render). | Confirm, then type a new number immediately | Keep the field value in UI state; don't re-create the input |
| FE-16 | data-loss | CONFIRMED | `main.ts` 692–715, 841–846, 985–994; `store.ts` 65; `visits.ts` 121–152 | On a locked note, the Rx box, "delete last", Ctrl+Z and structure calls still change the screen, but saves are skipped (`locked`), so the printed Rx differs from what is displayed. | View a done visit, Prescription tab, dictate "delete last" | Hide or disable inputs when locked; guard `mutate` / `runCommand`; server rejects changes to locked notes |
| FE-17 | data-loss | CONFIRMED | home 244–249 | Quick-add AI result overwrites fields the user edited while waiting. | Edit the name while `/ai/quick-add` is pending | Fill only fields that are untouched / still marked AI-filled |
| FE-18 | functional | CONFIRMED | `commands.ts` 28, 74–77 | `parseYesNo("जी नहीं" / "ji nahi")` returns **yes** because the first word "ji" matches YES. A polite "No" is accepted as consent (browser-mic path) or as read-back confirmation. | Browser mic, consent, say "jee nahin" | Check NO tokens first; treat "ji" as a particle; require an unambiguous answer |
| FE-19 | functional | CONFIRMED | `gates.ts` 20; `main.ts` 1187–1196 | "Skip read-back" stays on: Rx rows added afterwards are never required to be read back (hard rule 3). | Skip, add a new Rx row, confirm | Skip only the current rows; reset `readBackSkipped` when rows are added |
| FE-20 | functional | CONFIRMED (consequence SUSPECTED) | `speak.ts` 54–60, 82–103 | `stopSpeaking` only cancels the current sentence of browser TTS. Esc or F2 during read-back lets the remaining sentences play into the open mic, and they get filed into the Rx box. | Start read-back, press F2 during the first sentence | Check `stopToken` in the loop; pass an AbortSignal; mic start waits for TTS to stop |
| FE-21 | functional | CONFIRMED | `main.ts` 1198–1231 | A tap answer doesn't cancel the in-flight `hear()`: the next row's TTS plays while the previous mic is still open; the late `.then` flips the dock to idle. | Tap ✓ right after the question | Make `listenOnceCloud` abortable; cancel on finish |
| FE-22 | functional | CONFIRMED | `main.ts` 233, 1247, 1276; `render.ts` 916–935 | Taps on Correct / Change are ignored while TTS is speaking (`pendingAnswer` is still null). | Tap Correct during the spoken sentence | Tap during TTS stops speech and accepts the answer |
| FE-23 | functional | CONFIRMED | `main.ts` 593–597, 620–622, 898–909 | `afterMic` / `speakOut` always set the dock to idle, even if a new recording started meanwhile; the UI says idle while recording. | Stop on slow Wi-Fi, restart the mic immediately | One central voice state machine |
| FE-24 | functional | CONFIRMED | `main.ts` 495–504; `routes/speech.ts` 20 | No Web Speech fallback when cloud STT fails (shared key exhausted, upstream down); the toast promises a fallback that doesn't happen. | Make the server return 500 `speech_failed` | After N failures switch to Web Speech for the session and change the badge |
| FE-25 | functional | CONFIRMED | `cloud.ts` 120; `main.ts` 441–454 | On an http LAN IP (insecure context) `navigator.mediaDevices` is undefined; the user is told "Microphone blocked, click the lock icon", which is wrong. | Open `http://192.168.x.x:8080` on a tablet | Check `isSecureContext` and explain that HTTPS is needed |
| FE-26 | functional | CONFIRMED code, SUSPECTED frequency | `webspeech.ts` 59–83; `main.ts` 561–563 | A Web Speech network error keeps restarting the recognizer in a tight loop, with an unthrottled toast each time. | Browser mic, drop Wi-Fi while listening | Don't restart on network errors; back off; throttle the toast |
| FE-27 | functional | CONFIRMED | `main.ts` 490–491, 627; `dictation-box.ts` 59–67, 87–92 | Enter or a Wispr paste during cloud dictation submits the box, but `dictationFinal` keeps the old text, so it is resubmitted on stop → duplicate items. | F2, speak, press Enter, speak again, stop | Clear `dictationFinal` on submit, or block manual submit while recording |
| FE-28 | functional | CONFIRMED code, SUSPECTED frequency | `dictation-box.ts` 71–80 | Any `insertText` longer than 3 characters (swipe typing, autocomplete on tablets) is treated as a Wispr burst and auto-submits partial text after 700 ms. | Android tablet: tap an autocomplete word | Use the documented heuristic, or rely on paste `inputType` |
| FE-29 | functional | CONFIRMED | `main.ts` 841–846 | "Dictora delete last" in Diagnosis or Plan deletes a **medicine**. | Diagnosis tab: say "delete last" | Track the last-added item per section |
| FE-30 | functional | CONFIRMED | `api.ts` 15–39; `shell.ts` 16; top-level `await` in every page | No client timeout; non-JSON responses (captive portal, proxy 502 HTML) throw a `SyntaxError`; a failed `/config` leaves a blank page. | Block `/api/config` or return HTML | Default `AbortSignal.timeout`; safe parse into `ApiErr`; an error screen |
| FE-31 | functional | CONFIRMED | `main.ts` 222/955–967, 1140–1148, 249; home 54–58, 278–291, 392; pharmacy 81–91, 124–127; nursing 70–73; patient 57–60 | Unhandled promise rejections give no feedback (consent tap, add allergy, reload of a done visit, reset, lookup, board buttons). | Go offline, tap "Patient agreed" | Wrap with try / toast |
| FE-32 | functional | CONFIRMED swallow, SUSPECTED occurrence | `speak.ts` 142, 149 | A blocked `Audio.play()` (autoplay policy, e.g. after a reload mid-tour) resolves silently and is reported as spoken, so no "read it to the patient" fallback is shown. | Reload the consult and trigger consent via the tour | Detect `NotAllowedError` → `spoken: false` plus a "Tap to enable sound" prompt |
| FE-33 | functional | CONFIRMED | `main.ts` 1323–1343 | A `loadDone` failure after a successful confirm shows an error toast; the Send tab has no instructions. | Fail `/ai/instructions` | Separate try for `loadDone`; a retry button |
| FE-34 | functional | CONFIRMED | `main.ts` 1233–1305, 888–891 | Read-back keeps running after a tab switch; a stray "ok" / "yes" chunk from unrelated dictation confirms the pending row. | Start read-back, go to Plan, dictate "ok" | Cancel read-back on `goto`; accept answers only on the Prescription tab |
| FE-35 | functional | CONFIRMED | `main.ts` 348–352, 1223–1228 | `goto` during answer-mode listening sets the dock idle and clears the "●" in the title while the mic is still open (up to 7 s). | Switch tab during the read-back answer | Cancel listeners on `goto` |
| FE-36 | functional | CONFIRMED | `main.ts` 675–689; `stage-runner.ts` 36 | Judge interaction during the tour adds segments and breaks the scripted Q&A match, so output falls back to live / rules. | Click the mic during tour step 4 | Make the page inert during the tour |
| FE-37 | functional | CONFIRMED logic, SUSPECTED impact | `cloud.ts` 99–115; `main.ts` 423–426 | Noise floor only adapts on non-speech frames. Constant crowd noise means no pause is ever detected: chunks only at the 24 s cap, 8 s auto-stop never fires, answer windows always run to the timeout. | Play crowd noise and dictate | Percentile-based noise floor; 8–12 s cap in conversation; push-to-talk |
| FE-38 | functional | SUSPECTED | `visits.ts` 23, 122–124; `routes/speech.ts` 26–35 | Rate limits (AI 40/min, speech 120/min) are keyed by `x-forwarded-for`, so a venue NAT shares one bucket and judges get 429s; the client shows a generic error and reverts. | Several tours at once on one Wi-Fi | Per-session keys or raised limits for the demo deploy; client retry for 429 |
| FE-39 | functional (privacy) | CONFIRMED exposure | `patient/main.ts` 21, 38; `visits.ts` 298, 52–65 | The take-home page receives `visitId`; unauthenticated `GET /api/visits/:id` returns the full record (name, phone, allergies, note). | Read `visitId` from the share response | Fetch instructions by share code only; drop `visitId` |
| FE-40 | functional | CONFIRMED | `main.ts` 1348–1349; `print/main.ts` 36; `visits.ts` 238 | A fresh confirm uses the server's `PUBLIC_URL` (defaults to `http://localhost`); reload and print use `location.origin`. Locally the QR codes can't be scanned by a phone. | Run locally, scan the QR | Set `PUBLIC_URL`; warn when it is localhost; one source for the URL |
| FE-41 | functional | CONFIRMED (by design) | `main.ts` 86–94, 282–291 | Opening any unconfirmed visit overwrites that patient's stored language with the header language (e.g. Lakshmi's Tamil becomes Hindi permanently). | Picker = Hindi, open Lakshmi | Use the language per visit; patch the patient only on explicit change |
| FE-42 | functional | CONFIRMED | `main.ts` 1381–1389; `print/main.ts` 392–402 | Copy is not audited; `doc=all` is unsupported; the patient-sheet PDF title uses the `NUR-` id. | — | Small fixes |
| FE-43 | UX | SUSPECTED | `main.ts` 1404–1409 | `sms:` does nothing on desktop (and iOS needs `&body=`); a long Hindi message percent-encodes to very long `wa.me` URLs that may hit WhatsApp limits. | Send SMS from a laptop | Show the message and a "copy" fallback; shorten the message |
| FE-44 | UX | CONFIRMED | `render.ts` 40–53 (and usages listed in D-36) | A confirmed note still shows violet "AI draft" markers. | View a done visit | Hide markers when locked; show a "Doctor-verified" stamp |
| FE-45 | UX | CONFIRMED | `main.ts` 968–974 | The 900 ms timer after consent pulls the user back to Q&A even if they moved to another tab. | Tap "agreed", click Diagnosis at once | Only navigate if the stage is still consent |
| FE-46 | UX | SUSPECTED | `toast.ts` 10–15; `components.css` 727–741, 794–807 | Toasts cover part of the coach card; at 1024×768 the coach plus the fixed dock cover content. | Run the tour at 1024×768 | Move toasts to the top while the coach is open; reserve space |
| FE-47 | a11y | CONFIRMED | `render.ts` 140–195, 262–271; `main.ts` 245, 295–339 | Full re-render destroys the focused button, so keyboard focus drops to `<body>`; no arrow keys on tabs. | Tab to a stage tab, press Enter | Restore focus by key; roving tabindex |
| FE-48 | a11y | CONFIRMED | `render.ts` 661–670, 503–509; `main.ts` 1127 | Empty Rx cells are buttons named "—"; many identical "Remove" buttons; `window.prompt` for override; the mic label doesn't reflect answer mode. | Screen reader on the Rx table | Context-specific `aria-label`s; an inline override dialog |
| FE-49 | a11y | CONFIRMED | `components.css` 181–205, 272–273; `consult.css` 207–212 | Touch targets of 28 / 32 / 40 / 44 px against the 48 px spec; easy to mis-tap delete on a tablet. | Tablet use | Increase sizes when `pointer: coarse` |
| FE-50 | a11y | CONFIRMED | `components.css` 663–668, 681–692 | The processing spinner keeps spinning under reduced motion. | OS reduced-motion setting | Add it to the media query |
| FE-51 | perf | CONFIRMED | `main.ts` 431–437, 593–597; `cloud.ts` 21 | Strict in-order results plus a 25 s timeout: one slow chunk delays all later text and the stop step. | Throttle one request | 8–10 s timeout with a skip marker |
| FE-52 | perf | CONFIRMED | `speak.ts` 115–129 | Cloud TTS downloads all base64 WAVs before playing and caches nothing; fixed phrases (consent, "All medicines confirmed") are re-fetched every time. | Slow Wi-Fi | Cache by (lang, text); prefetch consent on page load |

---

## 6. Extension points for the planned features

### Do these refactors first (they help all three features)
1. **Split `consult/main.ts`** (AGENTS rule 1) into:
   - `consult/voice-session.ts`: one audio arbiter owning `startCloud`, `startRecognizer`, `stopMic`, `afterMic`, `hear`, `speakOut`, `waitAnswer`, with states idle / listening / answer / processing / speaking;
   - `consult/structure-queue.ts` (from `structureMany`);
   - `consult/readback.ts`, `consult/consent.ts`, `consult/send.ts`, `consult/tour.ts`.
2. **Fix FE-08** (apply results onto the current note, serialised) and **FE-12** (409 refetch / merge). Both are needed before the server writes intake into notes.
3. **Recorder and TTS lifecycle:** cancellable `createChunkRecorder.start()`; AbortSignal on `listenOnceCloud`, `transcribe` and `speak`; return a typed outcome (`ok` / `silence` / `blocked` / `error`) instead of `null`; fix FE-20.
4. **`api()`:** default timeout and safe JSON parsing (FE-30).
5. **Transcript persistence:** save segments with `english` and reload them (FE-10).
6. **Fix `parseYesNo`** (FE-18).

### (a) Patient voice intake kiosk `/intake/`

| Concern | Reuse / change |
|---|---|
| Page | New `src/intake/index.html` + `main.ts`; picked up automatically by `vite.config.ts` 8–15 and served by the static handler (`app.ts` 103–106). Bootstrap like `patient/main.ts` 1–11, 27–29 (CSS imports, `/config`, `configureVoice`), with no doctor header |
| Language step | `LANGUAGES` native names (`languages.ts` 3–11) as big buttons. The tap also provides the user gesture needed for TTS and AudioContext |
| Consent | Hard rule 5 applies (the patient's voice is recorded). Reuse `CONSENT_TEXT` (`languages.ts` 21–36) or add kiosk-specific text. **Spec decision needed** |
| Questions | New `shared/i18n/intake.ts`: 5 keys × 7 languages, using the keys already named in `prompts/runtime/intake.md` (main_problem, since_when, other_symptoms, current_medicines, allergies), plus Yes / Again / thank-you strings. No advice wording (voice-flows §10.5) |
| Speak | `speak(text, lang)` (`speak.ts` 69). Needs the FE-20 / FE-32 fixes; the 20 s fetch timeout is too long for a kiosk (prefetch the 5 prompts after the language is picked) |
| Listen | `listenOnceCloud(lang, 10000, {mode: "conversation", onLevel, onStatus})` (`cloud.ts` 152) returns `{text, english, lang}`. Needs the FE-04 race fix and a typed outcome (the phone's first use shows a permission prompt). Fallback: `listenOnce(lang, 10000)` (`webspeech.ts` 118), with English obtained from `/api/speech/translate` |
| Confirm the answer | Big "Yes / Again" buttons; voice yes via `parseYesNo` after the FE-18 fix |
| Submit | New `POST /api/intake/:code` with a zod `IntakeInput` in `shared/schemas/api.ts`. Server side: (1) add an `intake_json` column (described in system.md §3, **not in the DB yet**: `server/db/connection.ts`) and `Visit.intake` (`api.ts` 62–76); (2) turn the answers into `QaItem`s with provenance `"intake"` (`note.ts` 3), either rules (verbatim + English) or LLM using the existing but **unloaded** `prompts/runtime/intake.md` (add `"intake"` to `PromptName`, `server/ai/prompts.ts` 7; the output schema is `LlmQa` without `turns`) |
| Identity | Use a random intake code (like `share_code`), not `?visit=`: a visitId gives access to the full record (FE-39). The docs disagree on the URL (D-44) |
| Doctor's Q&A tab | `renderTalk` (`render.ts` 243–380): add an "Intake (patient's own words)" block at the top that shows `originalText` (not rendered today) with the existing "Intake" tag (`render.ts` 50–51). Exclude intake items from the Q&A done tick (`render.ts` 144) and from `initialStage` (`main.ts` 105), otherwise a reload jumps to Diagnosis. The Q&A AI step already receives `<existing_qa>` to avoid duplicates (`stage-runner.ts` 46) |
| Queue | `renderQueue` (`home/main.ts` 119–189): "Intake ✓" chip and an "Intake QR" action (`qrcode` is already a dependency) |
| Zero-key | Browser mic plus the native-template questions; mark answers "untranslated" (the `untranslated` flag already exists, `stage-patch.ts` 82–93) |

### (b) Interpreter mode in the Q&A tab

| Concern | Reuse / change |
|---|---|
| UI | Q&A header (`consult/index.html` 25–31) and `renderTalk` speaker buttons (`render.ts` 262–271): add an "Ambient \| Interpreter" switch and two large push-to-talk buttons (Doctor / Patient). Disable the dock mic in interpreter mode |
| Capture | Add `recordUntilStop()` to `cloud.ts` (reuse `createChunkRecorder` with voice detection off, emit one WAV on release). Bind pointerdown/up and hold F3 / F4. Avoid Shift (already used, `main.ts` 274–280), Ctrl+Win and Alt+Shift+Z |
| Doctor turn | `transcribe(wav, "en-IN", "conversation")` (`cloud.ts` 14) → `english` → new client `translate()` calling the existing `POST /api/speech/translate` (`routes/speech.ts` 76–84) → `speak(translated, patientLang())` |
| Patient turn | `transcribe(wav, patientLang(), "conversation")` → show `english` large; optionally `speak(english, "en-IN")` for the doctor |
| Append turn | Push a `ConversationTurn` (`note.ts` 47–53) with the known speaker, `english`, `original`, `originalLang`, `sourceText = original`, provenance `ai` (machine translation), via `mutate()` (`main.ts` 977). Also `addSegment()` (631) with the speaker set. Persist `english` (`SegmentInput` lacks it) |
| Q&A summary | On write-up, send `context: {turnsKnown: true}` (add to `StructureInput` `api.ts` 135; documented in system.md §4) so the runner skips `turns` (or drop them client-side before `applyPatch`) and avoids duplicate turns. Speakers are already explicit in `renderTranscript` (`script.ts` 100–108), so no inference is needed |
| Audio rules | Push-to-talk must `stopMic()` + `stopSpeaking()` and lock out consent / read-back listeners. This needs the voice-session refactor and the FE-20 / FE-21 fixes |
| Availability | Requires cloud speech and TTS: hide unless `cfg.sttProvider === "cloud" && cfg.tts` (`AppConfig` `api.ts` 172–180). Add scripted interpreter lines to `DEMO` for the tour |
| Latency | Show per-turn states (recording → transcribing → translating → speaking) with cancel; expect about 3–5 s per doctor turn |

### (c) Presenter / projector mode

| Concern | Reuse / change |
|---|---|
| Toggle | Copy the Large-text pattern (`shell.ts` 15, 109–122; `prefs.ts` 4–18): class `:root.presenter`, pref `dictora:presenter`, `?presenter=1`, Alt+P. Apply before `/config` loads to avoid a flash |
| Tokens | In `tokens.css`, override under `:root.presenter` (and `prefers-contrast: more`): type scale ×1.4–1.6, raise `--c-ink-3` to ink-2 contrast, thicker lines, no shadows. **First tokenise the raw hex** (D-39) |
| Layout | Consult breakpoints use viewport px (`consult.css` 147–155, 624–648, 650–664) and won't scale with root font size. Add a presenter grid: rail becomes a top bar, hide `.dock-help`, mic ~140 px, transcript / conversation text at `--t-xl` |
| Coach and toasts | Bigger coach (`components.css` 794–841); in presenter or tour mode move toasts to top-centre (`toast.ts` 5–17; `components.css` 727–741), which also fixes FE-46 |
| Optional | Large caption bar showing the latest `#interim` / segment for the audience; hide phone numbers entirely |

---

## 7. Top 10 recommendations for a robust live demo (by impact)

1. **Fix tour start and exit** (FE-01, FE-06, FE-07): remove `tour=1` from the URL, make Exit / Close leave cleanly, guard double starts, gate the button on `cfg.demo`.
2. **Make the tour deterministic** (FE-02, FE-03, FE-36):
   - scripted server fixtures for every stage, and `scripted: true` for quick-add;
   - await each network result instead of fixed sleeps (keep a minimum pause for pacing);
   - pick Ramesh by id;
   - stop with a clear message if confirm fails;
   - make the page inert outside the coach during the tour.
3. **Stop dictation results from overwriting each other** (FE-08, FE-09): serialise structure calls, apply results onto the current note, roll back the write-up counter on failure.
4. **Mic lifecycle and single-audio rule** (FE-04, FE-05, FE-20, FE-21, FE-23, FE-35): cancellable mic start, one voice-session arbiter, re-entrancy guards on consent / read-back / confirm, mic button means "cancel" in answer mode.
5. **Flaky Wi-Fi hardening** (FE-30, FE-11, FE-24, FE-51):
   - `api()` timeouts, safe JSON parsing and an error screen;
   - an Unsaved / Offline badge with retry and `beforeunload`;
   - automatic Web Speech fallback when cloud STT fails;
   - a shorter STT chunk timeout.
6. **TTS readiness** (FE-32, FE-52): prefetch and cache consent, read-back and instruction audio; detect autoplay blocks and show "Tap to enable sound"; check that the demo machine has an English local voice and Indian-script fonts.
7. **Noisy hall** (FE-37, FE-18): fix noise-floor adaptation and lower the conversation chunk cap; fix "ji nahi" → yes; prefer tap or push-to-talk answers; use a headset mic on stage; consider interpreter push-to-talk instead of ambient capture.
8. **Environment pre-flight** (FE-25, FE-38, FE-40):
   - HTTPS and `PUBLIC_URL` set (QR codes);
   - an `isSecureContext` message;
   - rate limits raised or keyed per session for the venue NAT;
   - click "Reset demo data" and check for duplicate Ramesh records before going on stage.
9. **Data-integrity UX** (FE-16, FE-13, FE-27, FE-14, FE-15, FE-19): lock inputs after confirm; fix dictation-box overwrite and duplicates; Enter must not close the Add dialog; keep the Send phone value; skipping read-back should not cover rows added later.
10. **Presenter mode and stage polish** (FE-46, FE-47, D-17): presenter tokens and layout, toasts away from the coach, keep keyboard focus, and switch the header badge to "Rules mode" when the server falls back at runtime.
