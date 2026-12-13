import { test } from "node:test";
import assert from "node:assert/strict";
import type { InboxItem } from "../../shared/schemas/patient.ts";
import {
  aboutLine,
  askedByLine,
  emergencyWords,
  englishLine,
  inboxOrder,
  indiaDay,
  kindLine,
  needsPreview,
  needsYou,
  previewNote,
  quoteLines,
  snippet,
  statusLine,
  shortWhen,
  waitingLine,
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

test("an inbox row says what it is, how urgent, who asked and in which language", () => {
  assert.equal(kindLine(item()), "Question for you");
  assert.equal(
    kindLine(item({ kind: "alert", emergency: "chest_pain", status: "new" })),
    "Emergency: chest pain",
  );
  assert.equal(kindLine(item({ kind: "alert", emergency: null, status: "new" })), "Emergency");
  assert.equal(emergencyWords("clot_signs"), "Signs of a clot");
  assert.equal(emergencyWords("emergency"), "Emergency");
  assert.deepEqual(statusLine(item()), { text: "Waiting for your reply", tone: "warn" });
  assert.deepEqual(statusLine(item({ status: "replied" })), { text: "Replied", tone: "verified" });
  assert.deepEqual(statusLine(item({ kind: "alert", status: "new" })), { text: "New", tone: "danger" });
  assert.deepEqual(statusLine(item({ kind: "alert", status: "seen" })), { text: "Seen", tone: "" });
  assert.equal(aboutLine(item()), "64, woman, speaks Tamil");
  assert.equal(
    aboutLine(item({ patient: { id: "p", name: "R", ageYears: null, sex: "O", language: "hi-IN" } })),
    "speaks Hindi",
  );
  assert.equal(askedByLine(item()), null);
  assert.equal(askedByLine(item({ askedBy: "son" })), "Asked by her son");
  assert.equal(whenText("2026-12-10T08:35:00.000Z"), "10 Dec, 14:05");
  assert.equal(whenText("2026-09-09T18:45:00.000Z"), "10 Sep, 00:15"); // "Sep" as the record writes it
  assert.equal(whenText("not a date"), "");
  // The list: the time today (India time), else the day.
  const now = new Date("2026-12-10T16:00:00.000Z"); // 21:30 on 10 Dec in India
  assert.equal(shortWhen("2026-12-10T08:35:00.000Z", now), "14:05");
  assert.equal(shortWhen("2026-12-09T19:00:00.000Z", now), "00:30"); // just after midnight in India: today
  assert.equal(shortWhen("2026-12-09T18:00:00.000Z", now), "9 Dec"); // 23:30 the day before
  assert.equal(shortWhen("not a date", now), "");
  for (const text of [kindLine(item({ kind: "alert", emergency: "fall" })), aboutLine(item())])
    assert.doesNotMatch(text, /·/, "new copy has no middle dots");
});

test("emergencies first, then questions waiting for a reply, then the rest; newest first in each", () => {
  const list = [
    item({ id: "q-old", at: "2026-12-09T08:00:00.000Z" }),
    item({ id: "done", status: "replied", at: "2026-12-11T08:00:00.000Z" }),
    item({ id: "seen", kind: "alert", status: "seen", at: "2026-12-11T09:00:00.000Z" }),
    item({ id: "q-new", at: "2026-12-10T08:00:00.000Z" }),
    item({ id: "alert", kind: "alert", status: "new", emergency: "fall", at: "2026-12-08T08:00:00.000Z" }),
  ];
  assert.deepEqual(
    inboxOrder(list).map((i) => i.id),
    ["alert", "q-new", "q-old", "seen", "done"],
  );
  assert.equal(needsYou(item()), true);
  assert.equal(needsYou(item({ status: "replied" })), false);
  assert.equal(needsYou(item({ kind: "alert", status: "new" })), true);
  assert.equal(needsYou(item({ kind: "alert", status: "seen" })), false);
});

test("her words come with the English, or say they are not translated (zero keys)", () => {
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
  assert.equal(
    snippet(item({ english: "Can I take my old\n pain tablet?" })),
    "Can I take my old pain tablet?",
  );
  assert.equal(snippet(item()), "பழைய வலி மாத்திரை சாப்பிடலாமா?");
  const [q] = quoteLines(item());
  assert.match(q!.label, /Dr Ananya Rao/);
  assert.equal(q!.key, "doctor_confirmed");
  assert.equal(q!.quote, "Please stop the diclofenac; it is causing the stomach burning");
});

test("the preview says what she will read; a changed reply needs a new preview", () => {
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

test("the doctor's inbox labels her upload and her recording as hers, not 'your'", () => {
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

test("the inbox head says what waits for the doctor, in one line", () => {
  const q = (id: string, status = "open") => item({ id, kind: "forward", status, emergency: null });
  const a = (id: string, status = "new") => item({ id, kind: "alert", status });
  assert.equal(waitingLine([]), "Nothing waiting for you.");
  assert.equal(waitingLine([q("1", "replied"), a("2", "seen")]), "Nothing waiting for you.");
  assert.equal(waitingLine([q("1")]), "1 question waits for you.");
  assert.equal(waitingLine([q("1"), q("2")]), "2 questions wait for you.");
  assert.equal(waitingLine([a("1")]), "1 emergency alert waits for you.");
  assert.equal(waitingLine([a("1"), q("2"), q("3")]), "1 emergency alert and 2 questions wait for you.");
});

test("inbox text: a stored time reads as its day in India", () => {
  assert.equal(indiaDay("2026-12-12T21:03:00.000Z"), "13 Dec 2026"); // 02:33 on 13 Dec in India
  assert.equal(indiaDay("2026-12-12T18:29:00.000Z"), "12 Dec 2026"); // 23:59 on 12 Dec
  assert.equal(indiaDay("2026-12-06"), "6 Dec 2026");
  assert.equal(indiaDay("2026-09-03T10:00:00.000Z"), "3 Sep 2026");
  assert.equal(indiaDay("soon"), "soon");
});
