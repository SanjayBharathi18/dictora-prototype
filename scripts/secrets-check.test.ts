import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { findSecrets } from "./secrets-check.ts";

// Fake values only. They are built at runtime so this file never contains a key-shaped string.
const fakeGoogle = "AIza" + "x".repeat(35);
const fakeSpeech = ["sk", "abcd1234", "ABCDEFGHIJKLMNOPQRSTUVWX"].join("_");

test("flags key-shaped strings and reports the line, not the value", () => {
  const found = findSecrets(`first line\nconst k = "${fakeGoogle}";\nspeech: ${fakeSpeech}\n`);
  assert.deepEqual(
    found.map((f) => [f.line, f.name]),
    [
      [2, "Google API key"],
      [3, "Speech provider key (sk_…)"],
    ],
  );
});

test("flags a key assigned in config but not an empty or short value", () => {
  assert.equal(findSecrets(`GEMINI_API_KEY=${"a".repeat(24)}`).length, 1);
  assert.equal(findSecrets("GEMINI_API_KEY=\nSPEECH_API_KEY=test-key").length, 0);
});

test("recognises a revoked key by its hash", () => {
  const token = "revokedTokenValue_0123456789abcdefXYZ";
  const revoked = new Set([createHash("sha256").update(token).digest("hex")]);
  assert.deepEqual(findSecrets(`x = ${token}`, revoked), [{ line: 1, name: "Revoked speech key" }]);
  assert.deepEqual(findSecrets("ordinary prose with no secrets in it at all", revoked), []);
});
