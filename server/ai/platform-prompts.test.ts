import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { platformPrompt } from "./platform-prompts.ts";

test("a platform prompt is the common rules followed by the feature's own file", () => {
  const dir = mkdtempSync(join(tmpdir(), "pp-"));
  writeFileSync(join(dir, "_common.md"), "COMMON\n");
  writeFileSync(join(dir, "ask.md"), "ASK\n");
  assert.equal(platformPrompt("ask", dir), "COMMON\n\nASK");
});

test("a missing or odd prompt name fails loudly", () => {
  assert.throws(() => platformPrompt("../secrets"));
  assert.throws(() => platformPrompt("does-not-exist"));
});

test("the shipped common rules forbid treatment advice and demand sources", () => {
  const dir = fileURLToPath(new URL("../../prompts/runtime/platform/", import.meta.url));
  const common = readFileSync(join(dir, "_common.md"), "utf8");
  assert.match(common, /Never give treatment advice/);
  assert.match(common, /Use only the sources/);
});
