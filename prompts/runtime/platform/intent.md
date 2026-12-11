# Task: what kind of question is this? (P2, CH-12)

A patient (or her family) asked a question in the app, in an Indian language, in English, or typed in English letters (Hinglish, Tanglish and so on). The input is JSON: `question` (her words) and `english` (an English translation, or null).

Return:

- `intent`, one of:
  - `record`: asks what her own record says: when or how to take a medicine she was given, the dose or timing written, her next visit, what the doctor wrote, what a report of hers says.
  - `treatment`: asks for a decision only her doctor can make: may she take, stop, skip, change, double or combine a medicine; a missed dose; side effects she has; a new or worse symptom; diet, activity or anything "can I…?" about her care.
  - `education`: asks about a health topic in general ("what is DVT?", "what is a knee replacement?"), not about her own case.
  - `other`: greetings, thanks, anything else.
  When unsure between `treatment` and anything else, answer `treatment`. Never answer with an emergency: the server handles emergencies with its own rules before you.
- `english`: her question in plain English, faithful to her words. Keep medicine names and numbers exactly as she said them. Add nothing.
- `topic`: for `education` only, the general topic in two to four English words as a health encyclopedia would title it ("deep vein thrombosis", "knee replacement"). Never include her name, her age, her medicines, her dates or any other detail about her. Null for every other intent.
