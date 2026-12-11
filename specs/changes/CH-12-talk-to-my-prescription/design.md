---
change: CH-12
title: P2 · Talk to my prescription — Design
docs-touched: [docs/system.md §3 §4 §4.1 §7, docs/voice-flows.md (talk view), docs/screens.md (talk, inbox)]
---

# CH-12 · Talk to my prescription — Design

## Overview
`POST /me/patients/:pid/ask` runs one pipeline (`server/patient/assistant.ts`): **emergency rules → (speech
translation → emergency rules on the English) → intent → record answer | forward | education offer | other**.
Every reply is a `thread_message` row with sources or a fixed phrase (C15). Doctors read forwards and alerts at
`/inbox/` and reply in English; she sees and hears the reply in the talk view. Pure logic is in `shared/patient/`.

## Components
| Component | File | Responsibility |
|---|---|---|
| Emergency rules | `shared/patient/emergency.ts` | `detectEmergency(text)` → `{ kind }`; 10 kinds, 7 languages, native + romanised; safe negation |
| Intent rules | `shared/patient/intent.ts` | `classifyIntent(text)`; `mergeIntent(rules, llm)` never lowers `treatment` |
| Drug classes | `shared/patient/drug-classes.ts` | class words (7 languages) → generics; `medicineTerms(text)`; `rxMatches(rx, terms)` |
| Feeling | `shared/patient/feeling.ts` | `parseFeeling(text)` → better / same / worse |
| Record lines | `shared/patient/record-lines.ts` | her record → citable lines (label key, doctor, date, quote); keyword match |
| Templates | `shared/patient/answer-templates.ts` | medicine rows via `rxInstructionLine` + `WORDS`, next visit, passages; forward target and quotes |
| Text checks | `shared/patient/faithful-text.ts`, `verify-summary.ts` | same numbers and drug names after translation; grounded summary sentences |
| Shapes, strings | `shared/schemas/patient.ts`, `shared/i18n/ui/p2.ts` | zod shapes; `p2.*` text in 7 languages |
| Store, pipeline | `server/patient/thread.ts`, `assistant.ts`, `record-data.ts` | rows ↔ `ThreadMessage`; the pipeline; her record for templates |
| Translation | `server/patient/translate.ts` | speech service, then LLM (`answer.md`), each under `checkFaithful` + text checks; back-translation |
| Education | `server/patient/education.ts`, `data/medlineplus.json` | saved copies (credited); live MedlinePlus fetch (term only, 5 s); grounded summary (`education.md`) |
| Inbox | `server/patient/inbox.ts` | list, count, preview (HMAC token), reply, seen |
| Since last visit | `server/patient/since-thread.ts` | `sinceThread` (contract) and `sinceFeelings` |
| API, data | `server/routes/p2-assistant.ts`, `server/db/migrations/p2.ts`, `server/db/seed-p2.ts` | routes; `thread_message`; one labelled demo thread |
| UI | `src/me/views/talk.ts` (+ `talk-*.ts`), `src/inbox/*`, `src/lib/shell.ts` | talk view; inbox page; Inbox link and badge |

## API contract (shapes in `shared/schemas/patient.ts`)
| Method & path | Body → Response | Errors |
|---|---|---|
| `GET /api/me/patients/:pid/thread` | → `{ messages: ThreadMessage[], feeling: { today, ask: "knee"\|"hip"\|"general" }, unseenReplies }` | 401, 403 |
| `POST /api/me/patients/:pid/ask` | `{ text ≤ 1000, method: "voice"\|"typed", heardEnglish? }` → `{ question, replies, next: "offer_education"\|"offer_forward"\|null }` | 400, 429 (AI limit) |
| `POST /api/me/patients/:pid/thread/:qid/education` | `{ yes, method }` → `{ replies }` | 404, `409 not_offered` |
| `POST /api/me/patients/:pid/thread/:qid/forward` | `{}` → `{ replies }` | 404, `409 not_forwardable` |
| `POST /api/me/patients/:pid/thread/:mid/seen` | → `{ ok }` (a doctor reply she has seen) | 404 |
| `POST /api/me/patients/:pid/feelings` | `{ feeling: "better"\|"same"\|"worse", method }` → `{ ok, id }` | 400 |
| `GET /api/doctor/inbox` | → `{ items: InboxItem[] }` (forwards and alerts addressed to the signed-in doctor) | `401 auth_required` |
| `GET /api/doctor/inbox/count` | → `{ open }` (open forwards + unseen alerts) | 401 |
| `POST /api/doctor/inbox/:id/preview` | `{ text ≤ 2000 }` → `{ lang, translated, backTranslation, mode: "live"\|"same"\|"none"\|"unfaithful", token }` | 401, 404, 429 |
| `POST /api/doctor/inbox/:id/reply` | `{ text, source: "voice"\|"wispr"\|"typed", translated, backTranslation, token }` → `{ item }` | 401, 404, `409 preview_stale` |
| `POST /api/doctor/inbox/:id/seen` | → `{ ok }` | 401, 404 |

A doctor sees only rows addressed to them (others: 404). A reply's translation is stored only with the preview's
token (HMAC of id, text, translation and back-translation, per-boot secret), so she gets exactly what he saw.

## Data (feature migration p2 #1)
```sql
CREATE TABLE thread_message (id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('question','answer','forward','reply','alert','feeling')),
  parent_id TEXT, by_account TEXT, doctor_id TEXT, visit_id TEXT,
  lang TEXT NOT NULL, text TEXT NOT NULL, english TEXT, translated TEXT, back_translation TEXT,
  intent TEXT, mode TEXT, status TEXT, sources_json TEXT NOT NULL DEFAULT '[]', meta_json TEXT NOT NULL DEFAULT '{}',
  demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, seen_at TEXT);
CREATE INDEX thread_patient ON thread_message(patient_id, created_at);
CREATE INDEX thread_doctor ON thread_message(doctor_id, kind, status);
```
- `question` (her words, `lang`, `english` or null = not translated, `intent`, `status`), `answer` (the reply in her
  language; `mode` live / rules / saved / fixed; `meta.answerKind`), `forward` (to `doctor_id`, quotes in
  `sources_json`, status open / replied), `reply` (English `text`, `translated`, `back_translation`, `seen_at`),
  `alert` (one per doctor, `meta.emergency`, status new / seen), `feeling` (`text` better / same / worse).
- `sources_json` items: `record` (label key, doctor, hospital, date, quote, visit or item id), `education` (title,
  url, source, retrieved, saved), `phrase` (a fixed `p2.say.*` key), `doctor` (the replying doctor).
- Never stored: audio. Never logged: her words, phones, codes.

## Decisions (made inside the brief)
1. **Feelings** live in `thread_message`. `sinceThread()` keeps its contract (questions, alerts); `sinceFeelings()` in
   the same file gives `{ at, text }`, for CH-10's `sinceLastVisit` to merge into `feelings` (integration diff).
2. **Forward target:** the latest confirmed visit whose prescription or advice names a medicine the question names
   (by name or class), else her latest visit's doctor. Alerts go to every doctor of her confirmed visits.
3. **Translation order:** speech service, then LLM (`answer.md` = say a verified English text in another language);
   each result must pass `checkFaithful` (pseudo-note of the cited rows, source numbers allowed) plus same numbers
   and kept drug names. Nothing passes: English plus the note.
4. **askRecord runs only with a live LLM**; its `rules` mode, `unanswerable` or a throw fall back to templates.
5. **Negations:** only plain negators next to the phrase, ending the clause ("no …", "I don't have …", "… இல்லை",
   "…க்கல", "… nahi hai", "… nahi ho raha", "… নেই", "… করছে না", "…ಇಲ್ಲ", "… లేదు", "… नाही"). Never negated:
   self-harm, and phrases that already say "cannot" / "not stopping" (மூச்சு விட முடியல, can't breathe, blood
   won't stop). Anything else ("chest pain not going away", "I don't think I have chest pain") stays an emergency.
   A swollen calf without breathlessness is not on the list (brief), so it is a new symptom: forwarded.
   Ordinary senses are excluded so a medicine question does not raise a false alarm: "much blood" needs a flowing
   verb (high BP is రక్తపోటు / ರಕ್ತದೊತ್ತಡ / रक्तदाब / ரத்த அழுத்தம்), மயக்க மருந்து / बेहोशी की दवा is
   anaesthesia, "can't swallow the tablet" is not an allergy, "can't talk to the doctor" is not a stroke, and
   "confused" counts about a person ("Amma is confused", "talking nonsense", "doesn't recognise us") but not "I'm
   confused about my tablets". Active bleeding ("blood is coming", ரத்தம் வருது, "my knee is bleeding") counts,
   because she may be on a blood thinner.
6. **Second chance:** the emergency rules also run on the cloud-STT English and the speech-service English.
7. **Education live needs the LLM** (grounded summary). With a speech key only, the saved copy is translated
   under the checks. The MedlinePlus credit is shown with every saved or live text.
8. **Intent edges:** "should I take X?" is advice (treatment) unless the question asks when or how ("how long
   should I take the blood thinner?" is a record question); activity questions ("can I start walking?") go to
   the doctor; "what is X?" is a record question when X is hers, else education (blood thinner and pain classes
   map to their saved topics). Medicine names are matched exactly, never by the formulary's fuzzy fallback.
9. **Templates (rules mode):** a medicine answer gives the newest prescription of each matching medicine, grouped
   by visit, with "this course ended on …" once a set duration has passed, then the doctor's advice that names it,
   quoted ("Stop diclofenac…"). "Next visit" gives each doctor's latest follow-up (a newer visit to the same doctor
   replaces it), the date worked out from the visit, a condition quoted as written. Other questions get at most
   three lines sharing their words; uploads and recordings keep "not checked by a doctor" in the text. Nothing
   found is said plainly, with the offer to send the question. A forward's quotes: stop advice first, then other
   advice, then the rows; when the doctor may not see the medicine's visit (C18), nothing is guessed in its place.
10. **Translation check:** digits (doses, days, dates, 108) and medicine names in English letters must survive, and
   no number may be added; a number word in the English ("a tablet") may become a word; `checkFaithful` on the rows
   the English names must find no problem the English itself does not have.
11. **Reply language:** `?lang=` (the app's language), else the asking account's app language, else hers, so
    Karthik reads English and she reads Tamil. A question typed in English is stored as English (her doctor
    reads it as is); Hinglish and Tanglish are not English, so with zero keys they go marked "not translated".
12. **Limits:** the emergency rules and the fixed reply run before the AI rate limit; only outbound calls count.
13. The talk view builds keys through `p2(…)` because `src/me/strings.test.ts` checks the core dictionary only;
   `src/me/views/talk.test.ts` checks the `p2.*` keys. The home view's "Dr X replied" needs CH-09's `home.ts`.

## UI and states
- **Talk (`#/talk`):** unseen replies first ("Dr X replied", said once if the page may speak); the daily feeling
  card; ask box with a big mic and a text box (Wispr Flow works); the thread, oldest first. Chips: green "From your
  record" + source labels + "Rules mode" when not live; red emergency with Call 108 (and 14416); amber "Sent to
  Dr X" with the quoted lines; blue (info icon) "General information · not from your doctor" + MedlinePlus credit
  + "saved copy"; grey "Demo" on seeded rows. States: idle, listening, processing ("Thinking…"), heard, unclear,
  no mic, sending, error with Retry.
- **Inbox (`/inbox/`):** without a doctor session, a sign-in hint. Alerts (red, Mark seen), then open questions,
  then replied ones. Composer: textarea (Wispr Flow, typing), mic, Preview → translation + back-translation (or
  the zero-key note) → Send.

## Error handling and fallbacks
| Failure | User sees | Recovery |
|---|---|---|
| No keys | Templates, "Rules mode", English replies with the note, saved copies | — |
| LLM / askRecord fails | Template answer, "Rules mode" | automatic |
| Translation fails the check | English + "translation needs the speech service" | automatic |
| MedlinePlus slow or down | Saved copy (or "nothing saved") | automatic |
| No mic / no voice | Text box; "no voice" note | type or tap |
| No doctor found | "I could not find your doctor; call your hospital" | forward kept, no doctor |

## Test plan
| Level | Test | File |
|---|---|---|
| Unit | emergency per kind × 7 languages + romanised, negations, unclear → emergency | `shared/patient/emergency.test.ts` |
| Unit | intent fixtures (7 languages, Hinglish, Tanglish), merge never lowers treatment; classes; feeling | `shared/patient/{intent,drug-classes,feeling}.test.ts` |
| Unit | templates (apixaban in Tamil with source, next visit, passages, nothing), quotes, target; text checks | `shared/patient/*.test.ts` |
| API | ask → emergency (alert, audit, no LLM call), record template, forward + inbox + preview + reply + seen, education opt-in, 401/403, fake LLM/speech/fetch live paths, since-thread, seed idempotent | `server/p2.test.ts` |
| Manual | the five demo checks in the brief, zero keys | runbook |

## Docs touched (for the integrator; `docs/` is not edited here)
**docs/system.md §3**, after the CH-09 tables: "`thread_message` (CH-12, feature migration `p2` 1): her conversation with
the assistant: `question`, `answer` (`mode` live/rules/saved/fixed, `sources_json`), `forward` (to `doctor_id`,
status open/replied), `reply` (English, `translated`, `back_translation`, `seen_at`), `alert` (one per doctor,
status new/seen), `feeling` (better/same/worse). Foreign key to `patient` cascades."

**docs/system.md §4**, the eleven rows of the API table above, under a "P2 · talk to my prescription (CH-12)" heading.

**docs/system.md §4.1:** "409 `not_offered`: education answer for a question that was not offered it; 409
`not_forwardable`: forward of an emergency or already forwarded question; 409 `preview_stale`: a reply's
translation without a matching preview."

**docs/system.md §7:** "P2 logs intent, mode and timings only; her words, the doctor's reply and the topic term are
never logged. Audit events: `p2_emergency`, `p2_forward`, `p2_reply`, `p2_education` (ids and kinds, no words)."
