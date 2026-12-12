<div align="center">

# Dictora

### The doctor talks. Dictora writes. The patient understands.

**A voice scribe for busy hospital OPDs in India.**<br>
The doctor and the patient just talk, in the patient's own language. Dictora writes the record and the prescription, and sends it to the patient's phone.

<a href="https://dictora-prototype-production.up.railway.app/"><img alt="Live demo, hosted on Railway" src="https://img.shields.io/badge/Live_demo-Hosted_on_Railway-0F1E2A?style=for-the-badge&labelColor=0A6E6E"></a>

<sub>Built for <b>India Runs on Voice</b> (Scaler × Wispr Flow), Healthcare track.</sub>

</div>

---

## The problem

An OPD doctor in an Indian hospital sees 60 to 150 patients a day, with a few minutes for each one. A large part of those minutes goes to **writing**: the history, the findings, the diagnosis and the prescription, all by hand. That is time the doctor does not spend looking at the patient.

The writing is also where things go wrong:

- **Language.** The patient speaks Tamil, Kannada or Hinglish. The doctor writes in English and translates in their head, so details get lost.
- **Patient records.** The record is a paper slip that the patient carries. It is often hard to read, fields are missing, and the next visit starts from zero.
- **Handover.** The pharmacist has to decode the handwriting. Tests and injections that the doctor orders aloud get lost between the doctor, the nurse and the lab.
- **The patient.** Many patients cannot read the slip. They go home unsure how to take their medicines.
- **The queue.** Every minute of writing slows the line. Patients with high token numbers are sent home when the OPD closes.

## The product

- **One language for the clinic.** The doctor picks the language their patients speak, one time. The app itself stays in English.
- **Consent, then conversation.** Dictora asks the patient for consent aloud, in their language. Then the doctor and the patient talk normally. Dictora transcribes, translates, and writes the conversation as Doctor and Patient turns in English, with the original words kept.
- **Diagnosis and plan as bullet points.** The doctor speaks the findings, the diagnosis, the tests and the advice. Each one is filed in the right place.
- **A prescription that is checked.** Medicines go into a typed table. Missing doses, sound-alike drugs and allergy clashes are flagged. Each medicine is read back aloud for the doctor's "yes". Nothing is final until the doctor confirms.
- **Sent to the patient's phone.** The prescription goes to the patient on WhatsApp or SMS: instructions in their language, the schedule in English, and a link to hear it again.
- **A record for the next visit.** A returning patient is found by phone number, with the last visit and prescription on screen. The pharmacy and the nurse get their own boards.

Dictora **never suggests** a diagnosis or a medicine. It records and formats what the doctor says, and the doctor checks every line.

**For the patient.** The record belongs to her. On her phone (`/me/`), in her language:

- **Her record from every hospital**, each line with its source: visits, reports she photographs, recordings of a visit, ABHA records (demo). Her family can help, with her yes.
- **Shared with the next doctor by her spoken yes.** The doctor sees a one-screen brief with sources, can ask her record and start the consult. She can stop sharing at any time.
- **Talk to my prescription.** She asks about her medicines by voice, in her language, and hears the answer from her own record with its source. A question about changing treatment goes to her doctor's inbox; an emergency gets one fixed reply: go to a hospital or call 108.
- **Did you take it?** Her doses for the day, answered by voice or a tap. Her doctor sees them "since her last visit".
- **Is it covered by PM-JAY?** Indicative answers from sourced facts, a checklist and a draft for the hospital desk.
- **My medicines nearby.** Places near her pincode that have her medicines, with prices and their sources (stock is demo data).
- **People like me.** How de-identified patients like her did after the same operation, shown only after her yes.

## Quick start

### Pathway A: use the hosted demo (recommended)

No install and no setup. Use Chrome or Edge.

1. Open **[dictora-prototype-production.up.railway.app](https://dictora-prototype-production.up.railway.app/)**.
2. Follow the [knee journey runbook](https://github.com/SanjayBharathi18/dictora-prototype/blob/main/specs/quality/knee-journey-runbook.md): Meenakshi's knee replacement in ten steps, from her son's phone (`/me/`) to the doctor's screen.
3. Or try the doctor's consult yourself: choose **Doctor** on the start page, then click **Add patient by voice** to start with a new patient (or open a waiting patient from the queue). Pick the language in **Patients speak**, allow the microphone, and go through the tabs: **Q&A → Diagnosis → Plan → Prescription → Send**.

All patients and data in the demo are made up.

### Pathway B: run it on your computer

You need [Docker](https://docs.docker.com/get-docker/), or Node.js 22.18 or later.

1. Get the code: clone this repository, then open its folder in a terminal.

2. Make your settings file, then open `.env` and add the AI key as the comments in the file explain:

   ```sh
   cp .env.example .env
   ```

   The app also starts without this step. It then runs in a simpler rule-based mode and shows a **Rules mode** badge.

   **Add a key for Indian-language speech (optional).** Put a speech-service key after `SPEECH_API_KEY=` in `.env` for the in-app mic, translation and the patient's voice in their language. Without it, the app uses the browser's microphone and voice and shows a **Browser mic** badge. No key is stored in this repo.

3. Start the app:

   ```sh
   docker compose up --build
   ```

   Without Docker:

   ```sh
   npm install
   npm run serve
   ```

4. Open <http://localhost:8080> in Chrome or Edge.

## More

- **How we used AI.** In the product, AI models transcribe and translate the speech and turn it into the structured record. Code validates every output: an item that was not said is dropped, and a prescription number or vital that was not said is removed and flagged for the doctor. On the patient side, AI reads photographed reports and card photos, summarises her recordings, answers questions about her record with quotes and translates the answers; code keeps only what it finds in the sources, checks every number and medicine name in a translation, and never lets the AI answer an emergency or a treatment question. With no key, the same screens use rules and demo data, labelled as such. In the build, the team used AI coding agents, working from the team's written specs (not included in this repository). A team member can explain every part.
- **Wispr Flow.** Every dictation box also takes text from Wispr Flow, so the doctor can dictate with it instead of the in-app microphone.
- **Checks.** CI runs these on every push, and they run the same on your computer: type check (`npm run check`), lint (`npm run lint`), dead-code check (`npm run knip`), tests (`npm test`), format (`npm run format:check`), secrets (`npm run secrets:check`), theme tokens (`npm run css:check`), build (`npm run build`) and browser tests (`npm run test:e2e`). Security reports: [`SECURITY.md`](SECURITY.md).
- **Licence.** MIT ([`LICENSE`](LICENSE)). Third-party: Lucide icons (ISC), Inter and Noto fonts (OFL), the qrcode library (MIT). Pharmacy places and pincode centres © OpenStreetMap contributors (ODbL 1.0); Jan Aushadhi Kendras and prices from PMBI and NPPA ([server/nearby/data/README.md](server/nearby/data/README.md)). General health information: MedlinePlus health topic summaries, courtesy of the U.S. National Library of Medicine (public domain), each shown with its link and never as advice from Dictora ([server/patient/data/medlineplus.json](server/patient/data/medlineplus.json)).
