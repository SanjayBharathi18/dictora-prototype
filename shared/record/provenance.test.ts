import { test } from "node:test";
import assert from "node:assert/strict";
import { labelDate, sourceLabel } from "./provenance.ts";
import { SourceKey } from "../schemas/platform.ts";

test("sourceLabel gives the fixed words of platform.md §4.0", () => {
  const m = { doctor: "Dr Ananya Rao", hospital: "City District Hospital", date: "2026-08-12" };
  assert.deepEqual(sourceLabel("doctor_confirmed", m), {
    key: "doctor_confirmed",
    text: "Doctor-confirmed · Dr Ananya Rao · 12 Aug 2026",
  });
  assert.equal(sourceLabel("transcript", m).text, "What was said in the visit · Dr Ananya Rao · 12 Aug 2026");
  assert.equal(
    sourceLabel("patient_recording", m).text,
    "AI summary of your recording · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("ai_read_upload", m).text,
    "Read by AI from your upload · not checked by a doctor",
  );
  assert.equal(sourceLabel("abha_demo", m).text, "ABHA record (demo) · City District Hospital · 12 Aug 2026");
  assert.equal(
    sourceLabel("guest_note", m).text,
    "Note by Dr Ananya Rao (guest, City District Hospital) · not through Dictora",
  );
});

test("sourceLabel leaves out what it doesn't know, and every key has words", () => {
  assert.equal(
    sourceLabel("doctor_confirmed", { date: "2026-10-11" }).text,
    "Doctor-confirmed · 11 Oct 2026",
  );
  assert.equal(sourceLabel("guest_note", {}).text, "Note by a doctor (guest) · not through Dictora");
  for (const key of SourceKey.options) {
    const l = sourceLabel(key, {});
    assert.equal(l.key, key);
    assert.ok(l.text.length > 5, key);
    assert.doesNotMatch(l.text, /undefined|null|· ·|·$/, key);
  }
});

test("labelDate reads a visit date in the label's language", () => {
  assert.equal(labelDate("2026-09-01"), "1 Sep 2026");
  assert.equal(labelDate("not a date"), "not a date");
  assert.match(labelDate("2026-09-01", "ta-IN"), /2026/);
});

test("sourceLabel speaks her language, date included", () => {
  const m = { doctor: "Dr Ananya Rao", hospital: "City District Hospital", date: "2026-08-12" };
  const ta = sourceLabel("doctor_confirmed", m, "ta-IN").text;
  assert.ok(ta.startsWith("மருத்துவர் உறுதிசெய்தது · Dr Ananya Rao · "), ta);
  assert.match(ta, /2026$/);
  assert.equal(
    sourceLabel("guest_note", { doctor: "Dr Rao" }, "hi-IN").text,
    "Dr Rao का नोट (अतिथि) · Dictora से नहीं",
  );
  for (const key of SourceKey.options)
    for (const lang of ["hi-IN", "kn-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN"] as const)
      assert.notEqual(sourceLabel(key, m, lang).text, sourceLabel(key, m).text, `${key} ${lang}`);
});

test("a recording with only her words never claims an AI summary (C9)", () => {
  assert.equal(
    sourceLabel("patient_recording", { summarised: false }).text,
    "Words from your recording · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("patient_recording", { summarised: true }).text,
    "AI summary of your recording · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("patient_recording").text,
    "AI summary of your recording · not checked by a doctor",
  );
  assert.match(sourceLabel("patient_recording", { summarised: false }, "ta-IN").text, /சொற்கள்/);
});

test("a doctor she shares with reads “her upload” and “her recording”; she reads “your” (C19)", () => {
  const doctor = { reader: "doctor" as const };
  assert.equal(
    sourceLabel("ai_read_upload", doctor).text,
    "Read by AI from her upload · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("patient_recording", doctor).text,
    "AI summary of her recording · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("patient_recording", { ...doctor, summarised: false }).text,
    "Words from her recording · not checked by a doctor",
  );
  assert.equal(
    sourceLabel("ai_read_upload", { reader: "patient" }).text,
    "Read by AI from your upload · not checked by a doctor",
  );
  // The other labels name no reader: the same words for both.
  const m = { doctor: "Dr Ananya Rao", hospital: "City District Hospital", date: "2026-08-12" };
  for (const key of SourceKey.options)
    if (key !== "ai_read_upload" && key !== "patient_recording")
      assert.equal(sourceLabel(key, { ...m, reader: "doctor" }).text, sourceLabel(key, m).text, key);
});
