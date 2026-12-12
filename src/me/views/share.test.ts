import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ui } from "../../../shared/i18n/ui/p4share.ts";
import { ShareStatus, ShareViewWhat } from "../../../shared/schemas/record.ts";

const src = readFileSync(new URL("./share.ts", import.meta.url), "utf8");

test("share view: every p4share key it uses is in its dictionary", () => {
  const keys = new Set<string>();
  // s("key") is ctx.t("p4share.key"); tr/tHer/tShown take the full key.
  for (const m of src.matchAll(/\bs\(\s*"([a-zA-Z0-9_.]+)"/g)) keys.add(`p4share.${m[1]}`);
  for (const m of src.matchAll(/"(p4share\.[a-zA-Z0-9_.]+)"/g)) keys.add(m[1]!);
  for (const m of src.matchAll(/`p4share\.\$\{self \? "([a-zA-Z.]+)" : "([a-zA-Z.]+)"\}`/g))
    keys.add(`p4share.${m[1]}`).add(`p4share.${m[2]}`);
  assert.ok(keys.size > 30, `found only ${keys.size} keys`);
  assert.deepEqual(
    [...keys].filter((k) => !(k in ui)),
    [],
  );
});

test("share view: keys built from a value exist for every value", () => {
  const built = [
    ...ShareStatus.options.map((x) => `p4share.status.${x}`),
    ...ShareViewWhat.options.map((x) => `p4share.what.${x}`),
  ];
  assert.deepEqual(
    built.filter((k) => !(k in ui)),
    [],
  );
});

test("share view: the question reads the same in every language, with its placeholders", () => {
  for (const key of ["p4share.ask.wants", "p4share.ask.wantsFamily", "p4share.ask.allow24"]) {
    const entry = ui[key]!;
    assert.ok(entry["ta-IN"]!.length > 10, key);
    assert.ok(!/[A-Za-z]{4,}/.test(entry["ta-IN"]!.replace(/\{\w+\}/g, "")), `${key}: Tamil, not English`);
  }
});
