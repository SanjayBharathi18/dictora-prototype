import { test } from "node:test";
import assert from "node:assert/strict";
import {
  courseDays,
  doseTimes,
  dosesForDay,
  followUpsDue,
  type CheckinLite,
  type VisitPlan,
} from "./reminders.ts";
import type { FollowUp, RxItem } from "../schemas/note.ts";

const rx = (over: Partial<RxItem> = {}): RxItem => ({
  id: "rx-1",
  sourceText: "Paracetamol 650 one tablet",
  provenance: "doctor",
  flags: [],
  drugSpoken: "paracetamol",
  generic: "Paracetamol",
  brand: null,
  formularyId: null,
  form: "tablet",
  strength: "650 mg",
  dose: "1 tablet",
  frequency: null,
  pattern: null,
  timing: "after_food",
  route: "oral",
  durationValue: 5,
  durationUnit: "days",
  instructions: null,
  readBack: "confirmed",
  overrides: [],
  ...over,
});

const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:30`);
const times = (doses: { dueAt: string }[]) => doses.map((d) => d.dueAt.slice(11, 16));

test("doseTimes: patterns, frequencies and no-reminder rows", () => {
  assert.deepEqual(doseTimes(rx({ pattern: "1-0-1" })), ["08:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ pattern: "1-1-1" })), ["08:00", "14:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ pattern: "0 - 0 - 1" })), ["20:00"]);
  assert.deepEqual(doseTimes(rx({ pattern: "½-0-½" })), ["08:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ pattern: "0-0-1", timing: "bedtime" })), ["21:00"]);
  assert.deepEqual(doseTimes(rx({ pattern: "1-1-1-1" })), ["08:00", "12:00", "16:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "OD" })), ["08:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "OD", timing: "bedtime" })), ["21:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "BD" })), ["08:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "TDS" })), ["08:00", "14:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "QID" })), ["08:00", "12:00", "16:00", "20:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "HS" })), ["21:00"]);
  assert.deepEqual(doseTimes(rx({ frequency: "BD", pattern: "1-0-1" })), ["08:00", "20:00"]);
  for (const frequency of ["SOS", "STAT", "OTHER", "Q8H", "WEEKLY"] as const)
    assert.deepEqual(doseTimes(rx({ frequency, pattern: "1-0-1" })), [], frequency);
  assert.deepEqual(doseTimes(rx({ pattern: "as directed" })), [], "no frequency, no readable pattern");
  assert.deepEqual(doseTimes(rx()), []);
});

test("courseDays: days, weeks, months; none given is 30 days", () => {
  assert.equal(courseDays({ durationValue: 15, durationUnit: "days" }), 15);
  assert.equal(courseDays({ durationValue: 2, durationUnit: "weeks" }), 14);
  assert.equal(courseDays({ durationValue: 3, durationUnit: "months" }), 90);
  assert.equal(courseDays({ durationValue: 5, durationUnit: null }), 5);
  assert.equal(courseDays({ durationValue: null, durationUnit: null }), 30);
});

test("dosesForDay: only rows whose course covers the day, counted from the visit date", () => {
  const plans: VisitPlan[] = [
    { visitId: "v1", visitDate: "2026-12-01", rx: [rx({ frequency: "OD", durationValue: 10 })] },
  ];
  const now = at("2026-12-05", "07:00");
  assert.equal(dosesForDay(plans, "2026-11-30", now, []).length, 0, "before the visit");
  assert.equal(dosesForDay(plans, "2026-12-01", now, []).length, 1, "the visit day");
  assert.equal(dosesForDay(plans, "2026-12-10", now, []).length, 1, "the 10th day");
  assert.equal(dosesForDay(plans, "2026-12-11", now, []).length, 0, "after the course");
  const open: VisitPlan[] = [
    { visitId: "v1", visitDate: "2026-12-01", rx: [rx({ frequency: "OD", durationValue: null })] },
  ];
  assert.equal(dosesForDay(open, "2026-12-30", now, []).length, 1, "no duration: 30 days");
  assert.equal(dosesForDay(open, "2026-12-31", now, []).length, 0);
});

test("dosesForDay: which day of the course, only when the doctor said how long", () => {
  const plan = (r: RxItem): VisitPlan[] => [{ visitId: "v1", visitDate: "2026-12-10", rx: [r] }];
  const on = (r: RxItem, day: string) => dosesForDay(plan(r), day, at(day, "07:00"), [])[0]?.course;
  const od = { frequency: "OD" as const };
  assert.deepEqual(on(rx({ ...od, durationValue: 14, durationUnit: "days" }), "2026-12-12"), {
    day: 3,
    days: 14,
  });
  assert.deepEqual(on(rx({ ...od, durationValue: 14, durationUnit: "days" }), "2026-12-10"), {
    day: 1,
    days: 14,
  });
  assert.deepEqual(on(rx({ ...od, durationValue: 3, durationUnit: "months" }), "2026-12-12"), {
    day: 3,
    days: 90,
  });
  // No duration said: the reminder runs for the 30 days assumed, with no course line.
  assert.equal(on(rx({ ...od, durationValue: null, durationUnit: null }), "2026-12-12"), null);
  assert.equal(on(rx({ ...od, durationValue: 5, durationUnit: null }), "2026-12-12"), null);
});

test("dosesForDay: due within ±60 minutes, missed after, upcoming before", () => {
  const plans: VisitPlan[] = [
    { visitId: "v1", visitDate: "2026-12-01", rx: [rx({ id: "a", pattern: "1-1-1", durationValue: 30 })] },
  ];
  const day = "2026-12-10";
  const statuses = (time: string) => dosesForDay(plans, day, at(day, time), []).map((d) => d.status);
  assert.deepEqual(statuses("06:30"), ["upcoming", "upcoming", "upcoming"]);
  assert.deepEqual(statuses("07:00"), ["due", "upcoming", "upcoming"]);
  assert.deepEqual(statuses("09:00"), ["due", "upcoming", "upcoming"]);
  assert.deepEqual(statuses("09:01"), ["missed", "upcoming", "upcoming"]);
  assert.deepEqual(statuses("20:30"), ["missed", "missed", "due"]);
  const d = dosesForDay(plans, day, at(day, "20:30"), [])[2]!;
  assert.deepEqual(d, {
    visitId: "v1",
    rxItemId: "a",
    medicine: "Paracetamol",
    dose: "1 tablet",
    timing: "after_food",
    dueAt: "2026-12-10T20:00:00+05:30",
    status: "due",
    strength: "650 mg",
    form: "tablet",
    course: { day: 10, days: 30 },
  });
});

test("dosesForDay: her latest check-in wins; unsure keeps the time-based status", () => {
  const plans: VisitPlan[] = [
    { visitId: "v1", visitDate: "2026-12-01", rx: [rx({ id: "a", frequency: "BD", durationValue: 30 })] },
  ];
  const day = "2026-12-10";
  const now = at(day, "20:10");
  const c = (dueAt: string, answer: CheckinLite["answer"], createdAt: string): CheckinLite => ({
    visitId: "v1",
    rxItemId: "a",
    dueAt,
    answer,
    createdAt,
  });
  // The same instant, written in UTC, is the same dose.
  const morning = c("2026-12-10T02:30:00.000Z", "taken", "2026-12-10T03:00:00Z");
  const night = c("2026-12-10T20:00:00+05:30", "not_taken", "2026-12-10T14:40:00Z");
  assert.deepEqual(
    dosesForDay(plans, day, now, [morning, night]).map((d) => d.status),
    ["taken", "not_taken"],
  );
  const later = c("2026-12-10T20:00:00+05:30", "unsure", "2026-12-10T14:45:00Z");
  assert.deepEqual(
    dosesForDay(plans, day, now, [morning, night, later]).map((d) => d.status),
    ["taken", "due"],
  );
  const otherDose = { ...morning, rxItemId: "b" };
  assert.deepEqual(
    dosesForDay(plans, day, now, [otherDose]).map((d) => d.status),
    ["missed", "due"],
  );
});

test("dosesForDay: the same medicine in two visits is the newer visit's row", () => {
  const plans: VisitPlan[] = [
    {
      visitId: "old",
      visitDate: "2026-11-01",
      rx: [rx({ id: "m1", generic: "Metformin", frequency: "OD", durationValue: 3, durationUnit: "months" })],
    },
    {
      visitId: "new",
      visitDate: "2026-12-01",
      rx: [
        rx({ id: "m2", generic: "metformin", frequency: "BD", durationValue: 3, durationUnit: "months" }),
        rx({ id: "p", generic: "Paracetamol", frequency: "SOS", durationValue: 1, durationUnit: "months" }),
      ],
    },
  ];
  const doses = dosesForDay(plans, "2026-12-10", at("2026-12-10", "12:00"), []);
  assert.deepEqual(times(doses), ["08:00", "20:00"]);
  assert.ok(doses.every((d) => d.visitId === "new" && d.rxItemId === "m2"));
});

test("followUpsDue: within 7 days, from the latest visit, only with an interval", () => {
  const fu = (
    afterValue: number | null,
    afterUnit: FollowUp["afterUnit"],
    condition: string | null = null,
  ): FollowUp => ({
    id: "f",
    sourceText: "review",
    provenance: "doctor",
    flags: [],
    afterValue,
    afterUnit,
    condition,
  });
  const v = (visitId: string, visitDate: string, followUp: FollowUp | null): VisitPlan => ({
    visitId,
    visitDate,
    rx: [],
    followUp,
    doctor: "Dr Ananya Rao",
    hospital: "City District Hospital",
  });
  assert.deepEqual(followUpsDue([v("a", "2026-11-12", fu(4, "weeks", "if pain persists"))], "2026-12-05"), [
    {
      visitId: "a",
      date: "2026-12-10",
      condition: "if pain persists",
      doctor: "Dr Ananya Rao",
      hospital: "City District Hospital",
    },
  ]);
  assert.equal(followUpsDue([v("a", "2026-11-12", fu(4, "weeks"))], "2026-12-02").length, 0, "8 days away");
  assert.equal(followUpsDue([v("a", "2026-11-12", fu(4, "weeks"))], "2026-12-11").length, 0, "already past");
  assert.equal(
    followUpsDue([v("a", "2026-11-12", fu(4, "weeks")), v("b", "2026-11-30", null)], "2026-12-05").length,
    0,
    "a later visit followed it up",
  );
  assert.equal(
    followUpsDue([v("a", "2026-12-01", fu(null, null, "after the opinion"))], "2026-12-05").length,
    0,
  );
});
