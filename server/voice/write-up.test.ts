import { test } from "node:test";
import assert from "node:assert/strict";
import type { LlmCall } from "../ai/llm.ts";
import { applyPatch } from "../../shared/clinical/stage-patch.ts";
import { renderTranscript } from "../../shared/demo/script.ts";
import type { TranscriptLine } from "../../shared/parse/qa-rules.ts";
import { setup, type Setup } from "../test/kit.ts";

/*
 * Three voices, through the write-up into the note. A father brings his 6-year-old daughter; the doctor
 * asks in Tanglish; the father answers for her; she says her throat hurts. The relation must reach the note.
 */

const TALK: TranscriptLine[] = [
  { speaker: "doctor", lang: "ta-IN", text: "Fever எத்தனை நாளா இருக்கு?", english: "How many days of fever?" },
  {
    speaker: "companion",
    label: "Father",
    lang: "ta-IN",
    text: "மூணு நாளா doctor. என் பொண்ணு சாப்பிடவே இல்ல.",
    english: "For 3 days, doctor. My daughter is not eating at all.",
  },
  { speaker: "doctor", lang: "en-IN", text: "Any cough?" },
  {
    speaker: "patient",
    lang: "ta-IN",
    text: "இருமல் இல்ல. தொண்டை வலிக்குது.",
    english: "No cough. My throat hurts.",
  },
];

async function visitWithConsent(call: Setup["call"]): Promise<string> {
  const look = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  const visit = await call("POST", "/api/visits", {
    patientId: look.json.matches[0].patient.id,
    tokenNo: 32,
  });
  await call("POST", `/api/visits/${visit.json.id}/start`);
  const c = await call("POST", `/api/visits/${visit.json.id}/consent`, {
    given: true,
    method: "tap",
    language: "ta-IN",
    transcript: null,
  });
  assert.equal(c.status, 200);
  return visit.json.id as string;
}

async function writeUp(call: Setup["call"], visitId: string) {
  const loaded = await call("GET", `/api/visits/${visitId}`);
  const res = await call("POST", "/api/ai/structure", {
    visitId,
    stage: "qa",
    text: renderTranscript(TALK),
    source: "cloud",
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return applyPatch(loaded.json.note, res.json.patch, { allergies: [] }).note;
}

test("with no key, a companion's turns reach the note as the companion's, with the relation", async () => {
  const { call } = setup();
  const note = await writeUp(call, await visitWithConsent(call));
  const father = note.conversation.filter((t) => t.speaker === "companion");
  assert.ok(father.length >= 1, JSON.stringify(note.conversation));
  assert.ok(
    father.every((t) => t.label === "Father"),
    JSON.stringify(father),
  );
  assert.ok(
    note.conversation.some((t) => t.speaker === "patient" && /throat/i.test(t.english)),
    "the child's own words stay hers",
  );
  assert.ok(
    note.conversation.every((t) => t.speaker === "companion" || !t.label),
    "only a companion has a relation",
  );
  assert.ok(
    note.qa.some((i) => /3 days/.test(i.answer)),
    JSON.stringify(note.qa),
  );
});

test("with the model, the relation it gives a companion's turn reaches the note", async () => {
  const llm: LlmCall = async () =>
    ({
      chiefComplaint: "Fever for 3 days",
      items: [
        {
          question: "How many days of fever?",
          answer: "For 3 days; not eating at all (told by the father).",
          originalText: "மூணு நாளா doctor. என் பொண்ணு சாப்பிடவே இல்ல.",
          originalLang: "ta-IN",
          speakerInferred: false,
          sourceText: "மூணு நாளா doctor",
          lowConfidenceTerms: [],
        },
      ],
      turns: [
        {
          speaker: "doctor",
          label: null,
          english: "How many days of fever?",
          original: "Fever எத்தனை நாளா இருக்கு?",
          originalLang: "ta-IN",
          sourceText: "Fever எத்தனை நாளா இருக்கு?",
        },
        {
          speaker: "companion",
          label: "Father",
          english: "For 3 days, doctor. My daughter is not eating at all.",
          original: "மூணு நாளா doctor. என் பொண்ணு சாப்பிடவே இல்ல.",
          originalLang: "ta-IN",
          sourceText: "மூணு நாளா doctor",
        },
        {
          speaker: "doctor",
          label: "Father",
          english: "Any cough?",
          original: "Any cough?",
          originalLang: "en-IN",
          sourceText: "Any cough?",
        },
      ],
      mentioned: { allergies: [], currentMeds: [], chronic: [] },
    }) as never;
  const { call } = setup({ env: { LLM_MODE: "live" }, llm });
  const note = await writeUp(call, await visitWithConsent(call));
  const [doctor, father, again] = note.conversation;
  assert.equal(father?.speaker, "companion");
  assert.equal(father?.label, "Father");
  assert.equal(doctor?.label ?? null, null);
  assert.equal(again?.label ?? null, null, "a relation on the doctor's turn is dropped");
  assert.match(note.qa[0]!.answer, /told by the father/);
});
