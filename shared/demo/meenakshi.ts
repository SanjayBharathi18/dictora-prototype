import { emptyNote, type ConsultationNote, type DiagnosisItem, type RxItem } from "../schemas/note.ts";
import type { LangCode, PatientInput } from "../schemas/api.ts";

/**
 * The platform demo story (CH-09.R7, platform.md §5): Meenakshi Sundaram, 72, speaks Tamil and lives in
 * Bengaluru with her son Karthik. Her GP, Dr Ananya Rao at City District Hospital, saw her three times
 * for a painful right knee, then referred her to Orthopaedics; Dr Vikram Shetty at Banyan Tree
 * Orthopaedic Hospital is the next doctor. Everyone and everything here is fictional.
 *
 * The ids are fixed, so later changes (CH-10 to CH-16) can name them. They hold on a fresh or reset
 * database; seeded once onto an older database, an account that already had one of these phone numbers
 * keeps its own id.
 */

/** The env clinic and doctor (`server/platform/hospitals.ts`): City District Hospital, Dr Ananya Rao. */
export const GP = { hospitalId: "h-default", doctorId: "d-default" } as const;

export const BANYAN_TREE = {
  id: "h-banyan",
  name: "Banyan Tree Orthopaedic Hospital",
  ownership: "private",
  address: "Jayanagar, Bengaluru 560041",
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "560041",
  phone: "080-0000 0041",
  lat: 12.9308,
  lng: 77.5838,
  department: "Orthopaedics OPD",
  /** CH-13 reads it. */
  pmjay: { empanelled: ["orthopaedics"], pilotNoReferral: false, desk: "Arogya Mitra desk, ground floor" },
} as const;

/** Where City District Hospital (`h-default`) is, for the features that place hospitals. */
export const CITY_DISTRICT_PLACE = {
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "560001",
  lat: 12.9756,
  lng: 77.6066,
} as const;

export const VIKRAM = {
  id: "d-vikram",
  hospitalId: BANYAN_TREE.id,
  name: "Dr Vikram Shetty",
  qualification: "MS (Orthopaedics)",
  specialty: "Orthopaedics",
  regNo: "KMC 67890",
  languages: ["en-IN", "kn-IN", "hi-IN"],
} as const;

export const MEENAKSHI = {
  patientId: "p-meenakshi",
  accountId: "a-meenakshi",
  phone: "9000000021",
  firstName: "Meenakshi",
} as const;

export const MEENAKSHI_PATIENT: PatientInput = {
  name: "Meenakshi Sundaram",
  ageYears: 72,
  sex: "F",
  phone: MEENAKSHI.phone,
  abhaNumber: null,
  preferredLanguage: "ta-IN",
  allergies: ["Sulfa drugs (rash)"],
  chronic: ["Type 2 diabetes", "Hypertension"],
};

/** Her son: family access to her profile, with her recorded yes. He has no patient of his own. */
export const KARTHIK: {
  accountId: string;
  phone: string;
  relation: string;
  /** He reads the app in English until he switches it to Tamil for her (the manual test). */
  uiLanguage: LangCode;
  consent: { given: true; method: "voice"; transcript: string; language: LangCode };
} = {
  accountId: "a-karthik",
  phone: "9000000022",
  relation: "son",
  uiLanguage: "en-IN",
  consent: { given: true, method: "voice", transcript: "ஆமாம்", language: "ta-IN" },
};

/** One line of a visit's conversation; `atSec` counts from the start of the visit. */
export type DemoLine = {
  stage: "qa" | "findings" | "diagnosis" | "plan";
  speaker: "doctor" | "patient";
  lang: LangCode;
  text: string;
  /** The English of a line said in Tamil. */
  english: string | null;
  atSec: number;
};

export type DemoVisit = {
  id: string;
  /** Before the day the seed runs: about 120, 90 and 60 days (August, September, October 2026). */
  daysAgo: number;
  /** The token wanted on that day (the next free one if taken). */
  token: number;
  durationSec: number;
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

type RxFields = Pick<RxItem, "generic" | "strength" | "frequency" | "pattern" | "timing"> &
  Partial<Pick<RxItem, "dose" | "durationValue" | "durationUnit" | "instructions">>;

const rx = (id: string, sourceText: string, f: RxFields): RxItem => ({
  ...base(id, sourceText),
  drugSpoken: f.generic!,
  brand: null,
  formularyId: f.generic!.toLowerCase(),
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

/** The conversation turns of a note, from the visit's lines (stage `qa`). */
const conversation = (id: string, l: DemoLine[]): ConsultationNote["conversation"] =>
  l
    .filter((x) => x.stage === "qa")
    .map((x, i) => ({
      ...base(`${id}-turn-${i + 1}`, x.text),
      speaker: x.speaker,
      english: x.english ?? x.text,
      original: x.text,
      originalLang: x.lang,
    }));

function note(id: string, l: DemoLine[], fill: (n: ConsultationNote) => void): ConsultationNote {
  const n = emptyNote();
  n.conversation = conversation(id, l);
  fill(n);
  return n;
}

// --- Visit 1, August: the knee, and the stomach burning from diclofenac
const v1Lines = lines(
  ["qa", "doctor", "Good morning, Meenakshi amma. What is the trouble?"],
  [
    "qa",
    "patient",
    "வணக்கம் டாக்டர். ரெண்டு மாசமா வலது முழங்கால் ரொம்ப வலிக்குது. மாடிப்படி ஏறும்போது இன்னும் அதிகமா வலிக்குது.",
    "Hello doctor. My right knee has been hurting a lot for two months. It hurts even more when I climb the stairs.",
  ],
  ["qa", "doctor", "Are you taking anything for the pain?"],
  [
    "qa",
    "patient",
    "மருந்துக் கடையில டைக்ளோஃபெனாக் மாத்திரை வாங்கிச் சாப்பிட்டேன். அதுலேருந்து வயிறு எரியுது.",
    "I bought diclofenac tablets at the medicine shop and took them. Since then my stomach burns.",
  ],
  ["diagnosis", "doctor", "Osteoarthritis of the right knee, provisional. NSAID-related gastritis."],
  ["plan", "doctor", "Please stop the diclofenac; it is causing the stomach burning."],
  [
    "plan",
    "doctor",
    "Paracetamol 650, one tablet only when there is pain, after food, not more than three a day, for 15 days. Pantoprazole 40 once a day before breakfast for 14 days.",
  ],
  ["plan", "doctor", "Do quadriceps exercises twice a day, and come back in 4 weeks."],
  ["plan", "patient", "சரி டாக்டர், நீங்க சொன்னபடியே செய்யறேன்.", "Okay doctor, I will do as you said."],
);

// --- Visit 2, September: BP and sugar, and an X-ray of the knees
const v2Lines = lines(
  ["qa", "doctor", "How is the stomach now, and the knee?"],
  [
    "qa",
    "patient",
    "வயிறு எரிச்சல் இப்போ இல்லை டாக்டர். ஆனா முழங்கால் வலி இன்னும் இருக்கு.",
    "The stomach burning is gone now, doctor. But the knee pain is still there.",
  ],
  ["findings", "doctor", "BP 150 by 90."],
  [
    "diagnosis",
    "doctor",
    "Hypertension. Type 2 diabetes mellitus. Osteoarthritis of the right knee, provisional.",
  ],
  [
    "plan",
    "doctor",
    "Amlodipine 5 once a day in the morning for 30 days. Metformin 500 twice a day after food for 30 days.",
  ],
  [
    "plan",
    "doctor",
    "If your ankles swell, tell me. Get an X-ray of both knees, standing, and come back in 4 weeks with the report.",
  ],
  [
    "plan",
    "patient",
    "கணுக்கால் வீங்கினா உடனே சொல்றேன். எக்ஸ்ரே இங்கேயே எடுக்கலாமா?",
    "If my ankles swell I will tell you at once. Can I get the X-ray here itself?",
  ],
  ["plan", "doctor", "Yes, in the X-ray room on the ground floor."],
);

// --- Visit 3, October: severe osteoarthritis on the X-ray; referred to Orthopaedics
const v3Lines = lines(
  ["qa", "doctor", "I have your X-ray. The right knee is badly worn: severe osteoarthritis."],
  [
    "qa",
    "patient",
    "வலி தாங்க முடியலை டாக்டர். நடக்கவே கஷ்டமா இருக்கு. ஆபரேஷன் பண்ணணுமா?",
    "I can't bear the pain, doctor. Even walking is hard. Do I need an operation?",
  ],
  ["findings", "doctor", "X-ray of both knees, standing: severe osteoarthritis of the right knee."],
  [
    "diagnosis",
    "doctor",
    "Primary osteoarthritis of the right knee, severe. Type 2 diabetes mellitus. Hypertension.",
  ],
  ["plan", "doctor", "I am referring you to Orthopaedics for an opinion on knee replacement."],
  [
    "plan",
    "doctor",
    "Metformin 500 twice a day after food for 3 months. Amlodipine 5 once a day in the morning for 3 months. Paracetamol 650 only when there is pain, for 1 month. Get an HbA1c done.",
  ],
  ["plan", "doctor", "See me again after the orthopaedic opinion."],
  [
    "plan",
    "patient",
    "சரி டாக்டர். என் பையன் கார்த்திக் என்னைக் கூட்டிட்டுப் போவான்.",
    "Okay doctor. My son Karthik will take me.",
  ],
);

export const MEENAKSHI_VISITS: readonly DemoVisit[] = [
  {
    id: "v-meenakshi-1",
    daysAgo: 120,
    token: 6,
    durationSec: 420,
    transcript: v1Lines,
    note: note("m1", v1Lines, (n) => {
      n.chiefComplaint = "Right knee pain for 2 months, worse on stairs; stomach burning on diclofenac";
      n.mentioned.currentMeds = ["Diclofenac"];
      n.diagnosis = [
        dx(
          "m1-dx-oa",
          "Osteoarthritis of the right knee, provisional",
          "Osteoarthritis of the right knee",
          "provisional",
        ),
        dx("m1-dx-gastritis", "NSAID-related gastritis", "NSAID-related gastritis", "provisional"),
      ];
      n.plan.rx = [
        rx(
          "m1-rx-paracetamol",
          "Paracetamol 650, one tablet only when there is pain, after food, not more than three a day, for 15 days",
          {
            generic: "Paracetamol",
            strength: "650 mg",
            frequency: "SOS",
            pattern: null,
            timing: "after_food",
            durationValue: 15,
            durationUnit: "days",
            instructions: "Not more than 3 tablets a day",
          },
        ),
        rx("m1-rx-pantoprazole", "Pantoprazole 40 once a day before breakfast for 14 days", {
          generic: "Pantoprazole",
          strength: "40 mg",
          frequency: "OD",
          pattern: "1-0-0",
          timing: "before_food",
          durationValue: 14,
          durationUnit: "days",
          instructions: "Before breakfast",
        }),
      ];
      n.plan.advice = [
        {
          ...base("m1-advice-diclofenac", "Please stop the diclofenac; it is causing the stomach burning"),
          text: "Stop diclofenac: it caused the stomach burning.",
        },
        {
          ...base("m1-advice-exercise", "Do quadriceps exercises twice a day"),
          text: "Quadriceps exercises twice a day.",
        },
      ];
      n.plan.followUp = {
        ...base("m1-followup", "come back in 4 weeks"),
        afterValue: 4,
        afterUnit: "weeks",
        condition: null,
      };
    }),
  },
  {
    id: "v-meenakshi-2",
    daysAgo: 90,
    token: 8,
    durationSec: 380,
    transcript: v2Lines,
    note: note("m2", v2Lines, (n) => {
      n.chiefComplaint = "Review: the stomach burning has gone; the right knee still hurts";
      n.findings.vitals.bpSystolic = 150;
      n.findings.vitals.bpDiastolic = 90;
      n.findings.vitalsProvenance = "doctor";
      n.diagnosis = [
        dx("m2-dx-htn", "Hypertension", "Hypertension", "final"),
        dx("m2-dx-t2dm", "Type 2 diabetes mellitus", "Type 2 diabetes mellitus", "final"),
        dx(
          "m2-dx-oa",
          "Osteoarthritis of the right knee, provisional",
          "Osteoarthritis of the right knee",
          "provisional",
        ),
      ];
      n.plan.rx = [
        rx("m2-rx-amlodipine", "Amlodipine 5 once a day in the morning for 30 days", {
          generic: "Amlodipine",
          strength: "5 mg",
          frequency: "OD",
          pattern: "1-0-0",
          timing: null,
          durationValue: 30,
          durationUnit: "days",
        }),
        rx("m2-rx-metformin", "Metformin 500 twice a day after food for 30 days", {
          generic: "Metformin",
          strength: "500 mg",
          frequency: "BD",
          pattern: "1-0-1",
          timing: "after_food",
          durationValue: 30,
          durationUnit: "days",
        }),
      ];
      n.plan.advice = [
        {
          ...base("m2-advice-ankles", "If your ankles swell, tell me"),
          text: "If your ankles swell, tell the doctor.",
        },
      ];
      n.plan.investigations = [
        {
          ...base("m2-inv-xray", "Get an X-ray of both knees, standing"),
          name: "X-ray of both knees",
          category: "imaging",
          specifics: "standing",
          urgency: "routine",
        },
      ];
      n.plan.followUp = {
        ...base("m2-followup", "come back in 4 weeks with the report"),
        afterValue: 4,
        afterUnit: "weeks",
        condition: null,
      };
    }),
  },
  {
    id: "v-meenakshi-3",
    daysAgo: 60,
    token: 5,
    durationSec: 450,
    transcript: v3Lines,
    note: note("m3", v3Lines, (n) => {
      n.chiefComplaint = "Review with the knee X-ray: right knee pain worse, walking is hard";
      n.findings.notes = "X-ray of both knees, standing: severe osteoarthritis of the right knee.";
      n.diagnosis = [
        dx(
          "m3-dx-oa",
          "Primary osteoarthritis of the right knee, severe",
          "Primary osteoarthritis of the right knee, severe",
          "final",
        ),
        dx("m3-dx-t2dm", "Type 2 diabetes mellitus", "Type 2 diabetes mellitus", "final"),
        dx("m3-dx-htn", "Hypertension", "Hypertension", "final"),
      ];
      n.plan.rx = [
        rx("m3-rx-metformin", "Metformin 500 twice a day after food for 3 months", {
          generic: "Metformin",
          strength: "500 mg",
          frequency: "BD",
          pattern: "1-0-1",
          timing: "after_food",
          durationValue: 3,
          durationUnit: "months",
        }),
        rx("m3-rx-amlodipine", "Amlodipine 5 once a day in the morning for 3 months", {
          generic: "Amlodipine",
          strength: "5 mg",
          frequency: "OD",
          pattern: "1-0-0",
          timing: null,
          durationValue: 3,
          durationUnit: "months",
        }),
        rx("m3-rx-paracetamol", "Paracetamol 650 only when there is pain, for 1 month", {
          generic: "Paracetamol",
          strength: "650 mg",
          frequency: "SOS",
          pattern: null,
          timing: null,
          durationValue: 1,
          durationUnit: "months",
        }),
      ];
      n.plan.investigations = [
        {
          ...base("m3-inv-hba1c", "Get an HbA1c done"),
          name: "HbA1c",
          category: "lab",
          specifics: null,
          urgency: "routine",
        },
      ];
      n.plan.referral = {
        ...base("m3-referral", "I am referring you to Orthopaedics for an opinion on knee replacement"),
        to: "Orthopaedics",
        reason: "for opinion on knee replacement",
      };
      n.plan.followUp = {
        ...base("m3-followup", "See me again after the orthopaedic opinion"),
        afterValue: null,
        afterUnit: null,
        condition: "after the orthopaedic opinion",
      };
    }),
  },
];
