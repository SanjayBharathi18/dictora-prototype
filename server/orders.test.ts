import { test } from "node:test";
import assert from "node:assert/strict";
import { KARTHIK, MEENAKSHI, VIKRAM } from "../shared/demo/meenakshi.ts";
import { DISCHARGE_VISIT_ID } from "../shared/demo/knee-journey.ts";
import { setup, signIn, signedIn } from "./test/kit.ts";

/** The doctor's patients, and a patient's order to a pharmacy. */

const AMMA = `/api/me/patients/${MEENAKSHI.patientId}`;

type Visit = { id: string; hospital_id: string };

function confirmedVisitWithRx(s: ReturnType<typeof setup>): Visit {
  const rows = s.db
    .prepare(
      "SELECT id, hospital_id FROM visit WHERE patient_id = ? AND status = 'done' ORDER BY visit_date DESC",
    )
    .all(MEENAKSHI.patientId) as Visit[];
  const v = rows.find((x) => (s.repos.notes.tryGet(x.id)?.note.plan.rx.length ?? 0) > 0);
  assert.ok(v, "the demo has a confirmed visit with medicines");
  return v;
}

test("a patient sends a confirmed prescription; the pharmacy sees no diagnosis; the doctor sees where it went", async () => {
  const s = setup();
  const visit = confirmedVisitWithRx(s);
  const rx = s.repos.notes.tryGet(visit.id)!.note.plan.rx;
  const b = s.browser();
  await signIn(b, KARTHIK.phone);

  const sent = await b.call("POST", `${AMMA}/orders`, {
    visitId: visit.id,
    pharmacyId: "ph-1",
    pharmacyName: "Apollo Pharmacy",
  });
  assert.equal(sent.status, 201);
  assert.equal(sent.json.status, "new");
  // The same prescription to the same pharmacy while the order is open is the same order.
  const again = await b.call("POST", `${AMMA}/orders`, {
    visitId: visit.id,
    pharmacyId: "ph-1",
    pharmacyName: "Apollo Pharmacy",
  });
  assert.equal(again.status, 200);
  assert.equal(again.json.id, sent.json.id);

  const counter = await s.call("GET", "/api/pharmacy/orders");
  assert.equal(counter.status, 200);
  const o = counter.json.orders[0];
  assert.equal(o.patient.firstName, MEENAKSHI.firstName);
  assert.equal(o.rx.length, rx.length);
  assert.equal(o.patient.firstName.includes(" "), false, "the pharmacy gets the first name only");
  assert.ok(!("diagnosis" in o) && !JSON.stringify(o).includes("diagnosis"));
  // The allergies stay with the doctor, who checked them before confirming: not part of the pharmacy's order.
  assert.deepEqual(Object.keys(o.patient).sort(), ["ageYears", "firstName", "sex"]);

  // Not a step that skips: new → ready is refused; accept → mark one missing → ready → collected.
  assert.equal((await s.call("POST", `/api/pharmacy/orders/${o.id}`, { status: "ready" })).status, 409);
  assert.equal((await s.call("POST", `/api/pharmacy/orders/${o.id}`, { status: "accepted" })).status, 200);
  const miss = await s.call("POST", `/api/pharmacy/orders/${o.id}`, {
    missing: [rx[0]!.id, "not-a-row"],
    note: "Call us for the gel",
  });
  assert.deepEqual(miss.json.missing, [rx[0]!.id], "an id that is not on the prescription is dropped");
  assert.equal((await s.call("POST", `/api/pharmacy/orders/${o.id}`, { status: "ready" })).status, 200);

  const mine = await b.call("GET", `${AMMA}/orders`);
  assert.equal(mine.json.orders[0].status, "ready");
  assert.equal(mine.json.orders[0].missingNames.length, 1);
  assert.equal(mine.json.orders[0].note, "Call us for the gel");

  assert.equal((await s.call("POST", `/api/pharmacy/orders/${o.id}`, { status: "collected" })).status, 200);
  assert.equal((await s.call("POST", `/api/pharmacy/orders/${o.id}`, { status: "accepted" })).status, 409);

  // The doctor of the hospital that made the visit sees where it went; another hospital's doctor does not.
  const doc = s.browser();
  const hospitalDoctor = visit.hospital_id === "h-banyan" ? "d-vikram" : "d-default";
  await doc.call("POST", "/api/auth/doctor", { doctorId: hospitalDoctor });
  const seen = await doc.call("GET", `/api/doctor/visits/${visit.id}/orders`);
  assert.equal(seen.status, 200);
  assert.equal(seen.json.orders[0].status, "collected");
  const other = s.browser();
  await other.call("POST", "/api/auth/doctor", {
    doctorId: hospitalDoctor === "d-vikram" ? "d-default" : "d-vikram",
  });
  assert.equal((await other.call("GET", `/api/doctor/visits/${visit.id}/orders`)).status, 404);
});

test("the pharmacy sees who prescribed the medicines and when, as on the printed prescription", async () => {
  const s = setup();
  const karthik = await signedIn(s, KARTHIK.phone);
  assert.equal((await karthik.call("POST", "/api/demo/journey/after-surgery")).status, 200);
  const sent = await karthik.call("POST", `${AMMA}/orders`, {
    visitId: DISCHARGE_VISIT_ID,
    pharmacyId: "ph-1",
    pharmacyName: "Apollo Pharmacy",
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.json));

  const o = (await s.call("GET", "/api/pharmacy/orders")).json.orders[0];
  const discharge = s.repos.visits.get(DISCHARGE_VISIT_ID);
  assert.ok(discharge?.confirmedAt);
  assert.equal(o.doctorName, VIKRAM.name);
  assert.equal(o.prescribedAt, discharge.confirmedAt, "the confirm time, which the printed Rx shows");
  assert.ok(!("doctorName" in sent.json), "the patient's own order view is unchanged");
});

test("an order needs access to her record, a confirmed visit of hers, and a known body", async () => {
  const s = setup();
  const visit = confirmedVisitWithRx(s);
  const body = { visitId: visit.id, pharmacyId: "ph-1", pharmacyName: "Apollo Pharmacy" };
  assert.equal((await s.call("POST", `${AMMA}/orders`, body)).status, 401);
  assert.equal((await s.call("GET", `${AMMA}/orders`)).status, 401);
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  assert.equal((await b.call("POST", `${AMMA}/orders`, { ...body, visitId: "nope" })).status, 404);
  assert.equal((await b.call("POST", `${AMMA}/orders`, { visitId: visit.id })).status, 400);
  const other = s.db.prepare("SELECT id FROM patient WHERE id <> ? LIMIT 1").get(MEENAKSHI.patientId) as {
    id: string;
  };
  assert.equal((await b.call("POST", `/api/me/patients/${other.id}/orders`, body)).status, 403);
  assert.equal((await s.call("POST", "/api/pharmacy/orders/nope", { status: "accepted" })).status, 404);
  assert.equal((await s.call("POST", "/api/pharmacy/orders/nope", {})).status, 400);
});

test("the doctor's patients are this hospital's own; a patient's sessions are newest first", async () => {
  const s = setup();
  // Her three demo visits are at the GP hospital (Dr Ananya Rao); Banyan Tree has none of her yet.
  const gp = s.browser();
  await gp.call("POST", "/api/auth/doctor", { doctorId: "d-default" });
  const list = await gp.call("GET", "/api/doctor/patients");
  assert.equal(list.status, 200);
  const mine = list.json.patients.find(
    (p: { patient: { id: string } }) => p.patient.id === MEENAKSHI.patientId,
  );
  assert.equal(mine.sessions, 3);
  assert.equal((await gp.call("GET", "/api/doctor/patients?q=meenakshi")).json.patients.length, 1);
  assert.equal((await gp.call("GET", "/api/doctor/patients?q=zzzz-nobody")).json.patients.length, 0);

  const one = await gp.call("GET", `/api/doctor/patients/${MEENAKSHI.patientId}`);
  assert.equal(one.status, 200);
  const dates: string[] = one.json.sessions.map((x: { visit: { visitDate: string } }) => x.visit.visitDate);
  assert.equal(dates.length, 3);
  assert.deepEqual(dates, [...dates].sort().reverse());

  // Another hospital's doctor does not see her, and cannot open her by id.
  const vikram = s.browser();
  await vikram.call("POST", "/api/auth/doctor", { doctorId: "d-vikram" });
  const theirs = await vikram.call("GET", "/api/doctor/patients");
  assert.ok(
    !theirs.json.patients.some((p: { patient: { id: string } }) => p.patient.id === MEENAKSHI.patientId),
  );
  assert.equal((await vikram.call("GET", `/api/doctor/patients/${MEENAKSHI.patientId}`)).status, 404);
  assert.equal((await s.call("GET", "/api/doctor/patients/nope")).status, 404);
});
