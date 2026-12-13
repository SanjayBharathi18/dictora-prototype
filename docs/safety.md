# Safety

Dictora writes drafts of clinical records, so its safety rules come first. This page lists each rule, the code that enforces it and the tests that cover it. The AI stages and their checks are in [ai-pipeline.md](ai-pipeline.md).

Run the unit and API tests with `npm test`, and the browser tests with `npm run test:e2e`. `npm run probe:safety -- <url>` checks the core rules on the app at that URL, with or without keys.

## Doctor side

| Rule                                                                                                                                                                                                            | Code                                                                                                              | Tests                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **The doctor is the author.** Dictora records and formats. It never suggests a diagnosis, a medicine, a dose, a test or a treatment. The prompts forbid it, and the server removes every item that nobody said. | `prompts/runtime/_common.md`, `shared/clinical/verify.ts`, `server/ai/stage-runner.ts`, `server/ai/quick-add.ts`  | `shared/clinical/verify.test.ts`, `server/ai/stage-runner.test.ts`, `server/ai/quick-add.test.ts`             |
| **Nothing is final until the doctor confirms.** Each value that Dictora fills stays a draft. Confirm locks the note. Patient instructions come only from the confirmed note.                                    | `server/routes/visits.ts`, `src/consult/views/parts.ts`                                                           | `server/app.test.ts`, `e2e/consult.spec.ts`                                                                   |
| **Dictora reads back every medicine.** It reads each row aloud or shows it for a tap, and the doctor says yes or corrects it. A row with no dose, frequency or duration blocks confirm.                         | `shared/clinical/readback.ts`, `shared/clinical/enrich.ts`, `shared/clinical/gates.ts`, `server/routes/visits.ts` | `shared/clinical/clinical.test.ts`, `src/consult/safety.test.ts`, `server/app.test.ts`, `e2e/consult.spec.ts` |
| **The banner.** Every clinical page, printout and shared message shows "Doctor-verified record. AI-assisted transcription."                                                                                     | `src/lib/shell.ts`, `src/print/sheets.ts`, `src/consult/views/done.ts`, `shared/clinical/share-message.ts`        | `shared/clinical/clinical.test.ts`, `e2e/consult.spec.ts`, `e2e/pharmacy.spec.ts`                             |
| **Consent first.** The server refuses the patient's conversation until the patient consents: a spoken yes in the patient's language, or a tap by the doctor.                                                    | `server/consent.ts`, `server/routes/visits.ts`, `server/routes/speech.ts`                                         | `server/app.test.ts`, `e2e/consult.spec.ts`                                                                   |
| **Zero keys.** With no keys, or with keys that fail, the app uses the rules and the browser mic. Rule output never shows as AI output.                                                                          | `server/config.ts`, `server/ai/stage-runner.ts`, `src/lib/shell.ts`, `src/consult/views/parts.ts`                 | `server/app.test.ts`, `server/ai/stage-runner.test.ts`, `server/journey.test.ts`, `e2e/consult.spec.ts`       |
| **Wispr Flow text.** Every dictation box is a plain text box. Text from Wispr Flow or a paste files itself, through the same checks as speech.                                                                  | `src/voice/dictation-box.ts`, `src/voice/burst.ts`                                                                | `src/voice/burst.test.ts`, `e2e/consult.spec.ts`                                                              |

More detail on these rules:

- **Confirm:** the server checks the flags again on confirm and answers `422 blocked` with a list. After confirm, it refuses new drafts (423) and note changes (409).
- **Other blocks:** an allergy, a medicine that is not in the formulary, a row not read back yet, and an empty note also block confirm.
- **Overrides:** the doctor can accept a row "as directed". An allergy override needs a reason of at least 3 characters.
- **Consent:** the doctor's own dictation holds only the doctor's words, so it needs no patient consent. A confirmed visit keeps its consent.
- **Mode:** a stage reply has `mode` `live` only when a model answered. The "AI draft" and "Rules draft" tags show which one wrote each step.

## Patient side

| Rule                                                                                                                                                                                                                       | Code                                                                                                                                   | Tests                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Every answer has a source.** Each reply cites the patient's record, a reply from the doctor, a fixed phrase or a MedlinePlus page. The server drops each sentence with a number or drug name that no cited source holds. | `server/patient/assistant.ts`, `shared/record/verify-answer.ts`, `shared/patient/faithful-text.ts`, `shared/patient/verify-summary.ts` | `shared/record/verify-answer.test.ts`, `shared/patient/faithful-text.test.ts`, `shared/patient/verify-summary.test.ts`, `server/p2.test.ts` |
| **Treatment questions go to the doctor.** A question that asks to start, stop, skip, change or combine a medicine, or that names a new symptom, goes to the patient's doctor. No rule and no model answers it.             | `shared/patient/intent.ts`, `shared/patient/answer-templates.ts`, `server/patient/assistant.ts`                                        | `shared/patient/intent.test.ts`, `shared/patient/answer-templates.test.ts`, `server/p2.test.ts`                                             |
| **Emergency rules run before any AI.** Emergency phrases in 7 languages get one fixed reply: "Go to the nearest hospital now or call 108." The patient's doctors get an alert.                                             | `shared/patient/emergency.ts`, `shared/patient/emergency-data.ts`, `server/patient/assistant.ts`                                       | `shared/patient/emergency.test.ts`, `server/p2.test.ts`                                                                                     |
| **The patient controls each share.** Another doctor sees the record only after the patient says yes. Access ends after 24 hours, or earlier when the patient revokes it.                                                   | `server/record/share.ts`, `server/routes/p4-share.ts`, `server/routes/me.ts`                                                           | `server/p4share.test.ts`, `server/platform.test.ts`                                                                                         |
| **Provenance is visible.** Every record line shows one source label, such as "Doctor-confirmed" or "Read by AI from your upload".                                                                                          | `shared/record/provenance.ts`, `shared/record/item-label.ts`                                                                           | `shared/record/provenance.test.ts`, `shared/record/item-label.test.ts`, `server/similar.test.ts`                                            |
| **Similar patients are de-identified.** A past case shows only if that patient opted in. Every shown combination matches at least 5 cases (k = 5).                                                                         | `shared/similar/masking.ts`, `shared/similar/features.ts`, `server/similar/panel.ts`, `server/routes/p4-share.ts`                      | `shared/similar/masking.test.ts`, `shared/similar/features.test.ts`, `server/similar.test.ts`, `server/p4share.test.ts`                     |
| **Cover answers are indicative.** Rules write each answer from sourced facts, and no model writes one. Each answer ends "Indicative only; the scheme decides" and names a desk.                                            | `shared/cover/pmjay-rules.ts`, `shared/cover/pmjay-facts.ts`, `shared/cover/draft-request.ts`                                          | `shared/cover/pmjay-rules.test.ts`, `shared/cover/draft-request.test.ts`, `server/cover.test.ts`                                            |

More detail on these rules:

- **Emergencies:** the rules check the patient's words, in their own script or in English letters. They check again any English from the speech service or the model. They need no key, and the rate limit does not apply. A self-harm match adds the Tele-MANAS number, 14416.
- **Treatment:** the forward carries the record lines that bear on the question. The model can raise a question to treatment, but never lower it.
- **Shares:** the patient sees every view of the record, and hidden visits stay hidden. Family members see the patient's profile only after a recorded yes.
- **Provenance:** lines from the patient's uploads and recordings say "not checked by a doctor". Nothing that AI read looks doctor-confirmed.
- **Similar patients:** the doctor sees the panel only through a share that the patient approved. The panel never shows medicines.
- **Cover:** each fact shows its date and its source. An answer never says that the scheme covers the patient, or that it does not.

## Keys

- The server reads keys only from `.env` or from the host's variables (`server/config.ts`). `.env.example` lists the variables.
- No key lives in git. `npm run secrets:check` scans the repo for strings that look like keys, and CI runs it on every push.
- The check prints only the file, the line and the pattern name, never the value (`scripts/secrets-check.ts`).
- The browser never gets a key. `/api/config` sends the modes and display settings, never a key. The server adds the key header to its own calls (`server/ai/llm.ts`, `server/speech.ts`).
- If a key leaks, revoke it at the provider first. Then remove it from the repo.

Tests: `scripts/secrets-check.test.ts` and `server/app.test.ts`.

## Data

- All people, doctors and hospitals in the demo data are fictional. The app says so, and the header shows "Demo data".
- The server keeps its data in one SQLite file, `dictora.db`, in `DATA_DIR`. The default is `./data`, and the Docker image uses `/data`.
- Test with the demo data only, never with the data of a real person.
- The logs hold counts, labels and field names, never patient words.
- The server keeps share codes and access ids only as hashes. It keeps only the last 4 digits of a card number.

## Report a security issue

Report a security problem in private, never in a public issue. Use **Report a vulnerability** on the **Security** tab of the repository. It opens a private advisory that only the maintainers can see. If the button is not there, open an issue that asks for a private contact, with no details.

Say what you found, how to reproduce it and what it affects. We fix it on a private branch, and we credit you if you wish. Fixes go to the default branch.
