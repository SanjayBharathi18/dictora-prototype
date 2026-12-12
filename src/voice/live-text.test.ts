import { test } from "node:test";
import assert from "node:assert/strict";
import { createLiveText, joinUtterance } from "./live-text.ts";

test("BUG-025: text typed before the mic starts stays in front of the dictation", () => {
  const live = createLiveText();
  live.keep("Paracetamol 650 ");
  assert.equal(live.interim("twice"), "Paracetamol 650 twice");
  assert.equal(live.final("twice a day"), "Paracetamol 650 twice a day");
  assert.equal(live.final("for 3 days"), "Paracetamol 650 twice a day for 3 days");
});

test("interim words are replaced by the next interim, final words are kept", () => {
  const live = createLiveText();
  live.keep("");
  assert.equal(live.interim("fever"), "fever");
  assert.equal(live.interim("fever since"), "fever since");
  assert.equal(live.final("fever since 3 days"), "fever since 3 days");
  assert.equal(live.interim("with chills"), "fever since 3 days with chills");
});

test("BUG-034: after the box is filed mid-dictation, the next chunk shows only new words", () => {
  const live = createLiveText();
  live.keep("");
  live.final("Tab Dolo 650 1-0-1 for 5 days");
  live.reset(); // Enter, or a paste that auto-files
  assert.equal(live.final("Pantop 40 before breakfast"), "Pantop 40 before breakfast");
});

test("typing while the mic is live keeps the edited box and adds later chunks after it", () => {
  const live = createLiveText();
  live.keep("");
  live.final("Azithromycin 500 once a day");
  live.keep("Azithromycin 500 once a day for 3 days"); // the doctor typed the duration
  assert.equal(
    live.final("Cetirizine 10 at night"),
    "Azithromycin 500 once a day for 3 days. Cetirizine 10 at night",
  );
});

test("BUG-113: each pause-cut utterance is its own sentence, so Rules mode files every item", () => {
  const live = createLiveText();
  live.keep("");
  live.final("Get CBC");
  live.final("Steam inhalation twice a day");
  assert.equal(
    live.final("Review after 5 days"),
    "Get CBC. Steam inhalation twice a day. Review after 5 days",
  );
});

test("BUG-113: an utterance that carries on the prescription joins it", () => {
  assert.equal(joinUtterance("Dolo 650 twice a day", "for 3 days"), "Dolo 650 twice a day for 3 days");
  assert.equal(joinUtterance("Dolo 650 twice a day.", "For 3 days."), "Dolo 650 twice a day for 3 days.");
  assert.equal(joinUtterance("Paracetamol 650", "1 tablet SOS"), "Paracetamol 650 1 tablet SOS");
  assert.equal(joinUtterance("Pantop 40", "subah khali pet 5 din"), "Pantop 40 subah khali pet 5 din");
  assert.equal(
    joinUtterance("Metformin 500", "after breakfast and dinner"),
    "Metformin 500 after breakfast and dinner",
  );
  // A follow-up or a new medicine is a new sentence; punctuation already there is kept.
  assert.equal(
    joinUtterance("Dolo 650 for 3 days", "after 5 days review"),
    "Dolo 650 for 3 days. after 5 days review",
  );
  assert.equal(joinUtterance("Dolo 650 for 3 days", "Pantop 40 OD"), "Dolo 650 for 3 days. Pantop 40 OD");
  assert.equal(joinUtterance("Get CBC.", "Chest X-ray"), "Get CBC. Chest X-ray");
  assert.equal(joinUtterance("", "Get CBC"), "Get CBC");
  // Acronyms keep their case.
  assert.equal(joinUtterance("Pantop 40", "OD for 5 days"), "Pantop 40 OD for 5 days");
});
