import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent, mergeIntent } from "./intent.ts";
import { topicFromTerm, topicIn } from "./topics.ts";
import { looksEnglish } from "./phrases.ts";

const intentOf = (text: string, herMedicines?: string[]) => classifyIntent(text, { herMedicines }).intent;

test("CH-12.T3 the demo questions", () => {
  assert.equal(intentOf("இரத்தம் உறைதல் மாத்திரை எப்போது?"), "record");
  const old = classifyIntent("Can I take my old pain tablet?");
  assert.equal(old.intent, "treatment");
  assert.equal(old.reason, "permission");
  assert.deepEqual(old.terms.classes, ["pain"]);
  const dvt = classifyIntent("What is DVT?");
  assert.equal(dvt.intent, "education");
  assert.equal(dvt.topic, "dvt");
});

test("CH-12.T3 record questions in 7 languages, and typed Hinglish, Tanglish and the rest", () => {
  const record = [
    "When do I take the blood thinner?",
    "When is my next visit?",
    "My sugar tablet: before or after food?",
    "खून पतला करने की दवा कब लेनी है?",
    "BP ki goli kab leni hai?",
    "சர்க்கரை மாத்திரை எப்போது சாப்பிட வேண்டும்?",
    "sugar mathirai eppo saapidanum?",
    "அடுத்த முறை எப்போது வர வேண்டும்?",
    "బీపీ మాత్ర ఎప్పుడు వేసుకోవాలి?",
    "bp mathra eppudu vesukovali?",
    "ಶುಗರ್ ಮಾತ್ರೆ ಯಾವಾಗ ತೆಗೆದುಕೊಳ್ಳಬೇಕು?",
    "sugar maatre yavaga tegedukollabeku?",
    "প্রেসারের ওষুধ কখন খাব?",
    "bp oshudh kokhon khabo?",
    "बीपीची गोळी कधी घ्यायची?",
    "bp chi goli kadhi ghyaychi?",
    "metformin",
    "How long should I take the blood thinner?",
    "Should I take metformin before or after food?",
    "When should I take paracetamol for fever?",
    "Has my prescription changed?",
  ];
  for (const q of record) assert.equal(intentOf(q), "record", q);
});

test("CH-12.T3 treatment questions in 7 languages: permission, change, new symptom", () => {
  const treatment = [
    "Can I take my old pain tablet?",
    "I missed a dose last night",
    "Can I stop the blood thinner?",
    "What are the side effects of apixaban?",
    "क्या मैं पुरानी दर्द की गोली ले सकती हूँ?",
    "kya main purani dard ki goli le sakti hoon?",
    "पैरासिटामोल चलेगा?",
    "பழைய வலி மாத்திரை சாப்பிடலாமா?",
    "pazhaya vali mathirai saapidalama?",
    "மாத்திரை சாப்பிட மறந்துட்டேன்",
    "పాత నొప్పి మాత్ర వేసుకోవచ్చా?",
    "paata noppi mathra vesukovacha?",
    "ಹಳೆಯ ನೋವಿನ ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳಬಹುದೇ?",
    "haleya novina maatre tegedukollabahude?",
    "পুরনো ব্যথার ওষুধ খেতে পারি?",
    "purono byathar oshudh khete pari?",
    "जुनी दुखण्याची गोळी घेऊ शकते का?",
    "juni dukhnyachi goli gheu shakte ka?",
    "My knee is swollen since yesterday",
    "முழங்கால் வீங்கியிருக்கு",
    "Is it normal to have pain after the surgery?",
    "Should I take my old pain tablet?",
    "Can I change the timing of metformin?",
  ];
  for (const q of treatment) assert.equal(intentOf(q), "treatment", q);
});

test("CH-12.T3 education questions name a topic, in 7 languages", () => {
  const education: [string, string][] = [
    ["What is DVT?", "dvt"],
    ["DVT என்றால் என்ன?", "dvt"],
    ["डीवीटी क्या होता है?", "dvt"],
    ["dvt kya hota hai", "dvt"],
    ["డీవీటీ అంటే ఏమిటి?", "dvt"],
    ["ಡಿವಿಟಿ ಎಂದರೆ ಏನು?", "dvt"],
    ["ডিভিটি মানে কী?", "dvt"],
    ["डीव्हीटी म्हणजे काय?", "dvt"],
    ["What is HbA1c?", "a1c"],
    ["Tell me about physiotherapy", "physical-therapy"],
    ["What is a knee replacement?", "knee-replacement"],
    ["What is high blood pressure?", "high-blood-pressure"],
  ];
  for (const [q, topic] of education) {
    const r = classifyIntent(q);
    assert.equal(r.intent, "education", q);
    assert.equal(r.topic, topic, q);
  }
});

test("CH-12.T3 'what is' about her own medicine is a record question; about another, education", () => {
  assert.equal(intentOf("What is apixaban?", ["Apixaban", "Paracetamol"]), "record");
  const other = classifyIntent("What is warfarin?", { herMedicines: ["Apixaban"] });
  assert.equal(other.intent, "education");
  assert.equal(other.topic, "blood-thinners");
});

test("CH-12.T3 anything else is other", () => {
  for (const q of ["Thank you", "Hello", "நன்றி", "", "   "]) assert.equal(intentOf(q), "other", q);
});

test("CH-12.T3 the merge never lowers treatment; the LLM fills in only when the rules found nothing", () => {
  const treatment = classifyIntent("Can I take my old pain tablet?");
  const record = classifyIntent("When do I take the blood thinner?");
  const other = classifyIntent("Thank you");
  assert.equal(mergeIntent(treatment, { intent: "record" }), "treatment");
  assert.equal(mergeIntent(treatment, null), "treatment");
  assert.equal(mergeIntent(record, { intent: "treatment" }), "treatment", "the LLM may raise to treatment");
  assert.equal(mergeIntent(record, { intent: "education" }), "record");
  assert.equal(mergeIntent(other, { intent: "education" }), "education");
  assert.equal(mergeIntent(other, null), "other");
});

test("CH-12.T3 topics: words in any language, and the English term", () => {
  assert.equal(topicIn("ரத்த உறைவு என்றால் என்ன"), "dvt");
  assert.equal(topicIn("घुटने का ऑपरेशन"), "knee-replacement");
  assert.equal(topicIn("nothing here"), null);
  assert.equal(topicFromTerm("deep vein thrombosis"), "dvt");
  assert.equal(topicFromTerm("Blood thinners"), "blood-thinners");
  assert.equal(topicFromTerm("cellulitis"), null);
});

test("CH-12.T5 typed English is told from Hinglish and Tanglish (her words go to her doctor as they are)", () => {
  for (const q of [
    "Can I take my old pain tablet?",
    "When is my next visit?",
    "Thank you",
    "my knee is swollen since yesterday",
  ])
    assert.ok(looksEnglish(q), q);
  for (const q of [
    "sugar mathirai eppo saapidanum?",
    "BP ki goli kab leni hai?",
    "naan sugar tablet eppo saapidanum",
    "metformin",
    "இரத்தம் உறைதல் மாத்திரை எப்போது?",
    "",
  ])
    assert.ok(!looksEnglish(q), q);
});
