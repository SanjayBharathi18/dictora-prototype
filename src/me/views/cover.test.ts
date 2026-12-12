import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ui } from "../../../shared/i18n/ui/p3.ts";
import { SCHEMES } from "../../../shared/cover/page.ts";
import { CaptureMethod } from "../../../shared/schemas/cover.ts";

/**
 * P3's strings (CH-13.T6). `src/me/strings.test.ts` checks the core keys (`t("me.…")`); P3's own keys go
 * through `tr(…)` in the cover page and the doctor panel, so this checks every "p3.…" literal there against
 * the p3 dictionary, and every key built from a value.
 */

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
/** The cover page's modules. */
const PAGE = ["./cover.ts", "./cover-card.ts", "./cover-answer.ts", "./cover-voice.ts"];
const FILES = [...PAGE, "../../record/panel-cover.ts", "../../../shared/cover/page.ts"];

test("CH-13.T6 every p3 key the cover page and the panel name is in the p3 dictionary", () => {
  const keys = new Set<string>();
  for (const f of FILES) for (const m of read(f).matchAll(/"(p3\.[a-zA-Z0-9_.]+)"/g)) keys.add(m[1]!);
  assert.ok(keys.size > 40, `found only ${keys.size} keys`);
  assert.deepEqual(
    [...keys].filter((k) => !(k in ui)),
    [],
  );
});

test("CH-13.T6 keys built from a value exist for every value", () => {
  const built = [
    ...SCHEMES.map((s) => `p3.scheme.${s}`),
    ...CaptureMethod.options.map((m) => `p3.card.method.${m}`),
    ...["P", "N"].map((tag) => `p3.tag.${tag}`),
  ];
  assert.deepEqual(
    built.filter((k) => !(k in ui)),
    [],
  );
});

test("CH-13.T6 the cover page never sends a p3 key through t(), which the core test would flag", () => {
  for (const f of PAGE) assert.doesNotMatch(read(f), /\bt\(\s*"p3\./, f);
});
