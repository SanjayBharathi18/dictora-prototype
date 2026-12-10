import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ui } from "../../shared/i18n/ui/core.ts";
import { RELATIONS } from "./relations.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")
        ? [readFileSync(join(dir, e.name), "utf8")]
        : [],
  );
}

test("every string key the patient app uses is in the core dictionary", () => {
  const keys = new Set<string>();
  for (const src of sources(here))
    for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)) keys.add(m[1]!);
  for (const m of sources(join(here, "views"))
    .join("\n")
    .matchAll(/key: "([a-zA-Z0-9_.]+)"/g))
    keys.add(m[1]!);
  assert.ok(keys.size > 50, `found only ${keys.size} keys`);
  const missing = [...keys].filter((k) => !(k in ui));
  assert.deepEqual(missing, []);
});

test("keys built from a value exist for every value", () => {
  const built = [
    ...["due", "missed", "upcoming", "taken", "not_taken"].map((s) => `me.status.${s}`),
    ...["F", "M", "O"].map((s) => `me.sex.${s}`),
    ...RELATIONS.map((r) => `me.relation.${r}`),
    ...["provisional", "final", "differential", "rule_out"].map((k) => `me.visit.kind.${k}`),
    ...["template", "live", "translated", "cached"].map((m) => `me.visit.mode.${m}`),
  ];
  assert.deepEqual(
    built.filter((k) => !(k in ui)),
    [],
  );
});
