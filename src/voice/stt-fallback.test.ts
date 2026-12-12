import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiErr } from "../lib/api.ts";
import { createSttFallback } from "./stt-fallback.ts";

const err = (status: number, code = "error") => new ApiErr(status, code, "Speech failed.", "Try again.", {});

test("BUG-033: a usage limit or an outage switches to the browser mic at once", () => {
  assert.equal(createSttFallback().failed(err(429, "rate_limited")), true);
  assert.equal(createSttFallback().failed(err(429, "budget_exceeded")), true);
  assert.equal(createSttFallback().failed(err(503, "speech_unavailable")), true);
});

test("BUG-033: other server or network errors switch after two in a row", () => {
  const f = createSttFallback();
  assert.equal(f.failed(err(502)), false);
  assert.equal(f.failed(err(0, "offline")), true);
  const g = createSttFallback();
  assert.equal(g.failed(new Error("boom")), false);
  g.succeeded(); // a chunk got through: the count starts over
  assert.equal(g.failed(err(500)), false);
});

test("BUG-033: a refused request never switches", () => {
  const f = createSttFallback();
  for (let i = 0; i < 3; i++) assert.equal(f.failed(err(403, "consent_required")), false);
  assert.equal(f.failed(err(413, "too_large")), false);
});
