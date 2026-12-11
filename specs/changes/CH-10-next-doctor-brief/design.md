---
change: CH-10
title: P4 · Share and the next-doctor brief — Design
docs-touched: [docs/system.md §3 §4 §4.1 §7, docs/screens.md, docs/ai-pipeline.md]
---

# CH-10 · P4 · Share and the next-doctor brief — Design

## Overview

```
her app #/share ──POST shares──▶ share(open: token#, code#) ◀──claim(token|code)── /record/ (doctor or guest)
     ▲  polls 3 s, asks in her language (askYesNo)              │ accessId (hash stored), status polled 2.5 s
     └──POST decide (consent: method, transcript) ─▶ approved 24 h ─▶ brief · timeline · visit · item · file
                                                                     ask · notes · consult · similar · cover
                                                                     (each: guard → share_view row)
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Shapes | `shared/schemas/record.ts` | Share, claim, decide, access status, brief lines, open loops, shared visit and item |
| QR | `shared/record/qr.ts` | Byte-mode QR encoder (versions 1–10, all ECLs, mask by penalty) and SVG |
| Record model | `shared/record/view.ts` | `RecordView` (visits, items, patient) and a visit's doctor-said text |
| Chunks | `shared/record/chunks.ts` | `Chunk`, `chunksFor(record)`: note fields, Rx rows, transcript lines, item lines |
| Retrieve | `shared/record/retrieve.ts` | Stems, stopwords, concept synonyms (English, romanised, 6 scripts), drug classes; BM25-like ranking |
| Verify | `shared/record/verify-answer.ts` | Ids exist, quotes grounded (`isGrounded`), numbers and drug names in cited chunks |
| Test names | `shared/record/test-names.ts` | `testKey(name)`, `testKeysIn(text)`: HbA1c, CBC, X-ray + body part … |
| Open loops | `shared/record/open-loops.ts` | Pending tests, follow-ups, referrals (notes); stops and watch-fors (rules regex) + merge of live items |
| Brief | `shared/record/brief.ts` | Problems, medicines, allergies, key results, loops; planned procedure |
| Share service | `server/record/share.ts` | State machine, lazy expiry, hashes, claim, guard, view log |
| Record loader | `server/record/record.ts` | `loadRecord(d, pid, audience)`, shared visit and item |
| Extract | `server/record/extract.ts` | Live per-visit extraction, grounded, cached in `visit_extract` |
| Ask | `server/record/ask.ts` | `askRecord`: retrieve → LLM → verify → passages fallback |
| Since | `server/record/since.ts` | `sinceLastVisit`: check-ins and feelings + CH-12's `sinceThread` |
| Routes | `server/routes/p4-share.ts` | Every route below |
| Prompts | `prompts/runtime/platform/ask.md`, `extract.md` | Loaded with `platformPrompt()` |
| Patient view | `src/me/views/share.ts`, `shared/i18n/ui/p4share.ts` | QR and code, approval by voice or tap, active shares, revoke, view log |
| Doctor page | `src/record/*` | Claim, waiting, brief, loops, ask, timeline, source dialog, note or consult, panels |

## API contract (`/api`, zod bodies in `shared/schemas/record.ts`)

| Method & path | Body → Response | Errors |
|---|---|---|
| `POST /me/patients/:pid/shares` | `{}` → `201 { share, token, code }` | 401, 403, 429 (10 per account per 10 min) |
| `GET /me/patients/:pid/shares` | → `{ shares: Share[] }` (latest 20) | 401, 403 |
| `POST …/shares/:sid/decide` | `{ allow, method, transcript, language }` → `{ share }` | 404, `409 share_not_pending` |
| `POST …/shares/:sid/revoke` | `{}` → `{ share }` | 404, `409 share_closed` |
| `GET …/shares/:sid/views` | → `{ views: { at, what, date }[] }` (latest 200) | 404 |
| `POST /record-access/claim` | `{ token? \| code?, guest?: { name, hospital } }` → `{ accessId, status }` | `400 guest_required`, `400 code_invalid` (`triesLeft`), `404 share_not_found`, `409 share_used`, `409 code_expired`, 429 |
| `GET /record-access/:aid/status` | → `{ status, expiresAt, claimer, patient \| null, canConsult, canNote }` | 404 |
| `GET …/brief`, `…/timeline` | → `Brief`; `{ entries: TimelineEntry[], hiddenCount }` | 403 `share_*` (incl. `share_other_doctor`), 404 |
| `GET …/visits/:vid`, `…/items/:iid`, `…/items/:iid/file` | → `SharedVisit`, `SharedItem`, bytes | 403, 404 |
| `POST …/ask` | `{ question 2–500, lang? }` → `AskResult` | 400, 403, 429 (AI limit) |
| `POST …/notes` | `{ text 2–4000 }` → `201 { id, label }` (guest only) | `403 note_guest_only`, 429 (10 per share per hour) |
| `POST …/consult` | `{}` → `201 { visitId, tokenNo, url }`; `200` with the day's open visit (the claiming doctor only) | `403 consult_doctor_only` |
| `GET …/similar?procedure=&lang=`, `…/cover?procedure=&lang=` | → the panel's JSON | 403, `400 invalid_query` |

## Data (`server/db/migrations/p4share.ts`, migration 1)

```sql
CREATE TABLE share (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('open','claimed','approved','declined','revoked','expired')),
  token_hash TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL, claim_until TEXT NOT NULL, created_by TEXT NOT NULL,
  claimer_kind TEXT CHECK (claimer_kind IN ('doctor','guest')), claimer_doctor_id TEXT, claimer_hospital_id TEXT,
  claimer_name TEXT, claimer_hospital TEXT, access_hash TEXT UNIQUE, claimed_at TEXT, decided_at TEXT,
  consent_json TEXT, expires_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE share_view (id TEXT PRIMARY KEY, share_id TEXT NOT NULL REFERENCES share(id) ON DELETE CASCADE,
  what TEXT NOT NULL, target_id TEXT, at TEXT NOT NULL);
CREATE TABLE visit_extract (visit_id TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE, note_version INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('live','failed')), items_json TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (visit_id, note_version));
```

- Token: 16 random bytes (base64url), stored as SHA-256. Code: 6 digits, unique among live open shares, stored
  as SHA-256 with a per-boot secret (a restart ends open codes; QR tokens still work). `accessId`: 24 random bytes,
  stored as SHA-256. Windows: claim 15 min; her answer 30 min after the claim; access 24 h after her yes. Expiry
  is applied lazily on every read. A new share closes her earlier unclaimed ones.
- Consent: `{ given, method, transcript, language, by, role, at }`. `share_view.what` ∈ status, brief, timeline,
  visit, item, file, ask, note, consult, similar, cover. Never stored: token, code, `accessId`, questions.
- `seed(db)` clears the three tables (no demo rows: the demo creates its share live).

## Brief and loops (deterministic; `today` in IST)

- **Problems:** visit diagnoses (not differential or rule-out), merged by key (qualifiers and stopwords removed,
  abbreviations expanded, token subset), newest wording first; plus her chronic list and `mentioned.chronic`;
  plus diagnosis lines read from items. **Report impressions go under Key results** (one place on the screen).
- **Medicines:** newest Rx per (doctor, drug); out when `visitDate + courseDays < today` or a stop loop for the drug
  is dated on or after it. Item medicine lines count when their course (else 30 days) covers today.
- **Allergies:** her allergy list on file plus `mentioned.allergies`, sourced to her latest visible visit.
- **Key results:** item `lab_value` and `impression` lines, findings notes that name a test, BP and sugar readings.
- **Loops:** pending test closed by a later item line, item title or later findings with the same `testKey`;
  follow-up closed by a later visit at the same hospital; referral closed by a later visit whose doctor's specialty
  or hospital department matches; stops (`stop|discontinue|avoid … <drug>`, drug from the formulary, her record or
  a drug suffix, reason after `because|as|due to|:` …) and watch-fors (`if … tell|come back|…`, `watch for`, `come
  back if` …) from note advice and doctor transcript lines only. Live items are merged in, deduped.

## Ask the record (`askRecord`, R5)

- **Chunks:** every note field, prescription row, transcript line and item line of the record the audience may see,
  plus one "on her file" chunk (allergies, long-term conditions) sourced to her latest visible visit.
- **Retrieve** (`shared/record/retrieve.ts`, no external service): BM25 over stemmed words; the question's words
  weigh 1, their concept cluster (English, romanised Hindi and Tamil, Indic script) and drug-class members 0.7, a
  brand's generic 1; per concept the best term counts, times a coordination factor, ×1.15 for doctor-confirmed
  chunks. Indic words match on a shared prefix of 3+ letters. Top 6; none when nothing matches.
- **Live:** the model gets the question and the 6 passages as S1…S6 (`ask.md`) and returns sentences citing
  `{id, quote}`. **Verify** (`shared/record/verify-answer.ts`): a citation counts only with a given id and a quote
  grounded in that chunk; a sentence goes without one, or with a number or a drug name its cited chunks don't hold
  (formulary, her record's drug names, drug endings, and a list of common drugs the formulary lacks). Each kept
  sentence ends "[doctor, date]" from its first citation. Nothing kept → Rules mode.
- **Rules mode:** the lead-in "Rules mode: no AI answer. These passages from the record match the question, best
  first." and the passages, each with its label. Same when the model fails or the 8 s deadline passes.

## UI and states

- **Her `#/share`:** "Show my code" → QR (SVG data URL) + code + "Valid until" + Cancel. Polls every 3 s while
  the view is open; a `claimed` share is asked once, in her language (the profile's; `ctx.askYesNo` when that is
  also the app's), and stays as a card with "Answer". Active shares: until, "Stop sharing", "Who opened it"
  (collapsed per minute). Past shares with status. A note that hidden visits stay hidden. Strings: `p4share.*`.
- **Doctor `/record/`:** claim form (code; name and hospital when not signed in); `?t=` claims at once when signed
  in. Waiting (spinner, polls). Approved: header (name, age, sex, until), "Some visits are hidden" when so, brief
  sections with a source button per line (dialog with the quote, then the note and transcript or item lines and
  file), "Rules mode" chips, ask box (`createDictationBox`: Wispr Flow, Enter, in-app mic), timeline, panels,
  "Start a consult" or "Add a note". Any later 403 replaces the page with its message.

## Errors and fallbacks

| Failure | User sees | Recovery |
|---|---|---|
| Code wrong / window over / reused | "That code is not right (n tries left)" / "expired" / "already used" | She shows a new code |
| Not approved, declined, revoked, expired | Waiting card, or "She said no" / "Access ended" | New share |
| LLM missing, slow or unusable (ask, extract) | Passages or rules loops with "Rules mode" | Automatic |
| Panel or file missing | Panel's own message; 404 | — |

## Security and privacy

- Patient routes: `requireAccess`. Doctor routes: hash lookup, lazy expiry, 403 by state, and for a doctor claim the
  same doctor session (R1.8). `share_view` on every record call.
- Files: `resolve(DATA_DIR, file_path)` must stay inside `realpath(DATA_DIR)`; image or PDF types inline, others as
  attachment; `no-store`.
- Logs: never her words, questions, notes, codes or tokens. The request log prints the path, which holds the
  `accessId`: `server/app.ts` must redact `/api/record-access/<id>` (a shared-file change, in the report).

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | QR = `qrcode` package for all masks and auto; chunks; retrieve (GI, Tamil, brand, class); test keys; loops; brief; verify | `shared/record/*.test.ts` |
| API | Lifecycle with 403s, consent, log; guest + decline; code tries and reuse; doctor-bound access; hidden; brief contents; upload closes HbA1c; ask rules and live (fake LLM); extract cache; note, consult; file and traversal; panels; since | `server/p4share.test.ts` |
| Manual | Demo check of the brief, with curl and the browser | smoke run |

## Decisions

- Family may create a share, relay her yes and revoke: the question is put to her in her language and the consent
  records who held the phone. Family still can't hide or unhide (CH-09).
- "5 tries per code": a wrong code can't be tied to a share, so it is 5 wrong codes per client per 15 min plus 100
  globally; claiming only asks her, it never opens the record.
- The QR encoder is our own, tested against the existing `qrcode` dev dependency (no new dependency).
- The doctor page is English (doctor-facing, like the consult screen); the patient view is `t()` in 7 languages.
- The same signed-in doctor may claim again with the code or QR (a new tab, a lost page): the access id rotates and
  the old one stops working. A guest can't (there is no identity to match); she shows a new code.
- Status checks while she hasn't answered return nothing of hers and are not logged; from her yes on, every read,
  status included, writes a `share_view` row.
- A doctor's claim is bound to the doctor id (R1.8): another doctor, or no sign-in, gets 403 `share_other_doctor`.

- Her allergies and long-term conditions become one "on her file" chunk, sourced to her latest visible visit (the
  doctor who last confirmed her file): the brief's allergy lines and the ask cite the same chunk.
- The model sees passage ids S1…S6, never chunk ids or visit ids; its own brackets are removed, and the server
  writes each sentence's "[doctor, date]" from the cited chunk, so a source can't be invented in the text.
- A question costs one AI unit in both modes (40 per client per minute): it also bounds retrieval work.

- Panels get `procedure` as a `PROCEDURES` id (`tkr`, `thr`): from `?procedure=` (an id, or a name
  `findProcedures` knows; other text passes as typed), else the newest visible visit's `plannedProcedures()`.
  The hospital is the claiming doctor's; a guest's is null.
- "Start a consult" twice the same day returns the visit not yet confirmed (no second token). A guest note is titled
  "Note from {hospital}", dated today, `demo` 0, `created_by` `share:<id>`; 10 per share per hour.

- Her question is shown in the app's language and spoken in hers (family may read English while she hears Tamil).
  Stopping a doctor's access asks yes first, by voice or tap; an unused code is cancelled at once. "Read the code
  aloud" speaks the digits apart. The code lives only in the page's memory: after a reload she shows a new one.

- The doctor's page stops polling once she says yes: when she stops sharing, his next call gets 403 and the page
  says so (no status read every few seconds in her log). The QR token is taken off the address bar at once.
- The guest note is a plain text box (Wispr Flow and typing) with the in-app mic and a Save button: the dictation
  box files a Wispr burst on its own, which suits the consult, not a note.

## Docs touched (fold in at merge)

- **docs/system.md §3:** add the three tables above, one line each.
- **§4:** add the API table above.
- **§4.1:** `share_pending`, `share_declined`, `share_revoked`, `share_expired`, `share_other_doctor`, `note_guest_only`,
  `consult_doctor_only` (403);
  `share_not_found` (404);
  `share_used`, `code_expired`, `share_not_pending`, `share_closed` (409); `guest_required`, `code_invalid` (400).
- **§7:** "Doctor-side paths carry an `accessId`: the request log redacts it; questions and notes are never logged."
- **docs/screens.md:** her `#/share` and the doctor's `/record/` as in "UI and states".
- **docs/ai-pipeline.md:** stages `ask` (retrieve → LLM → verify → passages) and `extract` (stops and watch-fors,
  grounded in the doctor's words, cached per note version).
