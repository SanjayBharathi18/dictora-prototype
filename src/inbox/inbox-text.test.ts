import { test } from "node:test";
import assert from "node:assert/strict";
import type { InboxItem } from "../../shared/schemas/patient.ts";
import {
  askedByLine,
  englishLine,
  kindLine,
  needsPreview,
  patientLine,
  previewNote,
  quoteLines,
  statusLine,
  whenText,
} from "./inbox-text.ts";

const item = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: "i1",
  kind: "forward",
  at: "2026-12-10T08:35:00.000Z",
  status: "open",
  patient: { id: "p-meenakshi", name: "Meenakshi Sundaram", ageYears: 64, sex: "F", language: "ta-IN" },
  askedBy: null,
  text: "பழைய வலி மாத்திரை சாப்பிடலாமா?",
  lang: "ta-IN",
  english: null,
  quotes: [
    {
      type: "record",
      sourceKey: "doctor_confirmed",
      doctor: "Dr Ananya Rao",
      hospital: "City District Hospital",
      date: "2026-08-12",
      quote: "Please stop the diclofenac; it is causing the stomach burning",
      visitId: "v-meenakshi-1",
      itemId: "m1-advice-diclofenac",
    },
  ],
  emergency: null,
  replies: [],
  demo: false,
  ...over,
});

test("CH-12.T9 an inbox row says what it is, how urgent, who asked and in which language", () => {
  assert.equal(kindLine(item()), "Question for you");
  assert.equal(
    kindLine(item({ kind: "alert", emergency: "chest_pain", status: "new" })),
    "Emergency alert · chest pain",
  );
  assert.deepEqual(statusLine(item()), { text: "Waiting for your reply", tone: "warn" });
  assert.deepEqual(statusLine(item({ status: "replied" })), { text: "Replied", tone: "done" });
  assert.deepEqual(statusLine(item({ kind: "alert", status: "new" })), { text: "New", tone: "danger" });
  assert.equal(patientLine(item()), "Meenakshi Sundaram · 64 · F · speaks Tamil");
  assert.equal(askedByLine(item()), null);
  assert.equal(askedByLine(item({ askedBy: "son" })), "Asked by her son");
  assert.equal(whenText("2026-12-10T08:35:00.000Z"), "10 Dec, 14:05");
});

test("CH-12.T9 her words come with the English, or say they are not translated (zero keys)", () => {
  assert.match(englishLine(item()) ?? "", /^Not translated/);
  assert.equal(
    englishLine(item({ english: "Can I take my old pain tablet?" })),
    "In English: Can I take my old pain tablet?",
  );
  assert.equal(englishLine(item({ lang: "en-IN", text: "Can I take it?" })), null);
  assert.equal(
    englishLine(item({ text: "Can I take it?", english: "Can I take it?" })),
    null,
    "typed in English",
  );
  const [q] = quoteLines(item());
  assert.match(q!.label, /Dr Ananya Rao/);
  assert.equal(q!.quote, "Please stop the diclofenac; it is causing the stomach burning");
});

test("CH-12.T9 the preview says what she will read; a changed reply needs a new preview", () => {
  const base = { lang: "ta-IN" as const, translated: null, backTranslation: null, token: "t" };
  assert.match(previewNote({ ...base, mode: "none" }), /No translation key.*your English.*Tamil/);
  assert.match(previewNote({ ...base, mode: "same" }), /reads English/);
  assert.match(previewNote({ ...base, mode: "unfaithful" }), /failed a check/);
  assert.match(
    previewNote({ ...base, mode: "live", translated: "x", backTranslation: "y" }),
    /back-translation/,
  );
  assert.equal(needsPreview("Do not take it.", null), true);
  assert.equal(needsPreview("Do not take it.", "Do not take it. "), false);
  assert.equal(needsPreview("Do not take it at all.", "Do not take it."), true);
  assert.equal(needsPreview("  ", "  "), true);
});

test("BUG-190: the doctor's inbox labels her upload and her recording as hers, not 'your'", () => {
  const quote = (sourceKey: "ai_read_upload" | "patient_recording") => ({
    type: "record" as const,
    sourceKey,
    doctor: null,
    hospital: null,
    date: "2026-12-01",
    quote: "Knee X-ray: joint space narrowed",
    visitId: null,
    itemId: null,
  });
  const lines = quoteLines(item({ quotes: [quote("ai_read_upload"), quote("patient_recording")] }));
  assert.equal(lines[0]!.label, "Read by AI from her upload · not checked by a doctor");
  assert.equal(lines[1]!.label, "AI summary of her recording · not checked by a doctor");
  for (const l of lines) assert.doesNotMatch(l.label, /\byour\b/i);
});
