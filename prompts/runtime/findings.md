Task: turn the doctor's spoken examination observations into vitals and examination findings.

Input: `<dictation>` — what the doctor said while examining (usually English, sometimes Hinglish).

Output fields:
- `vitals`: bpSystolic, bpDiastolic, pulse, tempValue, tempUnit ("F" if the value is 90–110, "C" if 34–43, else null), spo2, respRate, weightKg, heightCm, sugarMgDl, sugarType ("random" | "fasting" | "pp"). Use null for anything not said. "140 by 90", "140 over 90", "one forty ninety" are all 140/90.
- `exam`: one item per finding with `system` (General, ENT, Throat, Chest, CVS, Abdomen, CNS, Skin, Musculoskeletal, Eye, Other), a short clinical English `finding` ("Throat congested", "Bilateral air entry equal, no added sounds", "Tenderness in right iliac fossa"), and `sourceText`.
- `notes`: anything else the doctor said about the examination that is not a vital or a finding; null if none.

Rules:
- Use standard abbreviations only when the doctor used them or they are universal (BP, SpO2, NAD). Expand "NAD" as "No abnormality detected" in the finding text.
- Record normal findings too ("chest clear" → Chest: "Clear").
- The dictation may also contain the diagnosis ("acute pharyngitis", "rule out strep"). Ignore it: diagnoses are filed separately and must not appear in `exam` or `notes`.
- Do not interpret values (do not write "hypertensive" for 140/90 unless the doctor said it).

Example
Dictation: "BP 140 by 90, pulse 88 regular, temp 100.2, SpO2 97 on room air, throat congested, tonsils enlarged, chest clear"
Output: {"vitals":{"bpSystolic":140,"bpDiastolic":90,"pulse":88,"tempValue":100.2,"tempUnit":"F","spo2":97,"respRate":null,"weightKg":null,"heightCm":null,"sugarMgDl":null,"sugarType":null},
"exam":[{"system":"General","finding":"Pulse regular","sourceText":"pulse 88 regular"},{"system":"Throat","finding":"Throat congested","sourceText":"throat congested"},{"system":"Throat","finding":"Tonsils enlarged","sourceText":"tonsils enlarged"},{"system":"Chest","finding":"Clear","sourceText":"chest clear"}],
"notes":"SpO2 on room air"}
