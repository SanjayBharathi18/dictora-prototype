# Demo

This file lists the demo data, the demo sign-in, the reset and two walk-throughs. All people, doctors and hospitals in the demo are fictional, and the screens show the **Demo data** badge. Bold text is a label on the screen. Text in `code` is what to say or type.

## Demo data

With `DEMO_MODE=on` (the default), the server loads the demo data into an empty database. The seed starts in `server/db/seed.ts`, and the knee journey cast is in `shared/demo/meenakshi.ts`. Dates count back from the day of the seed.

| Doctor                                     | Hospital                                               | Notes                                                                                   |
| ------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Dr Ananya Rao, MBBS, MD (General Medicine) | City District Hospital, Bengaluru                      | The default doctor when nobody signs in. Meenakshi's general physician. Tokens from 1.  |
| Dr Vikram Shetty, MS (Orthopaedics)        | Banyan Tree Orthopaedic Hospital, Jayanagar, Bengaluru | The knee surgeon. The hospital is on the PM-JAY list for orthopaedics. Tokens from 501. |

The queue at City District Hospital on the day of the seed:

| Token | Patient        | Age, sex | Language | State                                                                       |
| ----- | -------------- | -------- | -------- | --------------------------------------------------------------------------- |
| 11    | Priya Sharma   | 29 F     | Hindi    | Seen: acute viral fever                                                     |
| 12    | Mohammed Irfan | 52 M     | Hindi    | Seen: diabetes follow-up, with a tetanus injection on the **Nursing board** |
| 13    | Suresh Gowda   | 38 M     | Kannada  | Waiting                                                                     |
| 15    | Lakshmi        | 62 F     | Tamil    | Waiting                                                                     |
| 16    | Anjali Das     | 24 F     | Bengali  | Waiting                                                                     |

Ramesh Kumar (45 M, Hindi, phone 98450 12345) is not in the queue. He has a penicillin allergy and a visit 49 days ago. Add him by voice, and his phone number finds his record.

The knee journey cast:

- Meenakshi Sundaram, 72 F, Tamil, phone 90000 00021. She has type 2 diabetes, high blood pressure, a sulfa allergy and osteoarthritis of the right knee.
- Her record has three visits with Dr Ananya Rao, a knee X-ray report, an old prescription and two ABHA records (demo). Her home pincode is 560011.
- Karthik, her son, phone 90000 00022, has family access with her recorded yes.
- The **Patients like her** panel uses 150 synthetic past knee replacements at Banyan Tree. The **Nearby** screen uses real pharmacies and prices, with **Demo stock**.

## Demo sign-in

The patient app has no fixed code. The server makes a new random 6-digit code for each request, and the code lasts 5 minutes with 5 tries. The demo sends no SMS, so the app shows the code on the screen.

1. Open `/me/`.
2. Tap a phone chip: **Demo: Meenakshi, 90000 00021** or **Karthik (son), 90000 00022**.
3. Tap **Get code**.
4. Tap the **Demo code** chip. The app signs in when all 6 digits are in.

A doctor signs in from the header menu, under **Demo sign-in**. With demo mode off, neither sign-in is available.

## Reset the demo

A reset deletes every change and loads the demo data again. The demo accounts and doctors stay signed in. Dates count from the day of the reset, so reset on the day of the demo. No page has a reset button.

- With the server on, send `POST /api/demo/reset` with a JSON content type.
- On a hosted deploy, also send the `x-demo-admin` header with the `DEMO_ADMIN_CODE` value.
- With the server stopped, run `npm run seed`.

```sh
curl -X POST -H "content-type: application/json" http://localhost:8080/api/demo/reset
curl -X POST -H "content-type: application/json" -H "x-demo-admin: $DEMO_ADMIN_CODE" https://<host>/api/demo/reset
```

## The knee journey

Meenakshi is 72, speaks Tamil and needs a knee operation. Her son Karthik helps her, and Dr Vikram is the surgeon. Reset the demo, then open three windows:

- A, Karthik's phone: `/me/`. Sign in as Karthik.
- B, Meenakshi's phone: `/me/` in a private window. Sign in as Meenakshi. A browser holds one patient sign-in.
- C, Dr Vikram's laptop: a second tab in window A, on the **Doctor** pages. In the menu, pick **Dr Vikram Shetty, Banyan Tree Orthopaedic Hospital** under **Demo sign-in**.

The table shows the screens with no keys. Her phone shows Tamil, and the steps give the English labels. Do the steps in order.

| #   | Who          | Do this                                                                                                                                                                                                                                                                                                                              | You see                                                                                                                                                                                                        |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A            | Tap **More** → **Settings**. Set **App language** to **தமிழ்**. Tap **Today**.                                                                                                                                                                                                                                                        | The app in Tamil, with her doses for the day.                                                                                                                                                                  |
| 2   | B, C         | B: tap **More** → **Share with a doctor**. C: click **Shared record**. Type her code. Click **Ask her to share**. B: say `ஆமா`, or tap **Yes, allow**. C: in **Ask her record**, type `any GI bleed history?`. Click **Ask**.                                                                                                        | B: a QR code and a 6-digit code. C: **Her record, in brief**, with her problems, medicines, allergy and open loops, each with its source. Then the closest passages about her gastritis on diclofenac, quoted. |
| 3   | C            | Under **See her today**, click **Start a consult**. Click **She said yes**. On **Diagnosis**, type `Primary osteoarthritis of the right knee, severe, KL grade 4.` On **Plan**, type `Right total knee replacement under PM-JAY. Physiotherapy before surgery. Review after 2 weeks.` On **Prescription**, hold **Hold to confirm**. | Token 501. The diagnosis and the plan as drafts, then the **Doctor-verified** note.                                                                                                                            |
| 4   | C            | Go back to **Shared record**. Under **More about her**, read **Patients like her**.                                                                                                                                                                                                                                                  | Similar past patients at Banyan Tree, their progress after surgery, and "Demo data: synthetic patients".                                                                                                       |
| 5   | A            | Tap **More** → **Insurance**. Tap **PM-JAY card** → **Use the demo card**. Under **Which hospital?**, pick Banyan Tree.                                                                                                                                                                                                              | The knee replacement from her record, four answers, a checklist and a draft for the Arogya Mitra desk. "Indicative only; the scheme decides."                                                                  |
| 6   | Presenter, B | Send the After surgery call (below). B: tap the mic. Type `When do I take the blood thinner?`. Tap **Ask**.                                                                                                                                                                                                                          | The consult from step 3 moves back 20 days, and a discharge from 7 days ago appears. **From your record**: the apixaban row of the discharge prescription, with **Listen**.                                    |
| 7   | B, C         | B: type `Can I take my old pain tablet?` in English. Tap **Ask**. C: click **Inbox** and open the question. Type a reply, for example `Do not take the old diclofenac. Take paracetamol 650 after food.` Click **Preview**. Click **Send**.                                                                                          | B: **Sent to Dr Vikram Shetty**. C: her words and the lines of her record about them. B: **Today** shows "Dr Vikram Shetty replied". The reply is in English, with a note in Tamil.                            |
| 8   | B, C         | B: ask `What is DVT?`. Tap **Yes, search**. Tap **Ask by voice**. Say `நெஞ்சு வலிக்குது` (my chest hurts). C: open the alert in **Inbox**. Click **Mark as seen**.                                                                                                                                                                     | B: a MedlinePlus summary under **General information, not from your doctor**. Then, at once, the fixed reply in Tamil with **Call 108**. No AI runs. C: an emergency alert.                                    |
| 9   | A            | Tap **Nearby**. On Shriniwas Medicals, tap **Send prescription** → **Send my order here**. Open `/pharmacy/` in a new tab. Open the order under **New**. Click **Accept**.                                                                                                                                                           | The 7 discharge medicines, and the pharmacies near 560011 with prices and sources. "Order sent to Shriniwas Medicals". The order moves to **Preparing**.                                                       |
| 10  | A, B, C      | Between 19:00 and 21:00, open **Today** on A. Answer "Did you take it?" with **Taken**. On B, tap **Better** under **How is your knee today?**. On C, reload her record.                                                                                                                                                             | A: each evening dose shows **Taken**. C: the "Since" row in **Her record, in brief**, with the doses, "Better", her questions and the alert.                                                                   |

The After surgery call is below. On a hosted deploy, add the `x-demo-admin` header.

```sh
curl -X POST -H "content-type: application/json" http://localhost:8080/api/demo/journey/after-surgery
```

After surgery stays until the next reset. At other times of day, step 10 asks about the doses due then. To end the share, tap **Stop sharing** under **Share with a doctor** on B.

## A doctor consult in 5 steps

Use City District Hospital: under **Demo sign-in**, pick Dr Ananya Rao or "Not signed in". The sample lines are in `shared/demo/script.ts`.

1. On the start page (`/`), click **Doctor**. Click **Add a patient by voice**. Click **Speak**. Say `Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi`. Click **Add to queue**. Click his row under **Waiting**.
2. Click **Ask aloud**, or click **He said yes**. Tap the mic (F2). Talk with him in Hindi or Hinglish. Stop the mic. Dictora writes up the complaint and each question with its answer.
3. On **Diagnosis**, say or type `BP 140 by 90, pulse 88, temp 100.2, SpO2 97, throat congested, tonsils enlarged, no exudate, chest clear. Acute pharyngitis. Rule out strep throat.`
4. On **Plan**, say or type `Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night. Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles, plenty of fluids. Review after 5 days, earlier if fever persists.`
5. On **Prescription**, say `Cetirizine 10 one tablet at night for 5 days.` to fix the amber row. Say `Amoxicillin 500 one capsule three times a day for 5 days.` to see a red allergy flag. Click **Remove**. Click **Read back all**. Say "yes" to each medicine. Hold **Hold to confirm**. Click **Send to his phone**: WhatsApp opens with the message in Hindi.

After the send, **Print** gives the A5 prescription, and **More ways to send and print** has **Print lab slip**. The diclofenac injection goes to the **Nursing board**.

## No keys and keys

Dictora runs with no API keys. To add keys, follow the setup in the [README](../README.md). The `.env.example` file lists each key.

| Part               | No keys                                                                                                                                                                                  | With keys                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Badges             | **Rules mode** (in the patient app, **Rules mode (no AI)**) and **Browser mic**                                                                                                          | **Live AI** with `GEMINI_API_KEY`. **Cloud speech** with `SPEECH_API_KEY`, or with the Gemini key alone.                |
| Consult lines      | The browser's speech recognition writes the words. The speaker comes from **Auto**, **Doctor** or **Patient**, and from rules.                                                           | The model hears each clip, tells the doctor, the patient and a companion apart, and adds English under each line.       |
| Drafts             | Rules file the dictation as a **Rules draft**.                                                                                                                                           | The model writes each draft as an **AI draft**, and code checks each one.                                               |
| **Ask her record** | The closest passages, quoted.                                                                                                                                                            | A quoted answer, with each sentence checked against its source.                                                         |
| Patient answers    | Answers from fixed templates. A question in another language reaches the doctor as said, not translated. The doctor's reply reaches the patient in English, with a note in the patient's language. | Answers with quotes from the record. Translation both ways, with a check that numbers and medicine names stay the same. |
| Voice              | The browser's voice, if the browser has one.                                                                                                                                             | The cloud voice in Indian languages, with `SPEECH_API_KEY`.                                                             |
| Photos             | Report and card photos stay unread.                                                                                                                                                      | The model reads report photos and PM-JAY card photos.                                                                   |

If a model fails, Dictora tries the next model, then the rules. If cloud speech fails, the browser mic takes over. See [ai-pipeline.md](ai-pipeline.md) and [voice.md](voice.md).
