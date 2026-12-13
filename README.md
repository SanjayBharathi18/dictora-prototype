<div align="center">

<h1><img src="src/public/favicon.svg" alt="Dictora logo" width="52" height="52" align="center">&nbsp;Dictora</h1>

**A voice scribe for busy hospital OPDs in India.**

The doctor and the patient talk in the patient's language.<br>
Dictora writes the record and the prescription, and sends them to the patient's phone.

[Live demo](https://dictora-prototype-production.up.railway.app/) · [Demo video](#demo-video) · [Docs](#docs)

Built for India Runs on Voice (Scaler × Wispr Flow), Healthcare track.

</div>

## Demo video

<div align="center">

<a href="https://drive.google.com/file/d/1GQ_50P9_Md-rbAZdncCsrBt7KDDg4f5n/view?usp=sharing" title="Play the Dictora demo video">
  <img src="docs/images/demo-video.svg" alt="Dictora demo video. Click to play." width="820">
</a>

▶ [Play the demo video](https://drive.google.com/file/d/1GQ_50P9_Md-rbAZdncCsrBt7KDDg4f5n/view?usp=sharing) (opens in Google Drive)

</div>

## The problem

A doctor in an Indian hospital OPD sees 60 to 150 patients in a day. Each patient gets a few minutes, and the doctor uses much of that time to write by hand.

- **Language.** The patient speaks Tamil, Kannada or Hinglish. The doctor writes in English, and details get lost.
- **Records.** The record is a hand-written paper slip. The pharmacist must read it, and the next visit starts from zero.
- **The patient.** Many patients cannot read the slip. They go home and do not know how to take their medicines.

## What Dictora does

### For the doctor

1. The doctor selects the language that the patients speak.
2. Dictora asks for the patient's consent aloud, in the patient's language. Dictora records only after a yes.
3. The doctor and the patient talk. Dictora writes each turn in English and keeps the original words.
4. The doctor speaks the findings, the diagnosis and the plan. Dictora puts each item in its section.
5. Dictora reads back each medicine. The doctor says "yes" or changes the row.
6. The doctor confirms the record and sends the instructions to the patient's phone (WhatsApp or SMS).

Dictora does not suggest a diagnosis, a medicine or a test. It records what the doctor says. Each value stays a draft until the doctor confirms it.

### For the patient

The patient app (`/me/`) shows its text and speaks in the patient's language.

- **One record.** Visits, report photos and ABHA records (demo), each line with its source.
- **Share by voice.** The patient says "yes" to share the record with a new doctor, and can stop at any time.
- **Ask about medicines.** The patient asks by voice and hears the answer from the record, with its source.
- **Safety rules.** A treatment question goes to the doctor's inbox. An emergency gets one fixed reply: go to a hospital or call 108.
- **Doses.** The patient answers "Did you take it?" by voice or with a tap. The doctor sees the answers.
- **Insurance.** Indicative PM-JAY answers from sourced facts, a checklist and a draft for the hospital desk.
- **Medicines nearby.** Pharmacies near the patient's pincode that have the medicines, with prices and sources.

### For the pharmacy

The pharmacy (`/pharmacy/`) gets each order on a board: New, Preparing, Ready to collect, Done. The pharmacy does not see the diagnosis.

## Voice

- **Three voices.** Dictora finds who spoke: the doctor, the patient or a companion, for example the patient's son. A companion's line shows the relation.
- **Mixed languages.** Tanglish, Hinglish and other mixes stay word for word, in their own scripts. Each turn also gets an English line.
- **Seven languages.** English, Hindi, Kannada, Tamil, Telugu, Bengali and Marathi.
- **Read-back.** Code makes each spoken line from the prescription row. Thus, what the doctor hears is what prints.
- **Play and pause.** Each play button shows a pause icon while the voice plays. Tap the button to pause the voice. Tap it again to continue.
- **Wispr Flow.** Each dictation box accepts text from the Wispr Flow desktop app. The doctor can use it instead of the in-app microphone.

## Keys

Dictora runs with no API keys. It then uses rules and the browser microphone, and shows the **Rules mode** and **Browser mic** badges. Rule output never shows as AI output.

| Key | What it adds |
|---|---|
| `GEMINI_API_KEY` | Live AI. The model hears each clip, tells the speakers apart and writes the drafts. |
| `SPEECH_API_KEY` | Speech to text, translation and the cloud voice for Indian languages. |

If a model fails, Dictora tries the next model and then the rules. If cloud speech fails, the browser microphone continues.

## Where our logic lives

The AI writes drafts. Our code checks each draft.

| Logic | Files |
|---|---|
| Rule parsers for vitals, prescription lines and voice commands | `shared/parse/findings.ts`, `rx-line.ts`, `commands.ts` |
| Grounding: code removes each item that nobody said | `shared/clinical/verify.ts` |
| Code removes and flags each number or vital that nobody said | `shared/clinical/verify.ts` |
| Medicine read-back | `shared/clinical/readback.ts`, `src/consult/readback.ts` |
| Allergy and sound-alike flags | `shared/clinical/allergy.ts`, `match.ts`, `enrich.ts` |
| No confirm without a dose, a frequency and a duration | `shared/clinical/gates.ts`, `server/routes/visits.ts` |
| Consent before Dictora records | `server/consent.ts` |
| Who spoke: doctor, patient or companion | `server/voice/listen.ts`, `shared/parse/speaker-rules.ts` |
| Emergency rules before the AI | `shared/patient/emergency.ts` |
| Treatment questions go to the doctor | `shared/patient/intent.ts` |
| Numbers and medicine names must survive translation | `shared/patient/faithful-text.ts` |
| Similar patients, de-identified (k = 5) | `shared/similar/masking.ts` |
| PM-JAY cover rules | `shared/cover/pmjay-rules.ts` |
| Medicines nearby | `shared/nearby/rank.ts` |
| Model chain and time limits | `server/ai/llm.ts` |

## Docs

| Doc | What it tells you |
|---|---|
| [Product](docs/product.md) | The roles, the screens and the printouts |
| [Voice](docs/voice.md) | Each voice flow, the languages, Wispr Flow and the fallbacks |
| [AI pipeline](docs/ai-pipeline.md) | The model steps, the prompts, the grounding and the rules |
| [Safety](docs/safety.md) | The product rules, consent, emergencies, keys and data |
| [Architecture](docs/architecture.md) | The folders, the data, the API, the settings, Docker and the tests |
| [Demo](docs/demo.md) | The demo data, the knee journey and a short doctor walk-through |
| [Design](docs/design.md) | The colours, the type, the components and accessibility |

## Try it

### Hosted demo

1. Open the [live demo](https://dictora-prototype-production.up.railway.app/) in Chrome or Edge.
2. Select **Doctor** on the start page.
3. Click **Add a patient by voice**, or click **Call next**.
4. Select the language in **Patients speak**, and allow the microphone.
5. Go through the steps: Q&A, Diagnosis, Plan, Prescription and Send.

For the patient app, open `/me/` and sign in as Meenakshi (90000 00021). The demo uses made-up patients and data.

### On your computer

You need Docker, or Node.js 22.18 or later.

1. Get the code:

   ```sh
   git clone https://github.com/SanjayBharathi18/dictora-prototype.git
   cd dictora-prototype
   ```

2. Optional: make a settings file, then add your keys to it:

   ```sh
   cp .env.example .env
   ```

3. Start the app:

   ```sh
   docker compose up --build
   ```

   Or, without Docker:

   ```sh
   npm install
   npm run serve
   ```

4. Open <http://localhost:8080> in Chrome or Edge.

## Tests

```sh
npm test           # unit and API tests
npm run test:e2e   # browser tests (Playwright)
```

CI runs on each push, with no API keys. It runs the type check, lint, dead-code check, unit tests, format check, secrets check, CSS check, build and browser tests.

## Tech stack

- TypeScript (strict) and Vite, with no UI framework
- Node.js 22, Hono, zod and SQLite (better-sqlite3)
- Google Gemini for the AI steps, with rule-based fallbacks
- A cloud speech service for Indian languages, with browser speech as the fallback
- Docker. The live demo runs on Railway.

## How we used AI

- **In the product.** AI models change speech to text, translate, and fill the record as drafts. Code removes each item that nobody said. On the patient side, AI reads report photos and answers from the record. Code keeps only what it finds in the sources. AI never answers an emergency or a treatment question. With no keys, the same screens use rules and demo data, and a badge shows this.
- **In the build.** The team used AI coding agents with written specs. A team member can explain each part.

## Licence and credits

MIT. See [LICENSE](LICENSE).

- Icons: Material Symbols (Google, Apache 2.0).
- Fonts: Anek and JetBrains Mono (OFL 1.1).
- Library: qrcode (MIT).
- Pharmacy places and pincode centres: © OpenStreetMap contributors (ODbL 1.0).
- Jan Aushadhi Kendras and prices: PMBI and NPPA ([sources](server/nearby/data/README.md)).
- Health information: MedlinePlus health topic summaries, courtesy of the U.S. National Library of Medicine (public domain). Each summary shows its link and is not advice from Dictora ([data](server/patient/data/medlineplus.json)).
