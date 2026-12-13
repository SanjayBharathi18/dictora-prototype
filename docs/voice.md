# Voice

Voice is the core of Dictora. The doctor and the patient talk in their own languages, and Dictora writes the record in English. This page covers each voice interaction in the consult and in the patient app (`/me/`). For what the AI does with the words, see [ai-pipeline.md](ai-pipeline.md). For the safety rules, see [safety.md](safety.md).

## Languages

Dictora works in 7 languages (`shared/i18n/languages.ts`). The doctor picks the patient's language in the **Patients speak** menu in the header. A change in an open consult saves the language for that patient and turns off an open mic. The doctor's screens stay in English. The table also gives the spoken yes and no words that Dictora accepts.

| Language | Code | Script | Yes | No |
| --- | --- | --- | --- | --- |
| Hindi | `hi-IN` | Devanagari | haan, हाँ, theek hai, sahi hai, ji on its own | nahi, नहीं, galat, na |
| Kannada | `kn-IN` | Kannada | houdu, ಹೌದು, sari, ಸರಿ | illa, ಇಲ್ಲ |
| Tamil | `ta-IN` | Tamil | aama, ஆமாம், சரி | illai, இல்லை |
| Telugu | `te-IN` | Telugu | avunu, అవును, sare, సరే | kaadu, కాదు, ledu, లేదు |
| Bengali | `bn-IN` | Bengali | hyan, হ্যাঁ | না |
| Marathi | `mr-IN` | Devanagari | ho, होय, barobar | nako, नाही |
| English | `en-IN` | Latin | yes, ok, correct, right, agree | no, wrong, change |

| Part | Languages |
| --- | --- |
| The conversation | All 7, also mixed with English in one sentence |
| Consent question and answer | All 7 |
| Dictation | Any of the 7, or a mix; the text is English |
| Read-back answer | English yes or no, and "haan" |
| Voice commands | English, and some Hindi words |
| Cloud voice | All 7 |
| Browser mic and browser voice | The languages of the browser and the device |
| Patient app, text and voice | All 7 |

## Consent

Dictora records the conversation only after the patient says yes (`src/consult/consent.ts`). A new consult opens on the consent card. The card shows the consent question in the patient's language, with the English under it. The question tells the patient that Dictora keeps no audio, only the written record. Nothing plays by itself.

- **She said yes** (or **He said yes**) saves the consent by tap.
- **She said no** (or **He said no**) saves the refusal by tap.
- **Ask aloud** says the question in the patient's language, then listens for the answer. On this step, the mic button and F2 do the same.

When Dictora asks aloud, the cloud voice or the browser voice says the question. If no voice can play, a message asks the doctor to read the text aloud. Then the mic listens in the patient's language: 7 s with cloud speech, 6 s with the browser mic. The yes or no rules read the English line from cloud speech first, then the words as said. A clear answer saves the consent with the method, the language, the words heard and the time. An unclear answer saves nothing, and a message asks the doctor to ask again or tap.

The rules are in `parseYesNo()` in `shared/parse/commands.ts`. The whole answer counts, not only the first word. A no wins over a polite "ji", so "ji nahi" is a no. A "na" after a yes is a tag, so "haan na" is a yes. An answer with both a yes and a no is unclear.

Esc or the mic button cancels the question. A tap on an answer always wins over an open mic, so Dictora saves the consent once. After a decision, the card shows the result, and **Ask aloud** changes to **Ask again**. After a yes, the conversation step opens. After a no, a message tells the doctor that Dictora will not record this patient, and the Diagnosis step opens. The doctor's own dictation still works.

The server also checks consent (`server/consent.ts`). Without a recorded yes, it refuses the visit's conversation audio, its transcript lines and the Q&A write-up with `409 consent_required`. The browser then turns off the mic and opens the consent card. Dictation needs no consent, because it records only the doctor.

## The conversation

The Q&A step records the doctor, the patient and anyone with the patient. The doctor taps the mic or presses F2, and the mic stays on until the doctor stops it. The dock shows the languages, for example "Tamil and English". Dictora keeps no audio. The server sends each clip to the model or to the speech service, and keeps only the words.

The browser cuts the sound into clips at natural pauses (`src/voice/cloud.ts`). A clip ends after 1 s of silence, or at 12 s. A noise gate follows the noise of the room, and Dictora drops a clip with less than 250 ms of speech. Each clip goes to `POST /api/speech/transcribe` as 16 kHz mono WAV, with the visit ID. Each clip has 15 s to come back, and later clips do not wait for a late one. The lines show in the order spoken, also when the replies come back in another order.

### One turn per voice

In Live AI, the model hears each clip itself (`server/voice/listen.ts`, prompt `prompts/runtime/listen.md`). With the clip, it gets the patient's age, sex and language, and the visit's last 10 lines. It returns one turn for each change of voice, in order. Each turn has:

- the speaker: `doctor`, `patient` or `companion`. A companion is anyone else with the patient, such as the parent of a child. The model adds the relation when it hears it, for example "Father".
- the words as said, each word in the script of its own language. English words stay in Latin letters, so "Dolo போட்டேன்" stays as it is.
- an English translation that keeps every number, side and negation.

The model tells the voices apart by how they sound, and the roles by what each person says. The server then cleans the turns. It keeps a relation only for a companion, drops empty turns and joins two turns in a row from one person. The browser shows one line per turn and saves each line with the visit, so a reload shows it again. The patient's lines are on the left with English under them, and the doctor's lines are on the right. Each line names the speaker: the doctor, the patient's first name, or the companion's relation.

### The script decides the language

The script of the words sets the language of a turn, not the code from the model (`langOf()` in `server/voice/listen.ts`):

1. If the patient's own script is in the turn, the turn is in the patient's language.
2. Else the script with the most letters wins.
3. Devanagari is Hindi or Marathi. The code from the model decides, else the patient's language.
4. A turn with no Indian script keeps the code from the model. If that code is not one of the 7, Latin letters make the turn English.

### Who spoke

Above the conversation, 3 buttons set the speaker: **Auto**, **Doctor** and **Patient**.

- **Auto** keeps the roles from the model.
- **Doctor** or **Patient** sets the speaker of a clip with one voice. If the model hears 2 or more voices in a clip, its roles stay.
- Hold Shift while the Q&A mic is on to mark the patient. Release Shift to go back to **Auto**.
- In the Q&A box, start a typed line with "Dr:" or "Pt:". "Doctor:" and "Patient:" also work.

### Write it up now

When new lines wait, the Q&A panel shows **Write it up now** with their number. A tap sends only the new lines to the write-up. The write-up also starts when the doctor stops the Q&A mic, and on "Dictora next". It gives the main complaint, each question and answer with the words it came from, and the conversation in English. A medicine or an allergy that someone mentions shows as a chip, and one tap adds the allergy to the record. If the write-up fails, its lines come back, so the next tap tries them again.

## Dictation

On the Diagnosis, Plan and Prescription steps, the mic records only the doctor. The doctor can speak English, an Indian language or a mix, and the record is in English. The text goes into the step's dictation box, and from there into the note ([ai-pipeline.md](ai-pipeline.md)).

- A clip ends after 1.3 s of silence, or at 24 s. The mic stops after 8 s with no speech, and the box then files its text.
- The model writes the dictation in clinical English (`prompts/runtime/listen-dictation.md`). It puts the Indian-language words into English but keeps the doctor's own clinical words. "Red" stays "red" and never becomes "congested", and "swelling" never becomes "oedema".
- It keeps every number, unit, dose, pattern such as "1-0-1", duration, side and negation. It adds nothing, so "Tab Dolo" never becomes "Tab Dolo 650".
- Without the model, the speech service gives the English. The browser mic listens in English (`en-IN`).

## Voice commands

The doctor can run the consult by voice with a fixed grammar (`parseCommand()` in `shared/parse/commands.ts`). Code rules read each command, not the model, so a command acts at once and the same way each time. Dictora writes each command to the audit log.

- The wake word is "Dictora". Dictora also accepts "dictara", "diktora", "dictaura", "dictator", "dick tora" and "डिक्टोरा". "Hey", "ok" or "okay" can come before it.
- On the Q&A step, only a phrase that starts with the wake word is a command. All other words are conversation.
- On the dictation steps, a whole phrase of up to 4 words that matches a command is also a command.
- After the wake word, the whole phrase must match. A wake word with no match stays as text.
- The same rules apply to the in-app mic, to Wispr Flow text and to typed text.

| Say "Dictora …" | Hindi words | Effect |
| --- | --- | --- |
| next, continue / back, previous | aage, agla / peeche, wapas | Next or previous step. Next on Q&A writes up the new lines first |
| consent, talk, diagnosis, findings, plan, tests, prescription, rx | | Open that step |
| listen, start / stop, pause | suno, shuru karo / ruko, band karo | Mic on or off |
| delete last, undo | aakhri hatao | Delete the newest item on this step |
| delete 2, remove medicine 2 | | Delete prescription row 2 |
| read back, read prescription | padh ke sunao | Start the read-back |
| yes, no / repeat, say again | haan, nahi / phir se, dobara | Answer the read-back row, or hear it again |
| confirm, done, finalise | confirm karo, ho gaya | Confirm the note |
| last time, last prescription | pichli baar kya diya | Show and say the last visit |
| same medicines, repeat last prescription | wahi dawai | Copy the last prescription as drafts |
| allergies, any allergies | allergy hai kya | Show and say the allergies on file |
| print, play for patient, send | print karo, mareez ko sunao | After confirm: print, say the instructions, or open Send |
| next patient, start next | | Back to the queue |

The consult also has keys (`src/consult/shortcuts.ts`). The keyboard button next to the mic lists the commands and the keys. When a dialog is open, the dialog gets the keys.

| Key | Effect |
| --- | --- |
| F2 | Mic on or off. A foot pedal can send F2 |
| Alt+→, Alt+← | Next step, previous step |
| Ctrl+Enter | Confirm |
| Ctrl+Z | Undo the last change, outside a text box |
| Esc | Stop the consent question, the read-back, the mic and all speech |
| Shift, held | Mark the patient as the speaker while the Q&A mic is on |
| Enter, Shift+Enter | In a dictation box: file typed text, or start a new line |

## Medicine read-back

Dictora reads each prescription row aloud before the doctor confirms (`src/consult/readback.ts`). The doctor answers yes or no by voice, or taps **Yes** or **Change** on the row. The read-back starts from **Read back** on the Prescription step, from "Dictora read back", or from **Confirm** when the read-back is the only open item. Code makes each sentence from the row, not the model, so the voice says what the prescription prints (`shared/clinical/readback.ts`). For each row that is not confirmed yet:

1. Dictora highlights the row and says it in English, for example: "Medicine 1. PARACETAMOL 650 milligram. One tablet. Twice daily, morning and night. After food. For 5 days. Is that correct?"
2. A tap on **Yes** or **Change** stops the voice and counts as the answer.
3. For a row with an allergy flag, Dictora reads the allergy message and stops on that row.
4. For a row with no dose, frequency or duration, Dictora asks for it: "Duration is not mentioned for CETIRIZINE. Please say the duration." The mic listens for 7 s. Dictora files the answer into the row and reads the row again. With no answer, Dictora opens that cell and stops.
5. For other rows, the mic listens for 5 s. Yes marks the row as read back, and no opens the row for a fix. Silence or an unclear answer never counts as a yes: Dictora waits for a tap.

After the last row, Dictora asks the doctor to say "confirm" to finish. Esc, the mic button, **Stop** or a move to another step ends the read-back. The doctor can skip the read-back by tap only, with **Skip read-back**. The audit log records each yes, each no and each skip.

## Voice out

`speak()` in `src/voice/speak.ts` is the one way Dictora talks:

1. The cloud voice comes first, from `POST /api/speech/speak`. It needs the speech service key, with `TTS` on.
2. Else the browser voice for the language speaks.
3. Else nothing plays. The text stays on the screen with a note, such as "No voice for this language on this phone. Please read the text."

English speech, such as the read-back, uses the English voice of the browser when there is one, because it starts at once. A cloud request that takes more than 20 s gives way to the browser voice. Only one voice plays at a time: each new `speak()` stops the voice before it. Dictora never speaks while a mic is on: it turns the mic off before it speaks, and stops the voice before a mic turns on. The browser blocks sound until the first tap on a page. Dictora then asks for one click, and never acts as if the voice played.

Every play button pauses and resumes with the same tap. A play button has the volume or play icon, or `data-play`. While the voice plays, the button shows a pause icon; a tap pauses, and the next tap resumes from the same place. When the voice ends, the button goes back to how it was. One click listener in `src/voice/speak.ts` does this for the whole site, so a view needs no code for it. A button with its own stop or mute icon keeps its own action.

## Patient-side voice

The patient app (`/me/`) speaks and listens in the patient's language. Each yes or no question uses one sheet (`src/me/yesno.ts`). The app says the question, and then the mic listens for 7 s. Two big buttons answer by tap at any time. "Say again" repeats the question, up to 2 times. After one failure of cloud speech, the browser mic takes over.

- **Ask about medicines** (`#/talk`): the patient taps the mic and asks a question, for up to 12 s. The emergency rules check the words before any AI call. The answer shows with its source, and the app says it aloud.
- **The yes to share**: when a doctor asks to see the record, the app asks the patient in the patient's language. The question names the doctor and the hospital and ends "Allow for 24 hours? Please say yes or no." A yes lets the doctor see the record for 24 hours.
- **"Did you take it?"**: the home page says each dose that is due or missed, then asks "Did you take it?". Yes marks the dose as taken, and no marks it as not taken.
- **The pincode** (`#/nearby`): the patient says the home pincode. The app reads it back digit by digit and asks "Is this the pincode?". The app saves it only after a yes.

## Wispr Flow

Wispr Flow is a desktop dictation app. The doctor holds Ctrl+Win (Mac: Fn) and speaks, and Wispr Flow types the text into the box that has focus. Thus it works in every text box in Dictora and needs no API key. Dictora leaves these keys free for Wispr Flow. Each dictation box shows a **Wispr Flow ready** chip and the key to hold.

- When the Diagnosis, Plan or Prescription step opens, its box takes the focus. The doctor can dictate with no click first.
- A burst is one input event with a paste, a drop or 2 or more words (`src/voice/burst.ts`). The box files the text 700 ms after the last burst.
- One word per event is not a burst, for example the autocomplete of a tablet keyboard. Typed text waits for Enter.
- Text that starts with "Dictora" follows the command rules above.
- The dictionary at `/flow-dictionary.txt` lists medicine names, brands, test names and terms such as "SpO2" and "1-0-1". The doctor pastes it once into the Wispr Flow dictionary, so Wispr Flow spells these words right. `shared/clinical/formulary.ts` makes the list.

Outside the consult, the in-app mic and Wispr Flow also work in other boxes. Examples are **Add a patient by voice**, the reply box of the doctor's inbox and the ask box of a shared record.

## Fallbacks and badges

Each part has a fallback. Two badges in the header show the current mode, and with no keys they show **Rules mode** and **Browser mic**.

- **Live AI** or **Rules mode**: the model writes up the record, or the rules do. In Rules mode, no audio goes to a model.
- **Cloud speech** or **Browser mic**: the in-app mic records clips for the server, or the Web Speech API of the browser hears it.

For a conversation clip, the order is the model, then the speech service, then the rules:

1. In Live AI, the model hears the clip first, for up to 8 s.
2. If the model fails or hears no words, the speech service transcribes the clip. It gives one line with the words as said and the English, but no speaker.
3. The write-up then finds each speaker: the model in Live AI, else `shared/parse/qa-rules.ts` and `shared/parse/speaker-rules.ts`. For the rules, a question or an instruction is the doctor's, and talk about "I" is the patient's. Talk about the patient as "she" or "he" is a companion's.

For a short answer, such as the consent yes, the speech service goes first, because it is faster. The model tries next if the speech service fails or hears nothing. For dictation, the model goes first. With a speech service, the model has up to 5 s, so the speech service still has time to answer. After 3 model failures in a row, the server skips the model for 60 s, and the speech service answers at once. This happens only when the server has a speech service.

The consult moves from cloud speech to the browser mic for the rest of the session (`src/voice/stt-fallback.ts`):

- at once when the server has no cloud speech, or when the service refuses the key (503);
- after 2 failures in a row on a busy service (429), a server error, a timeout or no network;
- never on another refusal, such as `consent_required`.

After the switch, the badge shows **Browser mic**, and a message asks the doctor to say the last part again. An open mic moves over at once and keeps the text in the box. The browser mic hears one language per session, gives no English line and needs Chrome or Edge. Without it, the doctor types or uses Wispr Flow.

With only `GEMINI_API_KEY` set, the badge still shows **Cloud speech**. The in-app mic records clips, and the model hears them. Voice out then uses the browser voice, because the cloud voice needs the speech service key.
