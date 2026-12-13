# Architecture

Dictora is one Node.js service in one container. The browser loads static pages from `dist/` and calls a JSON API under `/api`. The server checks each request with zod, keeps all data in one SQLite file, and calls Google Gemini and a cloud speech service over REST. The API keys stay on the server. With no keys, rule-based parsers and the browser's speech APIs do the work. The voice paths are in [voice.md](voice.md), the LLM stages in [ai-pipeline.md](ai-pipeline.md) and the safety rules in [safety.md](safety.md).

```text
 Browser pages (Chrome or Edge, laptop or phone)
   Doctor:   /doctor/  /patients/  /consult/  /inbox/  /nursing/  /print/
   Patient:  /me/  /patient/        Next doctor:  /record/
   Pharmacy: /pharmacy/             Start:        /
        |  pages, JSON and WAV clips over HTTPS
        v
 Node 22 + Hono (server/main.ts, server/app.ts)
   static pages from dist/, /api routes, zod checks, rule parsers
        |                        |                         |
        v                        v                         v
 SQLite (better-sqlite3)    Google Gemini (REST)      Speech service (REST)
 dictora.db and uploads/    drafts, clips,            speech to text,
 in DATA_DIR                uploads, photos           translation, voice
```

## Folders

| Folder | What lives there |
| --- | --- |
| `src/` | The Vite root, with one folder per page. For example, `src/consult/` holds `src/consult/index.html` and `src/consult/main.ts`. `src/index.html` and `src/start/` make the start page. `src/doctor/index.html` loads the queue code in `src/home/`. |
| `src/consult/` | The consult page: the steps, the autosave store, the three-way merge, read-back, confirm and send. `src/consult/views/` has one file per part. |
| `src/me/` | The patient app: one page with hash routes, one file per screen in `src/me/views/`, the tab bar and the language menu. |
| `src/lib/` | Shared browser modules: the API client (`src/lib/api.ts`), the header and mode badges (`src/lib/shell.ts`), DOM helpers, icons, toasts, the ask dialog, the start-up cover, the tab's role and the preferences. |
| `src/voice/` | Browser voice: WAV capture for cloud speech (`src/voice/cloud.ts`), the Web Speech fallback, the dictation box, the mic dock, `speak()` for voice output, and the earcons. |
| `src/styles/` | `src/styles/tokens.css` (the theme), `src/styles/base.css`, `src/styles/components.css` and one stylesheet per page group. See [design.md](design.md). |
| `src/public/` | Files that the build copies as they are: the favicon, the patient app's web manifest and icon, and the demo documents. |
| `server/` | `server/main.ts` (start and stop), `server/app.ts` (middleware, errors, routes, static pages), `server/config.ts` (env vars), `server/http.ts` (errors, body checks), `server/log.ts`, `server/hardening.ts` (headers, body limits, same-origin writes), `server/guard.ts` (rate limits), `server/consent.ts` (the consent gate) and `server/speech.ts` (the speech service client). |
| `server/routes/` | One Hono router per area of the API. |
| `server/ai/`, `server/voice/` | The Gemini client and its model chain (`server/ai/llm.ts`), the stage runner, the prompt loaders, the patient instructions and quick add. `server/voice/listen.ts` finds who said what in one clip: the model when the LLM is live, else the speech service. |
| `server/db/` | The schema (`server/db/connection.ts`, `server/db/migrations/`), the core repositories (`server/db/repos.ts`) and the demo seeds. |
| `server/auth/`, `server/platform/` | Sign-in codes, sessions and the session guard. Hospitals, doctors, accounts and the record timeline. |
| `server/record/`, `server/patient/`, `server/cover/`, `server/nearby/`, `server/similar/` | The patient-side services: share and brief, uploads and ABHA (demo), the assistant and the doctor inbox, PM-JAY cover, medicines nearby, and patients like this one. |
| `shared/` | Code for the server and the browser: zod schemas (`shared/schemas/`), rule parsers (`shared/parse/`), clinical checks (`shared/clinical/`), languages and UI text (`shared/i18n/`), and the patient, record, cover, nearby and similar-case logic. |
| `prompts/runtime/` | The LLM system prompts in Markdown. The server reads them at run time. `prompts/runtime/platform/` holds the patient-side prompts. |
| `scripts/` | The CSS check, the secrets check, the screenshot script, the safety probe and the voice bench (`scripts/voice-eval.ts`). |
| `e2e/` | The Playwright specs: consult, doctor header, patient phone, patient today, pharmacy, play and pause, and roles. |

## Pages

Vite builds one HTML page per folder (`vite.config.ts`). The server serves `dist/`, and an unknown path gets the start page.

| Page | Path | Code | What it does |
| --- | --- | --- | --- |
| Start | `/` | `src/index.html`, `src/start/` | Pick a role: patient or family, doctor, or pharmacy. |
| Queue | `/doctor/` | `src/doctor/`, `src/home/` | The doctor's queue for today. Add a patient by voice, or call the next patient. |
| Patients | `/patients/` | `src/patients/` | Search the doctor's patients. Open a session's summary, record and prescription. |
| Consult | `/consult/?visit=<id>` | `src/consult/` | Consent, then Q&A, Diagnosis, Plan, Prescription with read-back, confirm and Send. |
| Inbox | `/inbox/` | `src/inbox/` | Questions that patients forward, emergency alerts, and replies in the patient's language. |
| Nursing | `/nursing/` | `src/nursing/` | Nursing orders from confirmed notes. Hold to mark an order done. |
| Print | `/print/?visit=<id>&doc=rx` | `src/print/` | The prescription (`rx`), lab slip (`lab`), nursing orders (`nursing`), patient sheet (`patient`) or `all`. |
| Take-home | `/patient/?code=<code>` | `src/patient/` | The patient's medicines by time of day and the instructions, from the QR code. |
| Patient app | `/me/` | `src/me/` | Phone sign-in, then the record, doses, questions, shares, cover, medicines nearby and orders. |
| Shared record | `/record/` | `src/record/` | The next doctor claims a shared record, waits for the patient's yes, then reads the brief and asks the record. |
| Pharmacy | `/pharmacy/` | `src/pharmacy/` | Orders that patients send. Accept or decline an order, then mark it ready and collected. |

## API

The routers are in `server/routes/`, and `server/app.ts` mounts them under `/api`. Each request body goes through a zod schema. An error has the shape `{ error: { code, message, hint } }`, and `hint` tells the user what to do next. Each response has an `x-request-id` header. Paths in the Routes column follow the prefix.

| Area | Prefix | Routes | Purpose |
| --- | --- | --- | --- |
| Health | none | `GET /healthz`, `GET /readyz`, `GET /flow-dictionary.txt` | Liveness. Readiness (503 until the server listens). The word list for the Wispr Flow dictionary. |
| App and demo | `/api` | `GET /config`, `POST /demo/reset`, `POST /demo/journey/after-surgery` | The modes, clinic and doctor for the header. Demo mode only: seed the demo data again, or move the demo patient past the surgery. |
| Sign-in | `/api` | `POST /auth/otp`, `POST /auth/verify`, `POST /auth/logout`, `GET /doctors`, `POST /auth/doctor`, `POST /auth/doctor/logout` | Patient sign-in with a phone number and a 6-digit code. The demo doctor picker (demo mode only). |
| Queue and patients | `/api` | `GET /queue`, `POST /patients/lookup`, `POST /patients`, `GET /patients/:id/summary`, `PATCH /patients/:id`, `POST /ai/quick-add` | The day's queue. Find, add, summarise and change a patient. Turn a spoken "add a patient" line into form fields. |
| Doctor's patients | `/api/doctor` | `GET /patients`, `GET /patients/:id`, `GET /visits/:id/orders` | The patient list, a patient's sessions, and the pharmacies that got a prescription. |
| Consult | `/api` | `POST /visits`, `GET /visits/:id`, `POST /visits/:id/start`, `POST /visits/:id/consent`, `POST` and `GET /visits/:id/segments`, `PUT /visits/:id/note`, `POST /visits/:id/audit` | Add a visit, load it and start it. Record consent. Save and load the transcript. Save the draft note with a version check. Add an audit event. |
| Drafts and confirm | `/api` | `POST /ai/structure`, `POST /visits/:id/confirm`, `POST /ai/instructions` | Turn one step's words into a draft patch. Check the confirm gates and lock the note. Write the patient's instructions in the patient's language. |
| Speech | `/api/speech` | `POST /transcribe`, `POST /speak`, `POST /translate` | One WAV clip to text and English, with the speakers. The cloud voice. Text translation. |
| Nursing and take-home | `/api` | `GET /nursing`, `POST /nursing/:id/done`, `GET /share/:code`, `GET /share/:code/instructions` | The nursing board's tasks. The take-home page and its instructions in another language. |
| Patient account | `/api/me` | `GET`, `PATCH`, `POST /patients`, `PATCH /patients/:pid` | The account, its profiles and their languages. |
| Patient record | `/api/me/patients/:pid` | `GET /record`, `GET /visits/:vid`, `GET /visits/:vid/instructions`, `PATCH /visits/:vid`, `PATCH /items/:iid`, `GET /today`, `POST /checkins`, `GET` and `POST /family`, `POST /family/:accountId/remove` | The record, a visit and its instructions. Hide an entry from doctors. Today's doses and the "Did you take it?" answers. Family access. |
| Record sources | `/api/me/patients/:pid` | `POST /uploads`, `GET /items`, `GET /items/:iid`, `GET /items/:iid/file`, `POST /items/:iid/read`, `POST /demo-files`, `GET` and `POST /abha` | Photo and PDF uploads and the text read from them. Demo files. ABHA (demo). |
| Shares | `/api/me/patients/:pid` | `POST` and `GET /shares`, `POST /shares/:sid/decide`, `POST /shares/:sid/revoke`, `GET /shares/:sid/views` | Make a share. Say yes or no to the doctor who claimed it. Stop it. See what the doctor opened. |
| Shared record | `/api/record-access` | `POST /claim`, `GET /:accessId/status`, `GET /:accessId/brief`, `GET /:accessId/timeline`, `GET /:accessId/visits/:vid`, `GET /:accessId/items/:iid`, `GET /:accessId/items/:iid/file`, `GET /:accessId/similar`, `GET /:accessId/cover`, `POST /:accessId/ask`, `POST /:accessId/notes`, `POST /:accessId/consult` | Claim a share and wait for the patient's yes. Read the brief, the timeline and the items. The panels for similar patients and cover. Ask the record, add a guest note or open a consult. |
| Assistant | `/api/me/patients/:pid` | `GET /thread`, `POST /ask`, `POST /thread/:qid/education`, `POST /thread/:qid/forward`, `POST /thread/:mid/seen`, `POST /feelings` | The patient's questions and the answers. Health information after a yes. A forward to the doctor. The daily feeling. |
| Doctor inbox | `/api/doctor/inbox` | `GET`, `GET /count`, `POST /:id/preview`, `POST /:id/reply`, `POST /:id/seen` | Forwards and alerts for the signed-in doctor. Preview a reply in the patient's language, then send it. |
| Cover | `/api/me/patients/:pid/cover` | `GET /start`, `GET`, `POST /parse`, `POST /card/read`, `PUT /card`, `POST /card/remove` | Indicative PM-JAY answers. The patient's card, from a photo, spoken words or a tap. |
| Nearby and orders | `/api/me/patients/:pid` | `GET` and `PUT /home`, `GET /nearby`, `POST` and `GET /orders` | The patient's home pincode. The places near it that have the medicines. Send a confirmed prescription to a pharmacy. |
| Pharmacy | `/api/pharmacy/orders` | `GET`, `POST /:id` | The pharmacy board: the orders, and the next status, the items that the pharmacy does not have, or a note. |

Any other path under `/api` gets `404 not_found`.

## Data model

The database is one SQLite file, `dictora.db` in `DATA_DIR`. The server opens it with better-sqlite3 in WAL mode, with foreign keys on. Uploaded files go to an `uploads` folder in `DATA_DIR`. `server/db/connection.ts` holds the core schema, and SQLite's `user_version` counts its migrations. Each feature keeps its own list in `server/db/migrations/`, and the `schema_migration` table counts them. Each migration runs once, in its own transaction.

| Table | What it holds |
| --- | --- |
| `patient` | A patient: MRN, name, age, sex, phone, ABHA number, language, allergies and chronic conditions. |
| `visit` | One OPD visit: date, queue number, status, times, consent, share code, hospital and doctor. |
| `note` | The consultation note as JSON (`shared/schemas/note.ts`), its version, and a lock after confirm. |
| `transcript_segment` | One heard line: speaker, companion label, language, original words, English, source and time. |
| `nursing_task` | A nursing order from a confirmed note, `pending` or `done`. |
| `audit_event` | What happened on a visit and who did it: consent, edits, read-back answers, overrides, prints. |
| `idempotency` | The stored reply to a confirm request, by its `Idempotency-Key` header. |
| `hospital`, `doctor` | The fictional demo hospitals with their PM-JAY data, and their doctors. |
| `account`, `account_patient`, `otp`, `session` | The phone accounts of the patient app, the profiles that each account reaches as self or family, and the sign-in codes and sessions (hashes only). |
| `record_item`, `abha_link` | Record entries that are not visits: uploads, ABHA records (demo) and guest notes, with the text read from them. The demo ABHA link keeps the last 4 digits only. |
| `checkin` | The answers to "Did you take it?": taken, not taken or unsure, by voice or tap. |
| `share`, `share_view` | The record shares (hashes of their secrets only), their state, and what the next doctor opened. |
| `visit_extract` | The stopped medicines and watch-fors that the model found in a visit, per note version. |
| `thread_message` | The assistant thread: questions, answers, forwards, doctor replies, alerts and daily feelings. |
| `patient_cover`, `pmjay_package` | The patient's insurance card (scheme and last 4 characters), and the curated PM-JAY packages with their sources. |
| `pincode`, `pharmacy`, `pharmacy_stock`, `medicine_price`, `patient_home` | Data for medicines nearby: pincode centres, places, demo stock, prices with sources, and the patient's home pincode. |
| `outcome_case`, `p5_notice` | De-identified past cases for "patients like this one", and the patient's stored answer about comparison. |
| `rx_order` | A confirmed prescription that a patient sent to a pharmacy, with its status, the items that the pharmacy does not have, and a note. |

In demo mode, the server seeds fictional demo data into an empty database at start (`server/db/seed.ts`). `npm run seed` and `POST /api/demo/reset` delete the demo data and seed it again, in one transaction.

## Environment variables

`server/config.ts` reads the variables with zod at start. An empty variable takes its default. `.env.example` lists the variables, except the five that the table marks "config only". Copy `.env.example` to `.env` for a local run, and never commit `.env`.

| Variable | Purpose |
| --- | --- |
| `PORT` | The HTTP port. |
| `HOST` | Config only. The address that the server binds to. |
| `DATA_DIR` | The folder for the SQLite file and the uploads. |
| `PUBLIC_URL` | The public HTTPS address for share links and QR codes. A value turns on hosted mode. |
| `RAILWAY_PUBLIC_DOMAIN` | Config only. Railway sets it. It gives the public address when `PUBLIC_URL` is empty, and it turns on hosted mode. |
| `DEMO_MODE` | `on`: seed an empty database, and allow the demo sign-in, the demo codes and the demo reset. |
| `DEMO_ADMIN_CODE` | Hosted mode only: the `x-demo-admin` header that the demo reset and the demo time skip need. Empty: both are off. |
| `LOG_LEVEL` | `info`, `warn` or `error`. |
| `TRUST_PROXY` | The header that names the client for rate limits: `railway`, `on` or `off`. Empty: `railway` on Railway, else `off`. |
| `RATE_AI_PER_MIN`, `RATE_SPEECH_PER_MIN` | Per-client limits on AI calls and speech calls in one minute. |
| `LLM_MODE` | `live` or `rules`. Empty: `live` when `GEMINI_API_KEY` has a value, else `rules`. |
| `GEMINI_API_KEY` | The Google Gemini key. It turns on Live AI. |
| `LLM_MODEL`, `LLM_FALLBACK_MODELS` | The first Gemini model, and the models to try next, in order. |
| `LLM_THINKING` | The thinking level of the model: `minimal`, `low`, `medium` or `high`. |
| `LLM_TIMEOUT_MS` | The time limit for one chain of model calls. |
| `STT_PROVIDER` | `cloud` or `browser`. Empty: `cloud` when there is a speech key or the LLM is live, else `browser`. |
| `SPEECH_API_KEY` | The key for the Indian-language speech service. It turns on cloud speech. |
| `SPEECH_API_BASE` | Config only. The base URL of the speech service. |
| `SPEECH_TIMEOUT_MS` | The time limit for one speech call. |
| `SPEECH_STT_MODEL`, `SPEECH_STT_TRANSLATE_MODEL`, `SPEECH_TRANSLATE_MODEL`, `SPEECH_TTS_MODEL`, `SPEECH_TTS_SPEAKER` | Pins for the models and the voice of the speech service. Empty: the provider's default. |
| `TTS` | `on`: the cloud voice speaks to the patient in the patient's language. It needs `SPEECH_API_KEY`. |
| `DEFAULT_PATIENT_LANGUAGE` | The language of the patients until the doctor picks one in the header. |
| `CLINIC_NAME`, `CLINIC_ADDRESS`, `CLINIC_PHONE`, `CLINIC_DEPARTMENT` | The default hospital on the pages and the printouts. |
| `DOCTOR_NAME`, `DOCTOR_QUALIFICATION`, `DOCTOR_REG_NO`, `DOCTOR_SPECIALTY` | The default doctor. A signed-in demo doctor takes the place of this doctor. |
| `BASELINE_CONSULT_SEC` | Config only. A usual consult length in seconds. The queue's "time saved" figure compares each consult with it. |
| `USE_BUILTIN_KEYS` | Config only. Not used. If it has a value, the server logs `config_deprecated`. |

Keys and modes:

- `GEMINI_API_KEY` turns on Live AI. Gemini then writes the drafts, hears the in-app mic clips, and reads uploads and card photos.
- `SPEECH_API_KEY` turns on cloud speech: speech to text with English, translation and the cloud voice.
- With no keys, the app still starts. It uses the rule-based parsers, the browser's speech recognition and the browser voice, and shows the "Rules mode" and "Browser mic" badges.
- When a model call fails, the server tries the next model, then the rules. When cloud speech is not available, the browser mic takes over for the session.
- Hosted mode starts when `PUBLIC_URL` or `RAILWAY_PUBLIC_DOMAIN` has a value. Links then use the public address, cookies get `Secure`, and the demo reset needs `DEMO_ADMIN_CODE`.

## Guards on each request

- `server/app.ts` adds security headers: `x-frame-options: DENY`, `nosniff`, `referrer-policy`, a microphone policy and a content security policy. The policy allows scripts and connections only from the page's own origin. Hosted mode adds HSTS.
- A write to `/api` must come from the app's own origin and carry JSON, or audio for the transcribe route. Else the answer is `403 cross_site`.
- Each route has a body size limit. A larger body gets `413 payload_too_large`.
- `server/guard.ts` limits the AI and speech calls of each client per minute, and sign-in has its own limits. A client over a limit gets `429` with `Retry-After`.
- The sessions use httpOnly, SameSite=Lax cookies on `/api`: `dx_pat` for patients (30 days) and `dx_doc` for demo doctors (12 hours). The database keeps only a SHA-256 hash of each session secret.

## Logging

`server/log.ts` writes one JSON line per event to stdout, and errors to stderr. Each `/api` request gives one line:

```json
{ "t": "<ISO time>", "level": "info", "msg": "request", "reqId": "1f2e3d4c", "method": "POST", "path": "/api/ai/structure", "status": 200, "ms": 812, "llmMode": "live" }
```

- `reqId` is also in the `x-request-id` header of the response.
- The path shows share codes and record-access ids as `***`.
- Other lines include `started` (the port, the modes, the models and which keys exist), `llm_call`, `speech_call`, `unhandled` and `shutdown`.
- No line holds an API key or a sign-in code, and the log masks phone numbers.
- `LOG_LEVEL=warn` drops the info lines, and `LOG_LEVEL=error` keeps only the errors.

## Commands

Use Node.js 22.18 or later. Run `npm install` first.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the API on port 8080 and restarts it when `server/` or `shared/` changes. It serves the last build. |
| `npm run dev:web` | Starts the Vite dev server with hot reload. It sends `/api` to port 8080. |
| `npm run build` | Builds the pages into `dist/`. |
| `npm start` | Starts the server. It reads `.env` when the file exists. |
| `npm run serve` | Builds the pages, then starts the server. |
| `npm test` | Runs the unit and API tests with `node --test`. |
| `npm run test:e2e` | Builds the pages, starts a demo server with no keys on its own port and data folder, and runs `e2e/` in Chromium. Once per machine, run `npx playwright install chromium` first. |
| `npm run seed` | Deletes the demo data in `DATA_DIR` and seeds it again. |
| `npm run check` | Type-checks the server code, the pages and their unit tests. |
| `npm run lint`, `npm run knip`, `npm run format:check` | Runs ESLint, finds unused files, exports and dependencies, and checks the Prettier format. |
| `npm run secrets:check` | Fails when a file looks like it holds an API key. |
| `npm run css:check` | Fails when a stylesheet holds a raw colour, shadow or font family outside `src/styles/tokens.css`. |
| `npm run screens`, `npm run probe:safety` | Saves a PNG of each screen. Checks the core safety rules against a Dictora server at a given URL. |

### Docker

Run `docker compose up --build`, then open `http://localhost:8080`. Compose builds the image, maps port 8080 and reads `.env` when the file exists. The named volume `dictora-data` keeps the database at `/data`.

The `Dockerfile` has three stages on `node:22-slim`. They build the pages, install the production dependencies, and copy the result into a small runtime image. The runtime runs `node server/main.ts` as the `node` user. Node is PID 1, so it gets SIGTERM. A Docker health check calls `/healthz` every 30 seconds. `.dockerignore` lets only the source folders into the build, so `.env`, the data and the tests stay out.

### Railway and health checks

The live demo runs on Railway. `railway.json` builds the image from the `Dockerfile`, checks `/healthz` with a 60-second timeout, and restarts the service on failure, at most 5 times. Railway sets `PORT` and `RAILWAY_PUBLIC_DOMAIN`, so the server runs in hosted mode. Set `GEMINI_API_KEY`, `SPEECH_API_KEY` and `DEMO_ADMIN_CODE` as Railway variables. Without a volume at `/data`, each deploy starts with a new database, and demo mode seeds it again.

`GET /healthz` answers `{ "ok": true }` while the process runs. `GET /readyz` answers 503 until the server listens, and again from the start of a shutdown. On SIGTERM or SIGINT, the server stops new connections, closes the database and exits within 10 seconds.

## CI

`.github/workflows/ci.yml` runs on each push and pull request, with no secrets and no API keys. A newer run on the same branch cancels the older run. It has two jobs:

- **Gate**: `npm ci --ignore-scripts`, then `npm run check`, `npm run lint`, `npm run knip`, `npm test`, `npm run format:check`, `npm run secrets:check`, `npm run css:check` and `npm run build`.
- **End-to-end**: installs Chromium for Playwright and runs `npm run test:e2e`. After a failure, it uploads the Playwright traces and keeps them for 7 days.

More: [product.md](product.md) for the product, [demo.md](demo.md) for the demo data and story, and [the README](../README.md) for a quick start.
