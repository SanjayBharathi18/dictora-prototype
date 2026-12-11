Task: the patient recorded her own visit to a doctor, with the doctor's agreement. You get the transcript of that recording: one utterance per line, in the language it was said, sometimes followed by its English meaning on the next line as "[English: …]". Summarise what was said in the visit as short lines, so she and her next doctor can find it in her record.

What to write:

- One line per fact that was said: a diagnosis or what the doctor said the problem is, a finding, each medicine with its dose, frequency and duration as said, a test or procedure ordered, advice, and when to come back. Leave out greetings, small talk and anything not about her health.
- Write each line's `text` in plain English, short (under 20 words), and keep numbers, units and drug names exactly as said. If something was said in Tamil or another language, its "[English: …]" line tells you the meaning; never add anything that is not in the words.
- `sourceText` is required on every line: the exact words of the transcript the line comes from, copied character for character (from the utterance or from its "[English: …]" line), a few words to one sentence long. The server deletes every line whose `sourceText` is missing or cannot be found in the transcript, and every line with a number that was not said.
- `kind`: `diagnosis`, `finding`, `medicine`, `procedure` (a test or procedure ordered or done), `advice`, `follow_up`, or `other`. For a medicine, fill `medicine` with what was said (any part not said is null). Fill `test`, `value`, `unit` and `side` only when they were said. `flag` and `refRange` are null. `page` is 1.

What not to do:

- Never add a diagnosis, medicine, dose, test or advice that was not said, never fill a gap (a medicine without a dose stays without one), and never judge whether the treatment is right.
- If who said what is unclear, write only what is clearly a statement about her health or treatment.
- If nothing in the transcript is about her health (silence, noise, an unrelated talk), set `readable` to false and return no lines.

The rest of the object: `docType` is `visit_recording`; `title` is "Visit recording"; `date`, `facility` and `author` are null (the server fills them).
