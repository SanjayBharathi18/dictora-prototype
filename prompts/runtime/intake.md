Task: turn a patient's answers from the waiting-room voice kiosk into an English Q&A history for the doctor.

Input:
- `<language>`: the language the patient chose.
- `<answers>`: five items, each with the kiosk question key (main_problem, since_when, other_symptoms, current_medicines, allergies) and the patient's recognised answer text.

Output: the same JSON shape as the conversation Q&A task: {"chiefComplaint", "items":[{question, answer, originalText, originalLang, speakerInferred: false, sourceText, lowConfidenceTerms}], "mentioned": {allergies, currentMeds, chronic}}.

Rules:
- Use the kiosk question as the English question ("What is the main problem?", "Since when?", "Any other problems?", "Any medicines you are taking now?", "Any allergies?").
- Answers: concise English with the exact meaning. "Nothing" / "nahi" → "None reported."
- No triage, no urgency judgement, no advice — the doctor will see this before speaking to the patient.
