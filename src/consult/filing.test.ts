import { test } from "node:test";
import assert from "node:assert/strict";
import { dictationTargets, filedNotice } from "./filing.ts";

test("a dictation goes to its tab's stages; Diagnosis files into findings and diagnosis", () => {
  const text = "Throat congested, chest clear. Acute pharyngitis.";
  assert.deepEqual(dictationTargets("diagnose", text), { targets: ["findings", "diagnosis"], body: text });
  assert.deepEqual(dictationTargets("review", "Paracetamol 650 BD"), {
    targets: ["plan"],
    body: "Paracetamol 650 BD",
  });
});

test("a heading sends a dictation elsewhere; findings and diagnosis headings are dropped", () => {
  assert.deepEqual(dictationTargets("plan", "Diagnosis: viral fever"), {
    targets: ["diagnosis"],
    body: "viral fever",
  });
  assert.deepEqual(dictationTargets("review", "O/E - throat congested"), {
    targets: ["findings"],
    body: "throat congested",
  });
  // The plan stage reads its own headings ("Rx:", "Advice:", "Follow-up:"), so they stay.
  assert.deepEqual(dictationTargets("diagnose", "Follow up: after 5 days"), {
    targets: ["plan"],
    body: "Follow up: after 5 days",
  });
});

test("the filing toast says where items went and that Rules mode filed them", () => {
  const rules = [{ mode: "rules" as const, warnings: [] }];
  assert.deepEqual(filedNotice(rules, [{ section: "exam" }, { section: "diagnosis" }], []), {
    text: "Filed under Examination · Diagnosis (Rules mode)",
    tone: "info",
    undo: true,
  });
  assert.deepEqual(
    filedNotice(rules, [{ section: "rx" }, { section: "rx" }], []).text,
    "Filed under Prescription (Rules mode)",
  );
});

test("an update or nothing recognised offers no undo; warnings follow the message", () => {
  const live = [{ mode: "live" as const, warnings: ["Dose unclear", "Dose unclear"] }];
  assert.deepEqual(filedNotice(live, [], ["r1"]), {
    text: "Updated the existing medicine row · Dose unclear",
    tone: "info",
    undo: false,
  });
  assert.deepEqual(filedNotice([{ mode: "live" as const, warnings: [] }], [], []), {
    text: "Nothing new recognised — check the wording.",
    tone: "warn",
    undo: false,
  });
});
