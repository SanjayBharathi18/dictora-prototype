import { test } from "node:test";
import assert from "node:assert/strict";
import { recordLines, searchLines, searchWords, toSource, visibleTo } from "./record-lines.ts";
import { testRecord } from "./record-fixture.ts";

const TODAY = "2026-12-11";

test("CH-12.T4 every line of her record, newest visit first, with the doctor's own words to quote", () => {
  const lines = recordLines(testRecord(TODAY));
  assert.equal(lines[0]?.visit?.visitId, "t-discharge");
  const metformin = lines.find((l) => l.itemId === "m3-rx-metformin");
  assert.equal(metformin?.kind, "rx");
  assert.equal(metformin?.text, "METFORMIN 500 — 1 tablet, morning and night, after food, for 3 months.");
  assert.equal(metformin?.quote, "Metformin 500 twice a day after food for 3 months");
  const stop = lines.find((l) => l.itemId === "m1-advice-diclofenac");
  assert.equal(stop?.text, "Stop diclofenac: it caused the stomach burning.");
  assert.equal(lines.find((l) => l.itemId === "m3-followup")?.text, "after the orthopaedic opinion");
  assert.equal(lines.find((l) => l.itemId === "m1-followup")?.text, "Come back after 4 weeks");
  assert.ok(lines.some((l) => l.kind === "finding" && /severe osteoarthritis/.test(l.text)));
  const upload = lines.find((l) => l.kind === "item");
  assert.equal(upload?.sourceKey, "ai_read_upload");
  assert.equal(upload?.text, "Lab report: HbA1c 7.8 %");
});

test("CH-12.T4 a line as a source carries its label's doctor, hospital and date (C19)", () => {
  const lines = recordLines(testRecord(TODAY));
  const stop = lines.find((l) => l.itemId === "m1-advice-diclofenac")!;
  assert.deepEqual(toSource(stop), {
    type: "record",
    sourceKey: "doctor_confirmed",
    doctor: "Dr Ananya Rao",
    hospital: "City District Hospital",
    date: "2026-08-13",
    quote: "Please stop the diclofenac; it is causing the stomach burning",
    visitId: "v-meenakshi-1",
    itemId: "m1-advice-diclofenac",
  });
  const upload = toSource(lines.find((l) => l.kind === "item")!);
  assert.equal(upload.sourceKey, "ai_read_upload");
  assert.equal(upload.doctor, null);
  assert.equal(upload.hospital, "Anand Diagnostics");
});

test("CH-12.T4 a hidden visit is seen only by its own hospital; a hidden item by no doctor (C18)", () => {
  const data = testRecord(TODAY, { hidden: true });
  data.items[0]!.hidden = true;
  const lines = recordLines(data);
  const apixaban = lines.find((l) => l.itemId === "t-rx-apixaban")!;
  const upload = lines.find((l) => l.kind === "item")!;
  const metformin = lines.find((l) => l.itemId === "m3-rx-metformin")!;
  assert.ok(visibleTo(apixaban, null), "she sees her own record");
  assert.ok(visibleTo(apixaban, { hospitalId: "h-banyan" }));
  assert.ok(!visibleTo(apixaban, { hospitalId: "h-default" }));
  assert.ok(!visibleTo(apixaban, { hospitalId: null }));
  assert.ok(!visibleTo(upload, { hospitalId: "h-banyan" }));
  assert.ok(visibleTo(upload, null));
  assert.ok(visibleTo(metformin, { hospitalId: "h-banyan" }));
});

test("CH-12.T4 search words: record words in her language, her English words, no filler", () => {
  assert.ok(searchWords("எக்ஸ்ரே என்ன சொல்லுது?", null).includes("x ray"));
  assert.ok(searchWords("एक्स-रे में क्या आया?", null).includes("x ray"));
  assert.ok(searchWords("xray kya bola", null).includes("x ray"));
  assert.ok(searchWords("வயிறு எரிச்சல் பற்றி டாக்டர் என்ன சொன்னார்?", null).includes("stomach"));
  const en = searchWords("What did the doctor say about my exercises?", null);
  assert.ok(en.includes("exercise") && en.includes("exercises"));
  assert.ok(!en.includes("the") && !en.includes("doctor") && !en.includes("what"));
  assert.ok(searchWords("முழங்கால் பற்றி", "about my knee").includes("knee"));
  assert.deepEqual(searchWords("நன்றி", null), []);
});

test("CH-12.T4 search lines: best match first, a term finds its plural and its spaced spelling", () => {
  const lines = recordLines(testRecord(TODAY, { discharge: false }));
  const xray = searchLines(lines, ["x ray"]);
  assert.ok(xray.length >= 2);
  assert.ok(xray.every((l) => /x-ray/i.test(l.text)));
  const knees = searchLines(lines, ["knee", "x ray"], 1);
  assert.match(knees[0]!.text, /X-ray of both knees/);
  assert.deepEqual(searchLines(lines, []), []);
  assert.deepEqual(searchLines(lines, ["bloodgroup"]), []);
});
