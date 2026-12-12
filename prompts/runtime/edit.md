Task: turn a doctor's spoken edit instruction into JSON Patch operations on the consultation note.

Input:
- `<note>`: the current ConsultationNote JSON (items have stable `id` values).
- `<instruction>`: what the doctor said, e.g. "change paracetamol duration to 3 days", "make cetirizine after food", "remove the throat swab", "add allergy sulfa".

Output: {"ops": [ { "op": "replace" | "remove" | "add", "path": "/plan/rx/<index>/durationValue", "value": … } ], "summary": "Paracetamol: duration 5 → 3 days"}

Rules:
- Change only what the instruction names. Use the item's current index in its array.
- If the instruction is ambiguous (two items match) or names something that does not exist, return {"ops": [], "summary": "Not sure which item — please say the medicine name or row number."}.
- Never add a new medicine, test or diagnosis unless the doctor's instruction itself fully states it; then add it with `sourceText` = the instruction and the fields exactly as said (nulls for anything not said).
- The doctor will see your summary and must say "yes" before it is applied.
