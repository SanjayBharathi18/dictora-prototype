---
title: Integration
purpose: The job of each external tool (Wispr Flow, the cloud speech service, Google Gemini, browser speech APIs, Docker) and how they connect.
read-when: Touching speech input/output, the LLM client, the container, or writing the README sections on tools.
owns: tool roles, Wispr Flow desktop facts, cloud speech contract, LLM provider facts, key handling, container contract
---

# Integration

```
   Doctor's laptop / tablet (Chrome or Edge)                         Dictora container (Docker)
 ┌────────────────────────────────────────────────┐                ┌──────────────────────────────────┐
 │  Wispr Flow desktop app (OS-level dictation)   │                │ Hono server (Node 22, TS)        │
 │     hold Ctrl+Win → speak → text pasted into   │                │  /api/*  REST + zod              │
 │     the focused Dictora text box  ────────────┼──┐             │  /api/ai/* → LLM client ─────────┼──► Google Gemini API
 │                                                │  │  HTTPS      │       └─ rules fallback          │
 │  Dictora web app (Vite + TS)                  │  ├────────────►│  /api/speech/* → speech client ──┼──► cloud speech service
 │   • mic: cloud chunks (WAV) | Web Speech       │  │  JSON + WAV │       (STT, translate, TTS)      │
 │                                                │  │             │  SQLite (/data/dictora.db)      │
 │   • speak(): cloud voice | speechSynthesis     │──┘             │  serves dist/ (static pages)     │
 └────────────────────────────────────────────────┘                └──────────────────────────────────┘
```

Keys for Gemini and the speech service live **only on the server** (§5). The browser
never sees them and never calls either service directly.

## 1. Wispr Flow (sponsor tool — must do real work)

Wispr Flow is a voice dictation product. Dictora uses the **desktop app**. There is
no Wispr Flow API integration (the API is gated and the team has no access), so there
is no Wispr key, token route or "Wispr API" badge.

### 1.1 Wispr Flow desktop app (no key)

Facts (Wispr Flow help centre, checked 30 Nov 2026):

- Works "anywhere you can type" on Windows 10/11 x64, macOS 12+, iOS, Android.
  Not on Linux, Chromebooks, VMs or remote desktops. Needs internet.
- Push-to-talk: **hold `Ctrl+Win` (Windows)** or **`Fn` (Mac)**, speak, release.
  Text is put on the clipboard and **pasted into the focused field**, then the old
  clipboard is restored. If no field is focused: "Select a textbox first".
  Recovery: paste last transcript `Alt+Shift+Z` (Windows) / `Ctrl+Cmd+V` (Mac).
- Hands-free mode is available for longer dictation (see the guide).
- Auto-edits: removes fillers, handles self-corrections ("650, no, 500" → "500").
- **Languages**: one language per dictation. Hindi is auto-detected. Tamil and
  Bengali must be selected explicitly. A **Hinglish** option writes Hindi in Latin
  letters and English normally — ideal for doctors who mix Hindi and English.
  Kannada/Telugu/Marathi support must be tested on the team's machines.
- Personal **Dictionary**: add drug names, doctor names, hospital name so they are
  spelled right. **Snippets**: a spoken cue expands to saved text.
- Command Mode exists (Settings → Experimental, paid plans) — not needed by Dictora.

What Dictora does with it (this is the "real work"):

| Where | How Wispr Flow is used |
|---|---|
| Quick-add patient | Doctor holds the hotkey and says "Token 14, Ramesh Kumar, 45, male…" into the Quick-add box → fields parsed |
| Diagnosis, Plan, Prescription | Each tab's **Dictation box** is auto-focused; doctor dictates with Flow; text is parsed and filed (see [voice-flows.md](voice-flows.md) §2.2) |
| Corrections | Click any cell → it becomes a text field → dictate the correction with Flow |
| Commands | "Dictora next", "Dictora confirm" dictated through Flow into any box are parsed as commands |
| Conversation (fallback) | Flow hands-free mode into the Conversation box in Hinglish |
| Team workflow | The team builds the product hands-free with Flow (prompts, commits, docs), as the hackathon asks |

App requirements that make Flow work well:

1. Every dictation target is a real `<textarea>`/`<input>` (Flow needs a text field).
2. The current tab's Dictation box is **auto-focused** on tab entry, so the doctor
   never has to click before holding the hotkey. Filing a dictation does not move the
   focus, so the box keeps it for the next one. There is no refocus after a dictation:
   if the doctor clicked elsewhere (the mic button, a cell), they click the box again.
3. A **burst** is one input event that is a paste, a drop, or two or more words at once
   (`src/voice/burst.ts`) — Flow pastes in one go. A burst files itself 700 ms after the
   last one. Typing never files itself: the box shows "Enter to file it" and waits for
   Enter (Shift+Enter is a new line). One word per event, such as a tablet keyboard's
   autocomplete, counts as typing.
4. Never bind `Ctrl+Win`, `Fn` or `Alt+Shift+Z` in the app.
5. Show a small hint under each Dictation box: a "Wispr Flow ready" chip and "Hold
   Ctrl+Win (Mac: Fn) to dictate with Wispr Flow · or F2 for the in-app mic".
6. Tag text that arrives as a burst with `source: "wispr"`; text filed with Enter after
   typing is `typed`. The server counts `wispr` dictations (`wisprDictations` in the queue
   stats); the queue page does not show that count yet.
7. The **Dictora Flow dictionary pack** (drug names and common test names)
   is published at `/flow-dictionary.txt` so each doctor can paste it into Flow's
   Dictionary once. Content generated from `shared/clinical/formulary.ts`.

## 2. Cloud speech service (in-app mic and patient-language voice)

An Indian-language cloud speech service does speech-to-text, translation and
text-to-speech. The server calls it (`server/speech.ts`); the browser only talks to
our `/api/speech/*` routes (`server/routes/speech.ts`). The endpoint is
`SPEECH_API_BASE`; the key is `SPEECH_API_KEY` (§5).

### 2.1 Routes

| Route | Body → Response | Notes |
|---|---|---|
| `POST /api/speech/transcribe?mode=conversation\|dictation&lang=<BCP-47>&visitId=` | raw `audio/wav` (1,000 B – 2 MB, ≤ ~30 s) → `{ text, english, lang }` | See modes below. A conversation chunk sent with `visitId` needs the patient's consent (`409 consent_required`) |
| `POST /api/speech/speak` | `{ text ≤ 3000, lang }` → `{ audios: base64 WAV[], mime }` | Text-to-speech. Text is split at sentence ends into pieces of ≤ 450 chars; one WAV per piece |
| `POST /api/speech/translate` | `{ text ≤ 3000, from, to }` → `{ text }` | Used for patient instructions (§2.4). Pieces of ≤ 900 chars |

The server's calls to the provider (`server/speech.ts`):

- `SPEECH_TIMEOUT_MS` (15 s) covers each call, a retry included. A 5xx is retried once,
  after 300 ms. A 429, a refused key (401/403), another 4xx, a timeout or an unreadable
  reply is not retried.
- Every reply is checked with zod. A changed or broken reply is an error, never a crash
  or a silent empty text.
- Logs `speech_call` and `speech_failed` with the label, status and time only, never content.
- No model or voice is pinned unless set: `SPEECH_STT_MODEL`, `SPEECH_STT_TRANSLATE_MODEL`,
  `SPEECH_TRANSLATE_MODEL`, `SPEECH_TTS_MODEL` and `SPEECH_TTS_SPEAKER` add `model` (and
  `speaker` for TTS) to the matching call; empty sends nothing, so the provider's defaults
  apply ([system.md](system.md) §6, BUG-095). Pin them on the host once checked with a key,
  so a provider default change can't silently change transcripts or the voice.
- The rate limiter counts the request once, so a retried 5xx makes two provider calls for
  one counted request. That stays under twice the limit, and only after a provider 5xx
  (BUG-119, won't fix). Limits: [system.md](system.md) §7.

Errors the browser gets:

| Status | `code` | When | Browser |
|---|---|---|---|
| 503 | `speech_unavailable` | No key set; TTS off (speak); the provider refused the key | Switches to the browser mic at once (§2.5) |
| 429 | `speech_busy` | The provider is busy. `Retry-After` = the provider's value, else 5 s | Switches at once |
| 429 | `rate_limited` | Over Dictora's own per-client limit | Switches at once |
| 502 | `speech_failed` | A 5xx after the retry, another 4xx, timeout, no connection or an unreadable reply. Extra `upstream`, `reason` | Switches after two failures in a row |
| 400 | `empty_audio` / `audio_too_long` / `invalid_query` | Under 1,000 bytes / over 2 MB / bad `mode` or `lang` | Never switches |
| 409 | `consent_required` | Conversation audio before consent | Never switches. Stops the mic, says "Consent first…" and opens the Consent tab |

A failure that does not switch shows its message as a toast, at most once every 8 s.

Modes of `/transcribe`:

| Mode | Used for | Result |
|---|---|---|
| `conversation` | Q&A with the patient | Language is **auto-detected**, so a doctor switching between English and the patient's language is heard right. Returns the original words (`text`, in the spoken script) **and** an English translation (`english`); the two upstream calls run in parallel. `lang` = detected language |
| `dictation` | Doctor dictating findings, diagnosis, plan, medicines | Always returns **English** (`text` = `english`), whatever language the doctor speaks, because the record is in English |

### 2.2 Browser capture (`src/voice/cloud.ts`)

- Records the mic with Web Audio (`ScriptProcessor`), measures energy, and **cuts a
  chunk at a natural pause**: default ≥ 1.1 s of silence after speech, chunk ≥ 1.5 s,
  hard cap 24 s. The consult screen uses 1.0 s of silence and a 12 s cap for
  conversation, 1.3 s and 24 s for dictation.
- **Noise gate** (`src/voice/level.ts`): the noise floor is the 20th percentile of the
  last ~3 s of loudness, so it rises with a noisy hall. A frame is speech when its level
  is above the largest of 0.012, floor × 2.2 and floor + 0.008. A chunk with less than
  250 ms of speech is dropped, never sent.
- Each chunk is downsampled to **16 kHz mono 16-bit WAV** and posted to
  `/api/speech/transcribe`. Results are appended **in order**, even if they return out
  of order. Recording never waits for the network.
- Each chunk has its own time limit (`CHUNK_TIMEOUT_MS`): 10 s in dictation, 15 s in
  conversation. A chunk that takes longer is skipped (client error code `timeout`) with
  the toast "The speech service took too long, so that part was skipped. Say it again,
  or type it." Later chunks wait for it at most that long (BUG-062). A refused
  connection still counts as offline, not as a timeout.
- `listenOnceCloud()` handles short answers: consent yes/no, read-back yes/no, a
  missing dose. It stops after 900 ms of silence, or at 15 s.
- Dictation auto-stops after **8 s with no speech** (speech resets the timer);
  conversation runs until the doctor taps stop. Mic tracks are stopped when recording
  ends. A stop pressed while the browser is still asking for mic permission closes the
  mic as soon as it opens.
- Audio is sent for transcription and **never stored** (not in the browser, not on our server).

### 2.3 Voice out (`src/voice/speak.ts`)

- `speak(text, lang)` uses the **cloud voice** (via `/api/speech/speak`) for the
  patient's language: consent, patient instructions, patient take-home page, pharmacy.
- Fallback: browser `speechSynthesis`. English read-back uses the local browser voice
  when one exists (instant).
- `canSpeak(lang)` is true when the device can speak the language (cloud voice or an
  installed browser voice). If not, the text is shown big on screen.
- One voice at a time. `speak()` returns `{ spoken, blocked?, stopped? }`:
  `blocked` = the browser refused to play sound because nobody has clicked the page yet;
  `stopped` = `stopSpeaking()`, a newer `speak()` or the signal ended it. `stopSpeaking()`
  (Esc) ends everything at once, also a `speak()` still waiting for its voice or the cloud
  audio. A cloud voice request gives up after 20 s and the browser voice is used.
- `TTS=off` turns the cloud voice off. No speech output while a mic is open.

### 2.4 Patient instructions

Order (`server/ai/instructions.ts`): Gemini rewrite (live mode) → else, when there is a
speech key and the language is not English, the speech service's translation of the
English template → else the hand-written native template. Every machine version must
pass the faithfulness check (`shared/clinical/faithful.ts`: every medicine named with its
dose, times of day and duration, and no other numbers); a version that fails falls
through to the next step and logs `instructions_unfaithful`. Rules:
[ai-pipeline.md](ai-pipeline.md) §7.

### 2.5 Choosing the mic

`STT_PROVIDER` = `cloud` | `browser`; empty means `cloud` if a speech key exists, else
`browser`. The header badge shows "Cloud speech" or "Browser mic". With `browser`, the
in-app mic uses the Web Speech API (§2.6). Wispr Flow desktop dictation works in every
text box in both cases.

When cloud speech fails during a session (`src/voice/stt-fallback.ts`), the consult page
moves to the browser mic for the rest of the session:

- at once on a 429 (busy or over the limit) or a 503 (not set up, key refused);
- after two failures in a row on a 5xx, a timeout or no network;
- never on another 4xx (for example `consent_required` or `empty_audio`).

The badge changes to "Browser mic" and one toast says "Cloud speech is unavailable right
now, so Dictora switched to the browser mic. Say the last part again." A mic that is
open moves over at once and keeps what the box already holds. Without Web Speech the
toast says "Type, or dictate with Wispr Flow." instead.

### 2.6 Browser speech APIs (fallback)

| API | Use | Facts |
|---|---|---|
| Web Speech API `SpeechRecognition` (`webkitSpeechRecognition`), `src/voice/webspeech.ts` | In-app mic when cloud speech is off or fails | Chrome/Edge only. Needs HTTPS (or localhost). `continuous = true`, `interimResults = true`, `lang` = BCP-47 (`hi-IN`, `kn-IN`, `ta-IN`, `te-IN`, `bn-IN`, `mr-IN`, `en-IN`). Sessions end on their own → restart while listening, but only after a clean end or a "no-speech" error, and at most 5 restarts in 10 s. A network error or a missing mic stops the mic once, with one message. Audio goes to the browser vendor's cloud. No English translation of patient speech |
| `speechSynthesis` | `speak()` fallback; English read-back | Voice availability differs by OS. Pick a voice whose `lang` starts with the language code; else show the text big on screen. Call `speechSynthesis.getVoices()` after the `voiceschanged` event |

## 3. LLM — Google Gemini

- Client: `server/ai/llm.ts`, plain `fetch` to the Gemini REST API
  `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`. No SDK
  dependency. Key: `GEMINI_API_KEY` (sent as a header from the server only).
- Request: system prompt in `systemInstruction`, `temperature: 0`,
  `responseMimeType: "application/json"`, `responseJsonSchema` generated from the
  stage's zod schema (`z.toJSONSchema`), `thinkingConfig.thinkingLevel` from
  `LLM_THINKING` (default `low`).
- Model: `LLM_MODEL`, default `gemini-3.5-flash-lite`. Automatic fallbacks
  `LLM_FALLBACK_MODELS` (default `gemini-3.1-flash-lite,gemini-3.8-flash`), tried in order.
- **Budgets**: the first model gets 4 s (Q&A 6 s, patient instructions 5 s); each
  fallback gets 3 s. The whole chain stays inside `LLM_TIMEOUT_MS` (20 s) and the route's
  deadline ([system.md](system.md) §7). When the deadline ends, the chain ends: no
  further model is tried.
- **When the next model is tried**: 404, 408, 429, 500, 502, 503, 504; output that is not
  JSON or does not fit the schema; a timeout; a connection error. A 400 moves on once (a
  model may reject a request field); a second 400 stops. Any other status (401, 403)
  stops at once.
- Logs: `llm_call` (label, model, ms, token counts), `llm_model_failed` (label, model,
  kind; for a 400 only Google's status and the field names, never the prompt),
  `llm_failed`.
- Output is parsed and validated with zod. If no model gives valid output, the stage
  falls back to the rule-based parser, the toast adds "AI unavailable — used quick rules"
  and the section shows "Rules mode".
- One request per stage per stop; no streaming.
- `LLM_MODE`: `live` (Gemini) or `rules` (no LLM; rule-based parsers). Empty: `live` if a Gemini key exists,
  else `rules`. `scripted` is still accepted and files like `rules`, since no stage has a scripted answer
  (CH-17): it never calls Gemini, and each section says "Rules mode", never AI output.
- Header badge: "Live AI" (tooltip "Gemini structures what was said"), "Rules mode" or
  "Scripted" (`LLM_MODE=scripted`).
- Contracts and prompts: [ai-pipeline.md](ai-pipeline.md), [prompts/runtime/](../prompts/runtime/).

## 4. Docker

Contract the container must honour (setup in [guides/docker-setup.md](../guides/docker-setup.md)):

| Item | Value |
|---|---|
| Image | Multi-stage `node:22-slim`; runs `node server/main.ts` as user `node` |
| Port | `8080` (`PORT` env; Railway injects its own `PORT`) |
| Data | SQLite at `/data/dictora.db` (`DATA_DIR=/data`), named volume `dictora-data` |
| Health | `GET /healthz` (liveness), `GET /readyz` (DB open + seed done) |
| Config | All config by env vars; `.env` read by compose if present. No key is committed (§5) |
| Start with no `.env` | Yes — Rules mode + Browser mic. `GEMINI_API_KEY` in `.env` turns on Live AI; `SPEECH_API_KEY` turns on Cloud speech |
| Signals | Node is PID 1; handle `SIGTERM` (finish requests, close DB, exit) |
| Hosting | `railway.json` (Dockerfile builder, healthcheck `/healthz`) for the live link |

The hackathon says the codebase must be "On the Docker template". **(TO CONFIRM)**
the template's exact layout; if it differs (e.g. a required `Dockerfile` location,
port or compose service name), adapt the files but keep the contract above.

## 5. Keys

- **Gemini key: never committed.** Set `GEMINI_API_KEY` in `.env` (copy
  `.env.example`) for local runs, or as a variable on the host (Railway) for the live
  link. Without it the app starts and runs in **Rules mode**.
- **Speech key: never committed either.** Set `SPEECH_API_KEY` the same way. Without it the
  in-app mic uses the browser's Web Speech API (**Browser mic** badge) and the patient voice uses
  the browser's `speechSynthesis`.
- Round 2 shipped a shared speech key in `server/builtin-keys.ts`. It was removed in the
  stabilisation fixes (BUG-001, [ADR-001](../specs/adr/ADR-001-remove-committed-speech-key.md)) and
  must be revoked at the provider. `USE_BUILTIN_KEYS` is now ignored, with a `config_deprecated`
  warning at startup.
- `npm run secrets:check` fails if a key-shaped string (or the revoked key) appears in the repo.
- Keys are server-only: never in the browser bundle, never in logs.
