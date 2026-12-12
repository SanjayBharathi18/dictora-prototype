import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ui } from "../../shared/i18n/ui/core.ts";
import { DICTIONARIES, duplicateKeys } from "../../shared/i18n/t.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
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

// Every dictionary, the knee journey's (CH-16) included.
const ALL = DICTIONARIES;
const LANGS = LANGUAGES.map((l) => l.code);
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("every key of every dictionary has all 7 languages, with the same placeholders", () => {
  assert.equal(LANGS.length, 7);
  assert.deepEqual(duplicateKeys(ALL), []);
  for (const d of ALL)
    for (const [key, entry] of Object.entries(d.ui)) {
      if (d.feature !== "core") assert.ok(key.startsWith(`${d.feature}.`), `${d.feature}: ${key}`);
      const want = placeholders(entry["en-IN"] ?? "");
      for (const lang of LANGS) {
        assert.ok(entry[lang]?.trim(), `${d.feature} ${key} ${lang}`);
        assert.deepEqual(placeholders(entry[lang] ?? ""), want, `${key} ${lang}`);
      }
    }
});

test("every full key the patient app names, through any helper, is in a dictionary", () => {
  const known = new Set(ALL.flatMap((d) => Object.keys(d.ui)));
  const prefixes = ["me", "label", "say", ...ALL.map((d) => d.feature).filter((f) => f !== "core")];
  const literal = new RegExp(`["'\`]((?:${prefixes.join("|")})\\.[a-zA-Z0-9_.]*[a-zA-Z0-9_])["'\`]`, "g");
  // Helpers that add a feature prefix: nearby.ts p1("say.all") is "p1.say.all"; talk.ts tp("talk.mic") is
  // "p2.talk.mic" (talk-text.ts tpOf).
  const HELPERS: Record<string, string> = { p1: "p1.", tp: "p2." };
  const helper = /\b(p1|tp)\(\s*["'`]([a-zA-Z0-9_.]*[a-zA-Z0-9_])["'`]/g;
  const keys = new Set<string>();
  for (const src of sources(here)) {
    for (const m of src.matchAll(literal)) {
      const call = /\b(getPref|setPref|p1|tp)\(\s*$/.exec(src.slice(Math.max(0, m.index - 12), m.index))?.[1];
      if (call === "getPref" || call === "setPref") continue; // a stored preference, not a string key
      if (!call) keys.add(m[1]!);
    }
    for (const m of src.matchAll(helper)) keys.add(`${HELPERS[m[1]!]}${m[2]}`);
  }
  assert.ok(keys.size > 100, `found only ${keys.size} keys`);
  assert.deepEqual(
    [...keys].filter((k) => !known.has(k)),
    [],
  );
});

test("the patient app shows no words of its own: text after an icon or an attribute object comes from t()", () => {
  // `h("a", { … }, icon("users"), "Switch role")` showed English on her Tamil screen (BUG-141).
  const bare = /(?:icon\("[a-z-]+"\)|\})\s*,\s*"([A-Z][^"]*[a-z][^"]*)"/g;
  const found = sources(here).flatMap((src) => [...src.matchAll(bare)].map((m) => m[1]));
  assert.deepEqual(found, []);
});

test("BUG-188: no patient string tells her about an API key", () => {
  const jargon = ALL.flatMap((d) =>
    Object.entries(d.ui).flatMap(([key, entry]) =>
      Object.entries(entry)
        .filter(([, text]) => /\bkey\b/i.test(text ?? ""))
        .map(([lang]) => `${key} ${lang}`),
    ),
  );
  assert.deepEqual(jargon, []);
});
