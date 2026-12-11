import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ui } from "../../../shared/i18n/ui/p4sources.ts";
import { DEMO_PICKER } from "../../../shared/record/demo-files.ts";
import { UploadDocType } from "../../../shared/schemas/sources.ts";
import { TROUBLE_KEY } from "./recorder.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const views = join(here, "..", "views");

/** CH-11's client code: this folder and its two views. */
function sources(): string[] {
  const own = readdirSync(here)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .map((f) => join(here, f));
  return [...own, join(views, "upload.ts"), join(views, "record-visit.ts")].map((f) =>
    readFileSync(f, "utf8"),
  );
}

test("every tt() key CH-11's screens use is in the p4sources dictionary", () => {
  const keys = new Set<string>();
  for (const src of sources()) for (const m of src.matchAll(/\btt\(\s*"([a-zA-Z0-9_.-]+)"/g)) keys.add(m[1]!);
  assert.ok(keys.size > 40, `found only ${keys.size} keys`);
  assert.deepEqual(
    [...keys].filter((k) => !(`p4sources.${k}` in ui)),
    [],
  );
});

test("keys built from a value exist for every value", () => {
  const built = [
    ...UploadDocType.options.map((k) => `doc.${k}`),
    ...DEMO_PICKER.map((k) => `demo.${k}`),
    ...Object.values(TROUBLE_KEY),
  ];
  assert.deepEqual(
    built.filter((k) => !(`p4sources.${k}` in ui)),
    [],
  );
});

test("CH-11's screens never write a p4sources key as t(\"…\") (CH-09's strings test reads those as core keys)", () => {
  for (const src of sources()) assert.doesNotMatch(src, /\bt\(\s*"p4sources\./);
});
