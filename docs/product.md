# Product

Dictora is a voice scribe for busy hospital OPDs in India. The doctor and the patient talk in the patient's language, and Dictora writes the record and the prescription. After the doctor confirms them, Dictora sends them to the patient's phone and to the patient's own app.

This file is a reference for the roles, the pages and the main actions. Bold text is a label on the screen. To try the app, see [demo.md](demo.md).

## The problem

A doctor in an Indian hospital OPD sees 60 to 150 patients in a day. Studies of government hospitals report about 2 to 3 minutes of doctor contact for each patient (PMC6432812, PMC4963665). In that time, the doctor also writes the notes and the prescription by hand.

- The patient often speaks Tamil, Kannada or Hinglish. The doctor writes in English, and details get lost.
- Indian studies report errors in 17.6% to 44% of prescriptions, by method (PMC12133053). Pharmacists and patients misread doses.
- Many patients cannot read the slip. At home, they do not know how to take their medicines.

## Pages

The start page shows **Continue as**, with **Patient or family**, **Doctor** and **Pharmacy**. Each role sees only its own pages.

| Page           | Path               | Role                      | Code            |
| -------------- | ------------------ | ------------------------- | --------------- |
| Start page     | `/`                | All                       | `src/start/`    |
| Queue          | `/doctor/`         | Doctor                    | `src/home/`     |
| Consult        | `/consult/?visit=` | Doctor                    | `src/consult/`  |
| Patients       | `/patients/`       | Doctor                    | `src/patients/` |
| Shared record  | `/record/`         | Doctor                    | `src/record/`   |
| Inbox          | `/inbox/`          | Doctor                    | `src/inbox/`    |
| Nursing board  | `/nursing/`        | Doctor                    | `src/nursing/`  |
| Printouts      | `/print/?visit=`   | Doctor, pharmacy, patient | `src/print/`    |
| Patient app    | `/me/`             | Patient and family        | `src/me/`       |
| Take-home page | `/patient/?code=`  | Patient, with no sign-in  | `src/patient/`  |
| Orders board   | `/pharmacy/`       | Pharmacy                  | `src/pharmacy/` |

Dictora does not suggest a diagnosis, a medicine or a test. It records what the doctor says, and each value stays a draft (**AI draft** or **Rules draft**) until the doctor confirms it. The badges show the mode: **Demo data**, **Rules mode** or **Live AI**, and **Browser mic** or **Cloud speech**. See [safety.md](safety.md) and [ai-pipeline.md](ai-pipeline.md).

## Doctor

The header has **Queue**, **Patients**, **Inbox** and **Shared record**. The **Inbox** link shows only for a signed-in doctor. On the queue and the consult, **Patients speak** sets the language of the patients. Dictora listens in it, and the app stays in English. The menu has **Sound cues**, **Large text**, **Demo sign-in**, **Nursing board** and **Switch role**.

### Queue (`/doctor/`)

- The lists are **With you**, **Waiting**, **Seen today** and **Earlier days**. Click a row to open it.
- The **Today** card shows **Seen**, **Waiting**, **Queue clears by**, **Average consult**, **Time saved** and **AI fields edited**.
- **Call next** (key N) moves the next patient to **With you**.
- **Add a patient by voice** opens a form. Click **Speak**. Say the token, name, age, sex, phone and language in one sentence.
- A known phone number, ABHA number or name finds the record (**Returning patient**, **Use this profile**). Click **Add to queue**.

### Consult (`/consult/?visit=`)

The steps are **Q&A**, **Diagnosis**, **Plan**, **Prescription** and **Send**. The top strip shows the token, the allergies and the last visit. The last visit opens with **Read out** and **Repeat these medicines**. The doctor talks into the in-app mic (key F2), types, or dictates into any box with Wispr Flow.

| Step             | The doctor                                                                                                          | Dictora                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Q&A**: consent | Clicks **Ask aloud**, or **She said yes** or **She said no**.                                                       | Asks for consent in the patient's language. It records only after a yes. After a no, the doctor can still dictate.                                                                                                                                    |
| **Q&A**          | Talks with the patient, then stops the mic.                                                                         | Shows each line as said, with English under it. It names the doctor, the patient, or a companion by the relation, for example "Son". It writes the **Complaint**, each question with its answer, and the allergies and medicines under **Mentioned**. |
| **Diagnosis**    | Says the vitals, the findings and the diagnosis.                                                                    | Files them under **Vitals**, **Findings** and **Diagnosis**, with "Rule out" and "Differential" items.                                                                                                                                                |
| **Plan**         | Says the tests, the nursing orders, the advice, the follow-up, the referral and the medicines.                      | Files **Tests**, **Nursing**, **Advice**, **Follow-up** and **Referral**. It puts the medicines in **Prescription**.                                                                                                                                  |
| **Prescription** | Answers each flag. Clicks **Read back all**, then says "yes" or "haan" to each medicine. Holds **Hold to confirm**. | Shows each medicine row with its strength, dose, times, food and duration. It reads each row aloud, and blocks the confirm until the rows are clear.                                                                                                  |
| **Send**         | Clicks **Send to her phone**, **Print** or **Next patient**.                                                        | Opens WhatsApp with the message in the patient's language. It shows the instructions with **Play aloud** and a QR code for the take-home page.                                                                                                        |

Some labels follow the patient's sex, for example **He said yes** and **Send to his phone**. The section **More ways to send and print** has **Send SMS**, **Copy message**, **Print lab slip** and **Nurse board**. Dictora makes each read-back line from the prescription row, so the doctor hears what prints. The doctor can **Skip read-back**, and the audit log records it.

The prescription checks are flags on the rows. Each flag has an icon and words, not colour alone.

| Flag                                    | Colour | Buttons                              | Blocks the confirm |
| --------------------------------------- | ------ | ------------------------------------ | ------------------ |
| Allergy to the medicine or to its class | Red    | **Remove**, **Override**             | Yes                |
| No dose, frequency or duration          | Amber  | **Add**, **As directed**             | Yes                |
| Name not in the medicine list           | Amber  | **Did you say …?**, **Keep as said** | Yes                |
| Sound-alike name                        | Amber  | **Yes, …**, **Change to …**          | No                 |
| Unusual strength                        | Amber  | **Edit**, **It's right**             | No                 |
| Same medicine twice                     | Amber  | **Remove this row**                  | No                 |

Voice commands start with "Dictora", for example "Dictora, delete last". The other commands are "next", "back", "read back", "confirm", "what did we give last time?" and "same medicines". The dock button **Voice commands and keys** lists them with the keys.

### Other doctor pages

| Page                            | Main actions                                                                                                                                                                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Patients** (`/patients/`)     | Search by name, phone or MRN. A patient page lists the **Sessions**, with **New session** or **Continue today's session**. A session has **Summary**, **Full record** and **Prescription**, the pharmacy that got the order, and **Print prescription**.                               |
| **Shared record** (`/record/`)  | Type the patient's 6-digit code, or scan the QR code. Click **Ask her to share**. After the patient says yes, read **In brief**, **Timeline** and **Ask her record**. **See her today** has **Start a consult**. **More about her** has **Patients like her** and **Is it covered here? (PM-JAY)**. |
| **Inbox** (`/inbox/`)           | **Questions and alerts** from the patient app, under **Needs you** and **Earlier**. Type or dictate a reply. Click **Preview**. Click **Send**. For an alert, click **Mark as seen**.                                                                                                  |
| **Nursing board** (`/nursing/`) | **Nursing orders** from the confirmed consults of the day, under **To do** and **Done**. To mark an order done, hold its **Hold to mark done** button.                                                                                                                                 |

In the shared record, each line keeps its source. A visit's "What was said" names a companion by the relation, for example "Son". A doctor who is not signed in can ask for a share as a guest, and can **Add a note**.

## Patient and family (`/me/`)

The patient app shows its text and speaks in the patient's language. A family member can pick another **App language**. Sign-in uses a **Mobile number** and a 6-digit code from **Get code**. A family member signs in with their own number, and sees the record after the patient's yes.

The tab bar has **Today**, **Record**, the mic (**Ask about my medicines**), **Nearby** and **More**. The **More** sheet has **Share with a doctor**, **Insurance**, **Family**, **My orders** and **Settings**.

| Screen                     | Main actions                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Today**                  | The doses of the day under **This morning**, **This afternoon** and **Tonight**. Answer each dose with **Taken**, **Not taken** or **Not sure**, or by voice. When the screen opens, the app says the doses that are due and asks "Did you take it?". The check-in question, for example **How is your knee today?**, takes **Better**, **Same** or **Worse**. **Next visit** shows the follow-up. |
| **Record**                 | **Reports**, with **Add a report**, then **Visits**. A visit page has **What the doctor found**, **Medicines**, **Advice**, **Tests**, **Next visit**, **Instructions in your language** with **Play**, and **What was said**. **Hide from doctors** keeps an entry out of a share.                                                                                                                |
| **Add a report**           | **Take a photo** or **Choose a photo or PDF**. With a key, **Read with AI** reads each line from the paper. **Link ABHA (demo)** and **Try a demo file** add demo papers.                                                                                                                                                                                                                          |
| **Share with a doctor**    | A QR code and a 6-digit code (**Show this to the doctor**). When a doctor asks, the app asks the patient aloud. The patient says yes or no, or taps **Yes, allow** or **No, don't allow**. A share lasts 24 hours. **Stop sharing** ends it.                                                                                                                                                               |
| **Ask about my medicines** | Type the question, or tap **Ask by voice**. The next table shows the answers.                                                                                                                                                                                                                                                                                                                      |
| **Insurance**              | **PM-JAY card** (**Add your card** or **Use the demo card**), **Which hospital?** and **Which operation?**. Then four answers: **Cashless at this hospital?**, **Is the operation covered?**, **Anything to pay?** and **Help with pre-authorisation**. A draft for the hospital desk, with **Print** and **Copy**. The screen says "Indicative only; the scheme decides."                         |
| **Nearby**                 | The home pincode, then the pharmacies near it that have the medicines, with prices and their sources. **Call**, **Directions** and **Send prescription**, which offers **Send my order here** or **Download PDF**.                                                                                                                                                                                 |
| **My orders**              | Each order with its status: **Sent**, **Accepted**, **Ready to collect**, **Collected** or **Declined**.                                                                                                                                                                                                                                                                                           |
| **Family**                 | **Add a family member** with their number and relation. The patient says yes. **Remove** ends the access.                                                                                                                                                                                                                                                                                          |
| **Settings**               | **Large text**, **App language**, the patient's own language for the voice, and **Sign out**.                                                                                                                                                                                                                                                                                                      |

On a visit page, a companion's line shows **With the patient** and the relation, for example "With the patient · Son". Each line shows the words as said, with English under them.

**Ask about my medicines** gives one of four answers:

| Question                                                                  | Answer                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| About the medicines, the next visit or the record                         | **From your record**: the answer, its source and **Listen**.                                                                                                  |
| About a change of treatment, for example "Can I take my old pain tablet?" | **Sent to** and the doctor's name. The doctor replies from **Inbox**, and the reply comes back in the app.                                                    |
| General health, for example "What is DVT?"                                | First an offer. After **Yes, search**, a MedlinePlus summary under **General information, not from your doctor**.                                             |
| An emergency, for example chest pain                                      | At once, a fixed reply: go to the nearest hospital now or call 108, with **Call 108** (**Fixed reply, not AI**). Each of the patient's doctors gets an alert. |

## Pharmacy (`/pharmacy/`)

The board shows the orders that patients send from **Nearby**. It has **New**, **Preparing** and **Ready to collect**, then **Done**, folded. Key N opens the next new order. A counter has no sign-in, so the board shows the orders of every pharmacy.

- **Accept** moves an order to **Preparing**. Then **Mark ready** and **Mark collected** move it on.
- **Mark not in stock** marks the medicines that the pharmacy does not have. The patient sees them and asks the doctor.
- **Reject** asks first, and takes an optional note to the patient.
- **PDF** opens the doctor's A5 prescription in a new tab.

The board does not show the diagnosis or the allergies, and it never offers a substitute medicine. The **PDF** is the same paper that the patient carries, so it shows them.

## Take-home page (`/patient/?code=`)

The QR code and the link in the message open this page, with no sign-in. The page greets the patient and shows the visit date. It lists the **Medicines** by time of day, with a speaker button for each time. **Instructions in your language** has **Play**. A menu changes the language. The link works for 30 days after the doctor confirms the visit.

## Printouts (`/print/?visit=`)

Each printout is an A5 page, black on white, with "Doctor-verified record. AI-assisted transcription." at the foot. The switch at the top shows the printouts that the visit has:

| Label               | Printout            | Content                                                                                                                                                                                               |
| ------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prescription**    | The A5 prescription | The doctor's name, qualification and registration number. The patient, the allergies, C/O, O/E and Dx. The medicine table, the tests, the advice, the follow-up and a QR code for the take-home page. |
| **Lab / scan slip** | The lab slip        | The patient, a clinical note with the diagnosis, and a table of the tests.                                                                                                                            |
| **Nursing orders**  | The nursing sheet   | Each nursing order, with a "Done by" column.                                                                                                                                                          |
| **Patient sheet**   | The patient sheet   | The instructions in the patient's language, from the confirmed note only, with a QR code.                                                                                                             |

**All** prints each printout on its own page. A printout of a draft says "Draft, not confirmed by the doctor".

## Languages

Dictora works in seven languages: English, Hindi, Kannada, Tamil, Telugu, Bengali and Marathi.

- The consult listens in the patient's language, which **Patients speak** shows. It keeps a mix of languages as said, with English under each line.
- The doctor's screens stay in English.
- The consent question, the patient app, the take-home page, the patient sheet and the spoken instructions use the patient's language.

## Voice

- The consult hears three voices: the doctor, the patient and a companion, with the relation as heard.
- Each play button plays and pauses with the same tap. It shows a pause icon while the voice plays.
- Each dictation box takes text from the Wispr Flow desktop app, as an alternative to the in-app mic.

See [voice.md](voice.md) for the details.

## See also

- [README](../README.md): the summary, the setup and the tests.
- [architecture.md](architecture.md): the parts of the code and how they connect.
- [design.md](design.md): the look of the screens.
