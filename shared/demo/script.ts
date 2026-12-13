import type { LlmQa } from "../schemas/llm.ts";
import type { TranscriptLine } from "../parse/qa-rules.ts";

/** Ramesh Kumar's phone: the seeded returning patient in the first demo queue (docs/demo.md). */
export const DEMO_PHONE = "9845012345";

const TALK = [
  { speaker: "doctor", lang: "hi-IN", text: "Namaste Ramesh ji, batayiye kya taklif hai?" },
  {
    speaker: "patient",
    lang: "hi-IN",
    text: "Doctor sahab, chaar din se bukhar hai, raat ko zyada ho jaata hai.",
  },
  { speaker: "doctor", lang: "hi-IN", text: "Khansi bhi hai?" },
  {
    speaker: "patient",
    lang: "hi-IN",
    text: "Haan, sukhi khansi hai aur gale mein bahut dard hai, khana nigalne mein dikkat.",
  },
  { speaker: "doctor", lang: "hi-IN", text: "Koi dawai li?" },
  { speaker: "patient", lang: "hi-IN", text: "Ghar pe Dolo li thi do din, thoda aaram mila." },
  { speaker: "doctor", lang: "hi-IN", text: "Pichli baar penicillin se allergy hui thi na?" },
  { speaker: "patient", lang: "hi-IN", text: "Haan ji, rash aa gaya tha." },
] satisfies TranscriptLine[];

/**
 * The sample consultation (Ramesh, fever and sore throat, penicillin allergy): the tests' standard
 * example of what a doctor says at each stage. `qaOutput` is a model-style Q&A answer for `talk`; the grounding
 * tests check that it survives the guard. No page plays this script.
 */
export const DEMO = {
  talk: TALK,
  examine:
    "BP 140 by 90, pulse 88, temp 100.2, SpO2 97, throat congested, tonsils enlarged, no exudate, chest clear.",
  diagnose: "Acute pharyngitis. Rule out strep throat.",
  plan: "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night. Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles, plenty of fluids. Review after 5 days, earlier if fever persists.",
  fix: "Cetirizine 10 one tablet at night for 5 days.",
  allergyTry: "Amoxicillin 500 one capsule three times a day for 5 days.",
  qaOutput: {
    chiefComplaint: "Fever for 4 days with dry cough and sore throat",
    items: [
      {
        sourceText:
          "Namaste Ramesh ji, batayiye kya taklif hai? Doctor sahab, chaar din se bukhar hai, raat ko zyada ho jaata hai.",
        question: "What is the problem?",
        answer: "Fever for 4 days, worse at night.",
        originalText: "Doctor sahab, chaar din se bukhar hai, raat ko zyada ho jaata hai.",
        originalLang: "hi-IN",
        speakerInferred: false,
        lowConfidenceTerms: [],
      },
      {
        sourceText:
          "Khansi bhi hai? Haan, sukhi khansi hai aur gale mein bahut dard hai, khana nigalne mein dikkat.",
        question: "Any cough?",
        answer: "Yes, dry cough. Severe sore throat with pain on swallowing.",
        originalText: "Haan, sukhi khansi hai aur gale mein bahut dard hai, khana nigalne mein dikkat.",
        originalLang: "hi-IN",
        speakerInferred: false,
        lowConfidenceTerms: [],
      },
      {
        sourceText: "Koi dawai li? Ghar pe Dolo li thi do din, thoda aaram mila.",
        question: "Taken any medicine?",
        answer: "Took Dolo (paracetamol) at home for 2 days; some relief.",
        originalText: "Ghar pe Dolo li thi do din, thoda aaram mila.",
        originalLang: "hi-IN",
        speakerInferred: false,
        lowConfidenceTerms: [],
      },
      {
        sourceText: "Pichli baar penicillin se allergy hui thi na? Haan ji, rash aa gaya tha.",
        question: "Any drug allergy?",
        answer: "Yes — rash with penicillin earlier.",
        originalText: "Haan ji, rash aa gaya tha.",
        originalLang: "hi-IN",
        speakerInferred: false,
        lowConfidenceTerms: [],
      },
    ],
    turns: [
      ["doctor", 0, "Hello Ramesh ji, tell me, what is the problem?"],
      ["patient", 1, "Doctor, I have had fever for four days; it gets worse at night."],
      ["doctor", 2, "Do you also have a cough?"],
      ["patient", 3, "Yes, a dry cough, and my throat hurts a lot; it is hard to swallow food."],
      ["doctor", 4, "Did you take any medicine?"],
      ["patient", 5, "I took Dolo at home for two days; it helped a little."],
      ["doctor", 6, "Last time you had an allergy to penicillin, right?"],
      ["patient", 7, "Yes, I got a rash."],
    ].map(([speaker, i, english]) => {
      const original = TALK[i as number]!.text;
      return {
        sourceText: original,
        speaker: speaker as "doctor" | "patient",
        english: english as string,
        original,
        originalLang: "hi-IN",
      };
    }),
    mentioned: { allergies: ["penicillin"], currentMeds: ["Dolo (paracetamol)"], chronic: [] },
  } satisfies LlmQa,
};

/** Transcript lines as the text the Q&A stage reads: the consult page sends each line this way. */
export function renderTranscript(lines: TranscriptLine[]): string {
  return lines
    .map(
      (l) =>
        `${l.speaker}${l.speaker === "companion" && l.label ? `[${l.label.replace(/[[\]\n]/g, "")}]` : ""} (${l.lang}): ${l.text}` +
        (l.english && l.english !== l.text ? `\n[English: ${l.english}]` : ""),
    )
    .join("\n");
}
