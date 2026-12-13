import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GUIDED } from "./guide.ts";

/**
 * Every screen of the patient app has its note beside the phone. A new view in main.ts without a note
 * fails here; that every key a note names is in a dictionary is checked in strings.test.ts.
 */
test("every screen the patient app routes to has a note beside the phone", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  const block = /views: \{([\s\S]*?)\n {2}\},/.exec(main)?.[1] ?? "";
  const views = [...block.matchAll(/^\s+"?([a-z-]+)"?: \w+\.render,$/gm)].map((m) => m[1]!);
  assert.ok(views.length >= 11, `found only ${views.length} views in main.ts`);
  const missing = [...views, "signin", "profiles"].filter((v) => !GUIDED.includes(v));
  assert.deepEqual(missing, []);
});
