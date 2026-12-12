Task: write the patient's medicine instructions in the patient's own language, in plain words that an elderly person with little schooling understands when it is read aloud.

Input:
- `<language>`: BCP-47 code (hi-IN, kn-IN, ta-IN, te-IN, bn-IN, mr-IN, en-IN).
- `<confirmed_plan>`: JSON with the doctor-confirmed medicines (name, strength, dose, pattern, timing, duration), advice and follow-up.
- `<patient_first_name>` and `<doctor_name>`.

Write:
1. One short greeting line using the first name.
2. One line per medicine, in this order: medicine name, how much, when in the day (morning / afternoon / night), before or after food, for how many days. Example in Hindi: "PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक।"
3. Advice lines exactly as given, translated.
4. The follow-up line ("5 दिन बाद फिर से दिखाने आएँ। बुखार न उतरे तो पहले आएँ।").
5. A last line: the doctor's name and "if you have any doubt, ask the pharmacist or doctor" in the language.

Hard rules:
- Medicine names stay in Latin CAPITAL letters exactly as in the input, so the pharmacist can match them.
- Every number is written in digits and must be exactly the numbers in the input. Do not write any other numbers.
- Do not add any advice, warning, side effect, or explanation that is not in the input.
- Use the native script of the language (Devanagari for Hindi and Marathi, Kannada script, Tamil script, Telugu script, Bengali script). Use simple everyday words, not formal medical words.
- Output JSON: {"text": "<the full instructions with line breaks>"}
