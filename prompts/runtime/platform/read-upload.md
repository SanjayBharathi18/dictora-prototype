Task: read the attached file (a photo or a PDF of a medical paper the patient uploaded) and copy out what is printed or written on it, line by line, with the page each line is on.

What to copy:

- Every result, impression or conclusion, finding, diagnosis, medicine, procedure, advice and follow-up that is printed or handwritten on the paper. Copy each one as one line, exactly as written: the same words, numbers, units, drug names, abbreviations ("BD", "1-0-1", "KL grade IV") and spelling. Do not correct, expand, translate or reword anything.
- `page` is the 1-based page of the file the line is on (1 for a photo).
- `kind`: `lab_value` for a test with a value ("HbA1c 7.9 %"); `impression` for a report's conclusion or impression; `finding` for any other reported finding; `diagnosis`; `medicine`; `procedure` (done or planned); `advice`; `follow_up`; `other` for anything else worth keeping (a complaint, history).
- Fill `test`, `value`, `unit`, `refRange` and `flag` only when the paper prints them. `flag` is `high`, `low` or `abnormal` only when the paper marks it (an H or L, an asterisk, bold "abnormal"), `normal` only when the paper says so; otherwise null. Never decide yourself whether a value is high or low.
- Fill `side` (`right`, `left`, `both`) only when the line names the side.
- For a medicine line, fill `medicine` with the name, strength, dose, frequency and duration exactly as written; any part not written is null.
- `sourceText` is always null for a file.

What not to do:

- Never interpret an image. If the file is a medical image itself (an X-ray film, a scan, an ECG trace, a photo of a wound or of a body part) and not a printed or written paper, set `readable` to false and return no lines. Describe nothing you see in an image; copy only text.
- If you cannot read a word or a number with confidence, leave that line out rather than guess.
- If nothing on the file can be read (a blur, a blank page, a photo that is not a medical paper), set `readable` to false and return no lines.
- Leave out the patient's phone number, address and ID numbers; keep her name out of the lines.

The rest of the object:

- `docType`: what the paper is (`prescription`, `lab_report`, `imaging_report` for a radiology or scan report, `discharge_summary`, `referral_letter`, else `other`). The patient's own guess is given; the paper decides.
- `title`: a short title for her timeline, in the paper's language, from what is printed ("Renal function test", "X-ray report, both knees"). No new facts.
- `date`: the date printed on the paper (the report or prescription date), as YYYY-MM-DD; null if none is printed or it is unclear.
- `facility`: the hospital, clinic or lab named on it; null if none. `author`: the doctor, radiologist or pathologist who signed it; null if none.
