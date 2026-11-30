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
 │   • mic: cloud chunks (WAV) | Web Speech |     │  │  JSON + WAV │       (STT, translate, TTS)      │
 │          scripted (judge tour)                 │  │             │  SQLite (/data/dictora.db)      │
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
2. The current tab's Dictation box is **auto-focused** on tab entry and after each
   dictation, so the doctor never has to click before holding the hotkey.
3. Handle both `input` and `paste` events; detect bursts (700 ms idle) — Flow pastes in one go.
4. Never bind `Ctrl+Win`, `Fn` or `Alt+Shift+Z` in the app.
5. Show a small hint under each Dictation box: "Hold Ctrl+Win to dictate with
   Wispr Flow · or press F2 for the in-app mic".
6. Tag text that arrives as a paste burst with `source: "wispr"` (best effort: a paste
   of ≥ 3 words within 50 ms with no preceding keydown). Show the Wispr Flow chip on
   it. Used for the "Wispr Flow dictations today" counter on the stats tile.
7. The **Dictora Flow dictionary pack** (top 150 drug names + common test names)
   is published at `/flow-dictionary.txt` so each doctor can paste it into Flow's
   Dictionary once. Content generated from `shared/formulary.ts`.

## 2. Cloud speech service (in-app mic and patient-language voice)

An Indian-language cloud speech service does speech-to-text, translation and
text-to-speech. The server calls it (`server/speech.ts`); the browser only talks to
our `/api/speech/*` routes (`server/routes/speech.ts`). The endpoint is
`SPEECH_API_BASE`; the key is `SPEECH_API_KEY` (§5).

### 2.1 Routes

| Route | Body → Response | Notes |
|---|---|---|
| `POST /api/speech/transcribe?mode=conversation\|dictation&lang=<BCP-47>` | raw `audio/wav` (≤ 2 MB, ≤ ~30 s) → `{ text, english, lang }` | See modes below |
| `POST /api/speech/speak` | `{ text, lang }` → `{ audios: base64 WAV[], mime }` | Text-to-speech. Text is split at sentence ends into pieces of ≤ 450 chars; one WAV per piece |
| `POST /api/speech/translate` | `{ text, from, to }` → `{ text }` | Used for patient instructions (§2.4) |

Errors: `503 speech_unavailable` when no key is set (the browser falls back to Web
Speech); `500 speech_failed` when the service does not answer; `429` above 120
requests/min per IP.

Modes of `/transcribe`:

| Mode | Used for | Result |
|---|---|---|
| `conversation` | Q&A with the patient | Language is **auto-detected**, so a doctor switching between English and the patient's language is heard right. Returns the original words (`text`, in the spoken script) **and** an English translation (`english`); the two upstream calls run in parallel. `lang` = detected language |
| `dictation` | Doctor dictating findings, diagnosis, plan, medicines | Always returns **English** (`text` = `english`), whatever language the doctor speaks, because the record is in English |

### 2.2 Browser capture (`src/voice/cloud.ts`)

- Records the mic with Web Audio (`ScriptProcessor`), measures energy, and **cuts a
  chunk at a natural pause**: default ≥ 1.1 s of silence after speech, chunk ≥ 1.5 s,
  hard cap 24 s. The consult screen uses 1.0 s for conversation and 1.3 s for dictation.
- Each chunk is downsampled to **16 kHz mono 16-bit WAV** and posted to
  `/api/speech/transcribe`. Results are appended **in order**, even if they return out
  of order. Recording never waits for the network.
- `listenOnceCloud()` handles short answers: consent yes/no, read-back yes/no, a
  missing dose.
- Dictation auto-stops after **8 s of silence**; conversation runs until the doctor
  taps stop. Mic tracks are stopped when recording ends.
- Audio is sent for transcription and **never stored** (not in the browser, not on our server).

### 2.3 Voice out (`src/voice/speak.ts`)

- `speak(text, lang)` uses the **cloud voice** (via `/api/speech/speak`) for the
  patient's language: consent, patient instructions, patient take-home page, pharmacy.
- Fallback: browser `speechSynthesis`. English read-back uses the local browser voice
  when one exists (instant).
- `canSpeak(lang)` is true when the device can speak the language (cloud voice or an
  installed browser voice). If not, the text is shown big on screen.
- `TTS=off` turns the cloud voice off. No speech output while a mic is open.

### 2.4 Patient instructions

Order (`server/ai/instructions.ts`): Gemini rewrite → else the speech service's
translation of the English template → else the hand-written native template. Every
machine version must pass the faithfulness check (same drugs, same numbers); see
[ai-pipeline.md](ai-pipeline.md) §7.

### 2.5 Choosing the mic

`STT_PROVIDER` = `cloud` | `browser`; empty means `cloud` if a speech key exists, else
`browser`. The header badge shows "Cloud speech" or "Browser mic". With `browser`, or
when a cloud call fails, the in-app mic uses the Web Speech API (§2.6). Wispr Flow
desktop dictation works in every text box in both cases.

### 2.6 Browser speech APIs (fallback)

| API | Use | Facts |
|---|---|---|
| Web Speech API `SpeechRecognition` (`webkitSpeechRecognition`), `src/voice/webspeech.ts` | In-app mic when cloud speech is off or fails | Chrome/Edge only. Needs HTTPS (or localhost). `continuous = true`, `interimResults = true`, `lang` = BCP-47 (`hi-IN`, `kn-IN`, `ta-IN`, `te-IN`, `bn-IN`, `mr-IN`, `en-IN`). Sessions end on their own → restart while listening. Audio goes to the browser vendor's cloud. No English translation of patient speech |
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
  `LLM_FALLBACK_MODELS` (default `gemini-3.1-flash-lite,gemini-3.8-flash`): the next
  model is tried on 404/408/429/5xx, timeout, or output that is not valid JSON for the
  schema. Each model gets ≤ 10 s; the whole call is capped by `LLM_TIMEOUT_MS` (20 s).
- Output is parsed and validated with zod. If no model gives valid output, the stage
  falls back to the rule-based parser and the section shows "Rules mode".
- One request per stage per stop; no streaming.
- `LLM_MODE`: `live` (Gemini), `rules` (no LLM; rule-based parsers), `scripted`
  (fixture answers for the demo script). Empty: `live` if a Gemini key exists, else `rules`.
- Header badge: "Live AI" (tooltip "Gemini structures what was said") or "Rules mode".
- Contracts and prompts: [ai-pipeline.md](ai-pipeline.md), [prompts/runtime/](../prompts/runtime/).

## 4. Docker

Contract the container must honour (setup in [guides/docker-setup.md](../guides/docker-setup.md)):

| Item | Value |
|---|---|
| Image | Multi-stage `node:22-slim`; runs `node server/main.ts` as user `node` |
| Port | `8080` (`PORT` env; Railway injects its own `PORT`) |
| Data | SQLite at `/data/dictora.db` (`DATA_DIR=/data`), named volume `dictora-data` |
| Health | `GET /healthz` (liveness), `GET /readyz` (DB open + seed done) |
| Config | All config by env vars; `.env` read by compose if present; the only committed key is the built-in speech prototype key (§5) |
| Start with no `.env` | Yes — Rules mode + Cloud speech (built-in speech key); with `USE_BUILTIN_KEYS=off`, rules + browser mic. `GEMINI_API_KEY` in `.env` turns on Live AI |
| Signals | Node is PID 1; handle `SIGTERM` (finish requests, close DB, exit) |
| Hosting | `railway.json` (Dockerfile builder, healthcheck `/healthz`) for the live link |

The hackathon says the codebase must be "On the Docker template". **(TO CONFIRM)**
the template's exact layout; if it differs (e.g. a required `Dockerfile` location,
port or compose service name), adapt the files but keep the contract above.

## 5. Keys

- **Gemini key: never committed.** Set `GEMINI_API_KEY` in `.env` (copy
  `.env.example`) for local runs, or as a variable on the host (Railway) for the live
  link. Without it the app starts and runs in **Rules mode**.
- `server/builtin-keys.ts` holds one **shared prototype key for the speech service**,
  committed on purpose by the project owner so a fresh clone has Indian-language speech
  with no setup. The owner should rotate it after judging. `SPEECH_API_KEY` in the
  environment overrides it.
- `USE_BUILTIN_KEYS=off` ignores the built-in key: with no env keys the app runs in
  **Rules mode + Browser mic** (hard rule 7 still holds).
- Keys are server-only: never in the browser bundle, never in logs.
