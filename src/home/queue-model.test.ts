import { test } from "node:test";
import assert from "node:assert/strict";
import type { QueueRow, Visit } from "../../shared/schemas/api.ts";
import {
  doctorShortName,
  facts,
  greeting,
  greetLine,
  layoutQueue,
  nextText,
  rowFacts,
  suggestToken,
  waitText,
} from "./queue-model.ts";

const TODAY = "2026-12-13";

function row(
  token: number,
  name: string,
  status: Visit["status"],
  extra: { date?: string; confirmedAt?: string; startedAt?: string; age?: number | null } = {},
): QueueRow {
  return {
    visit: {
      id: `v-${token}-${extra.date ?? TODAY}`,
      patientId: `p-${token}`,
      visitDate: extra.date ?? TODAY,
      tokenNo: token,
      status,
      arrivedAt: null,
      startedAt: extra.startedAt ?? null,
      confirmedAt: extra.confirmedAt ?? null,
      durationSeconds: null,
      consent: null,
      shareCode: null,
      hospitalId: "h-default",
      doctorId: null,
      hidden: false,
    },
    patient: {
      id: `p-${token}`,
      mrn: `DT-${token}`,
      name,
      ageYears: extra.age === undefined ? 40 : extra.age,
      sex: "M",
      phone: null,
      abhaNumber: null,
      preferredLanguage: "kn-IN",
      allergies: [],
      chronic: [],
    },
    returning: false,
  };
}

const names = (rows: QueueRow[]) => rows.map((r) => r.patient.name);

test("no one with the doctor: everyone waits by token, the first is next", () => {
  const q = layoutQueue(
    [
      row(16, "Anjali", "waiting"),
      row(11, "Priya", "done", { confirmedAt: "2026-12-13T04:00:00Z" }),
      row(13, "Suresh", "waiting"),
      row(15, "Lakshmi", "waiting"),
      row(12, "Irfan", "done", { confirmedAt: "2026-12-13T05:00:00Z" }),
      row(9, "Ramesh", "no_show", { date: "2026-12-12" }),
    ],
    TODAY,
  );
  assert.deepEqual(q.withYou, []);
  assert.deepEqual(names(q.waiting), ["Suresh", "Lakshmi", "Anjali"]);
  assert.equal(q.next?.patient.name, "Suresh");
  assert.deepEqual(names(q.seen), ["Irfan", "Priya"], "the latest seen first");
  assert.deepEqual(names(q.earlier), ["Ramesh"]);
});

test("the patient called last leads With you; a consult left open stays there, never lost", () => {
  const q = layoutQueue(
    [
      row(13, "Suresh", "waiting"),
      row(12, "Irfan", "in_consultation", { startedAt: "2026-12-13T04:00:00Z" }),
      row(14, "Meena", "in_consultation", { startedAt: "2026-12-13T05:00:00Z" }),
    ],
    TODAY,
  );
  assert.deepEqual(names(q.withYou), ["Meena", "Irfan"]);
  assert.deepEqual(names(q.waiting), ["Suresh"]);
  assert.equal(q.next?.patient.name, "Suresh");
});

test("an empty day has no one with the doctor and no one next", () => {
  const q = layoutQueue([row(9, "Ramesh", "done", { date: "2026-11-15" })], TODAY);
  assert.deepEqual(q.withYou, []);
  assert.equal(q.next, null);
  assert.deepEqual(q.waiting, []);
  assert.deepEqual(names(q.earlier), ["Ramesh"]);
});

test("Add a patient offers the next free token today; a signed-in doctor's hospital uses the server's", () => {
  const rows = [
    row(13, "Suresh", "waiting"),
    row(16, "Anjali", "done"),
    row(40, "Old", "done", { date: "2026-12-01" }),
  ];
  assert.equal(suggestToken(rows, TODAY, null), 17, "tokens are per day: an earlier day's 40 does not count");
  assert.equal(suggestToken([], TODAY, null), 1);
  assert.equal(suggestToken(rows, TODAY, 501), 501);
});

test("the line under the greeting names the next token", () => {
  const suresh = row(13, "Suresh Gowda", "waiting");
  const meena = row(14, "Meena", "in_consultation");
  assert.equal(nextText({ withYou: [], next: suresh }), "Next is token 13.");
  assert.equal(nextText({ withYou: [meena], next: null }), "No one else is waiting.");
  assert.equal(nextText({ withYou: [], next: null }), "Add a patient by voice when they arrive.");
});

test("greeting by the hour in India", () => {
  assert.equal(greeting(9), "Good morning");
  assert.equal(greeting(11), "Good morning");
  assert.equal(greeting(12), "Good afternoon");
  assert.equal(greeting(16), "Good afternoon");
  assert.equal(greeting(17), "Good evening");
  assert.equal(greeting(1), "Good evening", "after midnight is still the evening's work");
});

test("the doctor is greeted by first name; an initial keeps the whole name", () => {
  assert.equal(doctorShortName("Dr Vikram Shetty"), "Dr Vikram");
  assert.equal(doctorShortName("Dr. Ananya Rao"), "Dr Ananya");
  assert.equal(doctorShortName("Dr A. Rao"), "Dr A. Rao");
  assert.equal(doctorShortName("Ananya Rao"), "Ananya Rao");
});

test("the title greets the signed-in doctor; a demo with no one signed in names no one", () => {
  const env = { name: "Dr Ananya Rao" };
  const vikram = { name: "Dr Vikram Shetty" };
  assert.equal(
    greetLine(9, { demo: true, signedInDoctor: vikram, doctor: vikram }),
    "Good morning, Dr Vikram.",
  );
  assert.equal(greetLine(19, { demo: true, signedInDoctor: null, doctor: env }), "Good evening, doctor.");
  assert.equal(
    greetLine(13, { demo: false, signedInDoctor: null, doctor: env }),
    "Good afternoon, Dr Ananya.",
  );
});

test("facts in words, unknown parts left out; a returning patient is said in the row", () => {
  assert.equal(facts({ ageYears: 38, sex: "M", preferredLanguage: "kn-IN" }), "38, man, Kannada");
  assert.equal(facts({ ageYears: null, sex: "F", preferredLanguage: "ta-IN" }), "woman, Tamil");
  assert.equal(
    facts({ ageYears: 72, sex: "F", preferredLanguage: "ta-IN" }, true),
    "72, woman, speaks Tamil",
  );
  assert.equal(facts({ ageYears: 7, sex: null, preferredLanguage: "hi-IN" }), "7, Hindi");
  assert.equal(facts({ ageYears: 30, sex: "O", preferredLanguage: "hi-IN" }), "30, Hindi");
  const r = row(12, "Irfan", "waiting", { age: 52 });
  assert.equal(rowFacts(r), "52, man, Kannada.");
  assert.equal(rowFacts({ ...r, returning: true }), "52, man, Kannada. Returning patient.");
});

test("the end of a row: with you, when they arrived, and how long a finished visit took", () => {
  const t = (iso: string) => iso.slice(11, 16);
  const v = { arrivedAt: null, durationSeconds: null };
  assert.equal(waitText({ ...v, status: "in_consultation" }, t), "With you");
  assert.equal(waitText({ ...v, status: "waiting", arrivedAt: "2026-12-13T03:42:00Z" }, t), "Arrived 03:42");
  assert.equal(waitText({ ...v, status: "waiting" }, t), "Waiting");
  assert.equal(waitText({ ...v, status: "done", durationSeconds: 480 }, t), "Done in 8 min");
  assert.equal(waitText({ ...v, status: "done" }, t), "Done");
  assert.equal(waitText({ ...v, status: "no_show" }, t), "Did not come");
});
