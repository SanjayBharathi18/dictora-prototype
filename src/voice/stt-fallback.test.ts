import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiErr } from "../lib/api.ts";
import { createSttFallback } from "./stt-fallback.ts";

const err = (status: number, code = "error") => new ApiErr(status, code, "Speech failed.", "Try again.", {});

test("speech that is not set up, or whose key is refused, switches to the browser mic at once", () => {
  assert.equal(createSttFallback().failed(err(503, "speech_unavailable")), true);
});

test("a usage limit switches only on the second in a row; a chunk that gets through starts over", () => {
  const f = createSttFallback();
  assert.equal(f.failed(err(429, "rate_limited")), false, "one busy moment keeps cloud speech");
  assert.equal(f.failed(err(429, "speech_busy")), true);
  const g = createSttFallback();
  assert.equal(g.failed(err(429, "speech_busy")), false);
  g.succeeded();
  assert.equal(g.failed(err(429, "rate_limited")), false);
});

test("other server or network errors switch after two in a row", () => {
  const f = createSttFallback();
  assert.equal(f.failed(err(502)), false);
  assert.equal(f.failed(err(0, "offline")), true);
  const g = createSttFallback();
  assert.equal(g.failed(new Error("boom")), false);
  g.succeeded(); // a chunk got through: the count starts over
  assert.equal(g.failed(err(500)), false);
});

test("a refused request never switches", () => {
  const f = createSttFallback();
  for (let i = 0; i < 3; i++) assert.equal(f.failed(err(403, "consent_required")), false);
  assert.equal(f.failed(err(413, "too_large")), false);
});
