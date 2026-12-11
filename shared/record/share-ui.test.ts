import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collapseViews,
  dateTimeText,
  formatCode,
  holdsQuote,
  recordLink,
  recordPage,
  spokenCode,
  timeText,
} from "./share-ui.ts";

test("share-ui: the QR link and the page, hosted or not", () => {
  const token = "AbCdEfGhIjKlMnOpQrSt_-";
  assert.equal(
    recordLink("https://dictora.up.railway.app/", token, "http://localhost:8080"),
    `https://dictora.up.railway.app/record/?t=${token}`,
  );
  assert.equal(
    recordLink(null, token, "http://192.168.1.5:8080"),
    `http://192.168.1.5:8080/record/?t=${token}`,
  );
  assert.equal(recordPage(null, "http://localhost:8080"), "http://localhost:8080/record/");
});

test("share-ui: the code as shown and as spoken", () => {
  assert.equal(formatCode("482913"), "482 913");
  assert.equal(formatCode("48291"), "48291");
  assert.equal(spokenCode("482913"), "4 8 2, 9 1 3");
  assert.equal(spokenCode("482 913"), "4 8 2, 9 1 3");
});

test("share-ui: times in IST", () => {
  // 05:27 UTC is 10:57 in India.
  assert.match(timeText("2026-12-11T05:27:00.000Z", "en-IN"), /^10:57\s?am$/i);
  assert.match(dateTimeText("2026-12-11T05:27:00.000Z", "en-IN"), /11 Dec.*10:57/);
  assert.ok(timeText("2026-12-11T05:27:00.000Z", "ta-IN").includes("10:57"));
});

test("share-ui: her log, one line per minute and kind; status checks in a row as one", () => {
  const v = (at: string, what: any, date: string | null = null) => ({ at, what, date });
  const lines = collapseViews([
    v("2026-12-11T05:30:40.000Z", "brief"),
    v("2026-12-11T05:30:10.000Z", "brief"),
    v("2026-12-11T05:29:59.000Z", "brief"),
    v("2026-12-11T05:29:30.000Z", "visit", "2026-08-13"),
    v("2026-12-11T05:29:20.000Z", "visit", "2026-09-12"),
    v("2026-12-11T05:20:00.000Z", "status"),
    v("2026-12-11T05:10:00.000Z", "status"),
  ]);
  assert.deepEqual(
    lines.map((l) => [l.what, l.date, l.count, l.at.slice(11, 19)]),
    [
      ["brief", null, 2, "05:30:40"],
      ["brief", null, 1, "05:29:59"],
      ["visit", "2026-08-13", 1, "05:29:30"],
      ["visit", "2026-09-12", 1, "05:29:20"],
      ["status", null, 2, "05:20:00"],
    ],
  );
  assert.deepEqual(collapseViews([]), []);
});

test("share-ui: a line holds the quote, or a long line is held by it", () => {
  const said = "Please stop the diclofenac; it is causing the stomach burning.";
  assert.equal(holdsQuote(`Doctor: ${said}`, said), true);
  assert.equal(
    holdsQuote("Osteoarthritis of the right knee", "Osteoarthritis of the right knee, provisional"),
    true,
  );
  assert.equal(holdsQuote("Knee", "Osteoarthritis of the right knee"), false, "a short line is not marked");
  assert.equal(holdsQuote("Stop diclofenac: it caused the stomach burning.", said), false);
  assert.equal(holdsQuote(null, said), false);
  assert.equal(holdsQuote("BP 150/90", ""), false);
});
