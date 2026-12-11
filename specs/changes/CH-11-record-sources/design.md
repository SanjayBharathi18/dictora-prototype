---
change: CH-11
title: Record sources — Design
docs-touched: [docs/system.md §3 §4 §4.1 §7, docs/ai-pipeline.md (two platform stages)]
---

# CH-11 · Record sources — Design

## Overview

Every source becomes a `record_item` (CH-09's table) with a file under `DATA_DIR/uploads/` and, when read, a
`RecordExtract` in `extract_json`. Storing never waits for AI: an upload or a recording is saved first, then
read or summarised in a second call, so the UI can show each state and "Try again".

```
upload ─▶ POST /uploads (store) ─▶ [key] POST /items/:iid/read ─▶ live | failed     [no key] none
record ─▶ POST /recordings (consent + item) ─▶ …/lines ×n ─▶ …/finish ─▶ [key] …/read (grounded summary)
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Shapes | `shared/schemas/sources.ts` | Request bodies, `ItemView`, `AbhaStatus` (zod) |
| Pure helpers | `shared/record/sources.ts` (+test) | Type sniffing, PDF page count, ABHA digits and mask, extract cleaning, item text, transcript format, grounded recording lines, titles |
| Demo documents | `shared/record/demo-files.ts` (+test) | X-ray, 2025 prescription, CBC, ABHA cataract and renal: printed text, `RecordExtract`, SVG rendering |
| Renderings | `src/public/demo-docs/*.svg` | Text-on-paper samples of each demo document (generated, checked by a test) |
| Items | `server/record/items.ts` | Insert, list, view, update the extract, write and read files inside `DATA_DIR`, demo files |
| AI | `server/record/read-upload.ts`, `server/record/summarise-recording.ts`, `prompts/runtime/platform/{read-upload,summarise-recording}.md` | `d.llm` calls with labels `read_upload` and `summarise_recording` |
| ABHA | `server/record/abha-demo.ts` | Link (masked), idempotent import, status |
| Routes | `server/routes/p4-sources.ts` | The API below |
| Schema, seed | `server/db/migrations/p4sources.ts`, `server/db/seed-p4sources.ts` | `abha_link`, `recording_session`; Meenakshi's demo items and ABHA link |
| Body limit | `server/hardening.ts` `bodyLimitFor` | 8 MiB for `POST /api/me/patients/:pid/uploads` only |
| Views | `src/me/views/upload.ts`, `src/me/views/record-visit.ts`, `src/me/sources/*` | Upload, demo picker, ABHA, item view (`#/upload?item=`), recorder |
| Strings | `shared/i18n/ui/p4sources.ts` | `p4sources.*` in 7 languages |

## API contract (all `/api/me/patients/:pid/…`, `requireAccess` first)

| Route | Body → reply | Errors |
|---|---|---|
| `POST /uploads` | `{ docType, mime, data (base64), date? }` → `201 { item }` | `invalid_body`, `415 unsupported_file` (bytes ≠ type), `413 file_too_large` (> 6 MB), `422 too_many_pages` (PDF > 5), `409 too_many_uploads` (50), `429` |
| `GET /items` | → `{ items: ItemSummary[], canRead }` (no lines or words; `lineCount`) | |
| `GET /items/:iid` | → `ItemView` | `404` |
| `GET /items/:iid/file` | → the file (`content-type` = its mime, `private, no-store`) | `404` |
| `POST /items/:iid/read` | `{}` → `{ item, reason }`: an upload is read, a finished recording summarised again (`live` with `reason: null`, or `failed` with 200 and `reason` `nothing_read` \| `llm_failed` \| `nothing_said` \| `nothing_grounded` \| `busy`) | `503 llm_unavailable`, `409 not_readable` (demo, ABHA, open recording), `409 already_read`, `404 file_missing`, `429` (AI limit) |
| `PATCH /items/:iid` | CH-09's: `{ hidden }` | `403` for family |
| `POST /demo-files` | `{ key }` (`old-prescription` \| `cbc-report`) → `201 { item, existing: false }`, or `200 { item, existing: true }` if she has it | `400` other keys, `404` when `DEMO_MODE=off` |
| `GET /abha`, `POST /abha` | `{ abhaNumber }` → `{ status, imported, items }` | `400 invalid_abha`, `503 abha_unavailable` |
| `POST /recordings` | `{ consent: { doctorAgreed, given, method, transcript, language }, language, stt, doctor?, place? }` → `201 { item }` (a recording left open is ended first) | `400 consent_required` |
| `POST /recordings/:iid/lines` | `{ seq, stt, lines: { text, english? }[1..50] }` → `{ ok, lineCount, duplicate }` (a `seq` not above the last is ignored) | `409 recording_closed`, `413 recording_too_long` (200,000 chars) |
| `POST /recordings/:iid/finish` | `{ durationSec }` (null when not known: an open recording stopped later from its page) → `{ item, discarded: false, reason }` (summarised, or words only), or `{ item: null, discarded: true }` when nothing was said; finishing twice returns the item | `404` |

`ItemView = { id, kind, title, date, label, facility, author, hidden, demo, extractMode, docType, lines,
text, transcript: { text, english }[], file: { mime, pages, url } | null, canRead, recording, createdAt }`.
`canRead` = `d.llm` is set and `llmMode = live`, and the item is her own upload or a finished recording.

## Data

```sql
-- p4sources migration 1
CREATE TABLE abha_link (patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
  abha_masked TEXT NOT NULL, linked_by TEXT, demo INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE recording_session (id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL UNIQUE REFERENCES record_item(id) ON DELETE CASCADE,
  doctor_ok TEXT NOT NULL, consent_method TEXT NOT NULL CHECK (consent_method IN ('voice','tap')),
  consent_transcript TEXT, consent_language TEXT NOT NULL,
  by_account TEXT NOT NULL, language TEXT NOT NULL, stt TEXT NOT NULL, doctor TEXT, place TEXT,
  status TEXT NOT NULL CHECK (status IN ('recording','done')),
  last_seq INTEGER NOT NULL DEFAULT 0, line_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL, finished_at TEXT, duration_sec INTEGER);
CREATE INDEX recording_session_patient ON recording_session(patient_id, status);
```

`record_item` use per kind (CH-09 derives the label from `kind`):

| kind | source | title | text | extract_mode | file |
|---|---|---|---|---|---|
| upload (hers) | `ai_read_upload` | "Lab report (photo) · not read", then the extract's title | the read lines, conclusions first | none / live / failed | `uploads/<id>.jpg\|png\|webp\|pdf` |
| upload (demo) | `ai_read_upload` | the document's | same | demo (`demo=1`) | `uploads/<id>.svg` |
| abha | **the issuing hospital** | the document's | same | demo (`demo=1`) | `uploads/<id>.svg` |
| recording | `patient_recording` | "Visit recording · Dr X, place", then `· in progress`, `· not summarised` or `· summary failed` | transcript: one line per utterance, `[English: …]` after it | none / live / failed | — |

Never stored: audio, the full ABHA number. Logs carry ids, sizes, counts and modes, never words or numbers.
Consent is also an `audit_event` (`recording_consent`, no words). Seeded ids: `ri-m-xray`, `ri-m-old-rx`,
`abha-cataract-<pid>`, `abha-renal-<pid>` (the import is idempotent by id).

## UI and states

- **`#/upload`:** type select, optional date, "Take a photo" / "Choose a photo or PDF"; status line: preparing
  photo → uploading → reading with AI (≤ 20 s) → read / "Not read: AI reading needs a key" / reading failed (Try
  again); then a link to the item and a spoken result. Below: "Try a demo file" (demo mode), ABHA (demo), and her
  uploads and ABHA records with Open.
- **`#/upload?item=<id>`** (any kind): label chip, Demo and Hidden chips, mode line, lines with page, file
  (image inline, PDF link), transcript, Hide/Show (her only; family sees CH-09's "only she" note).
- **`#/record-visit`:** step 1 "The doctor said yes" (tap) → step 2 her yes (`askYesNo`) → recording (level,
  live text, "Transcribing…", "N lines saved" / "Not saved yet, retrying") → Stop → saved → summary (key) or
  transcript with "Browser mic". No mic → blocked state with the reason, and the typed-line box. An open recording
  from before offers "Stop and save" on its page. Her yes is asked in the account's language (`askYesNo` uses
  `ctx.lang`); when that is not her language, a note says which language the question uses.

## Errors and fallbacks

| Failure | User sees | Recovery |
|---|---|---|
| Photo can't be decoded | "This photo can't be opened" | Use the camera button or a JPEG |
| LLM fails or times out | "AI reading failed" (`failed`) | Try again |
| Cloud speech fails | Toast, switches to the browser mic (`createSttFallback`) | Lines keep coming |
| Lines batch fails | "Not saved yet, retrying" | Same `seq` re-sent; the mic stays open |
| Tab closed mid-recording | Item "in progress" with the words so far | "Stop and save" on its page, or it ends when the next starts |

## Security and privacy

`requireAccess` on every route; files resolve inside `DATA_DIR` or 404; types checked by magic bytes; photos are
re-encoded on the client (drops EXIF location). Rate limits per client: uploads 20 / 10 min, demo files 30,
ABHA 10, recordings 20; reads use the AI limit. Demo files and ABHA only with `DEMO_MODE=on`.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | sniff, page count, ABHA, cleanExtract, itemText, grounding, transcript format | `shared/record/sources.test.ts` |
| Unit | demo extracts parse; every line is printed; X-ray line fields; SVG escaping | `shared/record/demo-files.test.ts` |
| Unit | fake `LlmCall`: prompt, label, images, failure | `server/record/{read-upload,summarise-recording}.test.ts` |
| Unit | line batching, photo sizing | `src/me/sources/*.test.ts` |
| API | seed, labels, file access 401/403, zero-key upload, validation, live read, demo files, ABHA, recording, body limit, renderings | `server/p4sources.test.ts` |

## Decisions (made alone, per the brief)

1. **ABHA `source` = the issuing hospital**, not `abha_demo`: CH-09's timeline builds "ABHA record (demo) ·
   hospital · date" from `record_item.source` (its own test does the same). The label key always comes from
   `kind`, in my code and in CH-09's.
2. **The item view lives at `#/upload?item=`**: `main.ts` and CH-09's record view are not mine. My views list
   items with Open; the one-line record-view diff is in the report.
3. **Keys through `tt()`**: `src/me/strings.test.ts` checks `t("…")` keys against core only, so my client
   code calls `tt("upload.title")` (= `t("p4sources.upload.title")`) and my own test checks those keys.
4. **Recording lines are appended in batches** (64 KB body limit; a crash keeps what was said).
5. **Demo files are SVG under `DATA_DIR/uploads/`**, rendered with the item's date and patient; the seed and
   the routes find `DATA_DIR` from the database file (`openDb(DATA_DIR)` puts it there), so an in-memory test
   database gets its own temporary folder. A missing demo paper is made again when it is opened. Hiding
   stays her right only (CH-09, C18): Karthik can upload, not hide.
6. **Store, then read** (two calls): each state is visible, and a failed read is tried again without a new
   upload. `canRead` = an LLM key and `LLM_MODE=live`.
7. **Unread titles say so** ("Lab report (photo) · not read", "· reading failed"): CH-09's label for kind
   `upload` always reads "Read by AI from your upload", so the title carries the truth (C9).
8. **The bytes decide the type** (magic bytes; the phone's declared type is ignored). A body longer than
   6 MB of base64 is refused by its `content-length` first, so it is "too large" (413), not "invalid" (400).
9. **The LLM's answer is lenient** (`LlmExtract`: no ids, no length limits); limits are applied after: a
   value, unit or name too long to be one is dropped (the line's text keeps it), never cut; a long line is
   cut with "…". `readable: false` (not a paper, a medical image, a blur) or no lines → `failed`,
   reason `nothing_read`. An unread upload keeps an empty extract with her `docType`, so a retry knows it.
10. **Orphan files are swept** by each seed run (a demo reset takes her photos with her rows); only names
    this feature makes are touched (`ri-…`, `abha-…`). 50 uploads per profile (demo files don't count).
11. **The picker offers the papers that fit anyone** (the old prescription, a CBC); the X-ray names her GP, so
    it is hers only (seeded). Trying a file she already has opens that one (200, `existing: true`).
12. **ABHA linking is open to family too** (it adds labelled demo records, it hides nothing); the link records
    who linked. Linking again imports nothing and leaves hidden records hidden. `DEMO_MODE=off` → 503.
13. **A recording's title carries its state** ("· in progress", "· not summarised", "· summary failed"):
    CH-09's label for kind `recording` always says "AI summary of your recording". `record_item.text` stays the
    transcript; the summary is `extract_json` (`docType: visit_recording`, every line grounded). The doctor's
    name and the place are kept in `recording_session` (`doctor`, `place`) and the title; `author` is null, so
    no one cites the doctor for her recording.
14. **Summary input is the transcript's last 60,000 characters** (the plan and follow-up are said last);
    grounding checks against all of it. Numbers in a line must be in the transcript (`tokens()` reads number
    words), drug names are not checked (Tamil script). A summary call over the AI limit is stored `failed`
    (`busy`), so finishing never fails.
15. **A recording left open ends when the next one starts** (words kept, "not summarised"; none → removed).
    Finishing with no words removes the item (`discarded`). Any account with access may append and finish.
16. **The recording screen sends as it hears** (`src/me/sources/recorder.ts`): one request in flight, batches
    of one way of hearing (≤ 50 lines, ≤ 24 KB), a lost batch re-sent with the same `seq` after 1, 2, 4 … 10 s,
    a 4xx refusal (closed, too long) closes the queue and says why. Cloud speech goes in ≤ 12 s chunks; on a limit
    or outage it moves to the browser's recognition, keeping every line. Stop waits for the last words (≤ 20 s
    to send them), then finishes. Leaving the screen finishes quietly; `pagehide` only stops the microphone
    (code rule 7), and the recording is then stopped from its page or by the next start.

## Docs touched (fold in at merge; not edited here)

- `docs/system.md` §3: add `abha_link`, `recording_session` (above) and the `record_item` table per kind.
- §4: add the eleven routes above. §4.1: `unsupported_file` (415), `file_too_large` (413), `too_many_pages`
  (422), `too_many_uploads` (409), `not_readable`, `recording_closed` (409), `recording_too_long` (413),
  `llm_unavailable`, `abha_unavailable` (503), `invalid_abha` (400).
- §7: "Body limits: `POST /api/me/patients/:pid/uploads` 8 MiB." Uploaded files live in `DATA_DIR/uploads/`,
  served only through `requireAccess`. New log events `upload_stored`, `upload_read`, `recording_summary`.
- `docs/ai-pipeline.md`: stages `read_upload` (vision → `RecordExtract`, `live`/`failed`) and
  `summarise_recording` (grounded lines), with their zero-key behaviour.
