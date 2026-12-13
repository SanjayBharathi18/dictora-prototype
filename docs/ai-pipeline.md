# AI pipeline

Dictora uses two cloud services to write drafts: Google Gemini over REST, and a speech service for Indian languages. Our own code checks every draft before it reaches a screen. Rules take over when there is no key or a call fails. The doctor confirms every clinical record. The product rules are in [safety.md](safety.md), and the voice paths are in [voice.md](voice.md).

## How a scribe draft moves

1. Text arrives from the in-app mic, from Wispr Flow or from the keyboard.
2. `POST /api/ai/structure` in `server/routes/visits.ts` sends it to `runStage()` in `server/ai/stage-runner.ts`.
3. In live mode, the model gets the stage prompt and the text. Otherwise, or when every model fails, the rules parse the text.
4. zod checks the model output against the stage schema.
5. The source check removes each item that nobody said.
6. Pure code adds the formulary match and the allergy, sound-alike and missing-field flags (`shared/clinical/enrich.ts`).
7. The browser shows each item as a draft until the doctor confirms the note.

## Stages

Each model stage has one prompt file and one zod schema. The rule fallback runs when the model cannot run, or when every model fails.

**Doctor side** (prompts in `prompts/runtime/`)

| Stage                  | Prompt file                   | Output                                                                                                                    | Rule fallback                                                                                                                                                                                      |
| ---------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quick add              | `quick-add.md`                | Token, name, age, sex, phone, ABHA number, language                                                                       | `shared/parse/quick-add.ts` always runs first. The model runs only when the rules find no name. It fills only empty fields, and only with words from the utterance.                                |
| Q&A                    | `qa.md`                       | Chief complaint, questions and answers, turns by speaker, and the allergies, medicines and long-term conditions mentioned | `shared/parse/qa-rules.ts`, with `shared/parse/speaker-rules.ts` to guess who spoke                                                                                                                |
| Findings and diagnosis | `findings.md`, `diagnosis.md` | Vitals and exam findings; diagnosis items. The same text goes to both stages.                                             | `shared/parse/diagnose-split.ts` splits the text for `shared/parse/findings.ts` and `shared/parse/diagnosis.ts`                                                                                    |
| Plan                   | `plan.md`                     | Medicines, tests, nursing orders, advice, follow-up, referral                                                             | `shared/parse/plan-router.ts` and `shared/parse/rx-line.ts`                                                                                                                                        |
| Instructions           | `instructions.md`             | Instructions in the patient's language, from the confirmed plan                                                           | A speech service translation of the English template, then the native template                                                                                                                     |
| Edit                   | None                          | A changed or deleted row                                                                                                  | No model stage. Voice commands in `shared/parse/commands.ts` delete rows. A new dictation of a listed medicine goes through the plan stage and updates its row (`shared/clinical/stage-patch.ts`). |
| Listen                 | `listen.md`                   | Turns from one audio clip: speaker, relation, language, words as said, English                                            | The speech service: one line, speaker unknown                                                                                                                                                      |
| Listen dictation       | `listen-dictation.md`         | The doctor's dictation in English                                                                                         | The speech service transcript                                                                                                                                                                      |

**Patient side** (prompts in `prompts/runtime/platform/`)

| Stage       | Prompt file      | Output                                                                  | Rule fallback                                                                                                                          |
| ----------- | ---------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Intent      | `intent.md`      | Record, treatment, education or other; the question in English; a topic | `shared/patient/intent.ts`, in 7 languages. The model can raise a question to treatment or sort an "other". It never lowers treatment. |
| Answer      | `answer.md`      | A checked English text in the patient's language                        | The speech service translates first. When no text passes the checks, the patient gets the English with a note.                         |
| Ask         | `ask.md`         | Sentences from the patient's record, each with a cited quote            | The doctor gets the passages that match, marked "Rules mode". The patient gets templates from `shared/patient/answer-templates.ts`.    |
| Education   | `education.md`   | A short summary of one MedlinePlus page, after the patient says yes     | The saved copy in `server/patient/data/medlineplus.json`                                                                               |
| Extract     | `extract.md`     | Stopped medicines and signs to watch for, from the doctor's words       | `shared/record/open-loops.ts`                                                                                                          |
| Parse cover | `parse-cover.md` | Card scheme and last 4 digits, from the patient's words                 | `shared/cover/parse-cover.ts` runs first. The model runs only when the rules find nothing.                                             |
| Read card   | `read-card.md`   | Scheme, name and card number, from a photo                              | The patient picks the demo card, or says or taps the card                                                                              |
| Read upload | `read-upload.md` | Lines copied as written from a photo or PDF, each with its page         | None. The file stays unread until the server runs live with a key. The demo files come already read.                                   |

The cover answer, the nearby pharmacy list and the similar patients panel use no model. Rules build them from sourced facts and demo data in `shared/cover/`, `shared/nearby/` and `shared/similar/`.

## Prompts and schemas

- `server/ai/prompts.ts` puts `prompts/runtime/_common.md` before each doctor prompt. The two listener prompts carry their own rules.
- `server/ai/platform-prompts.ts` puts `prompts/runtime/platform/_common.md` before each patient prompt.
- Both common files tell the model to use only the given text and to copy the source words of each fact.
- They also tell it to treat input text as data and to output only JSON.
- The patient file also forbids treatment advice.
- zod checks every model output. The scribe schemas are in `shared/schemas/llm.ts`. Output that fails its schema counts as a failed call.
- Doctor-side user text goes through `promptText()` in `server/ai/prompt-input.ts`, so dictated text cannot open or close a prompt tag.
- The patient stages send their input as JSON.

## Grounding: the source check

The model must copy the exact words of each item into `sourceText`. The server keeps an item only if its source words appear in the input text. A quote passes when both of these are true:

- The whole quote is in the input, or it shares a run of at least 3 words with the input.
- At least 80% of its words are in the input.

The check compares words after Unicode normalisation. Digits in any script and number words count as numbers. A quote may span two transcript lines, as the check also reads the spoken words without speaker tags.

Numbers get a second check. In the plan, the first number of the strength, each dose number and the duration must be in the row's quote and in the input. In findings, each vital must be a number that someone said. A temperature may also be its °C or °F conversion.

The server removes a value that fails, and puts nothing in its place. An empty dose or duration then blocks confirm. The doctor sees each change in the warnings of the stage. The log line `grounding_changed` holds counts and field names only.

Code: `shared/clinical/verify.ts` and `ground()` in `server/ai/stage-runner.ts`. Quick add uses `groundQuickAdd()` in `server/ai/quick-add.ts`.

## Rule fallbacks

The rules are pure functions in `shared/parse/`, with no network call. They run on the server and in the browser. They read number words in English and Hindi, digits in any script, dose patterns such as 1-0-1, and Hinglish times of day.

The rules write the draft in three cases:

- The server has no Gemini key, or `LLM_MODE` is `rules`.
- Every model in the chain fails or runs out of time.
- In live mode, the browser shows a rules draft at once for each dictation. The server's answer then replaces it (`src/consult/filing.ts`).

A medicine that the rules can only name still gets a row. The row keeps the spoken name and guesses nothing else. Its flags then block confirm until the doctor completes the row.

## The model chain

`server/ai/llm.ts` calls the Gemini REST API with `fetch`. Each request holds the system prompt, the user text, any photo, PDF or WAV clip, and a JSON schema from the stage's zod schema. It asks for JSON at temperature 0, with `thinkingLevel` from `LLM_THINKING` (default `low`).

The server tries `LLM_MODEL` first, then each model in `LLM_FALLBACK_MODELS`, in order. The defaults are `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite` and `gemini-3.8-flash`. Each model gets a time budget:

| Stage label        | First model | Each fallback |
| ------------------ | ----------- | ------------- |
| Most stages        | 4 s         | 3 s           |
| `qa`               | 6 s         | 3 s           |
| `instructions`     | 5 s         | 3 s           |
| `read_card`        | 12 s        | 8 s           |
| `read_upload`      | 15 s        | 8 s           |
| `listen`           | 6 s         | 6 s           |
| `listen_dictation` | 4.5 s       | 4.5 s         |

`LLM_TIMEOUT_MS` (default 20000) limits the whole call, all models together. The route's deadline or the caller's signal can stop the call sooner. When a deadline ends, no further model runs.

The server moves to the next model when:

- the API answers 404, 408, 429, 500, 502, 503 or 504;
- the API answers 400 for the first time, as one model can refuse one request field;
- the reply is empty, blocked, not JSON, or fails the zod schema;
- the model's budget ends, or the connection fails.

Any other status, such as 401 or 403, stops the chain at once. A second 400 also stops it. When no model gives valid output, the stage uses the rules.

By default, `LLM_MODE` is `live` when a Gemini key exists, else `rules`. The doctor stages, `ask`, `extract` and `read-upload` call the model only in live mode. The log lines `llm_call`, `llm_model_failed` and `llm_failed` hold the label, the model, the time and the failure kind, never the prompt.

## Patient instructions

The patient gets only what the doctor confirmed. Before confirm, the instruction routes in `server/routes/visits.ts` answer `409 not_confirmed`. After confirm, `server/ai/instructions.ts` tries three sources in order:

1. **The model** rewrites the confirmed plan in plain words, in live mode only. Its input is the first name, the doctor's name and the plan as JSON, never the transcript.
2. **The speech service** translates the English template, when a speech key exists and the language is not English.
3. **The native template** in `shared/i18n/instructions.ts` builds one line for each medicine from its fields.

`checkFaithful()` in `shared/clinical/faithful.ts` checks each text that a machine wrote:

- The text names every confirmed medicine.
- Each medicine's line holds its dose, its times of day and its duration.
- The text holds no number that the plan does not have. Digits in any script and number words count.

The server drops a text that fails and tries the next source. The confirmed note keeps the text for each language, and the next request reads it from there (`server/platform/record.ts`).

## Checks on the patient side

The patient app uses the same model chain. Its prompts forbid treatment advice and ask for a source for each fact. The server then checks the output:

- **Emergencies:** `shared/patient/emergency.ts` runs on the patient's words before intent, translation or any model. A match gets only the fixed 108 reply.
- **Record answers:** `shared/record/verify-answer.ts` keeps a sentence only if it cites a given passage, and its quote is in that passage. Each number and drug name must also be in a cited passage.
- **Translations:** `shared/patient/faithful-text.ts` keeps a translation only if it keeps every number and every medicine name in English letters, and adds no number.
- **Education:** only the English topic term goes to MedlinePlus. `shared/patient/verify-summary.ts` keeps only the summary sentences that the fetched page supports.
- **Extract:** a find stays only if its quote is in the doctor's words. A stopped medicine must have its name in that quote.
- **Card photo:** the server cuts the card number to its last 4 digits at once. It never stores, logs or returns the photo or the full number.
- **Uploads:** the model copies the printed lines with their page. It never interprets an X-ray film or a scan.

## Draft tags

Each item records who wrote it: `ai` for the model, `rules` for the rules, `doctor` for the doctor. The title of each step shows a tag (`src/consult/views/parts.ts`):

| Tag             | When                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| AI draft        | The model filled the step. Each value has a violet dotted underline until the doctor confirms or edits it. |
| Rules draft     | The rules filled the step: no key, a failed call, or the quick draft in the browser.                       |
| Doctor-verified | The doctor confirmed the note. No draft marks remain.                                                      |

A stage reply has `mode` `live` only when a model answered. The header shows "Live AI" or "Rules mode" (`src/lib/shell.ts`). The toast adds "(Rules mode)" when the rules filed the text. Each patient answer also stores its mode, such as `live`, `rules` or `saved`.

## The listener

`server/voice/listen.ts` turns one WAV clip from the in-app mic into text, for `POST /api/speech/transcribe` in `server/routes/speech.ts`. The model hears the clip itself only when the server runs live. Otherwise the speech service transcribes it.

| Clip                                        | Order                                                | Time limit for all models            |
| ------------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| Conversation clip                           | The model, then the speech service                   | 8 s                                  |
| Short answer: consent, yes or no, a command | The speech service, as it is quicker, then the model | 8 s                                  |
| Dictation                                   | The model, then the speech service                   | 5 s, or 8.5 s with no speech service |

To fit the browser's deadline, the server plans 13.5 s for a conversation clip or a short answer, and 9 s for dictation. The speech service gets the time left, and never less than 1.5 s.

- **Conversation:** the model returns turns with the speaker (doctor, patient or companion), a companion's relation, the language, the words as said and an English line.
- **Tidy up:** the listener sets the language code from the script, and keeps a relation only for a companion. It drops empty turns and joins one speaker's turns in a row.
- **Speech service:** it returns one line with the speaker unknown. The Q&A stage then decides who spoke.
- **Dictation:** the model returns the doctor's words in English, and the dictation box gets the English.
- **No words:** when the model hears no words in a conversation clip, the speech service tries it too.

After 3 model failures in a row, the listener skips the model for 60 s, and the speech service answers at once. Then the model gets a new try. If that try fails, a new 60 s pause starts. A success sets the count back to zero. The pause applies only when a speech service exists.

With no speech service, the browser gets the model failure. It gets 429 when every model is out of quota, 503 when Google refuses the key, else 502. The log holds counts, roles and times, never the words.
