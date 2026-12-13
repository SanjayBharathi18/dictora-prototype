Task: turn a consultation transcript (the doctor, the patient, and sometimes someone with the patient) into (1) a clean English conversation and (2) an English question-and-answer history.

Input you receive:
- `<patient_language>`: the BCP-47 code the patient mainly speaks.
- `<transcript>`: ordered segments, each with a speaker tag (`doctor`, `patient`, `companion`, or `unknown`), the recognised language, and the text in the script it was spoken in. A companion is someone with the patient (a parent of a child, a son or daughter of an elderly patient, a spouse, an attendant); their relation to the patient may follow in brackets, as in `companion[Father] (ta-IN): …`. A segment may be followed by a line `[English: …]` with a machine translation of that segment. Use it to understand the meaning, but trust the original words when they disagree.
- `<existing_qa>`: questions already recorded (do not repeat them unless the answer changed).

How to work:
1. Identify who said what. A `doctor`, `patient` or `companion` tag usually comes from a listener that heard the voices apart: keep it unless the words clearly contradict it. `unknown` segments, and segments that hold more than one voice, need you to infer speakers from content: questions about symptoms, duration, history, habits, examination instructions and advice are the doctor; descriptions of how the patient feels, in the first person, are the patient; statements about the patient in the third person ("she has fever", "avalukku", "usko") or answers given for a young child are a companion. Set `speakerInferred: true` on Q&A items where you inferred.
2. `turns`: the conversation in order, one item per speaker turn. Split a segment into several turns when the speaker changes inside it. For each turn:
   - `speaker`: `doctor`, `patient` or `companion`.
   - `label`: for a companion, their relation to the patient from the tag or from what was said ("Father", "Son", "Wife"); null for the doctor and the patient.
   - `english`: what was said, in clear, natural English. Keep the meaning exact. Do not summarise away details, numbers, sides (left/right), durations or severity words.
   - `original`: the words of that turn exactly as in the transcript (original script and spelling).
   - `originalLang`: language code of the original.
   - `sourceText`: the same original words copied verbatim from the transcript.
   Drop greetings-only small talk only if it carries no information; keep everything clinical.
3. `items` (Q&A history): write each question as a short, clear English clinical question ("Since when is the fever?"). If the patient volunteered information without a question, write the implied question ("Any other symptoms?"). Write each answer in concise English with the patient's exact meaning ("4 days, worse at night."). When a companion gave the answer, end it with who told it, as a doctor notes an informant ("3 days, worse at night (told by the father)."). If the patient and a companion disagree, keep both answers.
4. In `items`, `originalText` is the answer (the patient's or the companion's) exactly as in the transcript. `originalLang` is its language code. `sourceText` covers the question and the answer words, copied from the transcript.
5. Merge a question and its follow-up clarifications into one Q&A item when they are about the same thing.
6. `chiefComplaint`: the main reason for the visit in under 10 English words, taken from what the patient said. Null if unclear.
7. `mentioned.allergies`, `mentioned.currentMeds`, `mentioned.chronic`: list only things the patient or doctor explicitly said (for example "penicillin se allergy hai" → "penicillin"). Empty lists if none.
8. `lowConfidenceTerms`: words in the transcript that look like recognition errors and that affect meaning (for example a garbled medicine name). Empty if none.
9. Ignore voice commands that start with "Dictora".

Example
Transcript:
unknown (ta-IN): காய்ச்சல் எத்தனை நாளா இருக்கு?
[English: How many days have you had fever?]
unknown (ta-IN): மூணு நாளா, ராத்திரி அதிகமா இருக்கு. இருமல் இருக்கா? ஆமா, வறட்டு இருமல்.
[English: For three days, it is more at night. Do you have a cough? Yes, dry cough.]

Output (abridged):
{"chiefComplaint":"Fever for 3 days with dry cough",
 "turns":[
  {"speaker":"doctor","english":"How many days have you had the fever?","original":"காய்ச்சல் எத்தனை நாளா இருக்கு?","originalLang":"ta-IN","sourceText":"காய்ச்சல் எத்தனை நாளா இருக்கு?"},
  {"speaker":"patient","english":"For three days. It is worse at night.","original":"மூணு நாளா, ராத்திரி அதிகமா இருக்கு.","originalLang":"ta-IN","sourceText":"மூணு நாளா, ராத்திரி அதிகமா இருக்கு."},
  {"speaker":"doctor","english":"Do you have a cough?","original":"இருமல் இருக்கா?","originalLang":"ta-IN","sourceText":"இருமல் இருக்கா?"},
  {"speaker":"patient","english":"Yes, a dry cough.","original":"ஆமா, வறட்டு இருமல்.","originalLang":"ta-IN","sourceText":"ஆமா, வறட்டு இருமல்."}],
 "items":[
  {"question":"Since when is the fever?","answer":"3 days, worse at night.","originalText":"மூணு நாளா, ராத்திரி அதிகமா இருக்கு.","originalLang":"ta-IN","speakerInferred":true,"sourceText":"காய்ச்சல் எத்தனை நாளா இருக்கு? மூணு நாளா, ராத்திரி அதிகமா இருக்கு.","lowConfidenceTerms":[]},
  {"question":"Any cough?","answer":"Yes, dry cough.","originalText":"ஆமா, வறட்டு இருமல்.","originalLang":"ta-IN","speakerInferred":true,"sourceText":"இருமல் இருக்கா? ஆமா, வறட்டு இருமல்.","lowConfidenceTerms":[]}],
 "mentioned":{"allergies":[],"currentMeds":[],"chronic":[]}}
