import { z } from "zod";
import { emptyNote, type ConsultationNote, type DiagnosisItem, type RxItem } from "../schemas/note.ts";
import type { LangCode } from "../schemas/api.ts";
import type { DemoLine } from "./meenakshi.ts";

/**
 * The knee journey after the GP visits (CH-16, platform.md §5): the "After surgery" demo step adds Dr Vikram
 * Shetty's planning visit (if his live consult of beat 4 did not plan the knee replacement) and his discharge
 * visit after her right total knee replacement. Everyone and everything here is fictional, and every visit the
 * step adds or moves carries TIME_SKIP_LABEL (C9).
 */

export const TIME_SKIP_LABEL = "Demo: time skipped to after surgery";

/** Planning 20 days ago, discharge 7 days ago: every discharge medicine is still due today. */
export const PLAN_DAYS_AGO = 20;
export const DISCHARGE_DAYS_AGO = 7;

export const PLANNING_VISIT_ID = "v-meenakshi-tkr-plan";
export const DISCHARGE_VISIT_ID = "v-meenakshi-discharge";

/** The runbook, for the Demo steps box (it is not served by the app). */
export const RUNBOOK_URL =
  "https://github.com/SanjayBharathi18/dictora-prototype/blob/main/specs/quality/knee-journey-runbook.md";

export const JourneyVisitKind = z.enum(["planning", "discharge", "consult"]);
export type JourneyVisitKind = z.infer<typeof JourneyVisitKind>;

/** The payload of a `demo_time_skip` audit event: one per visit the step added or moved. */
export const TimeSkipEvent = z.object({
  label: z.string(),
  kind: JourneyVisitKind,
  made: z.enum(["added", "moved"]),
  /** A moved visit's own date before the skip. */
  from: z.string().nullable().default(null),
});
export type TimeSkipEvent = z.infer<typeof TimeSkipEvent>;

export const JourneyVisitStatus = TimeSkipEvent.omit({ label: true }).extend({
  visitId: z.string(),
  date: z.string(),
  tokenNo: z.number().int(),
});
export type JourneyVisitStatus = z.infer<typeof JourneyVisitStatus>;

export const AfterSurgeryStatus = z.object({
  done: z.boolean(),
  label: z.string(),
  visits: z.array(JourneyVisitStatus),
});
export type AfterSurgeryStatus = z.infer<typeof AfterSurgeryStatus>;

/** `GET /api/demo/journey`. */
export const JourneyStatus = z.object({ afterSurgery: AfterSurgeryStatus });
export type JourneyStatus = z.infer<typeof JourneyStatus>;

/** `POST /api/demo/journey/after-surgery`: the status, and whether this call changed anything. */
export const AfterSurgeryResult = AfterSurgeryStatus.extend({ changed: z.boolean() });
export type AfterSurgeryResult = z.infer<typeof AfterSurgeryResult>;

export type JourneyVisit = {
  id: string;
  kind: "planning" | "discharge";
  daysAgo: number;
  durationSec: number;
  /** Her spoken yes to recording, in Tamil. */
  consent: { language: LangCode; transcript: string };
  note: ConsultationNote;
  transcript: DemoLine[];
};

const base = (id: string, sourceText: string) => ({
  id,
  sourceText,
  provenance: "doctor" as const,
  flags: [],
});

const dx = (id: string, sourceText: string, text: string, kind: DiagnosisItem["kind"]): DiagnosisItem => ({
  ...base(id, sourceText),
  text,
  kind,
});

type RxFields = Pick<RxItem, "generic" | "formularyId" | "strength" | "frequency" | "pattern" | "timing"> &
  Partial<Pick<RxItem, "durationValue" | "durationUnit" | "instructions" | "overrides">>;

const rx = (id: string, sourceText: string, f: RxFields): RxItem => ({
  ...base(id, sourceText),
  drugSpoken: f.generic!,
  brand: null,
  form: "tablet",
  route: "oral",
  dose: "1 tablet",
  durationValue: null,
  durationUnit: null,
  instructions: null,
  readBack: "confirmed",
  overrides: [],
  ...f,
});

const lines = (...l: [DemoLine["stage"], DemoLine["speaker"], string, string?][]): DemoLine[] =>
  l.map(([stage, speaker, text, english], i) => ({
    stage,
    speaker,
    lang: speaker === "patient" ? "ta-IN" : "en-IN",
    text,
    english: english ?? null,
    atSec: 20 + i * 45,
  }));

function note(id: string, l: DemoLine[], fill: (n: ConsultationNote) => void): ConsultationNote {
  const n = emptyNote();
  n.conversation = l
    .filter((x) => x.stage === "qa")
    .map((x, i) => ({
      ...base(`${id}-turn-${i + 1}`, x.text),
      speaker: x.speaker,
      english: x.english ?? x.text,
      original: x.text,
      originalLang: x.lang,
    }));
  fill(n);
  return n;
}

const TAMIL_YES = { language: "ta-IN" as const, transcript: "ஆமாம்" };

// --- Planning, at Banyan Tree: severe OA on the X-ray; a right total knee replacement is planned
const planLines = lines(
  [
    "qa",
    "doctor",
    "Vanakkam, Meenakshi amma. Dr Ananya Rao has sent you for your right knee. I have seen your X-ray.",
  ],
  [
    "qa",
    "patient",
    "வணக்கம் டாக்டர். வலது முட்டியில வலி ரொம்ப அதிகமா இருக்கு. படி ஏறவே முடியலை.",
    "Hello doctor. The pain in my right knee is very bad. I can't even climb the stairs.",
  ],
  [
    "findings",
    "doctor",
    "Right knee: varus deformity and crepitus, bends to 90 degrees. The X-ray shows severe osteoarthritis, KL grade 4.",
  ],
  ["diagnosis", "doctor", "Primary osteoarthritis of the right knee, severe, KL grade 4."],
  ["plan", "doctor", "I advise a right total knee replacement. Physiotherapy before surgery."],
  [
    "plan",
    "patient",
    "ஆபரேஷனுக்கு அப்புறம் என்னால நடக்க முடியுமா டாக்டர்?",
    "Will I be able to walk after the operation, doctor?",
  ],
  [
    "plan",
    "doctor",
    "Yes. You will walk with a walker in a day or two, and the physiotherapist will help you. We will admit you next week.",
  ],
);

export const PLANNING_VISIT: JourneyVisit = {
  id: PLANNING_VISIT_ID,
  kind: "planning",
  daysAgo: PLAN_DAYS_AGO,
  durationSec: 540,
  consent: TAMIL_YES,
  transcript: planLines,
  note: note("j-plan", planLines, (n) => {
    n.chiefComplaint =
      "Right knee pain, severe; referred by Dr Ananya Rao for an opinion on knee replacement";
    n.findings.notes =
      "Right knee: varus deformity, crepitus, flexion to 90 degrees. X-ray: severe osteoarthritis, KL grade IV.";
    n.diagnosis = [
      dx(
        "j-plan-dx-oa",
        "Primary osteoarthritis of the right knee, severe, KL grade 4",
        "Primary osteoarthritis of the right knee, severe (KL grade IV)",
        "final",
      ),
    ];
    n.plan.advice = [
      {
        ...base("j-plan-advice-tkr", "I advise a right total knee replacement"),
        text: "Right total knee replacement",
      },
      {
        ...base("j-plan-advice-physio", "Physiotherapy before surgery"),
        text: "Physiotherapy before surgery",
      },
    ];
    n.plan.followUp = {
      ...base("j-plan-followup", "We will admit you next week"),
      afterValue: 1,
      afterUnit: "weeks",
      condition: "Admission for the knee replacement",
    };
  }),
};

// --- Discharge, at Banyan Tree, after her right total knee replacement (contracts.md, "After surgery")
const dischargeLines = lines(
  ["qa", "doctor", "Meenakshi amma, the operation went well. You can go home today."],
  [
    "qa",
    "patient",
    "ரொம்ப நன்றி டாக்டர். வலி இப்போ கொஞ்சம் குறைஞ்சிருக்கு.",
    "Thank you so much, doctor. The pain is a little less now.",
  ],
  ["diagnosis", "doctor", "Status post right total knee replacement."],
  [
    "plan",
    "doctor",
    "Apixaban 2.5 twice a day for 14 days: this is the blood thinner, to prevent clots. Paracetamol 650 three times a day after food for 10 days. Pantoprazole 40 once a day before breakfast for 14 days.",
  ],
  [
    "plan",
    "doctor",
    "Calcium with vitamin D3 once a day in the afternoon for 30 days. Tramadol 50 only if the pain is severe. Continue amlodipine and metformin as before.",
  ],
  [
    "plan",
    "doctor",
    "Physiotherapy every day, and walk with the walker. If your calf swells or you feel breathless, come to the hospital at once. See me after 2 weeks.",
  ],
  [
    "plan",
    "patient",
    "சரி டாக்டர். கார்த்திக் தினமும் என்னை நடக்க வைப்பான்.",
    "Okay doctor. Karthik will help me walk every day.",
  ],
);

/** "Continue as before": no duration, accepted as directed (hard rule 3). */
const asDirected = [
  {
    kind: "missing_field" as const,
    field: "duration",
    reason: "As directed: continue as before",
    value: null,
  },
];

export const DISCHARGE_VISIT: JourneyVisit = {
  id: DISCHARGE_VISIT_ID,
  kind: "discharge",
  daysAgo: DISCHARGE_DAYS_AGO,
  durationSec: 480,
  consent: TAMIL_YES,
  transcript: dischargeLines,
  note: note("j-dis", dischargeLines, (n) => {
    n.chiefComplaint = "Discharge after right total knee replacement";
    n.diagnosis = [
      dx(
        "j-dis-dx-tkr",
        "Status post right total knee replacement",
        "Status post right total knee replacement",
        "final",
      ),
    ];
    n.plan.rx = [
      rx(
        "j-dis-rx-apixaban",
        "Apixaban 2.5 twice a day for 14 days: this is the blood thinner, to prevent clots",
        {
          generic: "Apixaban",
          formularyId: null,
          strength: "2.5 mg",
          frequency: "BD",
          pattern: "1-0-1",
          timing: null,
          durationValue: 14,
          durationUnit: "days",
          instructions: "Blood thinner, to prevent clots",
          // Not in the hospital list: Dr Vikram kept the name as said (BUG-073).
          overrides: [
            { kind: "not_in_formulary", field: "drug", reason: "Kept as said: apixaban", value: null },
          ],
        },
      ),
      rx("j-dis-rx-paracetamol", "Paracetamol 650 three times a day after food for 10 days", {
        generic: "Paracetamol",
        formularyId: "paracetamol",
        strength: "650 mg",
        frequency: "TDS",
        pattern: "1-1-1",
        timing: "after_food",
        durationValue: 10,
        durationUnit: "days",
      }),
      rx("j-dis-rx-pantoprazole", "Pantoprazole 40 once a day before breakfast for 14 days", {
        generic: "Pantoprazole",
        formularyId: "pantoprazole",
        strength: "40 mg",
        frequency: "OD",
        pattern: "1-0-0",
        timing: "before_food",
        durationValue: 14,
        durationUnit: "days",
        instructions: "Before breakfast",
      }),
      rx("j-dis-rx-calcium", "Calcium with vitamin D3 once a day in the afternoon for 30 days", {
        generic: "Calcium + Vitamin D3",
        formularyId: "calcium-vitamin-d3",
        strength: null,
        frequency: "OD",
        pattern: "0-1-0",
        timing: null,
        durationValue: 30,
        durationUnit: "days",
      }),
      rx("j-dis-rx-tramadol", "Tramadol 50 only if the pain is severe", {
        generic: "Tramadol",
        formularyId: "tramadol",
        strength: "50 mg",
        frequency: "SOS",
        pattern: null,
        timing: null,
        instructions: "Only if the pain is severe",
      }),
      rx("j-dis-rx-amlodipine", "Continue amlodipine as before", {
        generic: "Amlodipine",
        formularyId: "amlodipine",
        strength: "5 mg",
        frequency: "OD",
        pattern: "1-0-0",
        timing: null,
        instructions: "Continue as before",
        overrides: asDirected,
      }),
      rx("j-dis-rx-metformin", "Continue metformin as before", {
        generic: "Metformin",
        formularyId: "metformin",
        strength: "500 mg",
        frequency: "BD",
        pattern: "1-0-1",
        timing: "after_food",
        instructions: "Continue as before",
        overrides: asDirected,
      }),
    ];
    n.plan.advice = [
      {
        ...base("j-dis-advice-physio", "Physiotherapy every day, and walk with the walker"),
        text: "Physiotherapy and walking with a walker every day.",
      },
      {
        ...base(
          "j-dis-advice-watch",
          "If your calf swells or you feel breathless, come to the hospital at once",
        ),
        text: "Watch for calf swelling or breathlessness: come to the hospital at once.",
      },
    ];
    n.plan.followUp = {
      ...base("j-dis-followup", "See me after 2 weeks"),
      afterValue: 2,
      afterUnit: "weeks",
      condition: null,
    };
  }),
};
