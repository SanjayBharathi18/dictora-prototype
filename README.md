# Dictora — the voice scribe for India's OPDs

> **The doctor talks. Dictora writes. The patient understands.**

Built for **India Runs on Voice** (Scaler × Wispr Flow), Healthcare track.

| | |
|---|---|
| **Live demo** | **<[dictora-prototype-production.up.railway.app](https://dictora-prototype-production.up.railway.app/)>** — no install, no keys. Click **Start judge tour** (3 min, no mic needed), or open a waiting patient and talk. |
| Video | _add the public link_ |
| Deck | _add the link_ |
| Status | **Working prototype of the full voice flow.** Build status per milestone: [docs/plan.md](docs/plan.md) |

## What it does

In a busy Indian OPD the doctor listens, examines, then writes notes and a
prescription by hand while translating the patient's Tamil, Kannada or Hinglish in
their head. Dictora makes the consultation voice-first:

0. **Pick the patients' language once** — top-right **Patients speak** picker (Tamil, Hindi, Kannada, Telugu, Bengali, Marathi, English). A regional doctor's patients share one language. The app itself stays in English.
1. **Consent** — asked aloud in the patient's language; the spoken "yes" is heard.
2. **Q&A** — doctor and patient just talk. Speech is transcribed in the patient's language and translated to English live. When the doctor stops, Dictora writes the **conversation as Doctor / Patient turns in English** (original words kept), the chief complaint, and allergies/medicines mentioned.
3. **Diagnosis** — the doctor speaks findings and diagnosis in one go; they become **bullet points** (vitals, exam findings, diagnosis).
4. **Plan** — tests, injections for the nurse, advice and follow-up, auto-filed as bullets.
5. **Prescription** — medicines into a typed table. Missing doses/durations, sound-alike drugs and **allergy clashes** are flagged. Every medicine is **read back aloud** for the doctor's "yes"; nothing is final until the doctor confirms.
6. **Send** — the prescription goes to the **patient's mobile on WhatsApp or SMS**: instructions in the patient's language, the schedule in English, and a link to hear it again. Plus A5 print, lab slip, nurse board, pharmacy view and spoken instructions.

Dictora **never suggests** a diagnosis or medicine. It only records and formats what the doctor says.

## Run it locally

### Before you run: add your Gemini key

1. Copy the example environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Open `.env` and paste your Gemini API key after `GEMINI_API_KEY=` (get one free at
   <https://aistudio.google.com/apikey>). All other values can stay as they are.

The app **starts without this step** and shows its main screen, but then it runs in
**Rules mode** (rule-based parsing, "Rules mode" badge) instead of Live AI. The
Indian-language speech key is already built in (server-side only), so the microphone,
translation and voice work either way. To run with **zero keys** (Rules mode + browser
mic), set `USE_BUILTIN_KEYS=off`. All variables are listed in [.env.example](.env.example).

### Start it (one command)

```powershell
docker compose up --build
```

Open <http://localhost:8080>.

Without Docker (Node 22.18+):

```powershell
npm install
```

```powershell
npm run serve
```

Tests and checks: `npm test` (parsers, safety rules, API end to end) · `npm run check` · `npm run format:check`.

Guides: [Docker + Railway](guides/docker-setup.md) · [Wispr Flow](guides/wispr-flow-setup.md) · [Checklist](guides/setup-checklist.md).

### Try it in 3 minutes

1. Click **Start judge tour** on the home page — a scripted Hindi consultation, no mic needed.
2. Pick your language in **Patients speak**, open a waiting patient, tap **Patient agreed**, then tap the mic (or `F2`) and talk. Tap again to stop and watch the conversation appear in English.
3. Speak or type the diagnosis, plan and medicines; confirm; then **Send** the prescription.
4. Open **Pharmacy** and **Nursing** in the header to see what the other staff receive.

Use Chrome or Edge and allow the microphone.

## How we used Wispr Flow

- **In the product**: every Dictora section has an auto-focused dictation box. With
  Wispr Flow running, the doctor holds `Ctrl+Win` / `Fn` and speaks findings,
  diagnosis, plan, corrections and commands ("Dictora confirm"); the text lands in the
  box and is filed automatically. A drug-and-test **dictionary pack**
  (`/flow-dictionary.txt`) helps Flow spell medicines right.
- **In the build**: the team dictated prompts, reviews, docs and commits with Flow.

Details: [docs/integration.md](docs/integration.md).

## Architecture

Vite + TypeScript pages (no framework) · Hono on Node 22 · SQLite · zod · Google
Gemini (structuring + patient-language text) with rule-based fallbacks · a cloud
Indian-language speech service (speech-to-text, translation, text-to-speech) with the
browser's Web Speech API as fallback · one Docker container. See [docs/system.md](docs/system.md).

## Safety and privacy

Doctor is the author · no AI suggestions · every item grounded in what was said ·
missing-field, sound-alike and allergy flags · spoken read-back per medicine ·
confirm gate · consent in the patient's language · audio is sent only for
transcription and **never stored by Dictora** · keys stay on the server · audit log ·
designed with India's DPDP Act 2023 in mind.

## How we used AI

- Runtime: Google Gemini turns transcripts into structured JSON (conversation turns,
  findings, diagnosis, plan) and writes patient-language instructions; code validates,
  grounds and checks every output. A cloud speech service transcribes and translates
  Indian languages. Prompts are in [prompts/runtime/](prompts/runtime/).
- Build: the team used AI coding agents (Claude Code / Cursor) with the context
  harness in this repo (`AGENTS.md`, `docs/`, `prompts/`). A team member can explain every part.

## Repository map

| Path | What |
|---|---|
| [AGENTS.md](AGENTS.md) | Rules for coding agents + context map (start here) |
| [docs/](docs/) | Brief, problem, concept, voice flows, integration, system, AI pipeline, design, screens, documents, plan, demo |
| [prompts/](prompts/) | Build prompts and runtime LLM prompts |
| [guides/](guides/) | Human setup: Wispr Flow, Docker + Railway, checklist |

## Licence

MIT (add `LICENSE` before submission). Third-party: Lucide icons (ISC), Inter and Noto fonts (OFL).
