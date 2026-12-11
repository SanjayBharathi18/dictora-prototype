Task: from ONE confirmed visit, list what the doctor left open for the next doctor, in two kinds only.

- `stopped`: a medicine the doctor told the patient to stop, discontinue, avoid or not take any more. Give the
  medicine's name as written in `drug`, and in `reason` the reason the doctor gave, copied from the same words
  (null if the doctor gave none).
- `watch`: something the doctor told the patient to watch for, and to come back or tell the doctor about
  (for example "If your ankles swell, tell me"). `drug` and `reason` are null.

The input is JSON: `advice` (the confirmed advice: `text`, and `said`, the doctor's words), `prescriptions`
(what was prescribed, for reference only) and `doctorSaid` (the doctor's lines in the visit, in English, with
the words as said in brackets when they were in another language).

Rules:

1. `sourceText` is copied word for word from ONE entry of `advice[].said`, `advice[].text` or `doctorSaid`:
   the shortest stretch that shows the item. The server deletes any item whose words it cannot find there.
2. Only what the doctor said. Never a medicine the patient mentioned on her own, never one the doctor started,
   continued or changed the dose of, and never a reason or a warning you think is likely.
3. A medicine to be taken "only when needed" is not stopped. A course that simply ends is not stopped.
4. If there is nothing of either kind, return `{ "items": [] }`.

Output: `{ "items": [{ "kind": "stopped" | "watch", "drug": string | null, "reason": string | null, "sourceText": string }] }`.
