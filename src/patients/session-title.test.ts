import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionTitle } from "./session-title.ts";

test("BUG-174: a visit that has not started says so, not 'No complaint recorded'", () => {
  assert.equal(sessionTitle(null, "waiting"), "Not started yet");
  assert.equal(sessionTitle(null, "in_consultation"), "Consultation in progress");
  assert.equal(sessionTitle(null, "no_show"), "Not seen");
});

test("a session with a complaint is titled by it; a confirmed one without says none was recorded", () => {
  assert.equal(sessionTitle("Right knee pain", "waiting"), "Right knee pain");
  assert.equal(sessionTitle("Right knee pain", "done"), "Right knee pain");
  assert.equal(sessionTitle(null, "done"), "No complaint recorded");
  assert.equal(sessionTitle("  ", "waiting"), "Not started yet", "a blank complaint is no complaint");
});
