---
change: CH-12
title: P2 · Talk to my prescription — Tasks
---

# CH-12 · Talk to my prescription — Tasks

Rules: one task = one commit (`feat(CH-12.Tn): …`), in order. `npm run check`, `npm test` and
`npm run format:check` pass before each commit.

- [x] **T1 — Thread data and shapes**
  - Files: `server/db/migrations/p2.ts`, `shared/schemas/patient.ts`, `server/patient/thread.ts`, `server/db/seed-p2.ts`
  - Done when: `thread_message` migrates; the seed clears its rows and adds one labelled demo thread, twice
    without change. · Satisfies: R8.1, R8.3

- [x] **T2 — Emergency rules**
  - Files: `shared/patient/emergency.ts` (+ test), `shared/i18n/ui/p2.ts`
  - Done when: every kind matches in 7 languages, native and romanised; known negations pass; unclear → emergency.
  - Satisfies: R1.1, R1.2, R1.4

- [x] **T3 — Intent, drug classes, feeling**
  - Files: `shared/patient/{intent,drug-classes,feeling,topics,phrases}.ts` (+ tests)
  - Done when: fixtures in 7 languages and Hinglish/Tanglish classify; the merge never lowers `treatment`.
  - Satisfies: R2.1, R2.2, R7.1

- [x] **T4 — Record lines, templates, text checks**
  - Files: `shared/patient/{record-lines,answer-templates,faithful-text}.ts` (+ tests), `shared/i18n/ui/p2.ts`
  - Done when: "when do I take the blood thinner?" in Tamil gives the apixaban row with its source; next visit;
    passages; nothing found; the diclofenac quote for "old pain tablet"; the forward target.
  - Satisfies: R3.2, R3.3, R4.1, R4.2

- [x] **T5 — Pipeline and patient API**
  - Files: `server/patient/{assistant,record-data,translate,since-thread}.ts`, `server/routes/p2-assistant.ts`,
    `prompts/runtime/platform/{intent,answer}.md`, `server/p2.test.ts`
  - Done when: ask covers emergency (alert, audit, no AI), record (live via a fake `askRecord`/LLM, templates),
    forward, other; feelings; since-thread; 401/403.
  - Satisfies: R1.3, R2.2, R3.1, R3.4, R4.1–R4.4, R7.1, R7.2, R8.1, R8.2

- [x] **T6 — Education, opt-in**
  - Files: `server/patient/education.ts`, `server/patient/data/medlineplus.json`, `shared/patient/verify-summary.ts`
    (+ test), `prompts/runtime/platform/education.md`, routes, tests
  - Done when: offer → yes → warned saved copy (zero keys); live path with fake fetch + LLM keeps only grounded
    sentences and sends only the term. · Satisfies: R5.1–R5.4

- [x] **T7 — Doctor inbox API**
  - Files: `server/patient/inbox.ts`, routes, tests
  - Done when: list, count, preview (zero keys: note; keys: translation + back-translation), reply with token,
    seen; 401 without a doctor; 404 for another doctor's item. · Satisfies: R6.1–R6.3

- [x] **T8 — Talk view**
  - Files: `src/me/views/talk.ts` (+ `talk-*.ts`, test), `shared/i18n/ui/p2.ts`
  - Done when: ask by voice or text, every reply kind rendered and spoken, opt-in, forward, feeling, new replies.
  - Satisfies: R1.2, R3.4, R4.3, R4.4, R5.1, R5.2, R6.4, R7.1, R8.3

- [x] **T9 — Inbox page and header badge**
  - Files: `src/inbox/*`, `src/lib/shell.ts`
  - Done when: a signed-in doctor sees alerts and questions, replies by mic, Flow or typing after the preview.
  - Satisfies: R6.1–R6.3, R6.5

- [x] **T10 — Smoke test and close-out**
  - Files: this folder
  - Done when: the five demo checks pass on a zero-key server (port 8112). · Satisfies: all

## Coverage check
| Requirement | Tasks |
|---|---|
| R1 | T2, T5, T8 |
| R2 | T3, T5 |
| R3 | T4, T5, T8 |
| R4 | T4, T5, T8 |
| R5 | T6, T8 |
| R6 | T7, T8, T9 |
| R7 | T3, T5, T8 |
| R8 | T1, T5, T8 |

## Log
- 2026-12-11 — T1 done: `thread_message` (feature migration p2 #1, cascades from `patient`), the zod shapes, the
  thread store, and a seed that clears the table and adds one labelled, sourced demo question and answer.
- 2026-12-11 — T2 done: emergency rules for 10 kinds in 7 languages, own script and English letters, run on every
  question whatever the app language; adjacent negations only; "cannot" phrases and self-harm never negated;
  ordinary senses (high BP, anaesthesia, "can't swallow the tablet") excluded; fixed 108 / 14416 replies.

- 2026-12-11 — T3 done: intent rules (change, permission, "should" without when/how, new symptom → treatment;
  when/how/next visit → record; "what is" + topic → education; her own medicine → record), drug classes and
  names in 7 languages (no fuzzy brand guesses: "pain" is not "Pan"), the ten saved topics with their English
  search terms, and better / same / worse.
- 2026-12-11 — T4 done: her record as citable lines (doctor's own words quoted, plan item ids, C18 visibility),
  rules-mode answers (newest prescription per medicine with an ended course said, the doctor's stop advice
  quoted; each doctor's latest follow-up; up to three matching lines, uploads labelled "not checked by a
  doctor"; nothing found → offer to send), forward target and quotes (the August diclofenac stop first), and the
  translation check (digits and English-letter names kept; `checkFaithful` no worse than the English).
- 2026-12-11 — T5 done: the pipeline (emergency rules before any limit or AI, then on the speech English; rules +
  LLM intent; ask engine translated under the checks, else templates; forward with quotes; offer to search;
  feeling said in the ask box), the patient routes, `intent.md` and `answer.md`, and `sinceThread` /
  `sinceFeelings` (demo rows left out).
- 2026-12-11 — T6 done: after her yes only — live: the English topic term alone to the MedlinePlus web service
  (5 s timeout, cached a day), an LLM summary kept sentence by sentence against the fetched text, then translated
  under the checks; zero keys or MedlinePlus down: the saved copy with the fixed title in her language, the English
  text with a note, and the credit in the text and the source.
- 2026-12-11 — T7 done: the inbox API (new alerts, open questions, the rest), count, preview (translation and
  back-translation with keys; English only with zero keys) with an HMAC token, reply (409 `preview_stale` when the
  text or translation changed; English alone needs no token), seen; 401 without a doctor, 404 for another's row.
- 2026-12-11 — T8 done: `#/talk` — her doctors' new replies first (marked seen), the daily feeling (three taps or
  the mic), the ask box (cloud speech with its English, else the browser mic; typing and Wispr Flow), and the
  thread: record answers with Rules/Live badge and source labels, the red 108 (and 14416) call buttons, "sent to
  Dr X", the search offer with Yes/No, general information in its own colour with the MedlinePlus credit, "Send
  to my doctor" when nothing was found; each answer has Play, and nothing is said while the mic is open.
- 2026-12-11 — T9 done: `/inbox/` — sign-in hint without a doctor; new alerts, open questions, then the rest, each
  with her words, the English (or "not translated"), who asked and the record lines with their labels; reply in
  English by the mic (cloud, else browser), Wispr Flow or typing; Preview shows her language and the
  back-translation (zero keys: the English-with-a-note line), Send needs an up-to-date preview; Mark as seen for
  alerts. The header shows Inbox with the open count for a signed-in doctor (the one allowed `shell.ts` change).
- 2026-12-11 — T10 done: zero-key server on port 8112 (`DEMO_MODE=on`, Rules mode, browser mic), the test
  apixaban discharge added for Meenakshi. (1) "இரத்தம் உறைதல் மாத்திரை எப்போது?" → rules answer in Tamil from Dr
  Vikram's prescription, labelled and quoted; (2) "Can I take my old pain tablet?" → sent to Dr Ananya Rao with the
  diclofenac stop and the paracetamol line; (3) Dr Ananya previews (English only, with the note) and replies by
  typing; Meenakshi's thread shows 1 new reply, seen → 0; (4) "What is DVT?" → offer → yes → the warned saved copy
  with the Tamil title and the MedlinePlus credit; (5) "நெஞ்சு வலிக்குது" → the fixed 108 reply, alerts in Dr
  Ananya's and Dr Vikram's inboxes, count 2 → 0 after reply and seen. Karthik's question is marked "son". The log
  has no words, numbers or codes. Fix from the run: the inbox shows the English once when she typed English.
