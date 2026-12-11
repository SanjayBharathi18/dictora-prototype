import { test } from "node:test";
import assert from "node:assert/strict";
import { createT, DICTIONARIES, duplicateKeys, interpolate, t } from "./t.ts";
import { LANGUAGES } from "./languages.ts";

const LANGS = LANGUAGES.map((l) => l.code);
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("t: her language, then English, then the key", () => {
  assert.equal(t("me.home.hello", "ta-IN", { name: "Meenakshi" }), "வணக்கம், Meenakshi");
  assert.equal(t("me.home.hello", "en-IN", { name: "Karthik" }), "Hello, Karthik");
  assert.equal(t("no.such.key", "ta-IN"), "no.such.key");
  // A language a key lacks falls back to English.
  const t2 = createT([{ ui: { "x.only": { "en-IN": "Only English {n}" }, "x.ta": { "ta-IN": "தமிழ்" } } }]);
  assert.equal(t2("x.only", "kn-IN", { n: 1 }), "Only English 1");
  assert.equal(t2("x.ta", "ta-IN"), "தமிழ்");
  assert.equal(t2("x.ta", "hi-IN"), "x.ta", "no English either: the key");
});

test("interpolate fills {name} and leaves unknown placeholders", () => {
  assert.equal(interpolate("Tries left: {left}.", { left: 3 }), "Tries left: 3.");
  assert.equal(interpolate("{a} and {b}", { a: "x" }), "x and {b}");
  assert.equal(interpolate("no vars"), "no vars");
});

test("no key is in two dictionaries, and every feature has one", () => {
  assert.deepEqual(duplicateKeys(), []);
  assert.deepEqual(
    DICTIONARIES.map((d) => d.feature),
    ["core", "p4share", "p4sources", "p2", "p3", "p1", "p5", "journey"],
  );
  assert.deepEqual(
    duplicateKeys([
      { feature: "a", ui: { k: { "en-IN": "x" } } },
      { feature: "b", ui: { k: { "en-IN": "y" } } },
    ]),
    ["k (a, b)"],
  );
});

test("every dictionary key has all 7 languages, with the same placeholders", () => {
  for (const d of DICTIONARIES)
    for (const [key, entry] of Object.entries(d.ui)) {
      for (const lang of LANGS) assert.ok(entry[lang]?.trim(), `${d.feature} ${key} ${lang}`);
      const want = placeholders(entry["en-IN"] ?? "");
      for (const lang of LANGS) assert.deepEqual(placeholders(entry[lang] ?? ""), want, `${key} ${lang}`);
    }
});

test("each feature's keys start with its own prefix", () => {
  const corePrefixes = ["me.", "label.", "say."];
  for (const d of DICTIONARIES)
    for (const key of Object.keys(d.ui)) {
      const ok =
        d.feature === "core" ? corePrefixes.some((p) => key.startsWith(p)) : key.startsWith(`${d.feature}.`);
      assert.ok(ok, `${d.feature}: ${key}`);
    }
});
