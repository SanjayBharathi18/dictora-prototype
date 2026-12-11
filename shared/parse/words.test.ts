import { test } from "node:test";
import assert from "node:assert/strict";
import { clip, escapeRe } from "./words.ts";

test("escapeRe matches the text as it is", () => {
  const re = new RegExp(`^${escapeRe("Dolo 650 (1+0+1)?")}$`);
  assert.ok(re.test("Dolo 650 (1+0+1)?"));
  assert.ok(!re.test("Dolo 650 1+0+1"));
});

test("clip keeps short text and ends long text with an ellipsis", () => {
  assert.equal(clip("knee pain", 9), "knee pain");
  assert.equal(clip("knee pain", 5), "knee…");
});
