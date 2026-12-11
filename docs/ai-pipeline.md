---
title: AI pipeline
purpose: How raw speech text becomes a structured, safe consultation note — LLM stages, JSON contracts, enrichment, rule-based fallbacks, patient-language output and i18n data.
read-when: Building server/ai/*, shared/parse/*, shared/formulary.ts, shared/i18n/*, or changing a runtime prompt.
owns: stage contracts, LLM output schemas, enrichment rules, missing-field rules, rules-parser grammar, formulary/LASA seed, i18n strings for consent/yes-no/instructions
---

# AI pipeline

## 1. Shape of the pipeline

```
text (cloud STT / Wispr Flow / Web Speech / typed / scripted)
  │
  ├─► live mode only: rules parser in the browser (shared/parse/*) ── instant draft,
  │     provenance "rules"; the server's result replaces exactly these drafts
  │
  └─► POST /api/ai/structure → stage runner (server/ai/stage-runner.ts)
        scripted flag or LLM_MODE=scripted → demo fixture (Q&A only, when the text is the
                          demo conversation from shared/demo/script.ts)
        mode = live     → Gemini, system prompt = prompts/runtime/_common.md + <stage>.md;
                          user text through promptText() (server/ai/prompt-input.ts)
        otherwise       → rules parser (also when there is no fixture or Gemini fails)
        │
        ▼ zod-validate LLM output (Llm<Stage>)
        ▼ guard, every mode (shared/clinical/verify.ts): drop items whose sourceText was not
        │         said; null Rx numbers and vitals that were not said
        ▼ normalise + enrich (shared/clinical/enrich.ts): formulary match, LASA, allergy,
        │         missing fields, frequency ↔ 1-0-1 pattern, unit normalisation, duplicate check
        ▼ add ids + provenance → StagePatch → { patch, mode, warnings, latencyMs }
```

The browser works out the flags again when it applies a patch, and the server again on
confirm. `mode` is `live` only when Gemini answered and `scripted` only when a fixture
answered; anything else came from the rules and says "Rules mode".

The **guard** is the "never invent" enforcement. An item is kept only if its `sourceText`
was said as one stretch: the whole quote is in the input, or it shares a run of at least
3 words with it (the whole quote, if shorter), **and** at least 80% of its words are in the
input. Words are compared after Unicode normalising, with Indic vowel signs kept, digits of
any script and number words read as numbers, and speaker tags and `[English: …]` lines
ignored. Rx values (strength's leading number, dose, duration) and vitals that were not
said are set to null. Each change becomes a warning in the toast: "Dropped N item(s) not
found in what was said", "<drug>: couldn't find <field> <value> in what was said — check",
"Vitals: couldn't find <label> in what was said — check". The server logs
`grounding_changed` with counts and field names only.

**promptText.** Text from the user or the note goes into the prompt through `promptText()`:
a `<` that could open or close a tag (also the full-width `＜` and small `﹤`) becomes `‹`, so
dictated words can never change the prompt's tags. Scripted matching and grounding use
the raw text.

## 2. Stages

| Stage | Input | Prompt file | Output (LLM) | Latency target |
|---|---|---|---|---|
| `quick_add` (`POST /api/ai/quick-add`, not a `/ai/structure` stage) | "Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi" | `quick-add.md` | `{tokenNo, name, ageYears, sex, phone, abha, language}` | **Rules first**, always. The LLM runs only in live mode and only when the rules found no name. Its answer may only fill fields the rules left empty, and only with what was said (`server/ai/quick-add.ts`: the name's words, the token and age numbers, a sex word, 10 or 14 digits, a language name or alias); other fields are dropped and logged as `quick_add_ungrounded` (field names only). `mode` is `live` only if an LLM field was used |
| `qa` | transcript segments (speaker if known, lang), each followed by an `[English: …]` line from the speech service + patient language | `qa.md` | `{chiefComplaint, items:[{question, answer, originalText, originalLang, speakerInferred, sourceText, lowConfidenceTerms[]}], turns:[{speaker, english, original, originalLang, sourceText}], mentioned:{allergies[], currentMeds[], chronic[]}}` | < 6 s for 2 min of talk |
| `findings` | Diagnosis-tab dictation | `findings.md` | `{vitals:{…}, exam:[{system, finding, sourceText}], notes}` | < 3 s |
| `diagnosis` | Diagnosis-tab dictation (same text) | `diagnosis.md` | `{items:[{text, kind, sourceText}]}` | < 3 s |
| `plan` | Plan-tab or Prescription-tab dictation (medicines are shown in Prescription) | `plan.md` | `{rx:[…], investigations:[…], nursing:[…], advice:[…], followUp, referral}` | < 4 s |
| `instructions` | **confirmed structured Rx + advice + follow-up** (never the transcript) + language | `instructions.md` | `{text}` in patient language | < 5 s, cached |
| `edit` (Tier 2) | current note JSON + instruction | `edit.md` | `{ops:[JSON Patch], summary}` | < 4 s |
| `intake` (Tier 2) | 5 kiosk answers | `intake.md` | same as `qa` | < 5 s |

`edit` and `intake` are not built: their prompt files exist, but no route uses them.

**Budgets** (`server/ai/llm.ts`): the first model gets 4 s (Q&A 6 s, instructions 5 s) and
each fallback 3 s, all inside `LLM_TIMEOUT_MS` and the route's deadline
([integration.md](integration.md) §3, [system.md](system.md) §7). The latency targets above
are goals, not limits.

**QA turns.** `turns` is the conversation rewritten as Doctor / Patient turns in English,
each with the original words. Speech-to-text has no speaker labels, so the LLM infers the
speaker (the Auto/Doctor/Patient toggle still lets the doctor force one). Grounding drops
any turn whose `sourceText` is not in the transcript. Turns become
`ConsultationNote.conversation[]` ([system.md](system.md) §3.1). Rules mode builds turns
too (`shared/parse/qa-rules.ts`).

**Diagnosis tab = two stages.** The Diagnosis tab has one dictation box for findings and
diagnosis. Its text is sent to `findings` and `diagnosis` **in parallel**; each prompt
tells the model to ignore the other stage's content. Rules mode first splits the text by
sentence with `splitFindingsAndDiagnosis` (`shared/parse/diagnose-split.ts`; decimals
such as "101.4" are not split).

LLM call (server only, `server/ai/llm.ts`; provider facts in [integration.md](integration.md) §3):

```ts
// POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
{
  systemInstruction: { parts: [{ text: prompts.common + "\n\n" + prompts[stage] }] },
  contents: [{ role: "user", parts: [{ text: renderInput(stage, text, patient, note) }] }],
  generationConfig: {
    temperature: 0,
    responseMimeType: "application/json",
    responseJsonSchema: geminiSchema(LlmOutput[stage]),   // z.toJSONSchema(...)
    thinkingConfig: { thinkingLevel: cfg.LLM_THINKING },   // default "low"
  },
}
// try LLM_MODEL, then each of LLM_FALLBACK_MODELS (budgets above, ≤ LLM_TIMEOUT_MS total)
// output → zod safeParse; no valid output from any model → rulesFor(stage, text)
```

Put stable text first (system prompt) so prompt caching can apply. `renderInput` puts every
piece of user or note text through `promptText()` and sends:

| Stage | Tags |
|---|---|
| `qa` | `<patient_language>`, `<existing_qa>` (questions already recorded), `<transcript>` |
| `plan` | `<formulary_hits>` (spoken name, generic, forms, usual strengths of each drug found in the text), `<existing_rx>` (generic + strength), `<dictation>` |
| `findings`, `diagnosis` | `<dictation>` only |

## 3. LLM output schemas (`shared/schemas/llm.ts`)

Use **nullable** fields, never optional-with-defaults, so the model must say `null`
when something was not said. Every item has `sourceText` = the exact words it came from.

```ts
export const LlmRx = z.object({
  sourceText: z.string(), drugSpoken: z.string(), generic: z.string().nullable(), brand: z.string().nullable(),
  form: RxForm.nullable(), strength: z.string().nullable(), dose: z.string().nullable(),
  frequency: RxFrequency.nullable(), pattern: z.string().nullable(), timing: RxTiming.nullable(),
  route: RxRoute.nullable(), durationValue: z.number().nullable(), durationUnit: DurationUnit.nullable(),
  instructions: z.string().nullable(),
});
export const LlmPlan = z.object({
  rx: z.array(LlmRx),
  investigations: z.array(z.object({ sourceText: z.string(), name: z.string(), category: InvCategory, specifics: z.string().nullable(), urgency: z.enum(["routine","urgent"]) })),
  nursing: z.array(z.object({ sourceText: z.string(), type: NursingType, details: z.string(), drug: z.string().nullable(), dose: z.string().nullable(), route: z.string().nullable(), when: z.string().nullable() })),
  advice: z.array(z.object({ sourceText: z.string(), text: z.string() })),
  followUp: z.object({ sourceText: z.string(), afterValue: z.number().nullable(), afterUnit: DurationUnit.nullable(), condition: z.string().nullable() }).nullable(),
  referral: z.object({ sourceText: z.string(), to: z.string(), reason: z.string().nullable() }).nullable(),
});
```

(Other stage schemas mirror [system.md](system.md) §3.1 without `id`, `provenance`, `flags`.)

## 4. Enrichment rules (pure code, `shared/clinical/enrich.ts`, `allergy.ts`, `match.ts`)

| Rule | Logic | Flag |
|---|---|---|
| Formulary match | Normalise `drugSpoken` (lower, strip "tab/cap/syp/inj", digits) → exact match on generic or brand → else Jaro-Winkler ≥ 0.88 → else none | none → amber `not_in_formulary` "Not in our list — confirm the name or keep as said". **Blocks confirm** (BUG-073) until the name is changed to a listed drug ("Did you say X?" chip, shown when the best guess scores ≥ 0.8, or an edit) or kept with "Keep as said" (an override) |
| Brand → generic | If matched a brand, set `generic` from formulary; keep `brand` | — |
| Sound-alike (LASA) | If the matched drug is in a LASA pair (§9) | amber `sound_alike` "Sounds like X — confirm" with buttons "Yes, <drug>" and "Change to X" |
| Strength unit | Bare number after drug → add formulary default unit (`650` → `650 mg`). If number not in the formulary's strengths list → amber `low_confidence` "Unusual strength — check" | |
| Teen/ty numbers | Strength or dose that is 13–19 or 30/40/50/60/70/80/90 and came from speech | read-back spells digits ("one five — fifteen") |
| Frequency ↔ pattern | Fill whichever is missing: OD↔1-0-0, BD↔1-0-1, TDS↔1-1-1, QID↔1-1-1-1, HS↔0-0-1. Pattern "0-1-0" → frequency `OTHER` "afternoon" | |
| Missing fields | See §5 | amber `missing_field` with message "Dose not mentioned" / "Frequency not mentioned" / "Duration not mentioned", buttons "Add" and "As directed" |
| Allergy | Every row, in the list or not, against the recorded allergies **and** the ones mentioned in today's conversation (negations such as "none", "koi nahi" and words under 3 letters are ignored). A hit is the same name, a class match (penicillin, cephalosporin, sulfonamide, fluoroquinolone, NSAID, or the formulary class as a whole word), or a similar name (Jaro-Winkler ≥ 0.9) | **red** `allergy` "Patient allergic to penicillin (Amoxicillin is a penicillin)" or "Allergy to … mentioned today (…)" — blocks confirm until removed or overridden with a reason of ≥ 3 characters |
| Duplicate | Same formulary drug already in Rx. Rare: a dictated medicine that is already in the Rx updates that row instead of adding one (`applyPatch`: the fields said replace the old ones, the row needs a new read-back, toast "Updated the existing medicine row"). That is how a fix by voice works | amber `duplicate` "Same medicine appears twice" |
| Route default | Form tablet/capsule/syrup → `oral` if null (this is formatting, not prescribing) | — |

**Overrides.** "As directed", "Keep as said" or an allergy override adds an `Override` to the
row with the flag's `key` (kind, field, drug, allergen). It silences only that exact flag;
the key names the drug, so an override never carries over to another drug (changing the
drug with a flag chip also clears the row's overrides). An old override with no key still
silences an amber flag, never an allergy.

**Which flags block confirm** (`shared/clinical/gates.ts`): `missing_field`, `allergy` and
`not_in_formulary` on a row, a row not read back yet, and an empty note. `sound_alike`,
`duplicate`, `low_confidence` and `untranslated` are warnings only. Gate list:
[concept.md](concept.md) §5.

## 5. Missing-field rules

| Rx kind | dose | frequency | duration |
|---|---|---|---|
| Regular (OD, BD, TDS, QID, HS, Qnh, weekly; any form not listed below) | required | required | required |
| `SOS` | required | required (= SOS) | not required |
| `STAT` / single dose | required | required (= STAT) | not required |
| Topical (cream, ointment, gel, drops, gargle) | not required ("apply thin layer" ok) | required | required |
| Inhaler | required (puffs) | required | required |

Investigations, nursing orders, advice: never flagged for missing fields.

## 6. Rules parser grammar (`shared/parse/*`) — the non-AI fallback

These must work alone (Rules mode) well enough for the demo script and common dictation.

**Number words** → digits: English (one…twenty, thirty…ninety, hundred, "one forty" = 140,
"hundred and two point four" = 102.4, "half" = 0.5) and Hindi (ek, do, teen, char, paanch,
chhe, saat, aath, nau, das, pandrah, bees, tees, pachaas, sau, aadha = 0.5, dedh = 1.5, dhai = 2.5).
Punctuation ends a number: "point two, one forty by ninety" keeps the BP. Digits of any
script are read as 0–9 ("१२", "೧೨" → 12).

**Vitals** (case-insensitive):

| Field | Patterns |
|---|---|
| BP | `(bp\|blood pressure)\s*(\d{2,3})\s*(/\|by\|over)\s*(\d{2,3})` |
| Pulse | `(pulse\|pr\|heart rate\|hr)\s*(\d{2,3})` |
| Temp | `(temp\|temperature\|fever)\s*(\d{2,3}(\.\d)?)\s*(f\|c\|degree)?` → ≥ 50 means °F else °C |
| SpO2 | `(spo2\|sp o2\|saturation\|sats?\|oxygen)\s*(\d{2,3})` |
| RR | `(rr\|resp(iratory)? rate)\s*(\d{1,2})` |
| Weight | `(weight\|wt)\s*(\d{1,3}(\.\d)?)\s*(kg\|kilo)?` |
| Sugar | `(rbs\|grbs\|sugar\|fbs\|ppbs)\s*(\d{2,3})` → type from keyword |

Exam findings: split remaining text on `,` `.` `and`; map leading words to a system
(throat/pharynx/tonsil → Throat; chest/lungs/air entry/crepts/wheeze → Chest;
heart/S1 S2/murmur → CVS; abdomen/tenderness/liver/spleen → Abdomen; etc.).

**Rx line** (one clause):

```
[form word] <drug words> [strength] [dose] [frequency] [timing] [route] [duration] [instructions]
```

| Part | Recognised |
|---|---|
| form | tab, tablet, goli, cap, capsule, syp, syrup, susp, inj, injection, drops, oint, ointment, cream, gel, inhaler, puffs, rotacap, sachet, gargle, mouthwash |
| strength | `\d+(\.\d+)?\s*(mg\|mcg\|g\|ml\|iu\|units\|%)?` right after the drug. A number followed by a dose, time or count word ("10 din", "1 goli") is not a strength |
| dose | one/1/half/½/two tablet(s)/tab/cap/goli; `\d+ ?ml`; `\d+ puffs?`; `\d+ drops?`; sachet; teaspoon/tsp. "1 and a half" = 1½; Hindi dedh = 1½, dhai = 2½, aadha/aadhi = ½ |
| frequency | see table below |
| timing | after food/meals/eating, after breakfast/lunch/dinner/supper, A/F, PC, khane/khana/nashte/lunch/dinner ke baad → after_food; before food/meals, before lunch/dinner/supper, B/F, AC, khane/khana/lunch/dinner se pehle → before_food; empty stomach, khali pet, before breakfast, nashte se pehle → empty_stomach; with food/meals → with_food; at night, bedtime, HS, sone se pehle → bedtime |
| duration | `for (\d+\|words) (day\|days\|week\|weeks\|month\|months)`; `x \d+ d`; Hindi `\d+ din`, `hafte`, `mahine`. "N din mein", "a day" and "per day" say how often, not how long; "… baad" / "later" is not a duration |
| interval | every N days, har N din, N din mein ek baar, alternate days, din chhod ke → no daily frequency is set |

| Spoken | frequency | pattern |
|---|---|---|
| once daily, once a day, OD, daily, once, every morning, in the morning, ek baar | OD | 1-0-0 |
| roz, rozana, har din, din mein ek | OD | — (says how often, not when) |
| twice, two times, BD, BID, do baar, morning and night/evening, "one zero one" | BD | 1-0-1 |
| thrice, three times, TDS, TID, teen baar, "one one one" | TDS | 1-1-1 |
| four times, chaar baar, QID | QID | 1-1-1-1 |
| at night, night, bedtime, HS, raat, sone se pehle; once a day at night | HS | 0-0-1 |
| when needed, as needed, if needed, if required, SOS, PRN, if fever, if pain, zaroorat | SOS | — |
| stat, immediately, right now, abhi (not "abhi se") | STAT | — |
| every 6 hours / 8 hours / 4 hours | Q6H / Q8H / Q4H | — |
| weekly, once a week, hafte mein ek baar | WEEKLY | — |

**Times of day and meals.** Morning = subah, morning, breakfast, nashta; noon = dopahar,
afternoon, lunch; evening/night = shaam, raat, sone se pehle, evening, night, bedtime,
dinner, supper. All three said, in any order → TDS 1-1-1. Two said → BD with their pattern
(morning + night 1-0-1, morning + noon 1-1-0, noon + night 0-1-1), so "subah aur raat" and
"after breakfast and dinner" are never once a day. One said → that dose only: subah or
breakfast OD 1-0-0, dopahar or lunch OD 0-1-0, shaam, dinner or supper OD 0-0-1, raat or
sone se pehle HS 0-0-1.

**Plan router** clause split (`shared/parse/plan-router.ts`): split on sentence ends and on
" then ", "; ", and before a form word or a known drug name. Then:

- A clause with two items of different kinds joined by "and", "aur" or a comma is split
  in two ("Dolo 650 SOS and get CBC", "Get CBC and review after 5 days"). Words that carry
  on an item stay with it ("… and earlier if fever", "… and at night";
  `shared/parse/carries-on.ts`).
- A medicine the formulary does not know, after "and" / "aur" / a comma, starts its own
  clause ("… and Vitamin D 60000 weekly").
- "Stop Pan 40" or "Pan 40 band karo" stops a medicine: advice, never a new prescription.
- A form word alone ("stop all tablets", "ice cream") is not a medicine.
- A clause read as a medicine always gives an Rx row, even when the parser can read only
  the name. The row keeps the spoken name and nothing guessed; enrich then adds the
  missing-field and not-in-formulary flags, so it is read back and checked.
- Advice that starts with avoid / no / don't / stop / limit / reduce / kam / mat / parhez
  stays one item ("Avoid oily food and cold drinks").

Classify each clause with the signals in [voice-flows.md](voice-flows.md) §6.

**Q&A in Rules mode** (`shared/parse/qa-rules.ts`, no LLM; BUG-009, BUG-010, BUG-121):

- Input lines are `speaker (lang): text`; an `[English: …]` line gives the line above its
  English. Lines that start with the wake word are dropped. The English is used when the
  speech service gave it, else the words as said.
- A line is a question when the doctor said it, or when the speaker is unknown and the
  line (or its English) asks: it ends with "?", starts with a question word (since, how,
  what, when, any, do you, have you… and romanised Kannada, Tamil, Telugu, Bengali and
  Marathi openers; a filler such as "ok", "achha" or "haan" may come first), or holds an
  Indian-language question word anywhere (kab, kya, kitne, kaun, क्या, कब, ಏನು, என்ன,
  ఎప్పుడు, কখন, काय…). "koi nahi" (none) is an answer, not a question.
- A question opens an item and the patient lines after it are its answer. With no question
  asked, each patient line is its own item ("(patient said)").
- Clauses split on punctuation (including "।") and on and / but / aur / lekin / magar
  (और / लेकिन / मगर). A clause with a negation (no, not, never, none, nahi, नहीं…) is
  left out of what follows.
- Chief complaint: the first patient clause that names a symptom (English, Hinglish or
  Hindi words), tidied ("I have had fever for three days" → "Fever for three days").
- Mentioned: current medicines = formulary names in the patient's clauses; chronic
  conditions = diabetes, hypertension, thyroid disorder, asthma by keyword; allergies =
  "<word> (se) allergy / allergic" or "allergic to <word>", per clause, where the word has
  3+ letters and is not a filler (koi, kuch, any, mujhe…). So "koi allergy nahi hai" is
  not an allergy.
- An answer that stayed in a non-English language (no English from the speech service)
  gets the amber flag "Not translated (Rules mode)". English answers never get it.

**Quick add** (`shared/parse/quick-add.ts`; English or Devanagari, e.g. "टोकन 15, सुनीता
देवी, 42 साल, महिला"): token `(token|टोकन) (number|no|#|नंबर)? \d{1,4}`; name = the first
run of up to 4 words that are not numbers or label words; age = a number with its unit (years, yrs, saal, साल, वर्ष,
बरस) or label (age, umar, उम्र, आयु) wins over a bare number; sex = male, man, boy, purush,
aadmi, ladka, m, पुरुष, आदमी, लड़का, मर्द → M; female, woman, girl, lady, mahila, aurat,
ladki, f, महिला, औरत, लड़की, स्त्री → F; other, transgender, अन्य → O; phone = 10 digits
(spoken digits joined); ABHA = 14 digits; language = its English or native name, or
hinglish / bhojpuri / हिंदी (Hindi) and bangla (Bengali) → BCP-47. Digits in any script
count. Words match with Unicode-aware word edges, so Hindi vowel signs stay in names
("सुनीता देवी", not "सनत दव"; BUG-115).

Required unit tests (input → expected) — the table in [voice-flows.md](voice-flows.md) §12
plus:

| Input | Expected |
|---|---|
| "Syrup Ascoril 5 ml three times a day for 5 days" | form syrup, ASCORIL (brand), dose 5 ml, TDS 1-1-1, 5 days |
| "Tab Dolo 650 SOS for fever" | PARACETAMOL (brand Dolo) 650 mg, dose null → flag dose; SOS; no duration flag |
| "Azithromycin 500 OD x 3 days" | 500 mg, OD 1-0-0, 3 days, dose null → flag dose |
| "Montair LC one tablet at night for 10 days" | MONTELUKAST + LEVOCETIRIZINE (brand Montair LC), 1 tablet, HS 0-0-1, 10 days |
| "Pantop 40 khali pet ek baar saat din" | PANTOPRAZOLE 40 mg, OD, empty_stomach, 7 days, dose null → flag |
| "Inhaler Asthalin 2 puffs SOS" | SALBUTAMOL inhaler, 2 puffs, SOS |
| "Betadine gargles three times a day" | advice? **No** → rx (form gargle), TDS, duration missing → flag |
| "temp hundred and one point four" | 101.4 °F |

## 7. Patient instructions (patient language)

Layers, so the spoken text is always faithful to the prescription (`server/ai/instructions.ts`).
Instructions are made from the **confirmed** note only: before confirm the routes answer
`409 not_confirmed`. Once made, each language's text is cached in the note.

### 7.1 Template layer (pure code, always available)

`shared/i18n/instructions.ts` builds one line per medicine from structured fields using
the word table in §8: `"PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक।"`.
It starts with a greeting, adds the advice (from a small phrasebook, else as written) and
the follow-up, and ends with the doctor's name.
A medicine's line ends with "।" in Hindi and Bengali, "." in the other languages (BUG-120).
English unit words are singular for 1: "for 1 day", "Come back after 1 week" (BUG-116). The
other languages' singular forms still need a native speaker's check.

### 7.2 LLM layer (Gemini, nicer language)

The `instructions` stage turns the *confirmed structured Rx + advice + follow-up* into
short, warm, plain sentences in the patient's language. The input is the patient's first
name, the doctor's name and the plan as JSON, each through `promptText()`. A follow-up or
duration with no value is left out ("5 days", "5" when the unit is missing, never "null
null"). Rules: drug names stay in Latin CAPITALS, all numbers as digits, no new advice, no
medical explanations.

### 7.3 Faithfulness check (pure code, `shared/clinical/faithful.ts`)

Every machine-written text (the LLM's, or the speech service's translation) must pass:

- Every confirmed medicine is named. The text is cut into lines (into sentences when it is
  one line), and a piece starts where a medicine is named.
- On that medicine's own piece: its dose numbers, its duration, and its times of day from
  the 3-part pattern (bedtime counts as night; SOS and STAT need none). No time of day the
  pattern does not have.
- Numbers: a medicine's piece may hold only that medicine's numbers (the times-per-day
  count included). Other lines may hold any number in the plan (follow-up and advice
  included), and no other.
- Digits of any script and number words count as numbers, as in the grounding guard.

A text that fails is not used: the next layer is tried and `instructions_unfaithful` is
logged with the number of problems.

### 7.4 Order

Gemini rewrite (live mode) → else, when there is a speech key and the language is not
English, the speech service's **translation of the English template** (must also pass the
faithfulness check) → else the hand-written native template. The route returns which one
it used (`mode`: `live`, `translated`, `template`, or `cached`).

Speak with `speak(text, lang, { rate: 0.9 })` (cloud voice for the patient's language, browser voice as fallback; the take-home page uses 0.85). Show the text in large type (24 px+) with a
play button. The take-home page shows the same text + Play. When the browser blocks the
sound, the page says so and asks for a tap on Play again.

## 8. i18n data (needs native-speaker review before the demo)

### 8.1 Consent text (`shared/i18n/languages.ts`, `CONSENT_TEXT`)

| Lang | Text |
|---|---|
| hi-IN | नमस्ते। डॉक्टर आपकी बातचीत लिखने के लिए Dictora का उपयोग करेंगे। आवाज़ सेव नहीं होगी, सिर्फ़ लिखा हुआ रिकॉर्ड रहेगा। क्या आप सहमत हैं? हाँ या नहीं बोलिए। |
| kn-IN | ನಮಸ್ಕಾರ. ನಿಮ್ಮ ಮಾತುಕತೆಯನ್ನು ಬರೆಯಲು ವೈದ್ಯರು Dictora ಬಳಸುತ್ತಾರೆ. ಧ್ವನಿಯನ್ನು ಉಳಿಸುವುದಿಲ್ಲ, ಬರೆದ ದಾಖಲೆ ಮಾತ್ರ ಇರುತ್ತದೆ. ನೀವು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ. |
| ta-IN | வணக்கம். உங்கள் உரையாடலை எழுத மருத்துவர் Dictora-ஐப் பயன்படுத்துவார். குரல் சேமிக்கப்படாது, எழுதிய பதிவு மட்டுமே இருக்கும். நீங்கள் சம்மதிக்கிறீர்களா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள். |
| te-IN | నమస్కారం. మీ సంభాషణను రాయడానికి డాక్టర్ Dictora ని ఉపయోగిస్తారు. మీ గొంతు సేవ్ చేయబడదు, రాసిన రికార్డు మాత్రమే ఉంటుంది. మీరు అంగీకరిస్తారా? అవును లేదా కాదు అని చెప్పండి. |
| bn-IN | নমস্কার। আপনার কথোপকথন লেখার জন্য ডাক্তার Dictora ব্যবহার করবেন। আপনার কণ্ঠস্বর সংরক্ষণ করা হবে না, শুধু লেখা রেকর্ড থাকবে। আপনি কি রাজি? হ্যাঁ বা না বলুন। |
| mr-IN | नमस्कार. तुमचे बोलणे लिहिण्यासाठी डॉक्टर Dictora वापरतील. आवाज जतन केला जाणार नाही, फक्त लिहिलेली नोंद राहील. तुम्ही सहमत आहात का? हो किंवा नाही सांगा. |
| en-IN | Hello. The doctor will use Dictora to write down your conversation. Your voice is not saved, only the written record. Do you agree? Please say yes or no. |

### 8.2 Yes / no words (`shared/parse/commands.ts`, `parseYesNo`; native script and Latin)

All words are checked whatever the patient's language.

| Lang | Yes | No |
|---|---|---|
| hi | हाँ, हां, haan, han, ha, haa, sahi, theek hai, thik hai, sahi hai, ठीक है, सही है | नहीं, नही, ना, गलत, nahi, nahin, na, galat |
| kn | ಹೌದು, houdu, howdu, ಸರಿ, sari | ಇಲ್ಲ, illa |
| ta | ஆமா, ஆமாம், aama, aamam, சரி | இல்லை, illai |
| te | అవును, avunu, సరే, sare | కాదు, kaadu, లేదు, ledu |
| bn | হ্যাঁ, hyan | না |
| mr | हो, होय, ho, hoy, बरोबर, barobar | नाही, nako |
| en | yes, yeah, yep, ok, okay, correct, right, agree, confirmed | no, nope, wrong, change |

How an answer is read (`parseYesNo`):

- The whole answer counts, not its first word. Punctuation, including "।", is ignored.
- A no anywhere wins over politeness: "ji nahi" and "जी नहीं" are **no**.
- "theek nahi", "sahi nahi", "ok no": a no right after theek / thik / sahi / ठीक / सही /
  ok / okay / correct / right makes the whole answer a no.
- "na" is a no only as the whole answer or its first word; elsewhere it is a tag ("haan na"
  is a yes).
- Politeness words (ji, jee, जी, please, sir, madam, doctor) never decide an answer. An
  answer made only of them, such as "ji" on its own, is a polite **yes**.
- Both a yes and a no ("haan… nahi"), or neither → unclear: nothing is decided. What the
  screen does then: [voice-flows.md](voice-flows.md) §7 (read-back) and §8 (consent).
- "repeat", "say again", "phir se", "dobara" → repeat the question.

### 8.3 Instruction words (`shared/i18n/instructions.ts`)

| Key | hi | kn | ta | te | bn | mr |
|---|---|---|---|---|---|---|
| morning | सुबह | ಬೆಳಿಗ್ಗೆ | காலை | ఉదయం | সকালে | सकाळी |
| afternoon | दोपहर | ಮಧ್ಯಾಹ್ನ | மதியம் | మధ్యాహ్నం | দুপুরে | दुपारी |
| night | रात | ರಾತ್ರಿ | இரவு | రాత్రి | রাতে | रात्री |
| after_food | खाने के बाद | ಊಟದ ನಂತರ | சாப்பிட்ட பிறகு | భోజనం తర్వాత | খাবারের পরে | जेवणानंतर |
| before_food | खाने से पहले | ಊಟದ ಮೊದಲು | சாப்பிடுவதற்கு முன் | భోజనానికి ముందు | খাবারের আগে | जेवणापूर्वी |
| empty_stomach | खाली पेट | ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ | வெறும் வயிற்றில் | ఖాళీ కడుపుతో | খালি পেটে | उपाशीपोटी |
| when_needed | ज़रूरत होने पर | ಅಗತ್ಯವಿದ್ದಾಗ | தேவைப்படும்போது | అవసరమైనప్పుడు | প্রয়োজনে | गरज असल्यास |
| days | दिन | ದಿನ | நாட்கள் | రోజులు | দিন | दिवस |
| tablet | गोली | ಮಾತ್ರೆ | மாத்திரை | మాత్ర | ট্যাবলেট | गोळी |
| come_back_after | फिर से दिखाने आएँ | ಮತ್ತೆ ತೋರಿಸಲು ಬನ್ನಿ | மீண்டும் காட்ட வாருங்கள் | మళ్ళీ చూపించుకోవడానికి రండి | আবার দেখাতে আসুন | पुन्हा दाखवायला या |

## 9. Formulary and LASA seed (`shared/clinical/formulary.ts`)

Shape: `{ id, generic, brands[], class, forms[], strengths[], defaultUnit }`. The list has
78 drugs today (goal: ~150 common Indian OPD drugs). It includes at least these:

| Generic | Common Indian brands | Class | Strengths |
|---|---|---|---|
| Paracetamol | Dolo, Crocin, Calpol | analgesic | 500, 650 mg; 125/250 mg/5 ml |
| Ibuprofen + Paracetamol | Combiflam | NSAID | 400+325 mg |
| Diclofenac | Voveran | NSAID | 50 mg; 75 mg inj |
| Aceclofenac | Zerodol | NSAID | 100 mg |
| Pantoprazole | Pan, Pantocid, Pantop | PPI | 40 mg |
| Omeprazole | Omez | PPI | 20 mg |
| Domperidone | Domstal | antiemetic | 10 mg |
| Ondansetron | Ondem, Emeset | antiemetic | 4, 8 mg |
| Dicyclomine | Cyclopam | antispasmodic | 10, 20 mg |
| Cetirizine | Okacet, Cetzine | antihistamine | 10 mg |
| Levocetirizine | Levocet, Xyzal | antihistamine | 5 mg |
| Fexofenadine | Allegra | antihistamine | 120, 180 mg |
| Montelukast + Levocetirizine | Montair LC, Montek LC | antihistamine | 10+5 mg |
| Amoxicillin | Mox, Novamox | penicillin | 250, 500 mg |
| Amoxicillin + Clavulanate | Augmentin, Moxclav | penicillin | 625 mg |
| Azithromycin | Azee, Azithral | macrolide | 250, 500 mg |
| Cefixime | Taxim-O, Zifi | cephalosporin | 200 mg |
| Ciprofloxacin | Ciplox | fluoroquinolone | 250, 500 mg |
| Ofloxacin + Ornidazole | O2, Oflox-OZ | fluoroquinolone | 200+500 mg |
| Metronidazole | Metrogyl, Flagyl | nitroimidazole | 200, 400 mg |
| Doxycycline | Doxt, Doxy-1 | tetracycline | 100 mg |
| Albendazole | Zentel | anthelmintic | 400 mg |
| Metformin | Glycomet | biguanide | 500, 850, 1000 mg |
| Glimepiride | Amaryl, Glimy | sulfonylurea | 1, 2 mg |
| Amlodipine | Amlong, Stamlo | CCB | 5, 10 mg |
| Telmisartan | Telma | ARB | 20, 40, 80 mg |
| Losartan | Losar, Repace | ARB | 25, 50 mg |
| Metoprolol | Met XL, Metolar | beta blocker | 25, 50 mg |
| Atorvastatin | Atorva, Lipvas | statin | 10, 20, 40 mg |
| Aspirin | Ecosprin | antiplatelet | 75, 150 mg |
| Clopidogrel | Clopilet, Plavix | antiplatelet | 75 mg |
| Levothyroxine | Thyronorm, Eltroxin | thyroid | 25, 50, 75, 100 mcg |
| Salbutamol | Asthalin | bronchodilator | 100 mcg/puff inhaler; 2, 4 mg |
| Levosalbutamol | Levolin | bronchodilator | inhaler, respules |
| Budesonide | Budecort | steroid inhaler | 100, 200 mcg |
| Prednisolone | Wysolone, Omnacortil | steroid | 5, 10, 20 mg |
| Dexamethasone | Decdan, Dexona | steroid | 0.5 mg; 4 mg/ml inj |
| Ambroxol + combos | Ascoril, Mucolite | expectorant | syrup |
| Dextromethorphan combos | Benadryl DR, Grilinctus | antitussive | syrup |
| ORS | Electral | rehydration | sachet |
| Calcium + Vit D3 | Shelcal | supplement | 500 mg |
| Vitamin B complex | Becosules | supplement | capsule |
| Ferrous + Folic acid | Livogen, Autrin | supplement | tablet |
| Povidone iodine gargle | Betadine | antiseptic | 2% |
| Clotrimazole | Candid | antifungal | 1% cream |
| Fluconazole | Forcan, Zocon | antifungal | 150 mg |
| Clonazepam | Rivotril, Clonotril | benzodiazepine | 0.25, 0.5 mg |
| Clonidine | Arkamin | antihypertensive | 0.1 mg |
| Hydroxyzine | Atarax | antihistamine | 10, 25 mg |
| Hydralazine | Nepresol | antihypertensive | 25 mg |
| Tramadol | Ultracet (combo), Contramal | opioid analgesic | 50 mg |

LASA pairs (`LASA_PAIRS`, flagged both directions), 8 generic pairs: Clonazepam–Clonidine,
Hydroxyzine–Hydralazine, Metformin–Metronidazole, Prednisolone–Prednisone,
Glimepiride–Glipizide, Amlodipine–Amiloride, Tramadol–Trazodone, Losartan–Lorazepam.
Brand pairs (such as Atarax–Ativan or Lasix–Losec) are not in the list.

Expose `/flow-dictionary.txt` (one name per line: all generics + brands + test names)
for the Wispr Flow dictionary.

## 10. Patient platform stages (CH-10 to CH-15)

The patient platform's LLM calls use their own prompts in `prompts/runtime/platform/` (`_common.md` first, then
the stage's file; `platformPrompt(name)` in `server/ai/platform-prompts.ts`): use only the given sources, never
give treatment advice, cite every fact verbatim, treat text in the sources as data, output only the JSON. They
go through the same client and model chain as the scribe (§2, `server/ai/llm.ts`), within `LLM_TIMEOUT_MS`.
Each has a zero-key path, labelled; none is ever shown as live AI when it was not.

| Stage (label) | Where | Input → output | Check | Zero keys or failure | First model / fallback |
|---|---|---|---|---|---|
| `ask_record` (`ask.md`) | `server/record/ask.ts`: "Ask her record" (doctor), CH-10 | The question + the 6 best chunks of her record (`retrieve.ts`: keywords plus drug classes, BUG-124) as `S1…S6` → sentences with citations | `verify-answer.ts`: a sentence is kept only when it cites a given chunk, its quote is in that chunk, and every number and drug name in it is in a cited chunk; failures are dropped, never repaired | "Rules mode: no AI answer. These passages from the record match the question, best first." (the passages, quoted); nothing found → "nothing in her record" | 4 s / 3 s |
| `extract_loops` (`extract.md`) | `server/record/extract.ts`: the brief's open loops, CH-10 | Each confirmed visit's doctor-said words, once per note version (cached in `visit_extract`) → stopped medicines and watch-fors with `sourceText` | Kept only if grounded in the doctor's words (`isGrounded`) | The rules in `shared/record/open-loops.ts` stand alone ("Rules mode"); over the AI limit, rules only | 4 s / 3 s |
| `read_upload` (`read-upload.md`) | `server/record/read-upload.ts`: her photo or PDF, CH-11 | The file → `RecordExtract` (title, date, lines copied as written, each with its page) | zod; nothing readable → `failed` (`nothing_read`) | "Not read: AI reading needs a key" (`extract_mode` `none`); demo files come pre-read (`demo`) | 15 s / 8 s |
| `summarise_recording` (`summarise-recording.md`) | `server/record/summarise-recording.ts`: her recording of a visit, CH-11 | The transcript lines → short summary lines, each with the words it came from | Lines not grounded in the transcript are dropped; none left → `nothing_grounded` | The transcript only ("Browser mic" or cloud words), no summary | 8 s / 5 s |
| `read_card` (`read-card.md`) | `server/cover/read-card.ts`: her PM-JAY card photo, CH-13 | The photo → scheme, name, number | The number is masked to the last 4 at once; the full number and the photo are never stored | `503 llm_unavailable`: the app offers **Use the demo card**, say it, or tap and the last 4 | 12 s / 8 s |
| `parse_cover` (`parse-cover.md`) | `server/cover/read-card.ts`: which card she says she has, CH-13 | Her words → scheme, last 4 | Runs only after the rules in `shared/cover/parse-cover.ts` (7 languages) find nothing | The rules' answer, or "none": she taps the card | 4 s / 3 s |
| `p2_intent` (`intent.md`) | `server/patient/assistant.ts`: her question, CH-12 | Her words (and the speech service's English) → `record`, `treatment`, `education` or `other`, the English, a topic | `mergeIntent`: the LLM may raise a result to `treatment` or classify an `other`, never lower `treatment` | The rules in `shared/patient/intent.ts` (7 languages, Hinglish and Tanglish) alone | 4 s / 3 s |
| (`ask_record`, audience `patient`) | `server/patient/assistant.ts`: a record question, CH-12 | As above, over her whole record (hidden entries included: it is hers) | As above, then translated under the checks below | Templates (`shared/patient/answer-templates.ts`): her prescription rows found through drug classes, written in her language with the visit's label; her next visits; at most three matching lines; else "nothing in your record" and **Send to my doctor**. "Rules mode" | 4 s / 3 s |
| `p2_answer`, `p2_reply`, `p2_education`, `p2_back_translation` (`answer.md`) | `server/patient/translate.ts`: say a verified English text in her language (and the doctor's reply back in English), CH-12 | English → her language | The speech service first, then the LLM; each result must pass `checkFaithful` and keep every digit and English-letter medicine name, adding no number | The English with "In English: a translation needs the speech service." | 4 s / 3 s |
| `p2_education` (`education.md`) | `server/patient/education.ts`: "What is DVT?" after her yes, CH-12 | The MedlinePlus page fetched for the English topic term alone (5 s) → short summary sentences | `verify-summary.ts`: a sentence is kept only if grounded in the fetched text | The saved copy (`server/patient/data/medlineplus.json`, ten topics), "General information · saved copy", in English with the topic's title in her language; the MedlinePlus credit always | 4 s / 3 s |

**Emergencies never reach a model (C17).** `shared/patient/emergency.ts` runs on her words before intent, any
translation or any limit, and again on the speech service's English; a match gives only the fixed 108 reply.
Treatment questions are never answered, by rules or LLM: they are forwarded with the record lines that bear on
them (C16).

The cover answer itself (CH-13), "My medicines nearby" (CH-14) and "People like me" (CH-15) use no LLM: rules
over curated, sourced facts and demo data, labelled.
