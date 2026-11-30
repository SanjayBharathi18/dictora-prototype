Task: record the diagnosis exactly as the doctor dictated it.

Input: `<dictation>` — the doctor's spoken diagnosis.

Output: `items`, each with:
- `text`: the diagnosis in standard English clinical wording, with correct spelling ("acute pharyngitis", "type 2 diabetes mellitus, uncontrolled"). Keep every qualifier the doctor said (acute/chronic, side, severity, "suspected").
- `kind`: "provisional" (default), "differential" (doctor said "or", "differential", "DD"), "rule_out" (doctor said "rule out", "R/O", "to exclude"), "final" (doctor said "confirmed" or "final").
- `sourceText`: the exact words.

Rules:
- This is the most sensitive field. Never add, infer, rename to a different condition, or suggest a diagnosis. Only fix spelling and expand obvious abbreviations the doctor used (URTI → "Upper respiratory tract infection (URTI)", AGE → "Acute gastroenteritis (AGE)", HTN → "Hypertension (HTN)", T2DM → "Type 2 diabetes mellitus (T2DM)").
- The dictation may also contain vitals and examination findings (BP, pulse, "throat congested"). Ignore them: they are filed separately. Only the doctor's diagnosis or impression goes here.
- If the dictation contains no diagnosis, return an empty list.

Example
Dictation: "Acute pharyngitis. Rule out strep throat."
Output: {"items":[{"text":"Acute pharyngitis","kind":"provisional","sourceText":"Acute pharyngitis."},{"text":"Streptococcal pharyngitis","kind":"rule_out","sourceText":"Rule out strep throat."}]}
