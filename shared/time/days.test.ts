import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, istDay, istTime } from "./days.ts";

test("a moment's date and time in India", () => {
  // A card confirmed at 1 a.m. IST shows that day (CH-13.T6).
  assert.equal(istDay("2026-12-10T19:00:00.000Z"), "2026-12-11");
  assert.equal(istDay("2026-12-10T08:00:00.000Z"), "2026-12-10");
  assert.equal(istDay("2026-12-10"), "2026-12-10");
  assert.equal(istDay(new Date("2026-12-10T18:30:00.000Z")), "2026-12-11");
  assert.equal(istDay(Date.parse("2026-12-10T18:29:59.999Z")), "2026-12-10");
  assert.equal(istTime("2026-12-10T14:30:00.000Z"), "20:00");
});

test("dates move by real calendar days", () => {
  assert.equal(addDays("2026-12-13", -87), "2026-09-17");
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
});

test("daysBetween counts calendar days", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-11"), 10);
  assert.equal(daysBetween("2026-11-27", "2026-12-11"), 14);
  assert.equal(daysBetween("2026-12-11", "2026-12-11"), 0);
  assert.equal(daysBetween("2026-12-12", "2026-12-11"), -1);
  assert.equal(daysBetween("2026-12-31T23:00:00Z", "2027-01-01"), 1);
  assert.equal(daysBetween("not a date", "2026-12-11"), null);
});
