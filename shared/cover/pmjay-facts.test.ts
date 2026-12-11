import { test } from "node:test";
import assert from "node:assert/strict";
import { DATES, DESK, fact, FACTS, KNEE_IMPLANT_CAPS, NUMBERS, RESEARCH_CHECKED } from "./pmjay-facts.ts";
import { count, dateText, inr, monthText } from "./format.ts";
import { LANGUAGES } from "../i18n/languages.ts";

test("every fact has an id, a [P] or [N] tag, a source, an https link and a date", () => {
  const ids = new Set<string>();
  for (const f of FACTS) {
    assert.ok(!ids.has(f.id), `duplicate ${f.id}`);
    ids.add(f.id);
    assert.match(f.id, /^[a-z0-9-]+$/);
    assert.ok(f.tag === "P" || f.tag === "N", f.id);
    assert.ok(f.text.length > 20 && f.source.length > 1, f.id);
    assert.match(f.sourceUrl, /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//, f.id);
    assert.match(f.asOf, /^\d{4}-\d{2}(-\d{2})?$/, f.id);
    if (f.dated === "checked") assert.equal(f.asOf, RESEARCH_CHECKED, f.id);
  }
  assert.ok(FACTS.length >= 25, `only ${FACTS.length} facts`);
});

test("nothing the research marks [UNVERIFIED] is a fact (C21)", () => {
  for (const f of FACTS) {
    assert.doesNotMatch(f.text, /unverified/i, f.id);
    // The research leaves these unverified: GST in the caps, paid upgrades, both knees, the national rate,
    // the pre-authorisation documents, whether the referral rule binds 70+ cardholders.
    assert.doesNotMatch(f.text, /\bGST\b|upgrade|both knees|national package|pre-?auth\w* documents/i, f.id);
    assert.doesNotMatch(f.text, /70\+ cardholders? (must|need)/i, f.id);
  }
});

test("the facts the answers rest on say what the research says", () => {
  assert.match(fact("ka-joint-packages").text, /₹65,000/);
  assert.match(fact("ka-joint-packages").text, /₹1 lakh/);
  assert.equal(fact("ka-joint-packages").tag, "N");
  assert.match(fact("ka-sast-helpline").text, new RegExp(DESK.sast));
  assert.match(fact("nat-helpline").text, new RegExp(DESK.helpline));
  assert.match(fact("nat-enrol").text, new RegExp(DESK.whatsapp.replace("+", "\\+")));
  assert.match(fact("nat-cashless").text, /3 days before and 15 days after/);
  assert.equal(fact("nat-cashless").tag, "P");
  assert.match(fact("ka-pilot-no-referral").text, /St John's.*Ramaiah.*KIMS.*Ambedkar/);
  assert.match(fact("ka-joint-committee").text, /sole authority/);
  assert.match(fact("nat-tkr-covered").text, /Lok Sabha/);
  assert.throws(() => fact("no-such-fact"));
});

test("the numbers and dates the phrases quote match their facts", () => {
  assert.match(fact("ka-70plus-not-accepted").text, new RegExp(count(NUMBERS.cardsMar2026)));
  assert.match(fact("ka-70plus-dec2026").text, new RegExp(count(NUMBERS.cardsDec2026)));
  assert.match(fact("ka-70plus-dec2026").text, new RegExp(count(NUMBERS.cardsBengaluruUrban)));
  assert.match(fact("ka-reserved-procedures").text, /1,650.*294/);
  assert.match(fact("ka-penalised").text, /97 private hospitals since 2018/);
  assert.equal(fact("ka-70plus-dec2026").asOf, DATES.cardsDec2026);
  assert.equal(fact("ka-pilot-no-referral").asOf, DATES.pilotFrom);
  assert.equal(fact("ka-referral-enforced").asOf, DATES.referralEnforced);
  assert.equal(fact("ka-70plus-not-accepted").asOf, DATES.cardsMar2026);
  assert.equal(fact("ka-70plus-funding").asOf, DATES.funding);
  assert.equal(fact("ka-70plus-notification").asOf, DATES.karnatakaNotification);
  assert.match(fact("nat-reserved-expansion").text, /From 1 Dec 2026/);
  assert.match(fact("nppa-caps-extended").text, /15 Jan 2027/);
  assert.equal(KNEE_IMPLANT_CAPS.length, 9);
  assert.equal(KNEE_IMPLANT_CAPS[0]!.capInr, 32063.79);
});

test("amounts and counts use Indian grouping and Latin digits", () => {
  assert.equal(inr(65000), "₹65,000");
  assert.equal(inr(100000), "₹1,00,000");
  assert.equal(inr(32063.79), "₹32,063.79");
  assert.equal(count(216265), "2,16,265");
});

test("dates come in her language's month names, always with Latin digits", () => {
  assert.equal(monthText("2026-03", "en-IN"), "March 2026");
  assert.equal(dateText("2026-12-10", "en-IN"), "10 December 2026");
  assert.equal(monthText("2026-03-15", "ta-IN"), "மார்ச் 2026");
  for (const { code } of LANGUAGES) {
    const d = dateText("2026-12-10", code);
    assert.match(d, /10/, `${code}: ${d}`);
    assert.match(d, /2026/, `${code}: ${d}`);
    assert.doesNotMatch(d, /[०-९০-৯௦-௯౦-౯೦-೯]/, `${code} uses native digits: ${d}`);
  }
  assert.equal(dateText("not a date", "en-IN"), "not a date");
});
