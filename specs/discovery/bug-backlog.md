---
title: Bug backlog
purpose: Every known defect in Dictora, with severity, evidence, fix location and the change that fixes it.
read-when: Before fixing a bug; when planning CH-04; when a rehearsal or user test finds a problem.
owns: BUG-nnn IDs, severity, status, fix assignment
---

# Bug backlog

Baseline: commit `c1a1391`, 9 Dec 2026. Sources:

- **Runtime:** our own probes against a local zero-key server (port 8081, `DEMO_MODE=on`) and direct calls to the `shared/parse/*` functions.
- **FE-nn:** [audits/frontend-audit-2026-12-09.md](audits/frontend-audit-2026-12-09.md). It includes repro ideas and exact lines.
- **SV-nn:** [audits/server-audit-2026-12-09.md](audits/server-audit-2026-12-09.md).

Line numbers refer to `c1a1391`. Re-check them before editing.

**Severity:**
- **P0** demo-breaking or security
- **P1** safety, data loss, or wrong behaviour on the demo path
- **P2** functional or UX problem off the main path
- **P3** cosmetic or docs

**Status:** Open · In progress · Fixed (`commit`) · Won't fix (reason).

**How to fix one:** follow [specs/README.md](../README.md) §4.
1. Write the failing test first, if the bug is in `shared/` or `server/`.
2. Fix it.
3. Set the status here with the commit hash.
4. Commit with `fix(BUG-nnn): …`.

Bugs marked "CH-04" are scheduled in [CH-04 tasks](../changes/CH-04-fix-batch/tasks.md): each task lists the bugs it fixes, and its tier sets the order (Tier 1, then Tier 2, then Should).

## Index

| ID | Sev | Title | Fix in | Source |
|---|---|---|---|---|
| BUG-001 | P0 | Speech API key committed to the public repo | CH-01.T0–T2 · **Fixed** (`fix/stabilise`) | runtime + code |
| BUG-002 | P0 | Live link runs in Rules mode (no Gemini key on the host) | CH-01.T0 | runtime |
| BUG-003 | P1 | Consent is not enforced on the server | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-004 | P1 | Hindi time words ("subah", "subah shaam", "roz", "dopahar") give no frequency | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-005 | P1 | "10 din mein do baar 5 din": duration read as 10 days, strength lost | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-006 | P1 | A medicine not in the formulary is filed as *advice*, skipping read-back and flags | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-007 | P1 | Share page leaks `visitId`; `GET /api/visits/:id` returns the full record without auth | CH-04 · **Fixed** (`fix/stabilise`) | runtime + FE-39 |
| BUG-008 | P2 | An empty note can be confirmed | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-009 | P2 | Rules-mode Q&A with the browser mic: every line "patient", untranslated, one blob | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-010 | P2 | Rules-mode Q&A misses the chief complaint and current medicines | CH-04 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-011 | P3 | Seed visit times are inconsistent (`arrivedAt` after `startedAt`) | CH-06.T3 · **Fixed** (`fix/stabilise`) | runtime |
| BUG-012 | P3 | Docs drift: API table, confirm response, 409 handling and more | CH-04 · **Fixed** (`fix/stabilise`) | runtime + FE D-xx + SV |
| BUG-013 | P0 | Judge tour restarts after Exit / Close / reload (`tour=1` stays in the URL) | CH-06.T4 · **Fixed** (`fix/stabilise`) | FE-01 |
| BUG-014 | P0 | Tour uses fixed sleeps after un-awaited requests; can delete the wrong row and still say "complete" | CH-06.T2, T4 · **Fixed** (`fix/stabilise`) | FE-02 |
| BUG-015 | P0 | Slow lookup during the tour creates a duplicate Ramesh **without** the penicillin allergy | CH-06.T3, T4 · **Fixed** (`fix/stabilise`) | FE-03 |
| BUG-016 | P0 | Stopping the mic during start leaves it recording while the UI shows idle | CH-02.T5 · **Fixed** (`fix/stabilise`) | FE-04 |
| BUG-017 | P0 | Consent prompt can run twice (TTS into an open mic; double consent POST) | CH-04 · **Fixed** (`fix/stabilise`) | FE-05 |
| BUG-018 | P0 | Double-clicking "Start judge tour" runs two tours at once | CH-06.T1, T4 · **Fixed** (`fix/stabilise`) | FE-06 |
| BUG-019 | P0 | Visiting the queue mid-tour restarts it and deletes the visit; `DEMO_MODE=off` breaks the home page | CH-06.T4 · **Fixed** (`fix/stabilise`) | FE-07 |
| BUG-020 | P1 | Concurrent dictation results overwrite each other (patch applied to a stale snapshot) | CH-04 · **Fixed** (`fix/stabilise`) | FE-08 |
| BUG-021 | P1 | A failed write-up can never be retried; transcripts over 20k chars are rejected | CH-04 · **Fixed** (`fix/stabilise`) | FE-09 |
| BUG-022 | P1 | Live transcript lost on reload; English lines never persisted | CH-03.T3 · **Fixed** (`fix/stabilise`) | FE-10 |
| BUG-023 | P1 | Autosave failures are silent; edits in the last 800 ms before leaving are lost | CH-04 · **Fixed** (`fix/stabilise`) | FE-11 |
| BUG-024 | P1 | A 409 version conflict overwrites the server note with the local one | CH-04 · **Fixed** (`fix/stabilise`) | FE-12 |
| BUG-025 | P1 | Mic text replaces text typed but not yet submitted | CH-04 · **Fixed** (`fix/stabilise`) | FE-13 |
| BUG-026 | P1 | Enter in the Add-patient dialog closes it and discards the input | CH-04 · **Fixed** (`fix/stabilise`) | FE-14 |
| BUG-027 | P1 | Send-tab phone field resets while typing | CH-04 · **Fixed** (`fix/stabilise`) | FE-15 |
| BUG-028 | P1 | A locked note still changes on screen (printed Rx differs from the display) | CH-04 · **Fixed** (`fix/stabilise`) | FE-16 |
| BUG-029 | P1 | "जी नहीं / ji nahi" is read as **yes** (consent and read-back) | CH-04 · **Fixed** (`fix/stabilise`) | FE-18 |
| BUG-030 | P1 | "Skip read-back" also skips rows added later | CH-04 · **Fixed** (`fix/stabilise`) | FE-19 |
| BUG-031 | P1 | Esc or F2 stops only the current TTS sentence; the rest plays into the open mic | CH-03.T4 (+CH-04) · **Fixed** (`fix/stabilise`) | FE-20 |
| BUG-032 | P1 | A tap answer doesn't cancel the open listener; the next question plays into it | CH-04 · **Fixed** (`fix/stabilise`) | FE-21 |
| BUG-033 | P1 | No browser-mic fallback when cloud STT fails (the toast promises one) | CH-01.T6 · **Fixed** (`fix/stabilise`) | FE-24 |
| BUG-034 | P1 | Enter or paste during cloud dictation duplicates items on stop | CH-04 · **Fixed** (`fix/stabilise`) | FE-27 |
| BUG-035 | P1 | "Dictora delete last" in Diagnosis or Plan deletes a **medicine** | CH-04 · **Fixed** (`fix/stabilise`) | FE-29 |
| BUG-036 | P1 | No client timeout; non-JSON responses crash; blank page when `/api/config` fails | CH-04 · **Fixed** (`fix/stabilise`) | FE-30 |
| BUG-037 | P1 | Autoplay-blocked audio is reported as "spoken" | CH-06.T8 · **Fixed** (`fix/stabilise`) | FE-32 |
| BUG-038 | P1 | Read-back keeps listening after a tab switch; a stray "ok" confirms a row | CH-04 · **Fixed** (`fix/stabilise`) | FE-34 |
| BUG-039 | P1 | Any judge click during the tour breaks the scripted Q&A match | CH-06.T2, T4 · **Fixed** (`fix/stabilise`) | FE-36 |
| BUG-040 | P1 | In constant crowd noise no pause is detected: 24 s chunks, answers always time out | CH-04 · **Fixed** (`fix/stabilise`) | FE-37 |
| BUG-041 | P1 | Rate limits keyed on a spoofable header; a venue NAT shares one bucket | CH-01.T4, T5 · **Fixed** (`fix/stabilise`) | FE-38 |
| BUG-042 | P1 | QR uses `PUBLIC_URL` (localhost) after confirm but `location.origin` on reload | CH-01.T8 · **Fixed** (`fix/stabilise`) | FE-40 |
| BUG-043 | P1 | Opening a visit overwrites the patient's language with the header picker (Lakshmi's Tamil becomes Hindi) | CH-04 · **Fixed** (`fix/stabilise`) | FE-41 |
| BUG-044 | P2 | Taps on Correct / Change ignored while TTS speaks | CH-04 · **Fixed** (`fix/stabilise`) | FE-22 |
| BUG-045 | P2 | Dock shows idle while a new recording runs | CH-04 · **Fixed** (`fix/stabilise`) | FE-23 |
| BUG-046 | P2 | On http LAN IPs the user is told "mic blocked" (really: insecure context) | CH-02.T5 · **Fixed** (`fix/stabilise`) | FE-25 |
| BUG-047 | P2 | Web Speech network error restarts in a tight loop with a toast storm | CH-04 · **Fixed** (`fix/stabilise`) | FE-26 |
| BUG-048 | P2 | Tablet autocomplete is treated as a Wispr burst and auto-submits | CH-04 · **Fixed** (`fix/stabilise`) | FE-28 |
| BUG-049 | P2 | Unhandled promise rejections give no feedback (consent tap, allergy add, boards) | CH-04 · **Fixed** (`fix/stabilise`) | FE-31 |
| BUG-050 | P2 | Instructions failure after a successful confirm leaves the Send tab empty | CH-04 · **Fixed** (`fix/stabilise`) | FE-33 |
| BUG-051 | P2 | Switching tab during answer mode shows idle while the mic is open | CH-04 · **Fixed** (`fix/stabilise`) | FE-35 |
| BUG-052 | P2 | Quick-add AI result overwrites fields the user edited meanwhile | CH-04 · **Fixed** (`fix/stabilise`) | FE-17 |
| BUG-053 | P3 | Copy not audited; `doc=all` unsupported; patient-sheet title uses the `NUR-` id | backlog · **Fixed** (`fix/stabilise`) | FE-42 |
| BUG-054 | P3 | `sms:` does nothing on desktop; long `wa.me` URLs | backlog · **Fixed** (`fix/stabilise`) | FE-43 |
| BUG-055 | P2 | Confirmed notes still show violet "AI draft" markers | CH-04 · **Fixed** (`fix/stabilise`) | FE-44 |
| BUG-056 | P3 | The 900 ms timer after consent pulls the user back to Q&A | backlog · **Fixed** (`fix/stabilise`) | FE-45 |
| BUG-057 | P2 | Toasts cover the coach card; coach + dock cover content at 1024×768 | CH-06.T5 · **Fixed** (`fix/stabilise`) | FE-46 |
| BUG-058 | P2 | Full re-render drops keyboard focus; no arrow keys on tabs | backlog · **Fixed** (`fix/stabilise`) | FE-47 |
| BUG-059 | P3 | Weak accessible names ("—" buttons, many "Remove"); `window.prompt` for overrides | backlog · **Fixed** (`fix/stabilise`) | FE-48 |
| BUG-060 | P2 | Touch targets 28–44 px (spec: 48 px) | backlog · **Fixed** (`fix/stabilise`) | FE-49 |
| BUG-061 | P3 | Spinner ignores reduced motion | backlog · **Fixed** (`fix/stabilise`) | FE-50 |
| BUG-062 | P2 | One slow chunk (25 s timeout) delays all later transcript text | CH-04 · **Fixed** (`fix/stabilise`) | FE-51 |
| BUG-063 | P2 | Cloud TTS downloads everything before playing and caches nothing | CH-07.T3 | FE-52 |
| BUG-064 | P0 | Shared live link: "Start tour" deletes another judge's visit; "Reset demo" wipes everyone | CH-06.T3 + CH-01.T10 · **Fixed** (`fix/stabilise`) | SV-11 |
| BUG-065 | P0 | TTS may send the wrong language parameter, so Indic cloud voice fails (SUSPECTED) | CH-01.T0 (verify today) · **Fixed** (`fix/stabilise`) | SV-12 |
| BUG-066 | P1 | Grounding is broken for Indic scripts (combining marks dropped); invented Hindi items pass | CH-04 · **Fixed** (`fix/stabilise`) | SV-19 |
| BUG-067 | P1 | Grounding checks where an item came from, not its values (invented duration or vitals pass) | CH-04 · **Fixed** (`fix/stabilise`) | SV-20 |
| BUG-068 | P1 | Drugs outside the formulary are never checked against allergies (Penicillin V, Cloxacillin) | CH-04 · **Fixed** (`fix/stabilise`) | SV-21 |
| BUG-069 | P1 | Allergies mentioned in the conversation or intake don't raise flags | CH-04 · **Fixed** (`fix/stabilise`) | SV-22 |
| BUG-070 | P1 | Allergy overrides survive a drug change on the same row; empty reason allowed | CH-04 · **Fixed** (`fix/stabilise`) | SV-23 |
| BUG-071 | P2 | Confirm gates trust client-written read-back and override state | backlog | SV-24 |
| BUG-072 | P2 | Rules or scripted vitals are labelled "AI draft" | CH-04 · **Fixed** (`fix/stabilise`) | SV-26 |
| BUG-073 | P2 | `not_in_formulary` blocks confirm, but the docs call it amber | CH-04 (docs) · **Fixed** (`fix/stabilise`) | SV-27 |
| BUG-074 | P1 | Patient-instruction faithfulness check misses dose, frequency and non-Devanagari digits | CH-04 · **Fixed** (`fix/stabilise`) | SV-28 |
| BUG-075 | P2 | Follow-up without a time sends "null null" to the instructions prompt | CH-04 · **Fixed** (`fix/stabilise`) | SV-29 |
| BUG-076 | P2 | Instructions can be generated for unconfirmed notes | CH-04 · **Fixed** (`fix/stabilise`) | SV-30 |
| BUG-077 | P3 | Confirming a never-started visit records a 1-second consult | CH-04 · **Fixed** (`fix/stabilise`) | SV-31 |
| BUG-078 | P1 | Short brand names create false medicines ("Give O2…", "pan masala") | CH-04 · **Fixed** (`fix/stabilise`) | SV-33 |
| BUG-079 | P1 | A decimal vital from the LLM (SpO2 97.5) makes every later autosave fail | CH-04 · **Fixed** (`fix/stabilise`) | SV-34 |
| BUG-080 | P3 | `LLM_MODE=scripted` labels rules output as scripted | CH-06.T2 · **Fixed** (`fix/stabilise`) | SV-35 |
| BUG-081 | P2 | Minor server defects (a)–(i); `DEMO_MODE=ON` (upper case) crashes boot | CH-04 · **Fixed** (`fix/stabilise`) | SV-36 |
| BUG-082 | P1 | Paid APIs are an open proxy: `/ai/instructions` and `/ai/quick-add` unlimited; `speak` = up to 7 TTS calls | CH-01.T5 · **Fixed** (`fix/stabilise`) | SV-02 |
| BUG-083 | P2 | Rate-limiter map never evicts (memory grows with rotating keys) | CH-01.T4 · **Fixed** (`fix/stabilise`) | SV-04 |
| BUG-084 | P1 | No request body limits (a 500 MB upload is buffered, risking OOM) | CH-04 · **Fixed** (`fix/stabilise`) | SV-05 |
| BUG-085 | P2 | No authentication anywhere: the queue lists all patients with phone and ABHA | finale: banner; later: staff auth | SV-07 |
| BUG-086 | P1 | Cross-site POSTs work (any web page can reset or alter a local install) | CH-04 · **Fixed** (`fix/stabilise`) | SV-08 |
| BUG-087 | P3 | No CSP, frame-ancestors or HSTS (Confirm can be clickjacked) | CH-04 · **Fixed** (`fix/stabilise`) | SV-09 |
| BUG-088 | P2 | Transcript text goes into prompt tags unescaped (injection, SUSPECTED) | CH-04 · **Fixed** (`fix/stabilise`) | SV-10 |
| BUG-089 | P1 | Queue stats cover all days; seeded "waiting" visits never expire; IST rollover empties the tour day | CH-04 · **Fixed** (`fix/stabilise`) | SV-13 |
| BUG-090 | P1 | A 400 from the first model stops the fallback chain; the badge still says "Live AI" | CH-01.T3 · **Fixed** (`fix/stabilise`) | SV-14 |
| BUG-091 | P2 | Confirm takes no version (can confirm content saved by another tab) | CH-04 · **Fixed** (`fix/stabilise`) | SV-16 |
| BUG-092 | P2 | Demo reset is not one transaction and deletes non-demo rows | CH-06.T3 · **Fixed** (`fix/stabilise`) | SV-17 |
| BUG-093 | P1 | Railway volume may not be attached, so a redeploy loses data (SUSPECTED) | CH-01.T9 | SV-18 |
| BUG-094 | P2 | Two STT calls per conversation chunk (double cost) | CH-07.T5 | SV-37 |
| BUG-095 | P1 | No provider model or voice pins; the STT-translate endpoint is legacy | CH-07.T7 (pull forward) · **Fixed** (`fix/stabilise`) | SV-38 |
| BUG-096 | P2 | STT ignores the language hint and confidence | CH-07 | SV-39 |
| BUG-097 | P1 | Every upstream speech error becomes 500; no retry or circuit breaker | CH-01.T6 · **Fixed** (`fix/stabilise`) | SV-40 |
| BUG-098 | P2 | LLM latency budget (10 s per model, 20 s total) far above the product targets | CH-01.T3 · **Fixed** (`fix/stabilise`) | SV-41 |
| BUG-099 | P2 | Multi-statement writes without transactions; instructions cache race | CH-04 · **Fixed** (`fix/stabilise`) | SV-42 |
| BUG-100 | P2 | Strict schema parse on every read: one bad stored note breaks the boards | CH-04 · **Fixed** (`fix/stabilise`) | SV-43 |
| BUG-101 | P3 | Queue loads every visit with N+1 queries; stats parse every audit row | backlog · **Fixed** (`fix/stabilise`) | SV-44 |
| BUG-102 | P1 | Rules parser reads "one and a half tablet" as dose "½ tablet" (half the dose said) | CH-04 · **Fixed** (`fix/stabilise`) | T2 review |
| BUG-103 | P2 | Spoken decimals swallow the next number after a comma ("hundred point two, one forty by ninety" → 100.21, BP lost) | CH-04 · **Fixed** (`fix/stabilise`) | T2 review |
| BUG-104 | P3 | `normalizeNumbers` treats "constructor", "toString" and other object keys as number words | CH-04 · **Fixed** (`fix/stabilise`) | T2 review |
| BUG-105 | P1 | "Stop Pan 40" files a Pantoprazole prescription (the opposite of what was said) | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-106 | P1 | "once daily at night" is read as 1-0-0 and read back as "in the morning" | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-107 | P2 | "Give O2 at 2 litres" goes to advice, not a nursing order | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-108 | P2 | "har 5 din mein 1 baar" (every 5 days) is read as once a day | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-109 | P2 | "abhi se" (from now on) is read as STAT | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-110 | P2 | "Avoid X and Y" advice splits into "Avoid X" and "Y", losing the "avoid" | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-111 | P3 | Spellings "sham", "dupahar", "subha" give no frequency | CH-04 · **Fixed** (`fix/stabilise`) | T5 review |
| BUG-112 | P2 | A meal named with the dose ("after breakfast and dinner", "nashte se pehle") gives no frequency, so the read-back blocks confirm and asks again | CH-04 · **Fixed** (`fix/stabilise`) | Browser check of BUG-034 |
| BUG-113 | P1 | Mic utterances run together without a sentence break, so Rules mode files only one item of a multi-pause dictation | CH-04 · **Fixed** (`fix/stabilise`) | Browser check of BUG-040 |
| BUG-114 | P1 | "Dolo 650 SOS and get CBC" files only the CBC: a clause with two kinds of item keeps one | CH-04 · **Fixed** (`fix/stabilise`) | BUG-113 probe |
| BUG-115 | P2 | Quick add in Devanagari loses vowel signs ("सुनीता देवी" becomes "सनत दव"), files "टोकन" in the name and reads the token as the age | CH-04 · **Fixed** (`fix/stabilise`) | CH-04 server batch |
| BUG-116 | P3 | A duration of one reads "for 1 months" / "after 1 weeks" on the patient sheet, WhatsApp message, print and review screens | CH-04 · **Fixed** (`fix/stabilise`) | CH-04 server batch |
| BUG-117 | P3 | The print page's patient sheet stays blank for a visit that is not confirmed | CH-04 · **Fixed** (`fix/stabilise`) | CH-04 server batch |
| BUG-118 | P3 | Edits of rules, demo and intake items are audited as AI edits, so the AI edit rate is wrong | CH-04 · **Fixed** (`fix/stabilise`) | CH-04 server batch |
| BUG-119 | P3 | The per-IP limiter counts a speech request once, though a provider 5xx makes it call the provider twice | CH-04 · Won't fix (bounded by design) | CH-04 server batch |
| BUG-120 | P3 | Hindi and Bengali patient sheets end medicine lines with "." instead of "।" | CH-04 · **Fixed** (`fix/stabilise`) | BUG-117 check |
| BUG-121 | P2 | Rules-mode Q&A records "koi allergy nahi hai" as an allergy to "koi" | CH-04 · **Fixed** (`fix/stabilise`) | BUG-010 probe |
| BUG-122 | P2 | A click that blurs the dictation box or a cell editor is lost (flag buttons, next cell) | CH-04 · **Fixed** (`fix/stabilise`) | BUG-059 e2e |
| BUG-123 | P3 | Tamil, Telugu and Marathi patient instructions say a duration of one in the plural ("1 மாதங்கள்") | CH-09.T9 · **Fixed** (`feat/platform`) | CH-09 seed check |
| BUG-127 | P3 | A seeded visit with a token from 501 starts days after its date (in the future when dated yesterday) | CH-16.T2 · **Fixed** (`feat/ch16`) | CH-16 journey seed |
| BUG-128 | P2 | The doctor header is wider than a 1280 px screen in demo mode: the mode badges and toggles are off screen | CH-16.T10 · **Fixed** (`feat/ch16`) | CH-16 smoke test |

Server and shared audit findings are added below the frontend ones in [§ Server and shared](#server-and-shared-audit-findings).

---

## P0

### BUG-001 · Speech API key committed to the public repo
`P0 · infra/security · found 2026-12-09 (code read) · Fixed in code (fix/stabilise); revoke by hand · CH-01.T0–T2 · C8`

- **Fixed:** `server/builtin-keys.ts` deleted; `USE_BUILTIN_KEYS` ignored with a `config_deprecated` warning; `npm run secrets:check` added (it knows the old key only by its SHA-256); tests expect the browser mic with no keys. **Owner, by hand:** revoke the old key at the provider, set `SPEECH_API_KEY` on the host before deploying this, and turn on GitHub secret scanning and push protection. The key stays in old history (ADR-001).

- **What happens:** `server/builtin-keys.ts` holds a live speech-provider key, and `server/config.ts` uses it when no env key is set. The GitHub repo is public, so anyone can use the team's credits, and the provider may revoke the key without warning (RISK-01).
- **Expected:** no key in any tracked file. Keys only in host variables and local `.env`.
- **Repro:** open the file on GitHub. **Never copy the value into issues, chat or docs.**
- **Fix location:** `server/builtin-keys.ts` (delete), `server/config.ts` (import and the `builtin` branch).
- **Fix idea:** CH-01 design: rotate first, remove, revoke, add a secret scan + push protection. History is not rewritten (ADR-001).
- **Test:** `npm run secrets:check` (CH-01.T2); API test "`USE_BUILTIN_KEYS=on` with no env key gives the browser mic".
- **Also (SV-01):** `server/app.test.ts` 171–174 asserts `sttProvider:"cloud"` on a fresh start, so the tests depend on the built-in key. CH-01.T1 must change that test to expect `"browser"`.

### BUG-002 · Live link runs in Rules mode
`P0 · infra · found 2026-12-09 (runtime: /api/config on the live link) · Open · CH-01.T0 · C6`

- **What happens:** the Railway deployment has no `GEMINI_API_KEY`, so judges who open the live link get rules-only structuring.
- **Expected:** `llmMode: "live"` with a healthy model, and a "Live AI" badge.
- **Fix:** set the host variable (CH-01.T0); add the model self-test (CH-01.T3).
- **Test:** runbook check from a phone on mobile data.

### BUG-013 · Judge tour restarts after Exit, Close or reload
`P0 · tour · FE-01 · Fixed (fix/stabilise) · CH-06.T4`

- **Fixed:** tour state lives in sessionStorage (`src/lib/coach.ts`); no `tour=1`; the consult page plays the tour only right after the queue hands the visit over.

- **What happens:** `tour=1` stays in the URL, so Exit, the final Close or a reload starts the tour again. Notes get duplicated items, including two diclofenac injection orders on the nurse board.
- **Fix location:** `src/consult/main.ts` 82, 293, 1446; `src/lib/coach.ts` 50–54, 78–85; `src/home/main.ts` 416.
- **Fix idea:** the tour engine v2 keeps its state in `sessionStorage` and uses no URL parameter (CH-06.R9.1).
- **Test:** `e2e/tour-hindi.spec.ts`: "Close does not restart".

### BUG-014 · Tour uses fixed sleeps after un-awaited requests
`P0 · tour · FE-02 · Fixed (fix/stabilise) · CH-06.T2, T4`

- **Fixed:** dictation boxes resolve after filing; every beat is awaited and checked; the tour stops at the failed step with the reason and never says complete; read-back answers match the row count. Script-key fixtures (CH-06.R9.8) stay in CH-06 as an enhancement.

- **What happens:** `type()` → `submit` → `void onDictation`, so the tour moves on before results arrive.
  - In Live AI mode or on slow Wi-Fi, "delete last" can delete Cetirizine instead of Amoxicillin.
  - Confirm can fail, and the tour still plays step 9 and says "complete".
- **Fix location:** `src/consult/main.ts` 1502–1553; `src/voice/dictation-box.ts` 110; `server/ai/stage-runner.ts` 35–38.
- **Fix idea:** await every action; script-key fixtures for every stage; delete by row ID; stop the tour on failure (CH-06.R9.3, R9.4, R9.8).
- **Test:** Hindi tour e2e with network throttling.

### BUG-015 · Slow lookup creates a duplicate Ramesh without the allergy
`P0 · tour/data · FE-03 · Fixed (fix/stabilise) · CH-06.T3, T4`

- **Fixed:** `POST /api/demo/tour` returns the demo patient and a free token; the tour selects that patient by ID.

- **What happens:** the tour waits a fixed 2.2 s for quick-add + lookup. If that is too slow, it creates a new "Ramesh Kumar" with no penicillin allergy, so **the red allergy flag, the key safety moment, does not appear**. Every later tour also duplicates, because auto-select needs exactly one phone match.
- **Fix location:** `src/home/main.ts` 409–413, 338–340; `server/db/repos.ts` 144–146.
- **Fix idea:** `/api/demo/tour` returns the patient ID; the tour uses it (CH-06.R9.5).
- **Workaround today:** click "Reset demo data" before every run.

### BUG-016 · Mic keeps recording after stop-during-start
`P0 · voice/privacy · FE-04 · Fixed (fix/stabilise) · CH-02.T5 · C4`

- **Fixed:** `createChunkRecorder` closes a stream that arrives after `stop()`; test in `src/voice/cloud.test.ts`.

- **What happens:** `stop()` while `getUserMedia` is still pending does nothing. The mic then opens and records with the UI showing idle, and chunks still land in the transcript. It also happens when `listenOnceCloud` times out during the permission prompt.
- **Repro:** double-click the mic quickly, or press Esc during the permission prompt.
- **Fix location:** `src/voice/cloud.ts` 118–134, 171–189; `src/consult/main.ts` 440–455.
- **Fix idea:** a `cancelled` flag; stop the tracks when `getUserMedia` resolves after a stop.

### BUG-017 · Consent prompt can run twice
`P0 · voice/consent · FE-05 · Fixed (fix/stabilise) · CH-04 · C4, C11`

- **Fixed:** one consent ask at a time; the mic button and Esc cancel it; a tap cancels the listener; the save is guarded; the ask button is disabled while busy.

- **What happens:** clicking the mic (or "Ask again") while the consent answer is being listened for replays TTS into the open mic and starts a second listener. Consent can be POSTed twice.
- **Fix location:** `src/consult/main.ts` 393, 911–953; `src/consult/render.ts` 223.
- **Fix idea:** a busy flag. In answer mode the mic button means "cancel"; disable "Ask again" while busy.

### BUG-018 · Double-click on "Start judge tour" runs two tours
`P0 · tour · FE-06 · Fixed (fix/stabilise) · CH-06.T1, T4`

- **Fixed:** single-start guard and a disabled button.

- **Fix location:** `src/home/main.ts` 50, 389–417.
- **Fix idea:** a single-instance guard in the runner; disable the button (CH-06.R9.2).

### BUG-019 · Queue page mid-tour restarts the tour and deletes the visit
`P0 · tour · FE-07 · Fixed (fix/stabilise) · CH-06.T4`

- **Fixed:** the queue page clears a half-finished tour and never auto-starts; the tour button shows only when `DEMO_MODE=on`; `/demo/tour` errors are shown.

- **What happens:**
  - The `sessionStorage` flag auto-starts the tour on the home page and deletes the in-progress token-14 visit.
  - With `DEMO_MODE=off`, the tour button still shows; `/demo/tour` returns 404 unhandled and the coach card stays empty.
- **Fix location:** `src/home/main.ts` 49–50, 82, 392; `server/app.ts` 93–96.
- **Fix idea:** start only on an explicit action; gate on `cfg.demo` (CH-06.R9.7).

---

## P1

### BUG-003 · Consent is not enforced on the server
`P1 · safety/privacy · found 2026-12-09 (runtime) · Fixed (fix/stabilise) · CH-04 · C4`

- **Fixed:** `server/consent.ts` `assertCaptureAllowed`: segments, `/ai/structure` stage `qa` and `/speech/transcribe?mode=conversation&visitId=` return 409 `consent_required` before consent; dictation stays allowed; consent on a done visit returns 409. The consult page opens the Consent tab on that error.

- **What happens:**
  - `POST /api/ai/structure` with `stage:"qa"` succeeds on a visit with no consent.
  - `POST /api/visits/:id/segments` stores conversation text before consent.
  - `/api/speech/*` routes are not tied to any visit.

  Only the browser enforces consent, and only on the Q&A dock (docs drift D-16).
- **Expected:** the server refuses to **capture the patient's conversation** before consent:
  - `segments`, `/ai/structure` with stage `qa`, and `/speech/transcribe?mode=conversation&visitId=…` return 409 `consent_required`;
  - doctor dictation (stages findings, diagnosis, plan) stays allowed, because it records the doctor, not the patient. Document this in `docs/voice-flows.md`.
- **Repro:** `POST /api/visits` (new visit) → `POST /api/visits/:id/start` → `POST /api/ai/structure {visitId, stage:"qa", text:"Doctor: …", source:"typed"}` → 200.
- **Fix location:** `server/routes/visits.ts` (`/ai/structure` 121–152, segments route), `server/routes/speech.ts` (accept `visitId`; check when `mode=conversation`).
- **Test:** API tests: qa before consent 409; findings before consent 200; segments before consent 409.
- **Also (SV-25):** consent can be overwritten after confirm (`server/routes/visits.ts` 85–91). Reject consent changes on `done` visits.

### BUG-004 · Hindi time words give no frequency
`P1 · rules parser · found 2026-12-09 (runtime probe) · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** rx-line.ts: subah, dopahar, shaam, raat and sone se pehle in any order give TDS/BD/OD/HS with the right pattern; roz/rozana/har din give OD with no pattern; chaar baar is QID; hafte mein ek baar is WEEKLY. Tests in shared/parse/rx-hinglish.test.ts.

- **What happens:** `parseRxLine` leaves `frequency` and `pattern` null for common Hinglish dosing words. The row then needs a manual fix (a missing-field flag blocks confirm, so this is safe but slow).

  | Input | Got | Expected |
  |---|---|---|
  | `Pantop 40 ek goli subah khali pet 5 din` | `null` | OD `1-0-0`, empty stomach |
  | `Metformin 500 subah shaam khane ke baad 1 mahine` | `null` | BD `1-0-1`, after food |
  | `Amlodipine 5 roz subah` | `null` | OD `1-0-0` |
  | `Telma 40 rozana ek` | `null` | OD |
  | `Shelcal 500 dopahar ko 30 din` | `null` | `0-1-0` (OD, afternoon) |
  | `subah dopahar shaam` | `null` | TDS `1-1-1` |
  | `hafte mein ek baar` | `null` | WEEKLY |
  | `Amoxicillin 500 one capsule four times a day` (SV-32) | `null` (numbers normalise "four" to "4"; the QID regex lacks "4 times") | QID `1-1-1-1` |

  These already work: "raat ko" → HS, "do baar" → BD, "teen baar" → TDS, "ek baar" → OD.
- **Fix location:** `shared/parse/rx-line.ts` `FREQ_MAP` 23–39 and `TIMING_MAP` 41–48. Also add "sone se pehle" → bedtime.
- **Fix idea:** Add the patterns **before** the generic OD entry:
  - "subah( aur)? shaam" → BD 1-0-1
  - "subah dopahar shaam" → TDS
  - "subah" → OD 1-0-0
  - "dopahar" → 0-1-0
  - "shaam" → 0-0-1
  - "roz / rozana / har din / daily" → OD
  - "hafte mein ek baar" → WEEKLY

  Keep longest-match-first ordering.
- **Test:** add every row above to `shared/parse/parsers.test.ts` (§3 corpus in [test-strategy.md](../quality/test-strategy.md)).

### BUG-005 · "10 din mein do baar 5 din" gives duration 10 days and loses the strength
`P1 · rules parser · found 2026-12-09 (runtime probe) · Fixed (fix/stabilise) · CH-04 · C1, C3`

- **Fixed:** A number before baar, din, goli, ml or a time word is no longer a strength; N din mein and a/per day are masked before the duration is read, and the last duration in a clause wins. Tests in rx-hinglish.test.ts.

- **What happens:** `parseRxLine("Cetirizine 10 din mein do baar 5 din")` → strength null, frequency BD, **duration 10 days**. Two causes:
  - The strength regex refuses a number followed by "din" (lookahead at line 81).
  - The duration regex takes the **first** "N din" (line 149).

  In live mode the LLM usually gets this right. In rules mode the row looks plausible and is wrong: read-back would read "10 days".
- **Expected:** strength 10 mg, BD, 5 days.
- **Fix location:** `shared/parse/rx-line.ts` 80–83 (strength lookahead), 148–158 (duration).
- **Fix idea:**
  - Treat "din mein / din me / din main / a day / per day" as frequency context, not duration.
  - Allow a strength before "din mein".
  - Prefer the **last** duration match in the clause.
- **Test:** this input; also "Dolo 650 din mein teen baar 3 din" and "Azee 500 ek din mein ek 3 din".

### BUG-006 · A medicine not in the formulary is filed as advice
`P1 · safety · found 2026-12-09 (runtime probe) · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** plan-router.ts: a clause is a medicine only with a drug name (formulary or unlistedDrug()), and a medicine clause always yields a row (minimalRx), flagged not in formulary and missing fields, so it blocks confirm. Tests in rx-hinglish.test.ts.

- **What happens:** `parsePlan("Vitamin D 60000 hafte mein ek baar 8 hafte")` → `rx: []`, `advice: ["Vitamin D 60000 …"]`. When `parseRxLine` returns null (no formulary hit and no "tab/cap" word), the clause becomes **advice** (`shared/parse/plan-router.ts` 95–98). So the medicine is never read back, never allergy-checked, and does not block confirm (hard rule 3).
- **Related:** "Tab Vitamin D3 60000 weekly for 8 weeks" → drug "Vitamin" (drops "D3") and strength null.
- **Expected:** a clause classified as `rx` always yields an Rx row. If parsing is incomplete, it carries `drugSpoken` (best effort), missing-field flags and the "not in formulary" flag, which already blocks confirm (`gates.ts`).
- **Fix location:** `shared/parse/plan-router.ts` 95–98; `shared/parse/rx-line.ts` 58–78 (accept the drug-name pattern `[A-Za-z][A-Za-z0-9-]*( [A-Za-z0-9-]+){0,2}` followed by a strength number).
- **Test:** both inputs give one Rx row with flags, and nothing goes to advice.

### BUG-007 · Share page leaks `visitId`; the visit API has no auth
`P1 · privacy · found 2026-12-09 (runtime) + FE-39 · Fixed (fix/stabilise) · CH-04 · C5`

- **Fixed:** the share response has no internal IDs or contact details; `GET /api/share/:code/instructions?lang=`; share codes masked in logs; links expire after 30 days, as the page says.

- **What happens:** `GET /api/share/:code` returns `visitId` (`server/routes/visits.ts` 286–298), and the patient page uses it (`src/patient/main.ts` 21, 38). `GET /api/visits/:id` returns the full record (name, phone, allergies, note) to anyone holding the ID.
- **Expected:** patient-facing responses contain no internal IDs. The take-home page gets instructions by share code only.
- **Fix idea:**
  - `GET /api/share/:code` returns `{token, firstName, date, clinic, doctor, languages, instructions(lang)}`.
  - Add `GET /api/share/:code/instructions?lang=` (calls the instructions builder; cached per code and language).
  - Remove `visitId`.

  Staff authentication is out of scope for the finale (RISK-11); note it in the pitch Q&A.
- **Also (SV-06):**
  - The same `visitId` unlocks `/ai/instructions` (spend), consent overwrite, audit forgery and `mark`.
  - Share codes never expire and appear in request logs (`path`).

  Mask codes in logs; consider a 30-day expiry.
- **Test:** an API test asserts the share response has no `visitId`, `patientId` or `phone` keys.

### BUG-020 · Concurrent dictation results overwrite each other
`P1 · data loss · FE-08 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** src/consult/structure-queue.ts: dictations are sent at once but applied in order, each onto the note as it is when the result arrives; the quick drafts of one call are taken back by id (removeIds) on its result or error. Tests in structure-queue.test.ts; checked in Chromium with two overlapping live-mode dictations.

- **What happens:** `structureMany` applies patches onto the `before` snapshot. Edits, deletes, read-back ticks or another dictation landing during the call are lost; an error reverts everything.
- **Fix location:** `src/consult/main.ts` 739–773, 791.
- **Fix idea:** serialise structure calls; apply results onto `store.get().note` when they arrive; on error remove only this call's draft items. **Needed before CH-02 and CH-03 add more writers.**

### BUG-021 · A failed write-up can never be retried
`P1 · data loss · FE-09 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** A failed write-up gives its lines back (processedSegments rolls back to the last window that was filed), so Write it up now can retry; long transcripts go in windows of whole lines under 15,000 characters (transcriptWindows).

- **What happens:** `processedSegments` advances before the API call. After a failure, "Write it up now" says "Nothing new". Transcripts over 20,000 characters get a 400.
- **Fix location:** `src/consult/main.ts` 683, 790–794; `shared/schemas/api.ts` 138.
- **Fix idea:** advance only on success; split long transcripts into ≤ 15k windows.

### BUG-022 · Live transcript lost on reload
`P1 · data loss · FE-10 · Fixed (fix/stabilise) · CH-03.T3`

- **Fixed:** Migration 2 adds transcript_segment.english; POST /visits/:id/segments keeps english; new GET /visits/:id/segments lists the transcript oldest first (by time said). The consult page reloads it on open. Lines already written up stay written up: the count is kept per visit on the device (prefs talkWrittenUp.<visit>); without it, every line counts as written up once the note has conversation or Q&A items. Test in server/app.test.ts; checked in Chromium (/tmp/dictora-e2e/transcript-reload.mjs): pending typed lines survive a reload and are written up once; cloud lines come back with their English on another device. The interpreter parts of CH-03.T3 (source interpreter, original) stay in CH-03.

- **What happens:** the client never reloads segments, there is no list route, and `english` is never persisted.
- **Fix:** CH-03.T3 adds the `english` column, `GET /visits/:id/segments` and rehydration.

### BUG-023 · Autosave failures are silent
`P1 · data loss · FE-11 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** store.ts: autosave retries with backoff (1 s up to 8 s) for transient failures and shows Not saved yet in the patient card until a save succeeds; a hidden tab saves at once and a closing page sends one keepalive PUT. Checked in Chromium (offline then back, and leaving right after an edit).

- **Fix location:** `src/consult/store.ts` 82–85, 106–113.
- **Fix idea:** retry with backoff; an "Unsaved changes" badge; flush on `pagehide` with `fetch(…, {keepalive:true})`.

### BUG-024 · A 409 conflict overwrites the server note
`P1 · data loss · FE-12 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** On version_conflict (or locked) the store refetches and three-way merges by item id (src/consult/merge.ts): one-sided changes win, both sides additions are kept, a two-sided change keeps the server version with a toast; a visit confirmed elsewhere turns read-only. Tests in merge.test.ts; checked with two tabs in Chromium.

- **Fix location:** `src/consult/store.ts` 74–81.
- **Also (SV-15):** the server could return the current note in the 409 body, which saves a refetch.
- **Fix idea:** on 409, refetch and three-way merge by item ID (local adds/edits win per item, server-only items kept). If the same item changed on both sides, keep the server version and show a toast. **Needed before CH-02 or CH-03 write to the note from another tab or device.**

### BUG-025 · Mic text replaces typed text
`P1 · data loss · FE-13 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** The dictation box keeps the text already in it when the mic starts and adds the mic text after it (src/voice/live-text.ts). The home quick-add box does the same. Test in src/voice/live-text.test.ts; checked in Chromium with a stubbed recognizer: typed "Tab Dolo 650" + spoken "twice a day for 3 days" files one Dolo 650 BD × 3 days.

- **Fix location:** `src/voice/dictation-box.ts` 98–100; `src/consult/main.ts` 491, 529, 547.
- **Fix idea:** capture the existing box text as a prefix when the mic starts.

### BUG-026 · Enter in the Add-patient dialog discards input
`P1 · data loss · FE-14 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** ✕ and Cancel are type=button and close the dialog; Add to queue is the only submit button, so Enter in a field adds the patient (or shows what is missing, keeping the input). Checked in Chromium.

- **What happens:** the ✕ button is the form's first submit button (`method="dialog"`).
- **Fix location:** `src/index.html` 66, 69; `src/home/main.ts` 67–72.
- **Fix idea:** make ✕ `type="button"` with a close handler.

### BUG-027 · Send-tab phone field resets while typing
`P1 · data loss · FE-15 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** The Send step keeps one phone input per visit across renders and restores focus and caret, so a re-render (instructions or message arriving) no longer resets what is being typed. Checked in Chromium with the instructions delayed mid-typing.

- **Fix location:** `src/consult/render.ts` 1138–1148; `src/consult/main.ts` 1362–1375, 1414–1419.
- **Fix idea:** keep the value in UI state; don't re-create the input.

### BUG-028 · A locked note still changes on screen
`P1 · data integrity · FE-16 · Fixed (fix/stabilise) · CH-04 · C2`

- **Fixed:** `store.setNote` ignores a locked note; edits, delete last, Ctrl+Z and structure calls say why; dictation boxes are disabled; `/ai/structure` returns 423 `locked`.

- **What happens:** on a confirmed note, the Rx box, "delete last", Ctrl+Z and structure calls still change the display. Saves are skipped, so the printed Rx differs from what is shown.
- **Fix location:** `src/consult/main.ts` 692–715, 841–846, 985–994; `src/consult/store.ts` 65.
- **Fix idea:** disable inputs when locked; guard `mutate` and `runCommand`. The server already rejects PUTs to a locked note (`visits.ts` 100). Also make `/ai/structure` return 423 for locked visits.

### BUG-029 · "ji nahi" is read as yes
`P1 · safety/consent · FE-18 · Fixed (fix/stabilise) · CH-04 · C4, C3`

- **Fixed:** `parseYesNo` scans the whole answer, no before yes, "ji" is a particle; a mix is asked again. Tests in `shared/parse/commands.test.ts`.

- **What happens:** `parseYesNo("जी नहीं")` and `parseYesNo("ji nahi")` return **yes**, because the first word "ji" matches the YES list. A polite "no" is accepted as consent, or as read-back confirmation.
- **Fix location:** `shared/parse/commands.ts` 28, 70–77.
- **Fix idea:** check NO tokens anywhere in the utterance first; treat "ji/jee" as a politeness particle; return `null` when it's ambiguous.
- **Test:** "ji nahi", "जी नहीं", "nahi ji", "haan ji", "ji haan", "jee", "இல்லை", "ಇಲ್ಲ".

### BUG-030 · "Skip read-back" also skips rows added later
`P1 · safety · FE-19 · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** `blockingIssues` blocks every pending row; skip marks only the rows present then.

- **Fix location:** `shared/clinical/gates.ts` 20; `src/consult/main.ts` 1187–1196.
- **Fix idea:** skip marks only the current rows as `skipped`. New rows are `pending` and block confirm. Reset `readBackSkipped` when rows are added.
- **Test:** unit test on `blockingIssues`.

### BUG-031 · Stopping TTS stops only the current sentence
`P1 · voice · FE-20 · Fixed (fix/stabilise) · CH-03.T4 (if CH-03 is cut, do it in CH-04) · C11`

- **Fixed:** speak() holds a stop token for the whole call: stopSpeaking() (Esc, F2, a new speak) ends it between sentences and while it still waits for a voice or cloud audio. Esc and F2 also cancel a running read-back instead of leaving it waiting for an answer (F2 no longer opens a second mic). Checked in Chromium with a fake voice: Esc after sentence 1 of 7 speaks 1.

- **Fix location:** `src/voice/speak.ts` 54–60, 82–103.
- **Fix idea:** a stop token checked between sentences; an AbortSignal; mic start waits until speech has stopped.

### BUG-032 · A tap answer doesn't cancel the listener
`P1 · voice · FE-21 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** a tap answer aborts the listener (`listenOnceCloud` and `listenOnce` take an `AbortSignal`).

- **Fix location:** `src/consult/main.ts` 1198–1231.
- **Fix idea:** make `listenOnceCloud` abortable (CH-02.T5 recorder) and cancel it on finish.

### BUG-033 · No browser-mic fallback when cloud STT fails
`P1 · voice · FE-24 · Fixed (fix/stabilise) · CH-01.T6`

- **Fixed:** A usage limit (429) or outage (503) on cloud speech, or two 5xx/network failures in a row, moves the session to the browser mic with one toast and the header badge changes to Browser mic (src/voice/stt-fallback.ts, useBrowserMic in shell.ts). An open mic moves over at once and keeps the box text; one-shot listens (consent, read-back answers, quick-add) count too. Tests in src/voice/stt-fallback.test.ts; checked in Chromium with a mocked 429 and two 502s: the consult continues and the next dictation is filed.

### BUG-034 · Enter or paste during cloud dictation duplicates items
`P1 · data · FE-27 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** The live mic text lives in the box (live-text.ts), and filing the box (Enter, paste, stop) clears it, so filed text never comes back with the next chunk. Test in live-text.test.ts; checked in Chromium: Enter and a paste mid-dictation each file once, and the next chunk shows only new words.

- **Fix location:** `src/consult/main.ts` 490–491, 627; `src/voice/dictation-box.ts` 59–67, 87–92.
- **Fix idea:** clear `dictationFinal` on submit.

### BUG-035 · "Dictora delete last" in Diagnosis deletes a medicine
`P1 · safety · FE-29 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** `src/consult/last-added.ts`: delete last removes the newest item on the current tab and names it, with Undo.

- **Fix location:** `src/consult/main.ts` 841–846.
- **Fix idea:** track the last-added item per section; delete in the current section; toast what was deleted, with Undo.

### BUG-036 · No client timeout; non-JSON crashes; blank page without config
`P1 · robustness · FE-30 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** src/lib/api.ts: 15 s timeout (30 s for AI calls), safe JSON (a Wi-Fi login page or proxy HTML becomes ApiErr bad_response), timeout and offline errors with hints. src/lib/boot.ts wraps each page start-up: Cannot reach Dictora with Retry instead of a blank page. Checked in Chromium on every page with the API aborted and with an HTML portal reply.

- **Fix location:** `src/lib/api.ts` 15–39; `src/lib/shell.ts` 16; the top-level `await` in each page.
- **Fix idea:** a default `AbortSignal.timeout(15000)`; safe JSON parsing into `ApiErr`; an error screen with Retry. This matters on venue captive portals (RISK-04).

### BUG-037 · Autoplay-blocked audio is reported as spoken
`P1 · voice · FE-32 · Fixed (fix/stabilise) · CH-06.T8`

- **Fixed:** speak() reports blocked when the browser refuses to play (audio NotAllowedError, speech not-allowed) and stopped when cut off before any sound; callers say the browser blocked sound instead of treating it as spoken (dock, consent, Play for patient, pharmacy, patient page). Checked in Chromium.

### BUG-038 · Read-back keeps listening after a tab switch
`P1 · safety · FE-34 · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** leaving the Prescription tab cancels read-back; yes/no counts only during read-back on that tab.

- **What happens:** a stray "ok" or "yes" from unrelated dictation confirms the pending row.
- **Fix location:** `src/consult/main.ts` 888–891, 1233–1305.
- **Fix idea:** cancel read-back on `goto`; accept answers only on the Prescription tab.

### BUG-039 · Judge interaction during the tour breaks the scripted Q&A
`P1 · tour · FE-36 · Fixed (fix/stabilise) · CH-06.T2, T4`

- **Fixed:** While the tour plays, the coach locks the page: everything outside the coach card is inert (also elements added later) and the queue and consult pages ignore their shortcut keys (tourLocked() in coach.ts). The page unlocks when the tour finishes, stops or is exited. This is the inert part of CH-06.T4; script keys (CH-06.T2) are still open. Checked in Chromium: clicks on the mic, a tab and a box, typing, F2, Alt+→ and Esc during steps 1, 4 and 8 change nothing; the tour completes with the scripted Q&A and no mic opened.

### BUG-040 · Constant crowd noise: no pause detected
`P1 · voice (stage) · FE-37 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** The chunk recorder tells speech from noise with a rolling 20th-percentile floor over the last ~3 s (src/voice/level.ts, threshold max(0.012, floor×2.2, floor+0.008) as in the CH-04 design); conversation chunks are capped at 12 s; the 8 s auto-stop resets only on speech frames, not on loudness. Tests in src/voice/level.test.ts; checked in Chromium with steady noise (RMS 0.03) and three bursts: chunks of 5.5, 3.3 and 3.2 s at the pauses and auto-stop 8 s after the last burst (before: one 24 s chunk, no auto-stop). Starting values still to tune with voice matrix V2 on real hardware.

- **What happens:** the noise floor only adapts on non-speech frames. In a noisy hall, chunks cut only at the 24 s cap, the 8 s auto-stop never fires, and answer windows always run to timeout.
- **Fix location:** `src/voice/cloud.ts` 99–115; `src/consult/main.ts` 423–426.
- **Fix idea:** a percentile-based noise floor (for example the 20th percentile of the last 3 s of RMS); a conversation cap of 12 s; prefer push-to-talk on stage (CH-03).
- **Test:** voice matrix V2 in a noisy room.

### BUG-041 · Rate limits keyed on a spoofable header
`P1 · infra · FE-38 · Fixed (fix/stabilise) · CH-01.T4, T5`

- **Fixed:** server/guard.ts clientIp(): X-Real-IP on Railway, the right-most X-Forwarded-For hop with TRUST_PROXY=on, else the socket address; values must be IPs. The raw header is never a key. Tests in server/guard.test.ts and server/app.test.ts. A venue NAT still shares one bucket (budgets: CH-01.T5).

- **Also (SV-03):** the limiter key is the raw `X-Forwarded-For` string, which the caller controls (41 calls with rotating values never get a 429). With no header, every client shares the `"local"` bucket. Railway documents `X-Real-IP` as the client IP header. Use that on Railway; otherwise use the right-most hop added by the trusted proxy, or the socket address.

### BUG-042 · Two sources for the QR URL
`P1 · infra · FE-40 · Fixed (fix/stabilise) · CH-01.T8`

- **Fixed:** One source for the take-home link (src/lib/share-link.ts): /api/config exposes publicUrl (PUBLIC_URL, else https://RAILWAY_PUBLIC_DOMAIN, else null) and the consult (after confirm and after reload) and the printout use it, else the address the page was opened with. That deviates from the CH-01 design (always cfg.publicUrl) on purpose: locally publicUrl is http://localhost:PORT, which is wrong for a LAN address or another Docker port mapping. The Send tab warns when the link points at this computer. Tests in src/lib/share-link.test.ts and server/app.test.ts; checked in Chromium: the same link after confirm and after reload, with the warning.

### BUG-043 · Opening a visit overwrites the patient's language
`P1 · data · FE-41 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** the header picker follows the patient; only a change made inside the consult updates the patient.

- **What happens:** `syncPatientLanguage` PATCHes `preferredLanguage` to the header picker on every unconfirmed open. With the picker on Hindi, opening Lakshmi turns her Tamil into Hindi permanently. **This breaks the Tamil story (CH-06) and intake language preselection (CH-02).**
- **Fix location:** `src/consult/main.ts` 86–94, 282–291.
- **Fix idea:** the header picker *follows* the patient's language when a visit opens. PATCH the patient only when the doctor explicitly changes the language inside the consult.

---

## P2 and P3

| ID | Sev | What happens | Fix location | Fix idea | Fix in |
|---|---|---|---|---|---|
| BUG-008 | P2 | `POST /visits/:id/confirm` succeeds on a note with no diagnosis, Rx, tests or advice (verified at runtime after a bad PUT) | `server/routes/visits.ts` 182–240; `shared/clinical/gates.ts` | Add a blocking issue `empty_note` ("Nothing to confirm yet") | CH-04 · **Fixed** (`fix/stabilise`) — `blockingIssues` returns `empty_note`; confirm gives 422. |
| BUG-009 | P2 | Rules-mode Q&A with the browser mic: no `[English: …]` lines, so every turn is "patient", nothing is translated, and the Q&A is one blob | `shared/parse/qa-rules.ts`; `src/consult/main.ts` 673–690 | Without English lines, split by speaker cues ("Doctor:", question marks, the Shift override), keep the original language, and mark items `untranslated` | CH-04 · **Fixed** (`fix/stabilise`) — Questions are found without a question mark or English: English and romanised openers at the start (after a filler such as "achha"), and Indian-language question words anywhere (kab, kya, क्या, कब, ಯಾವಾಗ, எப்போது, ఎప్పుడు, কখন, कधी …); "koi nahi" is an answer. With no question asked, each thing the patient says is its own item instead of one blob. The "Not translated (Rules mode)" flag now marks only answers the speech service gave no English for. Tests in parse-fixes.test.ts. |
| BUG-010 | P2 | Rules-mode Q&A leaves `chiefComplaint` null and misses current medicines (metformin) in `mentioned` | `shared/parse/qa-rules.ts` | Chief complaint = the first patient complaint sentence; medicine mentions via the formulary matcher | CH-04 · **Fixed** (`fix/stabilise`) — chiefComplaint is the first clause the patient says with a symptom word (English line first, else the words as said; lead-ins such as "I have had"/"mujhe" trimmed); currentMeds come from the formulary matcher over the patient lines; chronic conditions (diabetes/sugar, hypertension, thyroid, asthma) too. A clause with no/not/nahi/नहीं is skipped. Tests in parse-fixes.test.ts. |
| BUG-011 | P3 | Seed sets every `arrivedAt` to seed time, so done visits have `arrivedAt` after `startedAt` | `server/db/seed.ts` (`addDoneVisit`) | Derive arrival = start − 5…20 min | CH-06.T3 · **Fixed** (`fix/stabilise`) — Seeded done visits get times on their own day, in order: arrival 5–20 min before the start, then the confirm. Past visits start in the 09:30 IST clinic (they used to start today); today's finish before now (not before 00:30 IST). Test in server/app.test.ts. |
| BUG-012 | P3 | Docs drift. No `GET /visits/:id/note`. The confirm response is `{visit, shareCode, shareUrl}`, not `{visit, outputs}`. `/visits/:id/mark`, `/audit`, `/ai/quick-add`, `/demo/tour`, `dispensedAt` and `teachBackAt` are undocumented. `/api/stats/today` and `/api/ai/edit` are documented but don't exist. Plus frontend drift D-01…D-45 | `docs/system.md` §4, `docs/screens.md`, `docs/voice-flows.md`, `docs/design.md` | One docs pass, using [current-state.md](current-state.md) § "Docs you cannot trust yet" | CH-04 · **Fixed** (`fix/stabilise`) — CH-04.T13 docs pass: every item in current-state.md §9 and the audits' drift tables (frontend D-01–D-40, server §3) is marked Fixed or Left open with a reason. Cross-checked against the code: every API route, env variable and error code is in docs/system.md (or integration.md for speech). The consent rule, yes/no words (ai-pipeline §8.2), delete-last per tab and the new error codes are documented, as are the later fixes (BUG-011, 022, 046, 053, 054, 056–062, 095, 101, 115–122). |
| BUG-044 | P2 | Taps on Correct / Change are ignored while TTS speaks | `src/consult/main.ts` 233, 1247, 1276; `render.ts` 916–935 | A tap stops speech and accepts the answer | CH-04 · **Fixed** (`fix/stabilise`) — While a row is read back, a tap on ✓ Correct / Change stops the voice and is the answer (rows with an allergy or a missing field still take their own path). Checked in Chromium: two rows confirmed by taps mid-sentence in 1.3 s. |
| BUG-045 | P2 | `afterMic` / `speakOut` set the dock to idle even while a new recording runs | `src/consult/main.ts` 593–597, 620–622, 898–909 | A token per recording; only the owner may set idle (minimal voice arbiter, CH-03.T4) | CH-04 · **Fixed** (`fix/stabilise`) — speakOut, afterMic, the consent flow and the language change go back to idle only when no recording is open (idleDock); a recording started meanwhile keeps the dock. Checked in Chromium: F2 during a spoken warning shows Listening. |
| BUG-046 | P2 | On http LAN IPs `navigator.mediaDevices` is undefined, and the message says "mic blocked" | `src/voice/cloud.ts` 120 | Check `isSecureContext` and explain HTTPS | CH-02.T5 · **Fixed** (`fix/stabilise`) — micProblem() (src/voice/mic-errors.ts) says why the mic did not start: an insecure page (http LAN address: "The microphone needs a secure page" → https or localhost), blocked, no microphone, busy, or did not start. Insecure and blocked disable the mic button; the others leave it for a retry. The consult page (live mic, read-back answer, consent answer) and the queue page quick add use it; listenOnceCloud/listenOnce report mic failures apart from speech-service failures, so they never count toward the browser-mic switch. Tests in mic-errors.test.ts; checked in Chromium (/tmp/dictora-e2e/mic-insecure.mjs). |
| BUG-047 | P2 | A Web Speech network error restarts in a tight loop with unthrottled toasts | `src/voice/webspeech.ts` 59–83; `main.ts` 561–563 | No restart on network errors; backoff; throttle the toast | CH-04 · **Fixed** (`fix/stabilise`) — The recognizer restarts only after a silence (no-speech) or a normal end, at most 5 times in 10 s; a network error or a missing microphone stops it once with one message. Tests in src/voice/webspeech.test.ts. |
| BUG-048 | P2 | Any `insertText` longer than 3 chars (tablet autocomplete) counts as a Wispr burst and auto-submits | `src/voice/dictation-box.ts` 71–80 | Burst only for paste/drop `inputType`, or ≥ 3 words in one event | CH-04 · **Fixed** (`fix/stabilise`) — A burst that files itself is a paste, a drop, or 2+ words in one input event (isDictationBurst in src/voice/burst.ts); one autocompleted or corrected word is typing. Tests in src/voice/burst.test.ts. |
| BUG-049 | P2 | Unhandled promise rejections give no feedback (consent tap, add allergy, reset, lookup, board buttons) | see FE-31 lines | Wrap with try + toast | CH-04 · **Fixed** (`fix/stabilise`) — Every page with the shell reports a promise failure that has no handler as a toast (aborts stay quiet, the same message at most once in 4 s); the nursing and pharmacy boards refresh with autoRefresh(), which says once that the server is unreachable and once that it is back. Checked in Chromium: an offline Done shows the error; three failed refreshes give one toast, then Back online. |
| BUG-050 | P2 | A `loadDone` failure after a successful confirm shows an error; the Send tab has no instructions | `src/consult/main.ts` 1323–1343 | Separate try; Retry button | CH-04 · **Fixed** (`fix/stabilise`) — instructions load outside the confirm try; a failure shows in the instructions card with Retry. |
| BUG-051 | P2 | `goto` during answer mode sets the dock idle while the mic is open (up to 7 s) | `src/consult/main.ts` 348–352, 1223–1228 | Cancel listeners on `goto` | CH-04 · **Fixed** (`fix/stabilise`) — goto() cancels the consent question when leaving the Consent tab (the read-back was already cancelled, BUG-038), and a read-back still running on the Prescription tab keeps the dock. Checked in Chromium: switching tab while consent listens closes the mic. |
| BUG-052 | P2 | Quick-add AI result overwrites fields edited while waiting | `src/home/main.ts` 244–249 | Fill only untouched or still-AI-filled fields | CH-04 · **Fixed** (`fix/stabilise`) — A quick-add field the user typed into is marked touched and the AI result never overwrites it (marks clear when the dialog opens). Checked in Chromium: the name edited while the AI request was in flight kept the edit; untouched fields were still filled. |
| BUG-053 | P3 | Copy is not audited; `doc=all` falls back to Rx; the patient-sheet PDF title uses the `NUR-` id | `main.ts` 1381–1389; `print/main.ts` 392–402 | Small fixes | backlog · **Fixed** (`fix/stabilise`) — `doc=all` prints every sheet the visit has (Rx, lab, nursing, patient sheet when confirmed), one per page, with an "All" choice in the switch; an unknown `doc` prints the Rx and shows it selected; each document has its own title (patient sheet: `RX-… patient sheet`), so saved PDFs no longer share a name; "Copy message" writes the `send_rx` audit event (channel copy) like WhatsApp and SMS. Checked in Chromium: 3 sheets → 3 PDF pages, no blank page. |
| BUG-054 | P3 | `sms:` does nothing on desktop (iOS needs `&body=`); long Hindi `wa.me` URLs | `main.ts` 1404–1409 | Show the message with a Copy fallback | backlog · **Fixed** (`fix/stabilise`) — WhatsApp and SMS now copy the full message to the clipboard first (while the tab has focus), and the status line says to paste it if the app opened without it, cut it short, or no SMS app opened. The message itself is unchanged (no shortening). New pure `sendLink()` in `shared/clinical/share-message.ts` puts the SMS body after `&` on iOS/iPadOS and after `?` elsewhere (unit test). Checked in Chromium: the wa.me text and the clipboard both equal the preview; the page stays on the consult after `sms:`. Without a clipboard (a plain-http network address) the copy step fails quietly and WhatsApp/SMS still open (checked with `navigator.clipboard` removed). Not checked on a real iPhone or the WhatsApp desktop app. |
| BUG-055 | P2 | A confirmed note still shows violet "AI draft" markers. Jurors will see "draft" on a signed record | `src/consult/render.ts` 40–53, 307, 708, 798 | Hide the markers when locked; show a "Doctor-verified" stamp | CH-04 · **Fixed** (`fix/stabilise`) — A confirmed note renders no AI-draft markers or tags; the patient card shows Doctor-verified · time, and printouts say Doctor-verified (or Draft — not confirmed). Checked in Chromium. |
| BUG-056 | P3 | The 900 ms timer after consent pulls the user back to Q&A | `main.ts` 968–974 | Navigate only if still on consent | backlog · **Fixed** (`fix/stabilise`) — After consent the page moves on to Q&A (or Diagnosis when refused) only if the doctor is still on the consent step 900 ms later. Checked in Chromium (/tmp/dictora-e2e/consent-timer.mjs): a doctor who taps Plan right after "Patient agreed" stays on Plan. |
| BUG-057 | P2 | Toasts cover the coach; at 1024×768 coach + dock cover content | `toast.ts` 10–15; `components.css` 727–741, 794–807 | Toasts top-centre in tour or presenter mode | CH-06.T5 · **Fixed** (`fix/stabilise`) — While the judge tour runs, toasts sit at the top centre (body:has(.coach)), so they never cover the coach card. On a laptop or tablet screen (≤1180 px wide or ≤820 px tall) the coach card is smaller, the fixed mic dock is at most 260 px wide (long status lines wrap), and the panel leaves room to scroll rows above the card; step 7 scrolls the allergy-clash row and the fixed Cetirizine row into view. Checked with screenshots of the whole tour at 1024×768 (/tmp/dictora-e2e/tour-1024.mjs); the 1280×800 tour is unchanged. |
| BUG-058 | P2 | Full re-render drops keyboard focus; no arrow keys on tabs | `render.ts` 140–195 | Restore focus by key; roving tabindex | backlog · **Fixed** (`fix/stabilise`) — replace() (src/lib/dom.ts), which every page uses to re-render, gives keyboard focus back to the same control in the new content (matched by id, or by kind, label, text and row) and restores its caret. The stage buttons have a roving Tab stop (only the current stage) and ArrowLeft/ArrowRight/Home/End move between them, skipping disabled ones. Checked in Chromium (/tmp/dictora-e2e/focus-keys.mjs). |
| BUG-059 | P3 | Empty Rx cells are buttons named "—"; many identical "Remove" buttons; `window.prompt` for the allergy override | `render.ts` 661–670, 503–509; `main.ts` 1127 | `aria-label`s; an inline override dialog | backlog · **Fixed** (`fix/stabilise`) — Every Remove button names its item (`Remove PARACETAMOL`, `Remove diagnosis: …`, `Remove question: …`), the allergy chip Remove names the medicine, and each Rx cell button is named `<Field> for <MEDICINE>: <value or empty>. Edit`. The allergy override asks for its reason in a modal dialog (new `src/lib/ask.ts`, labelled, keeps an error on a too-short reason, Esc cancels) instead of `window.prompt`; global consult shortcuts pause while a dialog is open. Checked in Chromium: 0 buttons named only "Remove" or "—"; override saved with its reason and audited. While testing, found BUG-122. |
| BUG-060 | P2 | Touch targets of 28–44 px against the 48 px spec | `components.css` 181–205, 272–273; `consult.css` 207–212 | Bigger under `pointer: coarse` | backlog · **Fixed** (`fix/stabilise`) — On a touch screen (pointer: coarse) every control is at least 48 px: buttons (including small, toast and coach buttons), segmented buttons, inputs, selects, the header language picker, icon buttons (40 and 28 px before), table edit cells and text buttons. A mouse keeps the compact sizes. Measured in Chromium at 1024×768 with touch (/tmp/dictora-e2e/touch-targets.mjs): 0 visible controls under 48 px on the consult and queue pages (30 and 11 with a mouse). |
| BUG-061 | P3 | The spinner ignores reduced motion | `components.css` 663–668, 681–692 | Add it to the media query | backlog · **Fixed** (`fix/stabilise`) — Under prefers-reduced-motion the transcribing ring stands still (a full ring instead of a spinning arc), like the listening pulse already did. Checked in Chromium with reduced motion on and off (/tmp/dictora-e2e/reduced-motion.mjs). |
| BUG-062 | P2 | Strict in-order results + 25 s timeout: one slow chunk delays all later text and the stop | `main.ts` 431–437, 593–597; `cloud.ts` 21 | 10 s timeout per chunk with a "[…]" marker | CH-04 · **Fixed** (`fix/stabilise`) — transcribe() has a per-chunk deadline: 10 s for dictation, 15 s for conversation (heard and translated), down from 25 s. A chunk past it is skipped with ApiErr timeout ("The speech service took too long, so that part was skipped." / "Say it again, or type it."); later chunks then show at once. Two timeouts in a row switch to the browser mic (stt-fallback.ts). Tests in src/voice/cloud.test.ts; checked in Chromium with a chunk that never answers (/tmp/dictora-e2e/slow-chunk.mjs): later text showed after 12.6 s instead of about 28 s. |
| BUG-063 | P2 | Cloud TTS downloads all audio before playing and caches nothing | `speak.ts` 115–129 | Phrase cache + per-visit cache; also chunk TTS text at 1,500–2,000 characters, not 450 (SV-45: up to 7 calls per request today; the provider limit is 2,500) | CH-07.T3 |

---

## Server and shared audit findings

Source: [audits/server-audit-2026-12-09.md](audits/server-audit-2026-12-09.md) §4. Some findings duplicate earlier entries; they were merged there:

| Audit ID | Merged into |
|---|---|
| SV-01 | BUG-001 |
| SV-03 | BUG-041 |
| SV-06 | BUG-007 |
| SV-15 | BUG-024 |
| SV-25 | BUG-003 |
| SV-32 | BUG-004 |
| SV-45 | BUG-063 |

### BUG-064 · Shared live link: tours and resets clobber other judges
`P0 · demo/data · SV-11 · Fixed (fix/stabilise) · CH-06.T3 (per-session tour visits) + CH-01.T10 (protect reset) · C14`

- **Fixed:** tours never delete (token 14, else 901+); reset needs `DEMO_ADMIN_CODE` on hosted deployments and the button is hidden there unless `?admin=1`.

- **What happens:** several judges may use the public link at the same time.
  - "Start judge tour" **deletes today's token-14 visit**, which may be another judge's live consultation. Their next request returns 404 "Visit not found".
  - "Reset demo" (shown whenever `DEMO_MODE` is on, the default) wipes everyone's data.
- **Fix location:** `server/app.ts` 88–97; `server/db/seed.ts` 139–144, 222–226; `src/home/main.ts` 50–57.
- **Fix idea:**
  - Each tour gets **its own** patient and visit, tagged with a tour session ID (token 900+n). Tours never delete shared tokens.
  - Reset needs the admin code on hosted deployments, and the button is hidden there.
  - Reset deletes only demo-tagged rows, in one transaction (BUG-092).

  CH-06's `/api/demo/tour` contract is updated accordingly.
- **Test:** API test: two tours in a row create two visits, and the first stays reachable.

### BUG-065 · TTS may send the wrong language parameter (SUSPECTED)
`P0 if confirmed · voice · SV-12 · Fixed (fix/stabilise) · CH-01.T0 (verify today) · C10`

- **Fixed:** verified against the provider reference on 9 Dec 2026: text-to-speech takes `language_code`; test in `server/speech.test.ts`.

- **What happens:** `server/speech.ts` 129–133 sends `target_language_code` to text-to-speech. The provider's current reference lists `language_code` as required. If the old name is rejected:
  - every `/api/speech/speak` returns 500 `speech_failed`;
  - consent and instructions fall back to the browser voice, and most laptops have no Tamil or Hindi voice.
- **Verify (with the team's own key, never the committed one):** `POST /api/speech/speak {"text":"வணக்கம்","lang":"ta-IN"}`, then check for 200 with audio, or `error.upstream`.
- **Fix idea:** send `language_code` (both names during the transition); pin `model` and `speaker` (BUG-095); add TTS to the startup self-test.

### BUG-066 · Grounding is broken for Indic scripts
`P1 · safety · SV-19 · Fixed (fix/stabilise) · CH-04 (day 1) · C1`

- **Fixed:** shared/clinical/verify.ts: Indic-safe tokens (keeps combining marks, NFKC, no ZWJ/ZWNJ, any-script digits, number words); an item is kept only if its quote was said as one stretch (whole, or a 3-word run) and 80% of its words were said. Hindi, Tamil and Kannada probes in verify.test.ts; every scripted tour stage passes unchanged.

- **What happens:** the grounding tokenizer strips combining marks (`\p{M}`), so "बुखार है" becomes single letters. In probes against a fever-only Hindi transcript, these invented items passed the 0.6 threshold and were kept:
  - "सिर में दर्द है" (headache), score 0.67
  - "खून की उल्टी हो रही है" (vomiting blood), score 0.63

  **This makes the pitch claim "anything not said is dropped" untrue for Indian-language quotes.**
- **Fix location:** `shared/clinical/ground.ts` 5, 18; `server/ai/stage-runner.ts` 127–131.
- **Fix idea:** keep `\p{M}` (`/[^\p{L}\p{M}\p{N}\s]+/gu`); require a contiguous match (normalised substring or a run of ≥ 3 tokens) **and** ≥ 0.8 coverage.
- **Test:** Hindi, Tamil and Kannada cases in `shared/clinical/clinical.test.ts`, including both probe sentences above (must be dropped).

### BUG-067 · Grounding checks where an item came from, not its values
`P1 · safety · SV-20 · Fixed (fix/stabilise) · CH-04 (Rx numbers first; vitals second) · C1`

- **Fixed:** checkRxValues(): strength lead number, each dose number and the duration must be in the row quote and in what was said, else nulled (never replaced) with a warning; weeks/months convert to days. checkVitals() drops vitals that were not said (temperature allows the °C/°F conversion). Logged as grounding_changed with counts and field names only. Gap: a nulled strength raises no flag (requiredFields has no strength).

- **What happens:** a real `sourceText` with an invented value passes. "paracetamol 650 for 5 days" scored 0.8 against "Paracetamol 650 at night. Review after 5 days". These are never checked:
  - Rx strength, dose and duration
  - vitals, which have no `sourceText`
  - chief complaint, `mentioned.*` and Q&A answers
- **Fix idea:** after `normalizeNumbers`, every number in an Rx row's strength, dose and duration must appear in that row's `sourceText`, and every vital number must appear in the dictation. On mismatch, add an amber `low_confidence` flag and null the value.
- **Test:** a fake LLM returning `durationValue: 7` for "Cetirizine 10 at night" → value nulled and flagged.

### BUG-068 · Drugs outside the formulary are never checked against allergies
`P1 · patient safety · SV-21 · Fixed (fix/stabilise) · CH-04 (day 1) · C3`

- **Fixed:** `shared/clinical/allergy.ts` checks every row by name, class keywords and similarity.

- **What happens:** for a penicillin-allergic patient, "Tab Cloxacillin 500…" and "Tab Penicillin V 250…" get only `missing_field` and `not_in_formulary` flags. After "keep", no allergy warning remains. **A juror can say "Penicillin V" on stage.**
- **Fix location:** `shared/clinical/enrich.ts` 85–135.
- **Fix idea:** for rows without a formulary entry, match `drugSpoken` and `generic` against the allergies:
  - substring and Jaro-Winkler similarity;
  - a class keyword map: `…cillin` → penicillin, `cef…` → cephalosporin, `sulfa…` → sulfonamide, `…floxacin` → fluoroquinolone, NSAID names → NSAID.
- **Test:** both drugs above get a red allergy flag.

### BUG-069 · Allergies mentioned today don't raise flags
`P1 · safety · SV-22 · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** `note.mentioned.allergies` feed the check (negations dropped); the flag says "mentioned today".

- **What happens:** only `patient.allergies` feeds the check. "Sulfa se allergy" said in the Q&A (or in the CH-02 intake) gives no red flag until someone taps "Add to profile".
- **Fix idea:** include `note.mentioned.allergies` in the check with the label "mentioned today". Keep the "Add to profile" chip.

### BUG-070 · Allergy overrides survive a drug change on the same row
`P1 · safety · SV-23 · Fixed (fix/stabilise) · CH-04 · C3`

- **Fixed:** flags carry a key; `Override.value` must match it; old overrides never silence an allergy; a drug change clears overrides; an allergy override needs a reason of 3+ characters; override audits are written inside the confirm transaction.

- **What happens:**
  - Overrides match on (kind, field) only. An override for amoxicillin also hides the allergy flag for Augmentin placed later in that row.
  - An empty reason is allowed.
  - Confirm-time override audits are written even when the confirm returns 422.
- **Fix location:** `shared/clinical/enrich.ts` 146; `shared/clinical/stage-patch.ts` 221–229; `src/consult/main.ts` 1110–1131; `shared/schemas/note.ts` 26; `server/routes/visits.ts` 197–207.
- **Fix idea:** add the overridden `value` (formularyId or allergy) to `Override` and match on it; clear overrides when the drug changes; require `reason.min(3)` for allergy overrides; move the audits into the confirm transaction.

### BUG-074 · Instruction faithfulness check is weak
`P1 · safety (patient-facing) · SV-28 · Fixed (fix/stabilise) · CH-04 (Should) · C1`

- **Fixed:** checkFaithful() checks each medicine on its own line: its name, dose, times of day and duration, and no number the plan lacks (digits of any script and number words). Tests in shared/clinical/faithful.test.ts, server/ai/instructions.test.ts.

- **What happens:** a Bengali text saying "3 tablets, three times a day" for "1 tablet BD × 5 days" passes. An omitted dose passes. Only Devanagari digits are normalised.
- **Fix location:** `shared/clinical/faithful.ts` 27–41.
- **Fix idea:** normalise all Unicode decimal digits; require each drug's dose number on that drug's line; check frequency slot words.

### BUG-078 · Short brand names create false medicines
`P1 · safety · SV-33 · Fixed (fix/stabilise) · CH-04 · C1`

- **Fixed:** match.ts: brands of 3 characters or fewer count only near a form word, a strength or a dosing abbreviation; O2 with litres/mask/cannula and pan masala are never medicines. Tests in rx-hinglish.test.ts.

- **What happens:** "Give O2 at 2 litres per minute" adds Ofloxacin + Ornidazole. "Pan masala band karo" (stop pan masala) adds Pantoprazole. These also go to the LLM as formulary hints.
- **Fix location:** `shared/clinical/formulary.ts` 46, 85, 163; `shared/clinical/match.ts` 67–80; `server/ai/stage-runner.ts` 49–55.
- **Fix idea:** brands of ≤ 3 characters need a form word, strength or dose nearby; add stop phrases ("O2 … litres / mask", "pan masala").

### BUG-079 · A decimal vital from the LLM breaks autosave
`P1 · data loss (live mode) · SV-34 (SUSPECTED) · Fixed (fix/stabilise) · CH-04`

- **Fixed:** cleanVitals() in stage-patch.ts rounds BP, pulse, SpO2 and RR; temperature keeps one decimal. Test in clinical.test.ts proves the note still passes the PUT schema.

- **What happens:** LLM vitals are `z.number()`, but the note requires integers for BP, pulse, SpO2 and RR. `spo2: 97.5` passes the stage, then every later `PUT /note` fails with 400, and the failure is silent (BUG-023).
- **Fix idea:** round in `toPatch` (`shared/clinical/stage-patch.ts` 108–110), or use `.int()` in `LlmFindings`.

### BUG-082, BUG-084, BUG-086 · Open paid proxy, no body limits, cross-site POSTs
`P1 · security · SV-02, SV-05, SV-08 · Fixed (fix/stabilise) · CH-01.T5 (budgets) + CH-04 (hardening)`

- **Fixed:** per-client limits on every `/api/ai/*` and `/api/speech/*` route (`server/guard.ts`, units per upstream call); body limits and same-origin writes in `server/hardening.ts`. Still open: the persistent daily budgets (CH-01.T5).

- **What happens:**
  - Speech and AI routes can be looped by anyone. `/ai/instructions` and `/ai/quick-add` have no limit at all.
  - Bodies are read whole before any size check (OOM risk).
  - `body()` ignores Content-Type, so any web page can `fetch(…, {mode:"no-cors"})` a mutation, including `/api/demo/reset`.
- **Fix idea:**
  - Limit every `/api/ai/*` and `/api/speech/*` route.
  - Use `hono/body-limit`: 2 MB for transcribe (check `Content-Length` first), 512 KB for the note PUT, 64 KB elsewhere.
  - Require `content-type: application/json` on mutations, and reject `Sec-Fetch-Site: cross-site` or a foreign `Origin`.

### BUG-089 · Queue stats cover all days
`P1 · demo · SV-13 · Fixed (fix/stabilise) · CH-04`

- **Fixed:** Queue stats are for today (or ?date); waiting visits from earlier days become no_show on each queue read and show a No-show chip with no Start button. Test in server/app.test.ts.

- **What happens:** without `?date`, the stats count every visit ever. "Waiting" includes old never-started visits, and "minutes saved" is all-time. Seeded "today" rolls over at IST midnight, which leaves the tour's day empty.
- **Fix idea:** compute stats for `todayIst()` (or the requested day); sweep past `waiting` visits to `no_show`; runbook step: reset on the show morning.

### BUG-090 · A 400 stops the model fallback chain
`P1 · AI · SV-14 · Fixed (fix/stabilise) · CH-01.T3`

- **Fixed:** A 400 moves on to the next model once; a second 400 stops the chain. The log names Google's error status and the request fields it objected to, never message text. Tests in server/ai/llm.test.ts, stage-runner.test.ts.

- **What happens:** a non-retryable status (for example 400 for an unsupported `thinkingLevel`) `break`s the loop in `server/ai/llm.ts` 78–79, so the fallbacks are never tried. Every call drops to rules while the badge says "Live AI".
- **Fix idea:** treat a 400 as "try the next model" once; add the startup self-test; downgrade the badge after N fallbacks in a row.

### BUG-093 · Railway volume may not be attached (SUSPECTED)
`P1 · ops · SV-18 · Open · CH-01.T9`

- **Check:** in the Railway UI, confirm a volume is mounted at `/data`. Without one, every redeploy wipes the database and re-seeds.

### BUG-095 · No provider model or voice pins
`P1 · voice · SV-38 · Fixed (fix/stabilise) · CH-07.T7 (pull into the minimum set; 1 h)`

- **Fixed:** Optional env pins: `SPEECH_STT_MODEL` (speech-to-text), `SPEECH_STT_TRANSLATE_MODEL` (speech-to-text-translate, both modes), `SPEECH_TRANSLATE_MODEL` (text translate), `SPEECH_TTS_MODEL` and `SPEECH_TTS_SPEAKER` (text-to-speech). Unset = not sent, so the requests are exactly as before; set = sent to the call they name (two tests in `server/speech-errors.test.ts`; `.env.example` lists them). **Still to do by someone with a key:** choose the values from the provider docs, set them on the host, and verify one call of each kind. Moving dictation off the legacy `/speech-to-text-translate` stays with CH-07.

- **What happens:** no call pins a model or voice. The provider's defaults (STT, TTS voice) can change silently, and `/speech-to-text-translate` is documented as legacy (provider docs, per the audit).
- **Fix idea:** pin through env; consider `/speech-to-text` with `mode=translate` for dictation.

### BUG-097 · Every upstream speech error becomes 500
`P1 · voice · SV-40 · Fixed (fix/stabilise) · CH-01.T6 (client) + server mapping`

- **Fixed:** Provider failures map to 429 speech_busy with Retry-After, 503 speech_unavailable (key refused) or 502 speech_failed (5xx, timeout, connection, unreadable reply). A 5xx is retried once within SPEECH_TIMEOUT_MS; replies are validated with zod. Tests in server/speech-errors.test.ts, server/app.test.ts.

- **What happens:** quota 429, bad key 401 and 5xx all become 500 `speech_failed`. A non-JSON upstream body throws a `SyntaxError`.
- **Fix idea:** map 429 → 429 (with `Retry-After`), 401/403 → 503 `speech_unavailable`, 5xx and timeouts → 502; validate with zod; retry once on 5xx; the client switches to the browser mic after N failures.

### Lower-severity server findings

| ID | Sev | What happens | Fix location | Fix idea | Fix in |
|---|---|---|---|---|---|
| BUG-071 | P2 | `readBack`, `readBackSkipped` and `overrides` arrive through `PUT /note` with no server evidence; the server override path is dead code | `server/routes/visits.ts` 93–113, 182–243 | `POST /visits/:id/readback` and `/override` routes that write note + audit atomically; confirm checks the evidence | backlog (post-finale) |
| BUG-072 | P2 | Rules or scripted vitals are tagged "AI draft" when there is no exam finding (`exam[0]?.provenance ?? "ai"`) | `shared/clinical/stage-patch.ts` 208; `src/consult/render.ts` 405 | Carry `vitalsProvenance` in the patch | CH-04 · **Fixed** (`fix/stabilise`) — The findings patch carries vitalsProvenance from the dictation, so rules or demo vitals are no longer tagged AI draft. Test in clinical.test.ts. |
| BUG-073 | P2 | `not_in_formulary` blocks confirm; the docs call it amber | `shared/clinical/gates.ts` 16 | **Decision (recommended): keep it blocking**, which is safer, and update docs and UI copy ("Not in our list: confirm the name or keep") | CH-04 docs · **Fixed** (`fix/stabilise`) — The flag copy is now "Not in our list — confirm the name or keep as said" (`shared/clinical/enrich.ts`), and concept.md, ai-pipeline.md and voice-flows.md say a `not_in_formulary` flag blocks confirm until the doctor confirms the name or keeps it as said. |
| BUG-075 | P2 | Follow-up with no time sends `after: "null null"` to the instructions prompt | `server/ai/instructions.ts` 69–74 | Send `after: null` | CH-04 · **Fixed** (`fix/stabilise`) — A missing unit gives the bare value and a missing value gives null, so the LLM never reads 'null null'. Test in server/ai/instructions.test.ts. |
| BUG-076 | P2 | `/ai/instructions` works for unconfirmed notes, for anyone | `server/routes/visits.ts` 154–180 | 409 unless locked (keep a staff preview flag) | CH-04 · **Fixed** (`fix/stabilise`) — /ai/instructions answers 409 not_confirmed until the note is confirmed. Every page asks only after confirm. Test in server/app.test.ts. |
| BUG-077 | P3 | Confirming a never-started visit records a 1 s duration | `server/routes/visits.ts` 221–223 | Require `in_consultation`, or store null | CH-04 · **Fixed** (`fix/stabilise`) — A visit confirmed without being started records durationSeconds null, not 1 s. Test in server/app.test.ts. |
| BUG-080 | P3 | `LLM_MODE=scripted` labels rules output as "scripted" | `server/ai/stage-runner.ts` 35–38, 100–103 | Label it `rules`; script keys (CH-06.T2) | CH-06.T2 · **Fixed** (`fix/stabilise`) — A stage says 'scripted' only when a demo fixture answered and 'live' only when the model did; everything else says Rules, whatever LLM_MODE is. Tests in server/ai/stage-runner.test.ts. |
| BUG-081 | P2 | (a) `/pharmacy?date=` returns all days, `/nursing?date=` none. (b) `/nursing` ignores `status`. (c) `/nursing/:id/done` returns 200 for unknown IDs. (d) `/visits/:id/audit` takes any ID and unbounded payloads; forged rows feed `aiEditRate`. (e) The `aiEditRate` denominator includes rules fills. (f) Quick-add replaces rules fields with ungrounded LLM output. (g) `LOG_LEVEL` is unused. (h) MRN = `COUNT(*)+1` collides after deletes. (i) `DEMO_MODE=ON` (upper case) crashes boot | see the audit §4.2 | Fix each in place. (h) use a sequence; (i) lower-case env values | CH-04 (i, h, d first) · **Fixed** (`fix/stabilise`) — (a) an empty ?date= means today; (b) the nursing status filter is validated; (c) /nursing/:id/done gives 404 for an unknown id; (d) audit payloads are capped at 2 KB and an unknown visit gives 404; (e) aiFilled counts live-AI fills only; (f) the quick-add LLM only fills empty fields, with what was said; (g) LOG_LEVEL is honoured; (h) the MRN follows the highest one, in one write transaction. Tests in server/app.test.ts, server/log.test.ts, server/ai/quick-add.test.ts. |
| BUG-083 | P2 | The limiter `Map` never evicts | `server/http.ts` 60–68 | Periodic sweep or an LRU cap | CH-01.T4 · **Fixed** (`fix/stabilise`) — createRateLimiter() sweeps quiet keys once per window and never stores an empty entry. Test in server/guard.test.ts. |
| BUG-085 | P2 | No authentication: `/api/queue` lists every patient (phone, ABHA, allergies); anyone can confirm or PATCH allergies | `server/app.ts` 98–100 | Finale: "Demo data, no real patients" banner + roadmap (on-premises + SSO). Post-finale: staff gate | backlog |
| BUG-087 | P3 | No CSP, `frame-ancestors` or HSTS | `server/app.ts` 22–25 | `default-src 'self'; img-src 'self' data:; media-src 'self' blob: data:; frame-ancestors 'none'` | CH-04 · **Fixed** (`fix/stabilise`) — CSP (frame-ancestors none), X-Frame-Options DENY, HSTS when hosted. Checked in Chromium: zero CSP violations across all pages and the judge tour. |
| BUG-088 | P2 | User text goes raw into `<transcript>` / `<dictation>` tags; closing tags are not escaped (SUSPECTED injection) | `server/ai/stage-runner.ts` 47, 59, 61; `server/routes/patients.ts` 51; `server/ai/instructions.ts` 57–79 | Pass user text as an escaped JSON string; strip tag-like sequences | CH-04 · **Fixed** (`fix/stabilise`) — User and note text goes through promptText() before it enters a prompt: a tag-like '<' becomes '‹', so the text can't close its tag or open another. Tests in server/ai/stage-runner.test.ts, instructions.test.ts, quick-add.test.ts. |
| BUG-091 | P2 | Confirm takes no version | `server/routes/visits.ts` 182–243; `shared/schemas/api.ts` 151–153 | `ConfirmInput.version`; 409 if different | CH-04 · **Fixed** (`fix/stabilise`) — Confirm sends the note version the doctor saw. A stale version answers 409 version_conflict; the page refreshes the note and asks the doctor to check it. If saving the last edits merged another tab's changes, confirm stops too. Test in server/app.test.ts; checked in Chromium with two tabs (/tmp/dictora-e2e/version-conflict.mjs). |
| BUG-092 | P2 | Reset runs 7 DELETEs in autocommit, then seeds separately; deletes non-demo rows | `server/db/seed.ts` 139–144 | One transaction; demo-tagged rows only | CH-06.T3 · **Fixed** (`fix/stabilise`) — reset runs in one transaction. It still deletes every row: on the hosted link only the team can reset (BUG-064), and a clean slate is what the team wants. |
| BUG-094 | P2 | Two STT calls per conversation chunk | `server/speech.ts` 89–102 | One call + LLM English (ADR-004) | CH-07.T5 |
| BUG-096 | P2 | STT sends `language_code:"unknown"` and ignores `language_probability` and key terms | `server/speech.ts` 79–100 | Send the hint when it is known; flag low probability; pass formulary names as key terms | CH-07 |
| BUG-098 | P2 | 10 s per model, 20 s total, +2 s at the route; `/ai/instructions` passes no signal | `server/ai/llm.ts` 17, 46–48; `server/ai/instructions.ts` 77–82 | Per-stage budgets (first model 4 s, fallback 3 s); pass signals | CH-01.T3 · **Fixed** (`fix/stabilise`) — Each stage call has a budget inside LLM_TIMEOUT_MS: first model 4 s (qa 6 s, instructions 5 s), each fallback 3 s. Routes pass deadline(c, ms), which also ends when the client goes away (structure and quick-add +2 s, instructions +5 s). Tests in server/ai/llm.test.ts, instructions.test.ts, server/app.test.ts. |
| BUG-099 | P2 | `visits.create`, segment inserts and `deleteVisit` are multi-statement without transactions; parallel `/ai/instructions` lose cache entries | `server/db/repos.ts` 169–175, 231–237; `server/routes/visits.ts` 159–178 | `db.transaction`; re-read inside the write | CH-04 · **Fixed** (`fix/stabilise`) — Visit and note creation, visit delete, segment batches and the instructions cache each run in one transaction. The cache re-reads the note inside the write, so languages made at the same time are all kept. Tests in server/app.test.ts. |
| BUG-100 | P2 | `ConsultationNote.parse` runs strictly on every read; non-null assertions throw 500. One bad note breaks `/pharmacy` and `/share` for everyone | `server/routes/visits.ts` (many), `server/db/repos.ts` 255, 285 | Per-row `safeParse` with isolation and logging; additive schema changes with defaults. **Do this before the CH-02 and CH-03 migrations** | CH-04 · **Fixed** (`fix/stabilise`) — notes.get() parses safely: a bad note answers 500 note_corrupt for that visit only, logged with paths not content; /pharmacy and patient lookup skip it (notes.tryGet). PUT no longer parses the stored note. Test in server/app.test.ts. |
| BUG-101 | P3 | The queue loads every visit with N+1 queries; stats parse every audit row | `server/db/repos.ts` 182–196, 238–271 | JOIN; SQL aggregates; paging | backlog · **Fixed** (`fix/stabilise`) — The queue loads its patients in one `IN (…)` query instead of one per row, and "returning" uses `EXISTS`; the all-days list (no `?date=`) shows the latest 500 visits (`ALL_DAYS_MAX`), the reply adds `total`, and the home page then says "latest N visits … (of total)". Stats count visits and audit events in SQL (`json_type(…) = 'true'` keeps "only boolean true counts"), with no patient loads or JSON parsing in JavaScript. Migration 3 indexes `transcript_segment(visit_id, at)`. Three tests in `server/app.test.ts`. With 5,000 visits and 50,000 audit rows: all-days list 3.2 ms, today 0.3 ms, stats 0.2–0.5 ms. |
| BUG-102 | P1 | "one and a half tablet" gives dose "½ tablet": the rules parser keeps the fraction and drops the whole number. Since BUG-067 the server nulls it with a warning, but the dose is still lost | `shared/parse/rx-line.ts` (dose) | Read "N and a half" as N½ before the fraction rule; test with tablets and ml | CH-04 · **Fixed** (`fix/stabilise`) — rx-line.ts reads N and a half as N½ (and dedh, dhai, aadhi) before the dose rule; the grounding check now keeps the dose. Test in shared/parse/parse-fixes.test.ts. |
| BUG-103 | P2 | The decimal step in `normalizeNumbers` ignores a comma, so "temp hundred point two, one forty by ninety" becomes "100.21 40 by 90": the rules parser records the wrong temperature and loses the BP | `shared/parse/numbers.ts` | Stop decimal digits at punctuation; test the vitals sentence | CH-04 · **Fixed** (`fix/stabilise`) — normalizeNumbers stops a decimal at punctuation, so the next number survives. Test in parse-fixes.test.ts. |
| BUG-104 | P3 | `normalizeNumbers` checks `w in UNITS`, so inherited object keys ("constructor", "toString") count as number words | `shared/parse/numbers.ts` | `Object.hasOwn` or a `Map` | CH-04 · **Fixed** (`fix/stabilise`) — normalizeNumbers uses Object.hasOwn. Test in parse-fixes.test.ts. |
| BUG-105 | P1 | A stop instruction ("Stop Pan 40", "Pan 40 band karo") is classed as a medicine, so it is filed, read back and printed as a new prescription | `shared/parse/plan-router.ts` (`classifyClause`) | A clause that starts with stop/discontinue/band karo, or ends with band karo/stop, is advice | CH-04 · **Fixed** (`fix/stabilise`) — plan-router.ts STOP_RE: stop/discontinue/band karo clauses are advice. Test in parse-fixes.test.ts. |
| BUG-106 | P1 | "once daily at night" matches the OD row (1-0-0) before the night words, so the read-back and the patient sheet say morning | `shared/parse/rx-line.ts` (`FREQ_MAP`) | Once a day + a night word → OD 0-0-1 | CH-04 · **Fixed** (`fix/stabilise`) — A once-a-day phrase with a night word is HS 0-0-1. Test in parse-fixes.test.ts. |
| BUG-107 | P2 | Since BUG-078, "O2" is not a medicine, and `NURSING_RE` only knows the word "oxygen", so "Give O2 at 2 litres per minute" becomes advice and the nurse is not tasked | `shared/parse/plan-router.ts` (`NURSING_RE`) | Add `o2` to the nursing words | CH-04 · **Fixed** (`fix/stabilise`) — NURSING_RE knows o2. Test in parse-fixes.test.ts. |
| BUG-108 | P2 | "har 5 din mein 1 baar" (once every 5 days) still reads as OD | `shared/parse/rx-line.ts` (`FREQ_MAP`) | No frequency when the interval is more than one day; leave it null so it is flagged | CH-04 · **Fixed** (`fix/stabilise`) — Every N days (N ≥ 2) or alternate days gives frequency OTHER with the interval in instructions. Test in parse-fixes.test.ts. |
| BUG-109 | P2 | "abhi se" means "from now on", but the STAT row matches "abhi" | `shared/parse/rx-line.ts` (`FREQ_MAP`) | `abhi(?! se)` | CH-04 · **Fixed** (`fix/stabilise`) — The STAT row skips abhi se. Test in parse-fixes.test.ts. |
| BUG-110 | P2 | Advice "Avoid oily food and cold drinks" splits into "Avoid oily food" and "Cold drinks" | `shared/parse/plan-router.ts` (advice split) | Carry a leading verb (avoid, no, take, eat, drink) to each part, or keep the clause whole | CH-04 · **Fixed** (`fix/stabilise`) — Advice that starts with avoid/no/limit/reduce stays one item. Test in parse-fixes.test.ts. |
| BUG-111 | P3 | Common spellings "sham", "subha", "dupahar", "dophar" are not time-of-day words | `shared/parse/rx-line.ts` (`FREQ_MAP`) | Add the variants | CH-04 · **Fixed** (`fix/stabilise`) — subha, subeh, dupahar, dophar, dopehar and sham are time-of-day words (and never drug names). Test in parse-fixes.test.ts. |
| BUG-112 | P2 | Meal words are not times of day: "Metformin 500 after breakfast and dinner" and "Pantop 40 before breakfast" give no frequency (confirm is blocked until the doctor repeats it), and "after dinner" gives no food timing | `shared/parse/rx-line.ts` (`FREQ_MAP`, `TIMING_MAP`) | Breakfast/nashta is the morning slot, lunch the afternoon, dinner/supper the night; after or before a named meal is after or before food | CH-04 · **Fixed** (`fix/stabilise`) — Breakfast/nashta, lunch and dinner/supper join the morning, afternoon and night slots (any mix of Hindi and English times of day); an explicit count still wins and "after food" alone still gives no frequency. After or before a named meal sets after_food or before_food. Test in parse-fixes.test.ts; grounding keeps the derived frequency. |
| BUG-113 | P1 | Mic utterances are joined with a space, so in Rules mode "Get CBC" + "Steam inhalation twice a day" + "Review after 5 days" (three pauses) is one clause and only the follow-up is filed | `src/voice/live-text.ts` (join) | Each pause-cut utterance is a new sentence unless it carries on the one before (a number, dose, timing, duration or condition) | CH-04 · **Fixed** (`fix/stabilise`) — joinUtterance() puts a sentence break between pause-cut utterances unless the next carries on the one before (shared/parse/carries-on.ts); a full stop the speech service put at the cut is dropped. Tests in src/voice/live-text.test.ts; checked in Chromium: the three-pause dictation files the test, the advice and the follow-up. |
| BUG-114 | P1 | A clause with two kinds of item joined by "and" loses one: "Dolo 650 SOS and get CBC" files only the CBC, "Dolo 650 … and review after 5 days" only the follow-up, "Inj TT 0.5 ml IM and get CBC" only the injection | `shared/parse/plan-router.ts` (`splitClauses`) | Split at and/aur/comma when the sides are items of different kinds; words that carry on an item stay with it | CH-04 · **Fixed** (`fix/stabilise`) — splitClauses() splits at and/aur/comma when the sides classify as different kinds; words that carry on an item stay with it, a fallback-advice side needs 2+ words, and a nursing order keeps its trailing words. Tests in parse-fixes.test.ts; the judge tour output is unchanged. |
| BUG-115 | P2 | Quick add in Devanagari: the name loses its vowel signs ("सुनीता देवी" → "सनत दव") and gets "टोकन"; the token number becomes the age. The name is not empty, so the LLM is never tried | `shared/parse/quick-add.ts` | Keep \p{M} in names; whole-word matching in any script; Hindi keywords; Indic digits | CH-04 · **Fixed** (`fix/stabilise`) — Names keep their vowel signs; words match in any script (JavaScript's \b only knows ASCII); टोकन/नंबर, साल/वर्ष/उम्र, पुरुष/महिला, मोबाइल and every language's own name are read; Indic digits become ASCII (asciiDigits() moved to shared/parse/numbers.ts); an age said with its unit or label wins over a bare number. Tests in parse-fixes.test.ts. |
| BUG-116 | P3 | The English patient sheet says "for 1 months", "Come back after 1 weeks"; the WhatsApp message, print follow-up, review screen and last-visit summary say "after 1 weeks" (and "after 5 null" with no unit) | `shared/i18n/instructions.ts`, `shared/clinical/share-message.ts`, `src/print/main.ts`, `src/consult/render.ts`, `server/routes/patients.ts` | One helper for "1 day" / "5 days" | CH-04 · **Fixed** (`fix/stabilise`) — amountText() in shared/clinical/readback.ts (singular for 1, the bare number with no unit) is used at every site; the English template singularises its unit words. Tests in shared/clinical/amount.test.ts. Other languages' singular forms need a native speaker's check. |
| BUG-117 | P3 | /print/?doc=patient for an unconfirmed visit stays blank: /ai/instructions answers 409 not_confirmed (BUG-076) and the page code stops | `src/print/main.ts` | Say why on the sheet; hide the button until confirmed | CH-04 · **Fixed** (`fix/stabilise`) — The sheet shows the server's message ("Patient instructions are made from the confirmed note. Confirm the consultation first.") or a load error; the Patient sheet button shows only for a confirmed visit. Checked in Chromium (/tmp/dictora-e2e/print-patient.mjs). |
| BUG-118 | P3 | `auditEdit` sends aiFilled = provenance !== "doctor", so edits of rules, demo and intake items count as AI edits; aiEditRate divides them by live-AI fills only (BUG-081 e) | `src/consult/main.ts` (`editRx`, diagnosis edit, `flagAction`) | aiFilled only for provenance "ai" | CH-04 · **Fixed** (`fix/stabilise`) — All three edit audits send aiFilled only for an item the live AI filled. |
| BUG-119 | P3 | The per-IP limiter counts each request once; a provider 5xx is retried once inside the same request, so that request makes two provider calls | `server/guard.ts`, `server/speech.ts` | Count provider calls, or accept | CH-04 · Won't fix (bounded by design) — The limiter bounds what clients can ask for. The retry happens only after a provider 5xx, at most once, inside SPEECH_TIMEOUT_MS, so provider calls stay under 2× the limit. Documented in docs/integration.md. |
| BUG-120 | P3 | Medicine lines of the native template end with "." in every language, while the Hindi and Bengali sentences around them end with "।" | `shared/i18n/instructions.ts` | A full stop per language | CH-04 · **Fixed** (`fix/stabilise`) — Words.stop: "।" for Hindi and Bengali, "." for the others. Test in shared/i18n/instructions.test.ts. |
| BUG-121 | P2 | Rules-mode Q&A records a denied allergy as an allergen: "koi allergy nahi hai" gives the red chip "Allergy mentioned: koi — add to profile", and "koi" feeds the allergy check | `shared/parse/qa-rules.ts` | Read allergies per clause; skip denied clauses and words that name no allergen | CH-04 · **Fixed** (`fix/stabilise`) — Allergies are read per clause; a clause with no/not/nahi/नहीं is skipped, and words such as koi/kuch/any/mujhe are never an allergen. Test in parse-fixes.test.ts. |
| BUG-122 | P2 | Right after dictating, the first click on a flag button (Remove, Override, "Did you say…?", "Keep as said") does nothing: the box's "Wispr Flow ready" chip is `display: none` when unfocused, so the box shrinks 35 px on blur and the button moves between mousedown and mouseup (the click lands on the row). Likewise, while editing an Rx cell, clicking another cell saves the edit but the re-draw replaces the clicked button, so its editor does not open | `src/styles/components.css` `.dictation .ready`; `src/consult/render.ts` `editInput` | Keep the chip's space (visibility, not display); when an edit ends by focusing another cell, open that cell after saving | CH-04 · **Fixed** (`fix/stabilise`) — the chip is hidden with `visibility`, so focus never changes the box's height, and sits after the hint text (`order: 1`), so the space it keeps is below the hint, not a blank band above it; `editInput` passes the blur's `relatedTarget` and the Rx cell opens the clicked cell (`data-cell`). Checked in Chromium: first click on Override with the box focused opens the dialog; one click on another cell opens its editor |
| BUG-123 | P3 | The native template words a duration of one with the plural unit in Tamil, Telugu and Marathi: "1 மாதங்கள்", "1 వారాలు తర్వాత", "1 महिने" (BUG-116 fixed English only). Meenakshi's paracetamol "for 1 month" shows it on the demo | `shared/i18n/instructions.ts` | A singular unit word per language for a count of one | CH-09.T9 · **Fixed** (`feat/platform`) — `Words.one` holds the singular units (Tamil நாள்/வாரம்/மாதம், Telugu రోజు/వారం/నెల, Marathi दिवस/आठवडा/महिना); `unitWord(lang, unit, n)` picks it for 1, in the medicine lines and the come-back line. Test in shared/i18n/instructions.test.ts. |
| BUG-124 | P1 | Ask the record: "is she on a blood thinner?" matches "Blood urea" in her ABHA kidney report, because "blood" is a bleeding word. The doctor gets a wrong passage instead of "nothing in her record" (C15) | `shared/record/retrieve.ts` (`queryTerms`) | Read "blood thinner" (and khoon patla / खून पतला) as the anticoagulant class before splitting the question into words | CH-10 integration · **Fixed** (`feat/platform`) — `CLASS_PHRASES` turns those phrases into "thinner" (apixaban, warfarin, …) before the words are matched; "any blood in the stool?" still asks about blood. Lab names where blood is the sample ("Blood urea", "blood sugar", "blood count", …) are read without "blood" on both sides, so "any GI bleed history?" no longer lists her urea result. Tests in shared/record/retrieve.test.ts and server/p4share.test.ts. |
| BUG-125 | P1 | The doctor's record-access id (a bearer secret for her shared record) is written to the request log on every `/api/record-access/:id/…` call (hard rule 9) | `server/app.ts` (request log) | Mask it as the share code is (BUG-007) | CH-10 integration · **Fixed** (`feat/platform`) — the path shows `/api/record-access/***/…`; `/claim` stays readable. Test in server/p4share.test.ts. |
| BUG-126 | P2 | Talk to my prescription, Rules mode: "what did the doctor say about my sugar test?" answers "Type 2 diabetes mellitus" twice (two visits) and her kidney report (it says "test"), and misses the HbA1c her doctor ordered | `shared/patient/record-lines.ts` (`RECORD_WORDS`, `searchLines`) | "Sugar" also means the HbA1c and glucose tests; record words count over plain words; the same line from two visits once | CH-12 integration · **Fixed** (`feat/platform`) — `recordTerms()` count double and lines that share only a plain word drop out when a record word matches; identical lines come once, from the newest visit; a test order reads "Your doctor asked for a test: HbA1c" in her language (`p2.say.testOrdered`). Tests in shared/patient/record-lines.test.ts. |
| BUG-127 | P3 | `addDoneVisit` times a past visit at 09:30 + token × 8 min. Visits outside the default hospital take tokens from 501, so such a visit "arrives" 66 h or more after its date: days later, and in the future when it is dated yesterday or the day before (found seeding the knee journey's Banyan Tree visits) | `server/db/seed-helpers.ts` (`addDoneVisit`) | Place the start by the token's place in the day, not its number | CH-16.T2 · **Fixed** (`feat/ch16`) — a past visit starts at 09:30 + (token mod 60) × 8 min, between 09:30 and 17:22 on its own day; tokens below 60 keep their times. Test in server/demo-journey.test.ts. |
| BUG-128 | P2 | In demo mode the doctor pages' header needs about 1,460 px: the "Demo sign-in" select is as wide as its longest option ("Dr Vikram Shetty · Banyan Tree Orthopaedic Hospital", 488 px) and the header never wraps, so at 1280 × 800 and 1024 × 768 the mode badges ("Demo data", "Rules mode", "Browser mic", hard rule 7), the sound and large-text toggles and part of the picker are off screen, behind a sideways scroll. CH-12's Inbox and CH-16's Shared record links add to it (found in the CH-16 smoke test) | `src/styles/components.css` (`.app-header`, `.lang-select`) | Let the header wrap to a second row and cap the pickers' width | CH-16.T10 · **Fixed** (`feat/ch16`) — `.app-header` wraps (`flex-wrap`, a row gap) and a header picker is at most 16rem (the open list still shows full names). Test in e2e/patient-today.spec.ts (the header fits 1280 and 1024 with Dr Vikram signed in). |
| BUG-129 | P3 | `server/demo-journey.test.ts` "a consult that planned no knee replacement moves" fails when run after about 12:35 IST: the moved consult keeps its time of day, so it sorts after the seeded planning visit, and the test expected a fixed order | `server/demo-journey.test.ts` | Compare by kind, not by position | CH-17 · **Fixed** (`feat/platform`) — the test checks each visit by its kind and counts the planning-day tokens by filter. |
| BUG-130 | P2 | P5 (similar patients) and P3 (cover) quoted a recording kept as her words only (zero keys, or a failed summary) as "AI summary of your recording": their copies of the item-label table never passed "summarised" (C9) | `server/similar/features.ts`, `server/cover/pmjay.ts` | Use the one item-label helper | CH-17.T6 · **Fixed** (`9982df9`) — both call `itemLabel()` (`shared/record/item-label.ts`), like every other screen. Test in server/similar.test.ts. |
| BUG-131 | P3 | The doctor's view of a shared record coloured source chips its own way: a patient recording as "info" and an ABHA record as "warn", where every other screen shows "ai" and "info" (C19: one look everywhere) | `src/record/source.ts` (`labelChip`) | Use the one chip table | CH-17 · **Fixed** (`feat/platform`) — `labelChip` reads `LABEL_CHIP` (`src/lib/label-chip.ts`). |
