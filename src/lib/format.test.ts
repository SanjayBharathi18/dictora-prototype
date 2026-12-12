import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtDate, fmtMinutes, fmtTime, joinItems } from "./format.ts";
import { labelDate } from "../../shared/record/provenance.ts";

/** 9:12 pm in India on 12 Dec 2026, and 2:00 am in India on 13 Dec (still the 12th in UTC). */
const EVENING = "2026-12-12T15:42:00.000Z";
const NIGHT = "2026-12-12T20:30:00.000Z";

test("BUG-181: the doctor's screens keep their English dates and times", () => {
  assert.equal(fmtDate(EVENING), "12 Dec 2026");
  assert.equal(fmtDate("2026-12-05"), "5 Dec 2026");
  assert.equal(fmtTime(EVENING), "9:12 pm");
});

test("BUG-181: a date and time in her language, as her other screens write them, on India's clock", () => {
  for (const lang of ["ta-IN", "hi-IN", "bn-IN"] as const) {
    assert.equal(fmtDate(EVENING, lang), labelDate("2026-12-12", lang), lang);
    assert.equal(fmtDate(NIGHT, lang), labelDate("2026-12-13", lang), `${lang}: the day in India`);
  }
  assert.equal(fmtDate(EVENING, "ta-IN"), "12 டிச., 2026");
  assert.doesNotMatch(fmtDate(EVENING, "hi-IN"), /Dec/);
  assert.equal(
    fmtTime(EVENING, "bn-IN"),
    new Intl.DateTimeFormat("bn-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(
      new Date(EVENING),
    ),
  );
  assert.match(fmtTime(NIGHT, "ta-IN"), /2:00/);
});

test("BUG-172: items that are sentences join with a space, not '; ' after their full stop", () => {
  // The knee discharge's advice (shared/demo/knee-journey.ts).
  assert.equal(
    joinItems([
      "Physiotherapy and walking with a walker every day.",
      "Watch for calf swelling or breathlessness: come to the hospital at once.",
    ]),
    "Physiotherapy and walking with a walker every day. Watch for calf swelling or breathlessness: come to the hospital at once.",
  );
  assert.equal(joinItems(["Is the pain worse at night?", "Rest"]), "Is the pain worse at night? Rest");
});

test("items that are not sentences keep their separator", () => {
  assert.equal(
    joinItems(["Acute pharyngitis", "Rule out strep throat"]),
    "Acute pharyngitis; Rule out strep throat",
  );
  assert.equal(joinItems(["Warm saline gargles", "Rest."]), "Warm saline gargles; Rest.");
  assert.equal(joinItems(["CBC", "Throat swab"], " · "), "CBC · Throat swab");
  assert.equal(joinItems(["Rest.  ", " Fluids"]), "Rest. Fluids", "spaces around an item are dropped");
  assert.equal(joinItems([]), "");
  assert.equal(joinItems(["Only one."]), "Only one.");
});

test("BUG-173: a consultation's length reads as minutes, not as a clock time", () => {
  assert.equal(fmtMinutes(480), "8 min", "not 8:00");
  assert.equal(fmtMinutes(540), "9 min");
  assert.equal(fmtMinutes(452), "8 min", "rounded to the minute");
  assert.equal(fmtMinutes(60), "1 min");
  assert.equal(fmtMinutes(45), "45 s");
  assert.equal(fmtMinutes(0), "0 s");
});
