import { test } from "node:test";
import assert from "node:assert/strict";
import { feelingAskFrom, parseFeeling } from "./feeling.ts";

test("CH-12.T3 better, same or worse in 7 languages, in their script and typed", () => {
  const cases: [string, "better" | "same" | "worse"][] = [
    ["Better", "better"],
    ["much better today", "better"],
    ["Same", "same"],
    ["Worse", "worse"],
    ["बेहतर है", "better"],
    ["thoda aaram hai", "better"],
    ["वैसा ही है", "same"],
    ["पहले से खराब", "worse"],
    ["பரவாயில்ல", "better"],
    ["வலி குறைஞ்சிருக்கு", "better"],
    ["அதே மாதிரி தான்", "same"],
    ["மோசமா இருக்கு", "worse"],
    ["paravayilla", "better"],
    ["athe mathiri", "same"],
    ["బాగుంది", "better"],
    ["అలాగే ఉంది", "same"],
    ["బాగోలేదు", "worse"],
    ["ಚೆನ್ನಾಗಿದೆ", "better"],
    ["ಹಾಗೆಯೇ ಇದೆ", "same"],
    ["ಹೆಚ್ಚಾಗಿದೆ", "worse"],
    ["ভালো আছে", "better"],
    ["একই রকম", "same"],
    ["খারাপ", "worse"],
    ["बरं आहे", "better"],
    ["तसंच आहे", "same"],
    ["वाईट आहे", "worse"],
  ];
  for (const [text, want] of cases) assert.equal(parseFeeling(text), want, text);
});

test("CH-12.T3 'not worse' is the same, 'not better' and 'not good' are worse", () => {
  assert.equal(parseFeeling("not worse"), "same");
  assert.equal(parseFeeling("no change"), "same");
  assert.equal(parseFeeling("not better"), "worse");
  assert.equal(parseFeeling("ठीक नहीं है"), "worse");
  assert.equal(parseFeeling("நல்லா இல்ல"), "worse");
  assert.equal(parseFeeling("when do I take my tablet?"), null);
  assert.equal(parseFeeling(""), null);
});

test("CH-12.T3 the daily question names her knee or hip from the record, else asks in general", () => {
  assert.equal(feelingAskFrom(["Osteoarthritis right knee"]), "knee");
  assert.equal(feelingAskFrom(["Total knee replacement (TKR)"]), "knee");
  assert.equal(feelingAskFrom(["Fracture neck of femur", "Total hip replacement"]), "hip");
  assert.equal(feelingAskFrom(["Type 2 diabetes"]), "general");
  assert.equal(feelingAskFrom([]), "general");
});
