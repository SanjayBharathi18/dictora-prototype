import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanLast4,
  confirmPrompt,
  coverQuery,
  istDate,
  procedureChoice,
  SCHEMES,
  spacedDigits,
  type CardDraft,
} from "./page.ts";
import { parseCover } from "./parse-cover.ts";
import { t } from "../i18n/t.ts";
import { LANGUAGES } from "../i18n/languages.ts";

const card = (over: Partial<CardDraft> = {}): CardDraft => ({
  scheme: "vay_vandana",
  last4: "4821",
  nameOnCard: "Meenakshi Sundaram",
  method: "demo_card",
  mode: "demo",
  ...over,
});

test("CH-13.T6 page: the answer's query leaves out what is not picked", () => {
  assert.equal(
    coverQuery({ hospital: "h-banyan", procedure: "tkr", lang: "ta-IN" }),
    "hospital=h-banyan&procedure=tkr&lang=ta-IN",
  );
  assert.equal(coverQuery({ hospital: "", procedure: "", lang: "en-IN" }), "lang=en-IN");
  assert.equal(
    coverQuery({ hospital: null, procedure: "  knee op  ", lang: "en-IN" }),
    "procedure=knee+op&lang=en-IN",
  );
  assert.equal(
    coverQuery({ procedure: "x".repeat(300), lang: "en-IN" }).length,
    "procedure=".length + 200 + "&lang=en-IN".length,
  );
});

test("CH-13.T6 page: her words become a known procedure, else stay as asked", () => {
  assert.equal(procedureChoice("knee replacement"), "tkr");
  assert.equal(procedureChoice("முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை"), "tkr");
  assert.equal(procedureChoice("hip replacement"), "thr");
  assert.equal(procedureChoice("cataract surgery"), "cataract surgery");
  assert.equal(procedureChoice("   "), null);
});

test("CH-13.T6 page: the card is read back with its last 4 digit by digit, in her language", () => {
  const ta = (key: string, vars?: Record<string, string | number>) => t(key, "ta-IN", vars);
  const en = (key: string, vars?: Record<string, string | number>) => t(key, "en-IN", vars);
  assert.equal(
    confirmPrompt(card(), en),
    "Ayushman Vay Vandana card (70+), ending 4 8 2 1, in the name of Meenakshi Sundaram. Is that right?",
  );
  assert.equal(
    confirmPrompt(card({ nameOnCard: null }), en),
    "Ayushman Vay Vandana card (70+), ending 4 8 2 1. Is that right?",
  );
  assert.equal(
    confirmPrompt(card({ scheme: "pmjay", last4: null }), en),
    "Ayushman card (PM-JAY). Is that right?",
  );
  assert.equal(confirmPrompt(card({ scheme: "none" }), en), "No card yet. Is that right?");
  const tamil = confirmPrompt(card(), ta);
  assert.match(tamil, /ஆயுஷ்மான் வய வந்தனா அட்டை/);
  assert.match(tamil, /4 8 2 1/);
  assert.match(tamil, /இது சரியா\?$/);
  assert.equal(spacedDigits("A7K2"), "A 7 K 2");
});

test("CH-13.T6 page: only 4 letters or digits are kept as a last 4", () => {
  assert.equal(cleanLast4(" 4821 "), "4821");
  assert.equal(cleanLast4("a7k2"), "A7K2");
  assert.equal(cleanLast4("48210"), null);
  assert.equal(cleanLast4("48 2"), null);
  assert.equal(cleanLast4(null), null);
});

test("CH-13.T6 page: a card's name as the page says it is understood when she says it back", () => {
  for (const { code: lang } of LANGUAGES)
    for (const scheme of SCHEMES)
      assert.equal(parseCover(t(`p3.scheme.${scheme}`, lang)).scheme, scheme, `${scheme} ${lang}`);
});

test("CH-13.T6 page: a confirmation time shows its date in India", () => {
  assert.equal(istDate("2026-12-10T19:00:00.000Z"), "2026-12-11");
  assert.equal(istDate("2026-12-10T08:00:00.000Z"), "2026-12-10");
  assert.equal(istDate("2026-12-10"), "2026-12-10");
});
