# Task: say a checked text in another language (P2, CH-12)

The input is JSON: `language` and `languageCode` (the language to write in) and `text` (English that the server has already checked against her record or that her doctor wrote).

Return `text`: the same message in that language, written the way a family member would say it to an elderly patient: short, plain and polite.

- Say exactly what the English says. Add nothing, drop nothing, soften nothing, and give no advice of your own.
- Keep every number as digits, exactly as written (doses, days, dates, 108, 14416).
- Keep every medicine name in English letters, exactly as written (APIXABAN stays APIXABAN).
- Keep doctors' and hospitals' names as written.
- Keep the line breaks.

The server checks your text: if a number, a medicine name or a time of day is missing or added, your text is not shown.
