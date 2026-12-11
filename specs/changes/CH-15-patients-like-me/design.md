---
change: CH-15
title: P5 · Patients like this one — Design
docs-touched: [docs/system.md §3 §4 §4.1 §6 §7 (exact text below)]
---

# CH-15 · P5 · Patients like this one — Design

## Overview

Deterministic, no LLM (zero keys works fully). The pure pipeline lives in `shared/similar/`; the server loads her
record and the hospital's eligible cases, checks her one-time notice, and returns language-neutral codes and
phrase keys that the patient view (her language, spoken) and the doctor panel (English) render with `t()`.

```
her record ─▶ features (R1) ─┐
outcome_case (same hospital, procedure, eligible) ─▶ mask (pool-wide k-check) ─▶ shown % ≥ 80 ─▶ ≥ 5? ─▶ top 8 + summary
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Bands, weights, score | `shared/similar/similarity.ts` | Age/BMI/HbA1c bands, display text, weighted score, `round5` |
| Masking | `shared/similar/masking.ts` | `eligible`, sensitive ICD groups, generalisation ladder, `maskPool` (k-check), `maskCount` |
| Explain | `shared/similar/explain.ts` | "Like you" / "different" phrases from shown fields only; summary phrase; spoken text |
| Her features | `shared/similar/features.ts` | Pure: features + source from profile, confirmed notes, record-item extracts (never medicines) |
| Pipeline | `shared/similar/match.ts` | eligible → mask → shown % → threshold → k → top 8 → summary |
| Shapes | `shared/schemas/similar.ts` | Query, notice body, result (zod) |
| Record loader | `server/similar/features.ts` | Her visible visits, notes, items, planned procedures |
| Service | `server/similar/similar.ts` | Procedure, hospital, notice, pool, audit → `SimilarResult` |
| Doctor panel | `server/similar/panel.ts`, `src/record/panel-similar.ts` | `similarPanel(d, input)`; English panel with a procedure picker |
| Routes | `server/routes/p5-similar.ts` | The two patient routes |
| Data | `server/db/migrations/p5.ts`, `server/db/seed-p5.ts` | Tables; 150 synthetic TKR cases at Banyan Tree and 4 at City District (mulberry32, fixed seed) |
| Strings, view | `shared/i18n/ui/p5.ts`, `src/me/views/similar.ts` | 7 languages; `#/similar` |
| Config | `server/config.ts`, `.env.example` | `P5_PATIENT_VIEW` (`cases` \| `summary`, default `cases`) |

**Weights** (sum 100): diagnosis group 20, age 15, KL 15, sex 10, side 10, diabetes 10, BMI 10, hypertension 5,
HbA1c 5. Equal = 1; her value inside a generalised one = 0.75; adjacent band or grade, or the other single side =
0.5. Score = Σ w·f / Σ w over features known on both sides. Which cases are similar, their %, their order and
their phrases all use only the **shown** (masked) fields, so nothing hidden leaks (picking cases on their exact
fields would let a viewer infer a generalised value from the fact that a case was picked).

**Masking.** Pool = eligible cases at that hospital for that procedure (consented, adult, not sensitive, ≥ 6
months since surgery). Shown combination = age, sex, diagnosis group, side, KL, diabetes, hypertension, BMI,
HbA1c, time bucket. Ladder: exact → drop HbA1c → drop BMI → widen age (18–39/40–59/60+) → right/left → "one side"
→ KL → 0–2/3–4 → time → "6 months+" (1-year progress hidden) → drop comorbidities → hidden. Walking up the
ladder, the cases not yet placed are grouped by what they would show; a group is placed at that level when it,
plus the cases already shown exactly that way, makes ≥ 5. So every shown combination is shown for ≥ 5 cases: a
rare case is never shown in a combination of its own. Counting over the pool, not the query's matches, makes a
case's masking the same for every query and viewer, so repeated queries can't be intersected.

**Hospital for her:** `?hospitalId=`, else the planning visit's hospital if it holds at least 5 eligible cases for
that procedure, else the hospital with the most (counts never leave the server). `hospitals` lists the planning visit's hospital and those with cases
(names only, no counts). **Procedure for her:** only one planned in her notes. **For the doctor:** any curated
procedure (`PROCEDURES`), default the planned one; a guest (no hospital) gets `no_hospital`.

**Notice (C4).** Family may record her spoken answer (as with check-ins); the row keeps who, how, the words heard
and the language. Both audiences need a stored yes (version 1).

**Decisions made inside the brief**
1. "Similar" = shown % (rounded to 5) ≥ 80; at most 8 cases shown: the best of each shown combination before a
   second of any (so the screen shows the different kinds of patients like her, not eight alike), ordered by
   shown %, ties by case id (never shown). The summary counts every similar shown case; hidden ones count nowhere.
2. The doctor panel also waits for her yes: C4 says before her record is matched, by anyone.
3. Doctors never see features from hidden visits or items; her own view uses them (as the ask engine does).
4. A guest doctor (no hospital) gets `no_hospital`: P5 compares within the viewer's hospital only.
5. A patient under 18 gets `excluded`; she is not asked the notice.
6. Dr Ananya's referral "for opinion on knee replacement" counts as planned: the contract says
   `plannedProcedures`, which reads referrals. Its side comes from the knee-OA diagnosis.
7. Summary counts of 1–4 (or a remainder of 1–4) are banded, as the CMS small-cell rule does.
8. Cases less than 6 months after surgery are stored (realistic) but never shown.
9. Phrases are plain descriptions of what the case shows ("age 60+", "right knee", "no diabetes"), listed under
   "Like you" (match ≥ 0.75) or "Different"; a detail unknown on either side is in neither. The KL grade is said
   in digits so every voice reads it.
10. `someHidden` is about the pool (some eligible case at that hospital for that procedure is hidden), so it says
    nothing about her or about any one case.

## API contract

| Method & path | Request (zod) | Response | Errors |
|---|---|---|---|
| `GET /api/me/patients/:pid/similar` | query `SimilarQuery { procedure?: "tkr"\|"thr", hospitalId?: ≤64, lang?: LangCode }` | `SimilarResult` | 401, 403, `400 invalid_query`, `404 not_found` (hospital), `429 rate_limited` (30/min/client) |
| `POST /api/me/patients/:pid/similar/notice` | `P5NoticeInput { answer: yes\|no, method: voice\|tap, heard: ≤500\|null, language }` | `{ ok, answer }` | 401, 403, 400 |
| doctor: `similarPanel(d, PanelInput)` | CH-10 serves `GET /api/record-access/:accessId/similar?procedure=` | `SimilarResult` | — |

`SimilarResult = { status, audience, view: cases|summary, k, procedure: { id, side, from: doctor|record,
sourceText, label } | null, procedures: { id, planned }[], hospital: { id, name, demo, from } | null, hospitals,
notice: { version, answer }, features: { feature, value, phrase, source: { kind: profile|record, label, quote } |
null }[],
summary: { n, measure, count: exact{x}|fewer{k}|most{m}|all|none } | null, cases: { n, similarity, features,
since: 6m|1y|6m+, progress: { at, walking, pain, stairs, daily }[], matches, differs }[], someHidden, labels }`.
`status`: `ok`, `notice_required` (her), `notice_pending` (doctor), `declined`, `no_procedure`, `no_hospital`,
`too_few` (no count), `excluded` (she is under 18). Cases carry no ids (numbered 1..8 per reply), dates, names.

## Data (migration p5 #1)

```sql
CREATE TABLE outcome_case (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospital(id) ON DELETE CASCADE,
  procedure TEXT NOT NULL, dx_group TEXT NOT NULL, age_band TEXT NOT NULL CHECK (age_band IN
  ('0-17','18-29','30-39','40-49','50-59','60-69','70+')), sex TEXT NOT NULL CHECK (sex IN ('F','M','O')),
  side TEXT NOT NULL CHECK (side IN ('right','left','both')), features_json TEXT NOT NULL DEFAULT '{}',
  progress_json TEXT NOT NULL DEFAULT '[]', months_since INTEGER NOT NULL CHECK (months_since >= 0),
  sensitive INTEGER NOT NULL DEFAULT 0, consent INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL);
CREATE INDEX outcome_case_match ON outcome_case(hospital_id, procedure);
CREATE TABLE p5_notice (patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
  version INTEGER NOT NULL, answer TEXT NOT NULL CHECK (answer IN ('yes','no')),
  method TEXT NOT NULL CHECK (method IN ('voice','tap')), heard TEXT, language TEXT NOT NULL,
  by_account TEXT, answered_at TEXT NOT NULL);
```

`features_json` = `{ kl, diabetes, hypertension, bmiBand, hba1cBand }`; `progress_json` = one entry per interval
reached. Never stored: names, dates, doctors, free text, medicines. The seed deletes `demo = 1` rows first.

## UI and states

- **`#/similar`** (her language): demo + de-identified chips; notice card (auto-opens `askYesNo` after a tap,
  else "Hear it and answer"); declined (change answer); no procedure; too few at {hospital}; excluded; ok:
  hospital and procedure (with source label), summary, Play, her compared details with labels, up to 8 cases
  (% similar, same/different, time since surgery, progress table), "some hidden", "medicines never used",
  withdraw. `summary` view: summary only. Every string via a typed `p5.*` key.
  - The notice names the operation and itemises the details compared (age, sex, condition, side, X-ray grade,
    diabetes, blood pressure, BMI, HbA1c), says no names, groups of k or more, no medicines, stop any time
    (p5-privacy-law.md §2: data itemised, purpose, withdrawal). It names no hospital: her answer is per patient.
    For family, a line asks them to read or play it to her first and record her answer.
  - Withdraw is one tap ("Stop comparing my record") with no extra question, as easy as saying yes (DPDP
    s.6(4)); the declined state offers "Change my answer", which asks the notice again.
  - When family reads the app in another language (Karthik in English), "Play in தமிழ்" says the same fixed
    phrases in her language (`speak(text, herLang)`); her own Play uses `ctx.speak`.
  - Play ends with "This is what happened to other patients, not advice for you. Ask your doctor" (C16).
  - Hospital and operation pickers show in `ok` and `too_few` only, and live in the route
    (`#/similar?hospital=&procedure=`); a link she can't use (400/404) toasts and opens the usual one.
  - The demo label shows when the reply says demo or the app runs in demo mode, so it is on every state.
  - The view calls `p(key: P5Key)` (wrapping `ctx.t`), so the compiler checks every `p5.*` key.
    `src/me/strings.test.ts` checks only the core dictionary, so the view writes no literal `t("p5.…")`.
- **Panel** (English): same data, a procedure select, raw-English state lines for doctor-only states.
  - Each case shows every detail masking left (KL grade included), then "Like her" and "Different", time since
    surgery and the progress table. Her compared details sit in a `<details>` with their source labels and
    quotes; "Her medicines are never used."
  - The select lists the curated procedures, the planned one marked "(planned in her notes)"; it shows in `ok`,
    `too_few` and `no_procedure`, and asks again with `?procedure=`. A failed load shows the server's message
    and Retry; with no `accessId` (the stub page) it asks to open a shared record first.
  - Source chips copy `LABEL_CHIP`'s classes (6 lines) so the record page doesn't load the patient app.
- **Labels.** In demo mode the reply says `labels.demo` on every state, for both audiences; otherwise it says it
  when the hospital or the cases are demo.

## Error handling

| Failure | User sees | Recovery |
|---|---|---|
| Offline / 5xx | the app's error text and Retry (`app.ts`) | Retry |
| Unknown hospital or procedure in the URL | `404` / `400` text | Back |
| No sound or no voice | "Tap Play again" / "No voice for this language" | Read the text |
| Corrupt case row | that row is skipped | — |

## Security and privacy

`requireAccess` on both routes; per-client rate limit; audit `p5_query` (patient, hospital, procedure, audience,
status, shown count) and `p5_notice` (answer, method, role) without names or words; no log of her words.
Gap: differencing across many queries is limited only by the rate limit and by starting from a real record.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | bands, `round5`, weights, partial credit, unknowns | `shared/similar/similarity.test.ts` |
| Unit | k = 5 boundary, each ladder step, hide, pool-wide masking, `maskCount`, every exclusion | `shared/similar/masking.test.ts` |
| Unit | phrases only from shown fields; every key in 7 languages; summary variants; Tamil spoken text | `shared/similar/explain.test.ts` |
| Unit | KL / HbA1c / BMI parsing, ICD map, never medicines, side order, sources | `shared/similar/features.test.ts` |
| Unit | pipeline: too few, threshold, top 8, summary | `shared/similar/match.test.ts` |
| API | seed (count, determinism, distributions); notice → ok as Karthik; declined; doctor pending; hidden left out for the doctor; summary view; too few; other hospital and non-consented excluded; no ids/dates/medicines in cases | `server/similar.test.ts` |

## Docs-touched (exact `docs/system.md` additions, for the merge)

- **§3** after the core tables: "`outcome_case` (CH-15): de-identified, opted-in past cases (synthetic in the
  demo): `hospital_id` (cascade), `procedure`, `dx_group` (ICD-10 3-char), `age_band` (10-year, 70+),
  `sex`, `side`, `features_json` (KL, diabetes, hypertension, BMI and HbA1c bands), `progress_json`
  (walking, pain, stairs, daily activities at 2 w, 6 w, 3 m, 1 y), `months_since`, `sensitive`, `consent`,
  `demo`. No names, dates, doctors or free text. `p5_notice` (CH-15): her one-time P5 answer (`version`,
  `answer`, `method`, `heard`, `language`, `by_account`, `answered_at`)." Audit types gain `p5_query`, `p5_notice`.
- **§4** rows: "`GET /api/me/patients/:pid/similar?procedure=&hospitalId=&lang=` → `SimilarResult`
  (`shared/schemas/similar.ts`): needs her stored yes; k ≥ 5; 30/min per client" and "`POST
  /api/me/patients/:pid/similar/notice` `{ answer, method, heard, language }` → `{ ok, answer }`".
  `/api/record-access/:accessId/similar` returns the same shape (CH-10 serves `similarPanel`).
- **§6** row: "`P5_PATIENT_VIEW` | `cases` | `summary` = the patient app shows P5's summary only (ABDM
  'aggregated form', p5-privacy-law.md §3); doctors always see cases".
- **§7** rate-limit table: "P5 similar | `GET /me/patients/:pid/similar` | 30".

## Alternatives considered

- Masking within the query's matches: stricter per reply, but query-dependent, so replies could be intersected.
- Counting k over the whole pool at each level: fewer cases hidden, but a rare case could be shown in a
  combination of its own (one that generalises a big group's), which singles it out.
- Picking similar cases on exact fields and showing masked ones: truer scores, but the pick leaks.
- One global generalisation level for all shown cases: simpler, but one rare case blurs everyone.
- Server-rendered sentences: simpler client, but Play and the screen would need two renderings; keys keep one.
