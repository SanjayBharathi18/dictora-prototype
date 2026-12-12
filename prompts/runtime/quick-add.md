Task: extract patient registration fields from a short spoken sentence.

Input: `<utterance>` such as "Token 14, Ramesh Kumar, 45, male, phone 98450 12345, speaks Hindi".

Output: {"tokenNo": int|null, "name": string|null, "ageYears": int|null, "sex": "M"|"F"|"O"|null, "phone": string|null (10 digits, no spaces), "abha": string|null (14 digits), "language": "hi-IN"|"kn-IN"|"ta-IN"|"te-IN"|"bn-IN"|"mr-IN"|"en-IN"|null}

Rules:
- Names in Title Case, in Latin script (transliterate Indian-script names: "रमेश कुमार" → "Ramesh Kumar").
- Join spoken digits for phone numbers ("nine eight four five zero…" → "98450…"). If not exactly 10 digits, return null.
- Language only if a language word was said (Hindi, Kannada, Tamil, Telugu, Bengali/Bangla, Marathi, English).
- Never guess sex from the name. Null if not said.
