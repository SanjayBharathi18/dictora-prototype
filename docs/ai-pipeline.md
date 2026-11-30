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
  ├─► rules parser (shared/parse/*)  ── instant draft, provenance "rules"
  │
  └─► stage runner (server/ai/stage-runner.ts)
        mode = live     → Gemini, system prompt = prompts/runtime/_common.md + <stage>.md
        mode = scripted → fixtures/scripted-llm/<stage>-<n>.json
        mode = rules    → same as rules parser
        │
        ▼ zod-validate LLM output (Llm<Stage>Output)
        ▼ guard: drop items whose sourceText is not found (fuzzy ≥ 0.6) in the input text
        ▼ enrich (server/ai/enrich.ts): formulary match, LASA, allergy, missing fields,
        │         frequency ↔ 1-0-1 pattern, unit normalisation, duplicate check
        ▼ add ids + provenance → StagePatch
```

The **guard** is the "never invent" enforcement: an item the model produced that
is not grounded in what was said is removed and logged as `warnings: ["dropped ungrounded item"]`.

## 2. Stages

| Stage | Input | Prompt file | Output (LLM) | Latency target |
|---|---|---|---|---|
| `quick_add` | "Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi" | `quick-add.md` | `{tokenNo, name, ageYears, sex, phone, abha, language}` | rules only by default (< 50 ms); LLM if rules miss name |
| `qa` | transcript segments (speaker if known, lang), each followed by an `[English: …]` line from the speech service + patient language | `qa.md` | `{chiefComplaint, items:[{question, answer, originalText, originalLang, speakerInferred, sourceText, lowConfidenceTerms[]}], turns:[{speaker, english, original, originalLang, sourceText}], mentioned:{allergies[], currentMeds[], chronic[]}}` | < 6 s for 2 min of talk |
| `findings` | Diagnosis-tab dictation | `findings.md` | `{vitals:{…}, exam:[{system, finding, sourceText}], notes}` | < 3 s |
| `diagnosis` | Diagnosis-tab dictation (same text) | `diagnosis.md` | `{items:[{text, kind, sourceText}]}` | < 3 s |
| `plan` | Plan-tab or Prescription-tab dictation (medicines are shown in Prescription) | `plan.md` | `{rx:[…], investigations:[…], nursing:[…], advice:[…], followUp, referral}` | < 4 s |
| `instructions` | **confirmed structured Rx + advice + follow-up** (never the transcript) + language | `instructions.md` | `{text}` in patient language | < 5 s, cached |
| `edit` (Tier 2) | current note JSON + instruction | `edit.md` | `{ops:[JSON Patch], summary}` | < 4 s |
| `intake` (Tier 2) | 5 kiosk answers | `intake.md` | same as `qa` | < 5 s |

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
  contents: [{ role: "user", parts: [{ text: renderStageInput(stage, input) }] }],
  generationConfig: {
    temperature: 0,
    responseMimeType: "application/json",
    responseJsonSchema: geminiSchema(LlmOutput[stage]),   // z.toJSONSchema(...)
    thinkingConfig: { thinkingLevel: cfg.LLM_THINKING },   // default "low"
  },
}
// try LLM_MODEL, then each of LLM_FALLBACK_MODELS (≤ 10 s each, ≤ LLM_TIMEOUT_MS total)
// output → zod safeParse; no valid output from any model → rulesRunner(stage, input)
```

Put stable text first (system prompt) so prompt caching can apply. `renderStageInput`
wraps the transcript in `<transcript>` tags and states: patient language, stage,
already-recorded items (to avoid duplicates), and the formulary names present in the text.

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

## 4. Enrichment rules (pure code, `server/ai/enrich.ts`)

| Rule | Logic | Flag |
|---|---|---|
| Formulary match | Normalise `drugSpoken` (lower, strip "tab/cap/syp/inj", digits) → exact match on generic or brand → else Jaro-Winkler ≥ 0.88 → else none | none → amber `not_in_formulary` "Check drug name" |
| Brand → generic | If matched a brand, set `generic` from formulary; keep `brand` | — |
| Sound-alike (LASA) | If matched drug is in a LASA pair, or the second-best formulary match scores within 0.05 of the best | amber `sound_alike` "Sounds like X — confirm" with both names as buttons |
| Strength unit | Bare number after drug → add formulary default unit (`650` → `650 mg`). If number not in the formulary's strengths list → amber `low_confidence` "Unusual strength" | |
| Teen/ty numbers | Strength or dose that is 13–19 or 30/40/50/60/70/80/90 and came from speech | read-back spells digits ("one five — fifteen") |
| Frequency ↔ pattern | Fill whichever is missing: OD↔1-0-0, BD↔1-0-1, TDS↔1-1-1, QID↔1-1-1-1, HS↔0-0-1. Pattern "0-1-0" → frequency `OTHER` "afternoon" | |
| Missing fields | See §5 | amber `missing_field` with message "Dose not mentioned" / "Frequency not mentioned" / "Duration not mentioned" |
| Allergy | Generic or drug class (from formulary `class`) matches a patient allergy (e.g. allergy "penicillin" vs amoxicillin class `penicillin`) | **red** `allergy` "Patient allergic to penicillin" — blocks confirm until fixed or overridden |
| Duplicate | Same generic already in Rx | amber `duplicate` |
| Route default | Form tablet/capsule/syrup → `oral` if null (this is formatting, not prescribing) | — |

## 5. Missing-field rules

| Rx kind | dose | frequency | duration |
|---|---|---|---|
| Regular oral (OD, BD, TDS, QID, HS, Qnh) | required | required | required |
| `SOS` | required | required (= SOS) | not required (show "max per day" if said) |
| `STAT` / single dose | required | required (= STAT) | not required |
| Topical (cream, ointment, gel, drops) | not required ("apply thin layer" ok) | required | required |
| Inhaler | required (puffs) | required | required |

Investigations, nursing orders, advice: never flagged for missing fields; nursing
injections without dose → amber "Dose not mentioned".

## 6. Rules parser grammar (`shared/parse/*`) — the non-AI fallback

These must work alone (Rules mode) well enough for the demo script and common dictation.

**Number words** → digits: English (one…twenty, thirty…ninety, hundred, "one forty" = 140,
"hundred and two point four" = 102.4, "half" = 0.5) and Hindi (ek, do, teen, char, paanch,
chhe, saat, aath, nau, das, pandrah, bees, tees, pachaas, sau, aadha = 0.5, dedh = 1.5, dhai = 2.5).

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
| form | tab, tablet, cap, capsule, syp, syrup, susp, inj, injection, drops, oint, ointment, cream, gel, inhaler, sachet |
| strength | `\d+(\.\d+)?\s*(mg\|mcg\|g\|ml\|iu\|units\|%)?` right after the drug |
| dose | one/1/half/½/two tablet(s)/tab/cap; `\d+ ?ml`; `\d+ puffs?`; `\d+ drops?` |
| frequency | see table below |
| timing | after food/meals, A/F, PC → after_food; before food, B/F, AC → before_food; empty stomach, khali pet → empty_stomach; with food → with_food; at bedtime/night → bedtime |
| duration | `for (\d+\|words) (day\|days\|week\|weeks\|month\|months)`; `x \d+ d`; Hindi `\d+ din` |

| Spoken | frequency | pattern |
|---|---|---|
| once daily, once a day, OD, daily, every morning, ek baar | OD | 1-0-0 |
| twice daily, two times, BD, BID, morning and night, din mein do baar, "one zero one" | BD | 1-0-1 |
| thrice daily, three times, TDS, TID, teen baar, "one one one" | TDS | 1-1-1 |
| four times, QID | QID | 1-1-1-1 |
| at night, bedtime, HS, raat ko, "zero zero one" | HS | 0-0-1 |
| when needed, if required, SOS, PRN, if fever, if pain, zaroorat ho to | SOS | — |
| stat, immediately, now, abhi | STAT | — |
| every 6 hours / 8 hours / 4 hours | Q6H / Q8H / Q4H | — |

**Plan router** clause split: split on sentence ends and on " then ", "; ", and before a
form word or a known drug name. Classify each clause with the signals in
[voice-flows.md](voice-flows.md) §6.

**Quick add**: `token (number)? (\d+)`, name = words until the first number or sex word,
age `(\d{1,3})\s*(years?|yrs?|saal)?`, sex `male|man|m|purush|female|woman|f|mahila|other`,
phone = 10 digits (spoken digits joined), language word → BCP-47.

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
| "Betadine gargles three times a day" | advice? **No** → rx (topical/gargle), TDS, duration missing → flag |
| "temp hundred and one point four" | 101.4 °F |

## 7. Patient instructions (patient language)

Layers, so the spoken text is always faithful to the prescription (`server/ai/instructions.ts`):

1. **Template layer (pure code, always available)** — `shared/i18n/instructions-templates.ts`
   builds one line per medicine from structured fields using the word table in §8:
   `"PARACETAMOL 650 — 1 गोली — सुबह और रात — खाने के बाद — 5 दिन"`.
2. **LLM layer (Gemini, nicer language)** — `instructions` stage turns the *confirmed
   structured Rx + advice + follow-up* into short, warm, plain sentences in the patient's
   language. Rules: drug names stay in Latin CAPITALS, all numbers as digits, no new
   advice, no medical explanations.
3. **Faithfulness check (pure code)** — every drug name, every dose number and every
   duration number in the Rx must appear in the LLM text; the text must contain no other
   digits except those. If the check fails, try the next layer. Log the failure.

Order: Gemini rewrite → else the speech service's **translation of the English
template** (must also pass the faithfulness check) → else the hand-written native template.

Speak with `speak(text, lang, { rate: 0.9 })` (cloud voice for the patient's language, browser voice as fallback). Show the text in large type (24 px+) with a
"Play again" button. The take-home page shows the same text + Play.

## 8. i18n data (needs native-speaker review before the demo)

### 8.1 Consent text (`shared/i18n/consent.ts`)

| Lang | Text |
|---|---|
| hi-IN | नमस्ते। डॉक्टर आपकी बातचीत लिखने के लिए Dictora का उपयोग करेंगे। आवाज़ सेव नहीं होगी, सिर्फ़ लिखा हुआ रिकॉर्ड रहेगा। क्या आप सहमत हैं? हाँ या नहीं बोलिए। |
| kn-IN | ನಮಸ್ಕಾರ. ನಿಮ್ಮ ಮಾತುಕತೆಯನ್ನು ಬರೆಯಲು ವೈದ್ಯರು Dictora ಬಳಸುತ್ತಾರೆ. ಧ್ವನಿಯನ್ನು ಉಳಿಸುವುದಿಲ್ಲ, ಬರೆದ ದಾಖಲೆ ಮಾತ್ರ ಇರುತ್ತದೆ. ನೀವು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ. |
| ta-IN | வணக்கம். உங்கள் உரையாடலை எழுத மருத்துவர் Dictora-ஐப் பயன்படுத்துவார். குரல் சேமிக்கப்படாது, எழுதிய பதிவு மட்டுமே இருக்கும். நீங்கள் சம்மதிக்கிறீர்களா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள். |
| te-IN | నమస్కారం. మీ సంభాషణను రాయడానికి డాక్టర్ Dictora ని ఉపయోగిస్తారు. మీ గొంతు సేవ్ చేయబడదు, రాసిన రికార్డు మాత్రమే ఉంటుంది. మీరు అంగీకరిస్తారా? అవును లేదా కాదు అని చెప్పండి. |
| bn-IN | নমস্কার। আপনার কথোপকথন লেখার জন্য ডাক্তার Dictora ব্যবহার করবেন। আপনার কণ্ঠস্বর সংরক্ষণ করা হবে না, শুধু লেখা রেকর্ড থাকবে। আপনি কি রাজি? হ্যাঁ বা না বলুন। |
| mr-IN | नमस्कार. तुमचे बोलणे लिहिण्यासाठी डॉक्टर Dictora वापरतील. आवाज जतन केला जाणार नाही, फक्त लिहिलेली नोंद राहील. तुम्ही सहमत आहात का? हो किंवा नाही सांगा. |
| en-IN | Hello. The doctor will use Dictora to write down your conversation. Your voice is not saved, only the written record. Do you agree? Please say yes or no. |

### 8.2 Yes / no words (`shared/i18n/yes-no.ts`; match in native script and Latin)

| Lang | Yes | No |
|---|---|---|
| hi | हाँ, हां, haan, ha, ji, ji haan, theek hai, sahi hai, ok | नहीं, nahi, na, galat |
| kn | ಹೌದು, houdu, howdu, ಸರಿ, sari, aagli | ಇಲ್ಲ, illa, beda |
| ta | ஆமா, ஆமாம், aama, aamam, சரி, sari | இல்லை, illai, venam, vendaam |
| te | అవును, avunu, సరే, sare | కాదు, kaadu, ledu, vaddu |
| bn | হ্যাঁ, hyan, haan, ঠিক আছে, thik ache | না, na |
| mr | हो, ho, hoy, होय, बरोबर, barobar, chalel | नाही, nahi, nako |
| en | yes, yeah, ok, okay, correct, right, agree, confirmed | no, nope, wrong, change |

### 8.3 Instruction words (`shared/i18n/instructions-templates.ts`)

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

## 9. Formulary and LASA seed (`shared/formulary.ts`, `shared/lasa.ts`)

Shape: `{ id, generic, brands[], class, forms[], strengths[], defaultUnit }`. Seed at
least these (expand to ~150 common Indian OPD drugs before the demo):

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

LASA pairs (flag both directions): Clonazepam–Clonidine, Hydroxyzine–Hydralazine,
Metformin–Metronidazole, Prednisolone–Prednisone, Glimepiride–Glipizide,
Amlodipine–Amiloride, Tramadol–Trazodone, Losartan–Lorazepam, Atarax–Ativan,
Lasix–Losec, Zantac–Zyrtec, Celebrex–Celexa, Daonil–Diamox, Amaryl–Reminyl.

Expose `/flow-dictionary.txt` (one name per line: all generics + brands + test names)
for the Wispr Flow dictionary.
