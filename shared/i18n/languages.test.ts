import { test } from "node:test";
import assert from "node:assert/strict";
import { LANGUAGES, languageLabel } from "./languages.ts";

test("BUG-189: a language picker names a language once when its own name is the same word", () => {
  assert.equal(languageLabel("ta-IN"), "Tamil · தமிழ்");
  assert.equal(languageLabel("en-IN"), "English");
  for (const l of LANGUAGES) assert.doesNotMatch(languageLabel(l.code), /^(.+) · \1$/);
});
