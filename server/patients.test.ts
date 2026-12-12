import { test } from "node:test";
import assert from "node:assert/strict";
import { KARTHIK, MEENAKSHI, VIKRAM } from "../shared/demo/meenakshi.ts";
import { doctorSignIn, setup, signedIn } from "./test/kit.ts";

/** The patient routes: what the doctor's last-visit list and its read-out say. */

test("BUG-167: the last visit's medicines say how often each is taken, SOS and 'as directed' included", async () => {
  const s = setup();
  const karthik = await signedIn(s, KARTHIK.phone);
  const step = await karthik.call("POST", "/api/demo/journey/after-surgery");
  assert.equal(step.status, 200, JSON.stringify(step.json));
  const vikram = s.browser();
  await doctorSignIn(vikram, VIKRAM.id);

  const r = await vikram.call("GET", `/api/patients/${MEENAKSHI.patientId}/summary`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // The knee discharge (shared/demo/knee-journey.ts): tramadol has no pattern, and the two "continue as
  // before" rows have no duration, which Dr Vikram accepted as directed.
  assert.deepEqual(r.json.lastVisit.rx, [
    "APIXABAN 2.5 mg 1-0-1 14 days",
    "PARACETAMOL 650 mg 1-1-1 10 days",
    "PANTOPRAZOLE 40 mg 1-0-0 14 days",
    "CALCIUM + VITAMIN D3 0-1-0 30 days",
    "TRAMADOL 50 mg when needed",
    "AMLODIPINE 5 mg 1-0-0 as directed",
    "METFORMIN 500 mg 1-0-1 as directed",
  ]);
});
